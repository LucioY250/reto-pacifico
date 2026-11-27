import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Manifest, ReviewEvent, Snapshot, type CorpusDocument } from "./schema.ts";

// ponytail: almacén en archivos JSON versionados; pasar a PostgreSQL (modelo del ADR) cuando haya base disponible.
const dataDir = () => process.env.POLIZA_DATA_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data");
const corpusDir = () => process.env.POLIZA_CORPUS_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "polizas");
const eventsFile = () => path.join(dataDir(), "events.jsonl");
const snapshotFile = (documentId: string, revision: string) => path.join(dataDir(), "revisions", documentId, `${revision}.json`);

/** En Vercel el disco es de solo lectura: las revisiones y eventos se preparan y versionan antes del despliegue. */
export const isReadOnly = () => Boolean(process.env.VERCEL) || process.env.POLIZA_READONLY === "1";

export class ReadOnlyStoreError extends Error {
  constructor() {
    super("Este despliegue es de solo lectura.");
  }
}

const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === "ENOENT";

export async function listDocuments(): Promise<CorpusDocument[]> {
  const raw = await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), "corpus", "manifest.json"), "utf8");
  return Manifest.parse(JSON.parse(raw)).documents;
}

export async function getDocument(id: string): Promise<CorpusDocument | null> {
  return (await listDocuments()).find((d) => d.id === id) ?? null;
}

export async function readPdf(doc: CorpusDocument): Promise<Uint8Array> {
  return new Uint8Array(await readFile(path.join(corpusDir(), doc.file)));
}

export async function readSnapshot(documentId: string, revision: string): Promise<Snapshot | null> {
  if (!/^[a-z0-9-]+$/.test(documentId) || !/^r[0-9a-f]{10}$/.test(revision)) return null;
  try {
    const snapshot = Snapshot.parse(JSON.parse(await readFile(snapshotFile(documentId, revision), "utf8")));
    // Pertenencia exacta: un archivo movido o editado a mano no se sirve como otra revisión.
    return snapshot.documentId === documentId && snapshot.revision === revision ? snapshot : null;
  } catch (e) {
    if (missing(e)) return null;
    throw e;
  }
}

/** Las revisiones son inmutables: `wx` falla si el archivo ya existe. */
export async function writeSnapshot(snapshot: Snapshot): Promise<void> {
  if (isReadOnly()) throw new ReadOnlyStoreError();
  const file = snapshotFile(snapshot.documentId, snapshot.revision);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(Snapshot.parse(snapshot), null, 2) + "\n", { flag: "wx" });
}

export async function readEvents(): Promise<ReviewEvent[]> {
  try {
    const raw = await readFile(eventsFile(), "utf8");
    return raw.split("\n").filter(Boolean).map((line) => ReviewEvent.parse(JSON.parse(line)));
  } catch (e) {
    if (missing(e)) return [];
    throw e;
  }
}

export async function appendEvent(event: ReviewEvent): Promise<void> {
  if (isReadOnly()) throw new ReadOnlyStoreError();
  await mkdir(dataDir(), { recursive: true });
  await appendFile(eventsFile(), JSON.stringify(ReviewEvent.parse(event)) + "\n");
}
