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
  /** Escribe sobrescribiendo: solo para estado que cambia (la cola de un lote), nunca para revisiones. */
  guardar(clave: string, datos: string): Promise<void>;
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
  async guardar(clave: string, datos: string) {
    await mkdir(path.dirname(this.ruta(clave)), { recursive: true });
    await writeFile(this.ruta(clave), datos);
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
  async guardar(clave: string, datos: string) {
    await put(PREFIJO_BLOB + clave, datos, { access: "private", addRandomSuffix: false, allowOverwrite: true });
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
const TROZO = 1_500_000;
/** Lo subido por un visitante (PDF, ficha, guía, lote) se borra solo: caduca a las 24 h, o antes con POLIZA_TTL_CARGAS_MIN. */
const TTL_CARGAS = () => Number(process.env.POLIZA_TTL_CARGAS_MIN ?? 1440) * 60;
const ttlDe = (clave: string) => (/carga-|^lotes\/|^subidas\//.test(clave) ? TTL_CARGAS() : TTL_CACHE);

/** Runtime Cache de Vercel: guarda revisiones y eventos sin Blob. No es durable: una entrada puede expirar o desalojarse. */
class Cache implements Capa {
  private c = getCache({ namespace: "poliza-clara" });
  /** Justo después de guardar, otra función puede no ver aún la entrada: se reintenta dos veces antes de darla por ausente. */
  private async obtener<T>(clave: string): Promise<T | null> {
    let v = (await this.c.get(clave)) as T | null | undefined;
    for (let i = 0; i < 2 && (v === null || v === undefined); i++) {
      await new Promise((r) => setTimeout(r, 400));
      v = (await this.c.get(clave)) as T | null | undefined;
    }
    return v ?? null;
  }
  async leer(clave: string) {
    const v = await this.obtener<string | { partes: number }>(clave);
    if (v === null) return null;
    if (typeof v === "string") return new TextEncoder().encode(v);
    // Un binario va en trozos: cada entrada admite hasta 2 MB.
    const trozos = await Promise.all(Array.from({ length: v.partes }, (_, i) => this.obtener<string>(`${clave}#${i}`)));
    if (trozos.some((t) => t === null)) return null;
    return new Uint8Array(Buffer.from(trozos.join(""), "base64"));
  }
  async crear(clave: string, datos: Uint8Array | string) {
    if (await this.c.get(clave)) return false;
    const opciones = { ttl: ttlDe(clave), name: clave };
    if (typeof datos === "string") await this.c.set(clave, datos, opciones);
    else {
      const b64 = Buffer.from(datos).toString("base64");
      const partes = Math.ceil(b64.length / TROZO) || 1;
      for (let i = 0; i < partes; i++) await this.c.set(`${clave}#${i}`, b64.slice(i * TROZO, (i + 1) * TROZO), opciones);
      await this.c.set(clave, { partes }, opciones);
    }
    return true;
  }
  // Sin listado: nada en producción necesita recorrer claves. Cada adjunto y cada lote se leen por su clave.
  async listar() {
    return [];
  }
  async guardar(clave: string, datos: string) {
    await this.c.set(clave, datos, { ttl: ttlDe(clave), name: clave });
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

/** Tope diario de cargas para todo el despliegue (no por IP): cada carga gasta modelo y OCR. Solo aplica en Runtime Cache. */
export async function reservarCarga(maximo: number): Promise<boolean> {
  if (!enCache()) return true;
  const c = getCache({ namespace: "poliza-clara" });
  const clave = `cupo-cargas-${new Date().toISOString().slice(0, 10)}`;
  const usadas = ((await c.get(clave)) as number | null) ?? 0;
  if (usadas >= maximo) return false;
  await c.set(clave, usadas + 1, { ttl: 60 * 60 * 48, name: clave });
  return true;
}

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

export async function leer(clave: string) {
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

/** El catálogo público. Los PDF subidos nunca se listan. */
export async function listDocuments(): Promise<CorpusDocument[]> {
  const raw = await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), "corpus", "manifest.json"), "utf8");
  return Manifest.parse(JSON.parse(raw)).documents;
}

/**
 * Un documento del catálogo, o un PDF subido solo para la sesión que lo subió: desde otra sesión no existe.
 * `sesion` es obligatoria a propósito: cada llamada decide quién está leyendo.
 */
export async function getDocument(id: string, sesion: string | null): Promise<CorpusDocument | null> {
  if (/^carga-[0-9a-f]{12}$/.test(id)) {
    const d = await leer(`uploads/${id}.json`);
    const doc = d ? CorpusDocument.parse(JSON.parse(new TextDecoder().decode(d))) : null;
    return doc?.sesion && doc.sesion === sesion ? doc : null;
  }
  return (await listDocuments()).find((d) => d.id === id) ?? null;
}

/** Estado que cambia (la cola de un lote). Se lee y escribe como JSON. */
export async function leerEstado<T>(clave: string): Promise<T | null> {
  const d = await leer(clave);
  return d ? (JSON.parse(new TextDecoder().decode(d)) as T) : null;
}
export async function guardarEstado(clave: string, valor: unknown): Promise<void> {
  const { trabajo } = capas();
  if (!trabajo) throw new ReadOnlyStoreError();
  await trabajo.guardar(clave, JSON.stringify(valor));
}
/** Gasto en modelos del día para todo el despliegue. ponytail: leer-sumar-escribir sin bloqueo, es aproximado. */
const claveGasto = () => `lotes/gasto-${new Date().toISOString().slice(0, 10)}.json`;
export async function gastoDeHoy(): Promise<number> {
  return (await leerEstado<number>(claveGasto())) ?? 0;
}
export async function sumarGasto(usd: number): Promise<void> {
  if (usd > 0) await guardarEstado(claveGasto(), Math.round(((await gastoDeHoy()) + usd) * 10000) / 10000);
}
export async function guardarBinario(clave: string, datos: Uint8Array): Promise<void> {
  await crear(clave, datos);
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
