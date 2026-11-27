import { createHash } from "node:crypto";
import { extractPages, PARSER_VERSION, type Page } from "./pdf.ts";
import { evaluateSpec, RULES_VERSION } from "./rules.ts";
import { revisionStatus, SCHEMA_VERSION, Snapshot, type CorpusDocument, type RevisionStatus } from "./schema.ts";
import { SPECS } from "./specs/index.ts";
import { appendEvent, contentHashOf, getDocument, isReadOnly, readEvents, readPdf, readSnapshot, writeSnapshot } from "./store.ts";

/** Versión de la plantilla de la guía. Un cambio de plantilla crea otra revisión. */
export const TEMPLATE_VERSION = "1";

const hex = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");

export class GenerationError extends Error {
  code: "unknown_document" | "unreadable" | "not_persisted";
  constructor(code: GenerationError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

/** Idempotencia: huella del PDF + versiones de esquema, lector, reglas y plantilla. Sin modelo ni prompt. */
export function analysisKey(pdfSha256: string): string {
  return `${pdfSha256}|esquema=${SCHEMA_VERSION}|lector=${PARSER_VERSION}|reglas=${RULES_VERSION}|plantilla=${TEMPLATE_VERSION}|modelo=ninguno`;
}

export const revisionOf = (key: string) => "r" + hex(key).slice(0, 10);

/** Función pura: mismas páginas y versiones producen el mismo snapshot. */
export function buildSnapshot(doc: CorpusDocument, pages: Page[]): Snapshot {
  const specs = SPECS[doc.id];
  if (!specs) throw new GenerationError("unknown_document", `No hay reglas para ${doc.id}.`);
  const key = analysisKey(doc.sha256);
  const revision = revisionOf(key);
  const results = specs.map((s) => evaluateSpec(s, pages, revision));
  const blocking = results.flatMap((r) => r.blocking);
  if (pages.length !== doc.pageCount) blocking.push(`El PDF tiene ${pages.length} páginas y el corpus declara ${doc.pageCount}.`);
  const body = {
    schemaVersion: SCHEMA_VERSION,
    documentId: doc.id,
    revision,
    pdfSha256: doc.sha256,
    pageCount: doc.pageCount,
    versions: { schema: SCHEMA_VERSION, parser: PARSER_VERSION, rules: RULES_VERSION, template: TEMPLATE_VERSION, model: null },
    analysisKey: key,
    claims: results.map((r) => r.claim),
    blocking,
  } as const;
  return Snapshot.parse({ ...body, contentHash: contentHashOf(body) });
}

export type Generation = {
  documentId: string;
  revision: string;
  status: RevisionStatus;
  reused: boolean;
  timings: { hashMs: number; extractMs: number; rulesMs: number; totalMs: number };
  pages: number;
};

const ms = (from: number) => Math.round((performance.now() - from) * 10) / 10;

/** Lee el PDF versionado, verifica su huella, extrae, aplica reglas y persiste una revisión inmutable. */
export async function generate(documentId: string): Promise<Generation> {
  const t0 = performance.now();
  const doc = await getDocument(documentId);
  if (!doc) throw new GenerationError("unknown_document", "Esa muestra no está en el catálogo.");

  let data: Uint8Array;
  try {
    data = await readPdf(doc);
  } catch {
    throw new GenerationError("unreadable", "No se pudo leer esta muestra.");
  }
  if (hex(data) !== doc.sha256) throw new GenerationError("unreadable", "El archivo no coincide con la versión registrada de esta muestra.");
  const hashMs = ms(t0);

  const t1 = performance.now();
  let pages: Page[];
  try {
    pages = await extractPages(data);
  } catch {
    throw new GenerationError("unreadable", "No se pudo leer esta muestra.");
  }
  const extractMs = ms(t1);

  const t2 = performance.now();
  const snapshot = buildSnapshot(doc, pages);
  const rulesMs = ms(t2);

  let existing = await readSnapshot(doc.id, snapshot.revision);
  let created = false;
  if (!existing) {
    if (isReadOnly()) throw new GenerationError("not_persisted", "Esta revisión no está preparada en el despliegue y aquí no se puede guardar.");
    created = await writeSnapshot(snapshot);
    // Si otra solicitud la guardó primero, se compara contra la suya.
    if (!created) existing = await readSnapshot(doc.id, snapshot.revision);
  }
  if (existing && existing.contentHash !== snapshot.contentHash) {
    throw new GenerationError("not_persisted", "La revisión guardada no coincide con el resultado de este análisis.");
  }
  if (!isReadOnly()) await appendEvent({ type: "generated", at: new Date().toISOString(), documentId: doc.id, revision: snapshot.revision, actor: "sistema" });

  const status = revisionStatus(snapshot, await readEvents());
  return { documentId: doc.id, revision: snapshot.revision, status, reused: !created, timings: { hashMs, extractMs, rulesMs, totalMs: ms(t0) }, pages: pages.length };
}
