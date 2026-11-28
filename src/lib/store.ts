import { createHash, randomBytes } from "node:crypto";
import { appendFile, link, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { get, list, put } from "@vercel/blob";
import { getCache } from "@vercel/functions";
import { CorpusDocument, Manifest, ReviewEvent, Snapshot } from "./schema.ts";

/**
 * Dos capas: la base son los datos versionados en el repositorio (solo lectura en el despliegue);
 * la capa de trabajo guarda lo nuevo (cargas, revisiones, eventos) en disco local o en Vercel Blob privado.
 */
interface Capa {
  leer(clave: string): Promise<Uint8Array | null>;
  /** Crea sin sobrescribir. Devuelve false si ya existía. */
  crear(clave: string, datos: Uint8Array | string): Promise<boolean>;
  listar(prefijo: string): Promise<string[]>;
  agregarEvento(linea: string): Promise<void>;
  leerEventos(): Promise<string[]>;
}

const noExiste = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";

class Disco implements Capa {
  private raiz: string;
  constructor(raiz: string) {
    this.raiz = raiz;
  }
  private ruta(clave: string) {
    return path.join(this.raiz, clave);
  }
  async leer(clave: string) {
    try {
      return new Uint8Array(await readFile(this.ruta(clave)));
    } catch (e) {
      if (noExiste(e)) return null;
      throw e;
    }
  }
  async crear(clave: string, datos: Uint8Array | string) {
    const destino = this.ruta(clave);
    const tmp = `${destino}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
    await mkdir(path.dirname(destino), { recursive: true });
    await writeFile(tmp, datos);
    try {
      await link(tmp, destino);
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw e;
    } finally {
      await rm(tmp, { force: true });
    }
  }
  async listar(prefijo: string) {
    try {
      return (await readdir(this.ruta(prefijo))).map((n) => `${prefijo}${n}`);
    } catch (e) {
      if (noExiste(e)) return [];
      throw e;
    }
  }
  async agregarEvento(linea: string) {
    await mkdir(this.raiz, { recursive: true });
    await appendFile(this.ruta("events.jsonl"), linea + "\n");
  }
  async leerEventos() {
    const datos = await this.leer("events.jsonl");
    return datos ? new TextDecoder().decode(datos).split("\n").filter(Boolean) : [];
  }
}

const PREFIJO_BLOB = "poliza-clara/";

/** Vercel Blob privado: los PDF cargados no tienen URL pública. Cada evento es un objeto propio para no reescribir. */
class Blob implements Capa {
  async leer(clave: string) {
    const r = await get(PREFIJO_BLOB + clave, { access: "private", useCache: false });
    if (!r || !r.stream) return null;
    return new Uint8Array(await new Response(r.stream).arrayBuffer());
  }
  async crear(clave: string, datos: Uint8Array | string) {
    if (await this.leer(clave)) return false;
    try {
      await put(PREFIJO_BLOB + clave, typeof datos === "string" ? datos : Buffer.from(datos), { access: "private", addRandomSuffix: false, allowOverwrite: false });
      return true;
    } catch (e) {
      if (await this.leer(clave)) return false;
      throw e;
    }
  }
  async listar(prefijo: string) {
    const claves: string[] = [];
    let cursor: string | undefined;
    do {
      const r = await list({ prefix: PREFIJO_BLOB + prefijo, cursor, limit: 1000 });
      claves.push(...r.blobs.map((b) => b.pathname.slice(PREFIJO_BLOB.length)));
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
    return claves;
  }
  async agregarEvento(linea: string) {
    await this.crear(`events/${Date.now().toString().padStart(15, "0")}-${randomBytes(4).toString("hex")}.json`, linea);
  }
  async leerEventos() {
    // ponytail: lee cada evento por separado; agrupar por revisión si el volumen crece.
    const claves = (await this.listar("events/")).sort();
    const datos = await Promise.all(claves.map((c) => this.leer(c)));
    return datos.flatMap((d) => (d ? [new TextDecoder().decode(d)] : []));
  }
}

const TTL_CACHE = 60 * 60 * 24 * 30;

/** Runtime Cache de Vercel: guarda revisiones y eventos sin Blob. No es durable: una entrada puede expirar o desalojarse. */
class Cache implements Capa {
  private c = getCache({ namespace: "poliza-clara" });
  async leer(clave: string) {
    // Justo después de guardar, otra función puede no ver aún la entrada: se reintenta dos veces antes de darla por ausente.
    let v = (await this.c.get(clave)) as string | { b64: string } | null;
    for (let i = 0; i < 2 && (v === null || v === undefined); i++) {
      await new Promise((r) => setTimeout(r, 400));
      v = (await this.c.get(clave)) as string | { b64: string } | null;
    }
    if (v === null || v === undefined) return null;
    return typeof v === "string" ? new TextEncoder().encode(v) : new Uint8Array(Buffer.from(v.b64, "base64"));
  }
  async crear(clave: string, datos: Uint8Array | string) {
    if (await this.leer(clave)) return false;
    await this.c.set(clave, typeof datos === "string" ? datos : { b64: Buffer.from(datos).toString("base64") }, { ttl: TTL_CACHE, name: clave });
    return true;
  }
  // ponytail: sin listado; las cargas están apagadas en producción. Usar Blob o una base si se habilitan.
  async listar() {
    return [];
  }
  // ponytail: leer-modificar-escribir sin bloqueo; dos eventos simultáneos pueden pisarse. Basta para la demo.
  async agregarEvento(linea: string) {
    const eventos = await this.leerEventos();
    await this.c.set("events", [...eventos, linea], { ttl: TTL_CACHE, name: "events" });
  }
  async leerEventos() {
    return ((await this.c.get("events")) as string[] | null) ?? [];
  }
}

const raizRepo = () => path.join(/*turbopackIgnore: true*/ process.cwd(), "data");
const dataDir = () => process.env.POLIZA_DATA_DIR ?? raizRepo();
const corpusDir = () => process.env.POLIZA_CORPUS_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "polizas");

/** La carga de PDF solo se habilita explícitamente (instalación local y pruebas). En la demo pública está apagada. */
export const cargasHabilitadas = () => process.env.POLIZA_CARGAS === "si";

const conBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN) && process.env.POLIZA_BLOB !== "no";
const enCache = () => !conBlob() && Boolean(process.env.VERCEL);
/** Solo lectura cuando se fuerza en local; en Vercel sin Blob se escribe en Runtime Cache. */
export const isReadOnly = () => !conBlob() && !enCache() && process.env.POLIZA_READONLY === "1";

function capas(): { base: Capa | null; trabajo: Capa | null } {
  const disco = new Disco(dataDir());
  if (conBlob()) return { base: disco, trabajo: new Blob() };
  if (enCache()) return { base: disco, trabajo: new Cache() };
  if (isReadOnly()) return { base: disco, trabajo: null };
  return { base: null, trabajo: disco };
}

async function leer(clave: string) {
  const { base, trabajo } = capas();
  return (await base?.leer(clave)) ?? (await trabajo?.leer(clave)) ?? null;
}

async function crear(clave: string, datos: Uint8Array | string) {
  const { trabajo } = capas();
  if (!trabajo) throw new ReadOnlyStoreError();
  return trabajo.crear(clave, datos);
}

export class ReadOnlyStoreError extends Error {
  constructor() {
    super("Este despliegue es de solo lectura.");
  }
}

/** Huella del contenido en forma canónica (orden de claves del esquema), sin el propio campo de huella. */
export function contentHashOf(body: Omit<Snapshot, "contentHash">): string {
  const canonical = Snapshot.parse({ ...body, contentHash: "0".repeat(64) });
  return createHash("sha256").update(JSON.stringify(canonical, (key, value: unknown) => (key === "contentHash" ? undefined : value))).digest("hex");
}

/* Documentos */

export async function listDocuments(): Promise<CorpusDocument[]> {
  const raw = await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), "corpus", "manifest.json"), "utf8");
  const corpus = Manifest.parse(JSON.parse(raw)).documents;
  const { base, trabajo } = capas();
  const claves = new Set([...((await base?.listar("uploads/")) ?? []), ...((await trabajo?.listar("uploads/")) ?? [])].filter((c) => c.endsWith(".json")));
  const cargas = (await Promise.all([...claves].map((c) => leer(c)))).flatMap((d) => (d ? [CorpusDocument.parse(JSON.parse(new TextDecoder().decode(d)))] : []));
  return [...corpus, ...cargas.sort((a, b) => b.id.localeCompare(a.id))];
}

export async function getDocument(id: string): Promise<CorpusDocument | null> {
  return (await listDocuments()).find((d) => d.id === id) ?? null;
}

export async function readPdf(doc: CorpusDocument): Promise<Uint8Array> {
  if (doc.origen === "carga") {
    const datos = await leer(`uploads/${doc.id}.pdf`);
    if (!datos) throw new Error("PDF cargado no encontrado");
    return datos;
  }
  return new Uint8Array(await readFile(path.join(corpusDir(), doc.file)));
}

/** Guarda un PDF cargado y su ficha. Idempotente por huella: el mismo archivo devuelve el mismo documento. */
export async function saveUpload(doc: CorpusDocument, pdf: Uint8Array): Promise<void> {
  await crear(`uploads/${doc.id}.pdf`, pdf);
  await crear(`uploads/${doc.id}.json`, JSON.stringify(CorpusDocument.parse(doc), null, 2) + "\n");
}

/* Revisiones */

export async function readSnapshot(documentId: string, revision: string): Promise<Snapshot | null> {
  if (!/^[a-z0-9-]+$/.test(documentId) || !/^r[0-9a-f]{10}$/.test(revision)) return null;
  const datos = await leer(`revisions/${documentId}/${revision}.json`);
  if (!datos) return null;
  const snapshot = Snapshot.parse(JSON.parse(new TextDecoder().decode(datos)));
  // Pertenencia e integridad: un archivo movido o editado a mano no se sirve.
  if (snapshot.documentId !== documentId || snapshot.revision !== revision) return null;
  if (contentHashOf(snapshot) !== snapshot.contentHash) throw new Error(`Revisión alterada: ${documentId}/${revision}`);
  return snapshot;
}

/** Las revisiones son inmutables: crear falla en silencio (false) si otra solicitud ya la guardó. */
export async function writeSnapshot(snapshot: Snapshot): Promise<boolean> {
  return crear(`revisions/${snapshot.documentId}/${snapshot.revision}.json`, JSON.stringify(Snapshot.parse(snapshot), null, 2) + "\n");
}

/* Eventos */

export async function readEvents(): Promise<ReviewEvent[]> {
  const { base, trabajo } = capas();
  const lineas = [...((await base?.leerEventos()) ?? []), ...((await trabajo?.leerEventos()) ?? [])];
  return lineas.map((l) => ReviewEvent.parse(JSON.parse(l)));
}

export async function appendEvent(event: ReviewEvent): Promise<void> {
  const { trabajo } = capas();
  if (!trabajo) throw new ReadOnlyStoreError();
  await trabajo.agregarEvento(JSON.stringify(ReviewEvent.parse(event)));
}
