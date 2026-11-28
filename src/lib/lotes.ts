// Carga múltiple: un lote de hasta 3 PDF de una sesión. Cada PDF es un trabajo independiente en una cola persistida
// en el almacén; corren como máximo 2 a la vez por lote y un fallo no detiene a los demás.
import { createHash, randomBytes } from "node:crypto";
import { extractPages } from "./pdf.ts";
import { generate, GenerationError } from "./pipeline.ts";
import { getDocument, guardarBinario, guardarEstado, leer, leerEstado, readSnapshot, reservarCarga, saveUpload, sumarGasto, gastoDeHoy } from "./store.ts";
import { revisionStatus } from "./schema.ts";

/** Límites propuestos para la demo, no capacidad medida. */
export const LIMITES = { archivos: 3, bytes: 10 * 1024 * 1024, parte: 4 * 1024 * 1024, paginas: 40, activosPorLote: 2, cargasPorDia: 100, gastoPorDiaUsd: 3 };
/** Más que la duración máxima de una función: un trabajo «procesando» más viejo que esto murió con su función. */
const VENCE_MS = 6 * 60 * 1000;

export type Estado = "subiendo" | "en_cola" | "procesando" | "lista" | "revision";
export type Trabajo = { i: number; nombre: string; bytes: number; estado: Estado; motivo: string | null; documentId: string | null; revision: string | null; actualizado: number };
type Lote = { id: string; sesion: string; creado: number; n: number };

const claveLote = (id: string) => `lotes/${id}/lote.json`;
const claveTrabajo = (id: string, i: number) => `lotes/${id}/trabajo-${i}.json`;
const claveParte = (id: string, i: number, j: number) => `subidas/${id}/${i}/${j}`;
const claveSesion = (sesion: string) => `lotes/sesion-${sesion}.json`;

export class LoteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const finalizado = (t: Trabajo) => t.estado === "lista" || t.estado === "revision";

async function trabajos(id: string, n: number): Promise<Trabajo[]> {
  return (await Promise.all(Array.from({ length: n }, (_, i) => leerEstado<Trabajo>(claveTrabajo(id, i))))).filter((t): t is Trabajo => Boolean(t));
}
const actualizar = (id: string, t: Trabajo, cambio: Partial<Trabajo>) => guardarEstado(claveTrabajo(id, t.i), { ...t, ...cambio, actualizado: Date.now() });

/** Lote de la sesión, o null si no existe o es de otra sesión. */
async function loteDe(id: string, sesion: string | null): Promise<Lote | null> {
  if (!/^l[0-9a-f]{16}$/.test(id) || !sesion) return null;
  const l = await leerEstado<Lote>(claveLote(id));
  return l && l.sesion === sesion ? l : null;
}

/** Crea el lote. Un archivo que ya excede el tamaño queda en «Requiere revisión» y los demás siguen. */
export async function crearLote(sesion: string, archivos: { nombre: string; bytes: number }[]): Promise<{ id: string; trabajos: Trabajo[] }> {
  if (archivos.length === 0 || archivos.length > LIMITES.archivos) throw new LoteError(400, `Sube entre 1 y ${LIMITES.archivos} PDF por lote.`);
  const previo = await leerEstado<{ id: string; n: number }>(claveSesion(sesion));
  if (previo && (await trabajos(previo.id, previo.n)).some((t) => !finalizado(t) && Date.now() - t.actualizado < VENCE_MS)) {
    throw new LoteError(409, "Ya tienes un lote en proceso. Espera a que termine para subir otro.");
  }
  for (let k = 0; k < archivos.length; k++) if (!(await reservarCarga(LIMITES.cargasPorDia))) throw new LoteError(429, "La demo llegó a su límite de PDF por hoy. Elige una póliza del catálogo.");
  const id = "l" + randomBytes(8).toString("hex");
  await guardarEstado(claveLote(id), { id, sesion, creado: Date.now(), n: archivos.length } satisfies Lote);
  const lista = archivos.map((a, i): Trabajo => {
    const grande = a.bytes > LIMITES.bytes;
    return { i, nombre: a.nombre.slice(0, 80), bytes: a.bytes, estado: grande ? "revision" : "subiendo", motivo: grande ? "Pesa más de 10 MB." : null, documentId: null, revision: null, actualizado: Date.now() };
  });
  await Promise.all(lista.map((t) => guardarEstado(claveTrabajo(id, t.i), t)));
  await guardarEstado(claveSesion(sesion), { id, n: archivos.length });
  return { id, trabajos: lista };
}

const titulo = (nombre: string) =>
  nombre
    .replace(/\.pdf$/i, "")
    .replace(/[^\p{L}\p{N} _-]+/gu, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .replace(/^\p{Ll}/u, (l) => l.toUpperCase()) || "PDF subido";

/**
 * Recibe una parte de un archivo (Vercel limita el cuerpo de una función a 4,5 MB). Con la última, une las partes,
 * valida el PDF y lo deja «En cola». Devuelve true si el trabajo quedó listo para procesarse.
 */
export async function recibirParte(id: string, sesion: string | null, i: number, j: number, partes: number, datos: Uint8Array): Promise<boolean> {
  const lote = await loteDe(id, sesion);
  if (!lote) throw new LoteError(404, "Ese lote no existe.");
  const t = await leerEstado<Trabajo>(claveTrabajo(id, i));
  if (!t || t.estado !== "subiendo") throw new LoteError(409, "Ese archivo ya no espera partes.");
  if (!Number.isInteger(j) || !Number.isInteger(partes) || partes < 1 || j < 0 || j >= partes || partes > Math.ceil(LIMITES.bytes / (3 * 1024 * 1024)) + 1) throw new LoteError(400, "Parte inválida.");
  if (datos.length === 0 || datos.length > LIMITES.parte) throw new LoteError(413, "Cada parte debe pesar menos de 4 MB.");
  await guardarBinario(claveParte(id, i, j), datos);
  if (j < partes - 1) return false;

  const rechazar = async (motivo: string) => {
    await actualizar(id, t, { estado: "revision", motivo });
    return false;
  };
  const trozos = await Promise.all(Array.from({ length: partes }, (_, k) => leer(claveParte(id, i, k))));
  if (trozos.some((x) => !x)) return rechazar("No llegaron todas las partes del archivo. Vuelve a subirlo.");
  const bytes = new Uint8Array(trozos.reduce((n, x) => n + x!.length, 0));
  trozos.reduce((o, x) => (bytes.set(x!, o), o + x!.length), 0);
  if (bytes.length > LIMITES.bytes) return rechazar("Pesa más de 10 MB.");
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return rechazar("El archivo no es un PDF.");
  let paginas: number;
  try {
    paginas = (await extractPages(bytes)).length;
  } catch {
    return rechazar("No se pudo abrir el PDF. Puede estar dañado o protegido con contraseña.");
  }
  if (paginas > LIMITES.paginas) return rechazar(`Tiene ${paginas} páginas; el máximo es ${LIMITES.paginas}.`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  // El mismo PDF subido por dos sesiones son dos documentos: ninguna ve el de la otra.
  const documentId = `carga-${createHash("sha256").update(`${sha256}|${sesion}`).digest("hex").slice(0, 12)}`;
  await saveUpload(
    { id: documentId, title: titulo(t.nombre), kind: "PDF subido", insurer: "la aseguradora del documento", file: `${documentId}.pdf`, sha256, pageCount: paginas, sourceUrl: null, sourceNote: `Subido para la demo el ${new Date().toISOString().slice(0, 10)}. Privado de la sesión que lo subió; se borra a las 24 horas.`, origen: "carga", sesion: sesion! },
    bytes,
  );
  await actualizar(id, t, { estado: "en_cola", documentId });
  return true;
}

/** Procesa un trabajo: genera su guía. Lo que falle queda en «Requiere revisión» con su motivo; no afecta a los demás. */
async function procesar(id: string, sesion: string, t: Trabajo): Promise<void> {
  if ((await gastoDeHoy()) >= LIMITES.gastoPorDiaUsd) {
    await actualizar(id, t, { estado: "revision", motivo: "La demo llegó a su límite de gasto de hoy. Vuelve a intentarlo mañana." });
    return;
  }
  try {
    const g = await generate(t.documentId!, sesion);
    const snapshot = await readSnapshot(t.documentId!, g.revision);
    if (!g.reused) await sumarGasto(snapshot?.extraccion?.costoUsd ?? 0);
    const sinLeer = (snapshot?.lectura ?? []).filter((l) => !l.ok).map((l) => l.page);
    const bloqueada = snapshot && revisionStatus(snapshot, []) !== "demo";
    const motivo = sinLeer.length ? `No se pudo leer: página${sinLeer.length > 1 ? "s" : ""} ${sinLeer.join(", ")}. Revisa la guía con cuidado.` : bloqueada ? "La guía quedó bloqueada por el verificador." : null;
    await actualizar(id, t, { estado: motivo ? "revision" : "lista", motivo, revision: g.revision });
  } catch (e) {
    const motivo = e instanceof GenerationError ? e.message : "No se pudo generar la guía.";
    if (!(e instanceof GenerationError)) console.error("lote", e instanceof Error ? `${e.name}: ${e.message.slice(0, 300)}` : "error");
    await actualizar(id, t, { estado: "revision", motivo });
  }
}

/**
 * Avanza la cola del lote: hasta 2 trabajos a la vez; al terminar uno, toma el siguiente.
 * Un «procesando» vencido (su función murió) pasa a «Requiere revisión».
 * ponytail: la toma de un trabajo no es atómica; dos avances simultáneos pueden procesar el mismo PDF dos veces.
 * La revisión es inmutable y la segunda generación se reutiliza o falla sin pisarla. Con volumen real: cola con bloqueo.
 */
export async function avanzar(id: string, sesion: string): Promise<void> {
  const lote = await loteDe(id, sesion);
  if (!lote) return;
  const ts = await trabajos(id, lote.n);
  for (const t of ts) {
    if (Date.now() - t.actualizado <= VENCE_MS) continue;
    if (t.estado === "procesando") await actualizar(id, t, { estado: "revision", motivo: "No terminó a tiempo. Vuelve a subirlo." });
    if (t.estado === "subiendo") await actualizar(id, t, { estado: "revision", motivo: "El archivo no terminó de subirse." });
  }
  const activos = ts.filter((t) => t.estado === "procesando" && Date.now() - t.actualizado <= VENCE_MS).length;
  const siguientes = ts.filter((t) => t.estado === "en_cola").slice(0, Math.max(0, LIMITES.activosPorLote - activos));
  await Promise.all(
    siguientes.map(async (t) => {
      const tomado = { ...t, estado: "procesando" as const, actualizado: Date.now() };
      await guardarEstado(claveTrabajo(id, t.i), tomado);
      await procesar(id, sesion, tomado);
      await avanzar(id, sesion);
    }),
  );
}

/** Estado del lote para su sesión. Si la cola quedó quieta (nadie avanza), indica que hay que avanzarla. */
export async function estadoLote(id: string, sesion: string | null): Promise<{ trabajos: Trabajo[]; quieta: boolean } | null> {
  const lote = await loteDe(id, sesion);
  if (!lote) return null;
  const ts = await trabajos(id, lote.n);
  const procesando = ts.some((t) => t.estado === "procesando" && Date.now() - t.actualizado <= VENCE_MS);
  const quieta = (!procesando && ts.some((t) => t.estado === "en_cola" && Date.now() - t.actualizado > 15_000)) || ts.some((t) => (t.estado === "procesando" || t.estado === "subiendo") && Date.now() - t.actualizado > VENCE_MS);
  return { trabajos: ts, quieta };
}

/** Enlace a la guía de un trabajo, solo si su documento es de esta sesión. */
export async function enlaceDe(t: Trabajo, sesion: string | null): Promise<string | null> {
  if (!t.documentId || !t.revision) return null;
  return (await getDocument(t.documentId, sesion)) ? `/guia/${t.documentId}/${t.revision}` : null;
}
