import { revisionStatus, type CorpusDocument, type ReviewEvent, type RevisionStatus, type Snapshot } from "./schema.ts";
import { getDocument, readEvents, readSnapshot } from "./store.ts";

export type Revision = { doc: CorpusDocument; snapshot: Snapshot; status: RevisionStatus; events: ReviewEvent[] };

/** Carga una revisión exacta. Devuelve null si el documento o la revisión no existen o no se corresponden. */
export async function loadRevision(documentId: string, revision: string, sesion: string | null): Promise<Revision | null> {
  const doc = await getDocument(documentId, sesion);
  if (!doc) return null;
  const snapshot = await readSnapshot(documentId, revision);
  if (!snapshot || snapshot.pdfSha256 !== doc.sha256) return null;
  const events = (await readEvents()).filter((e) => e.documentId === documentId && e.revision === revision);
  return { doc, snapshot, status: revisionStatus(snapshot, events), events };
}

/** Última revisión generada de un documento que sigue siendo compartible. La ruta estable solo navega hacia ella. */
export async function currentRevision(documentId: string, sesion: string | null): Promise<string | null> {
  const generated = (await readEvents()).filter((e) => e.type === "generated" && e.documentId === documentId).reverse();
  for (const e of generated) {
    const r = await loadRevision(documentId, e.revision, sesion);
    // Solo guías generadas con IA: la referencia escrita con reglas no se ofrece como resultado.
    if (r?.status === "demo" && r.snapshot.versions.model) return e.revision;
  }
  return null;
}

/** Solo las muestras públicas del catálogo tienen enlace al original: un PDF adjuntado nunca se sirve. */
export const pdfHref = (doc: CorpusDocument, page?: number): string | null => (doc.origen === "carga" ? null : `/polizas/${doc.file}${page ? `#page=${page}` : ""}`);
export const guideHref = (documentId: string, revision: string) => `/guia/${documentId}/${revision}`;
