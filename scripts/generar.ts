// Regenera la guía de referencia escrita con reglas (la usa el verificador y las pruebas): `pnpm generar`.
// No es el resultado de «Generar guía», que siempre pasa por el modelo.
import { extractPages } from "../src/lib/pdf.ts";
import { buildSnapshot } from "../src/lib/pipeline.ts";
import { listDocuments, readPdf, readSnapshot, writeSnapshot } from "../src/lib/store.ts";

let bloqueada = false;
for (const doc of (await listDocuments()).filter((d) => d.origen === "corpus")) {
  const s = buildSnapshot(doc, await extractPages(await readPdf(doc)));
  const previa = await readSnapshot(doc.id, s.revision);
  if (!previa) await writeSnapshot(s);
  const n = (st: string) => s.claims.filter((c) => c.status === st).length;
  console.log(`${doc.id} ${s.revision} ${previa ? "ya existía" : "nueva"} verificados=${n("verified")} pendientes=${n("missing")} conflictos=${n("conflict")}`);
  for (const b of s.blocking) console.log(`  BLOQUEO ${b}`);
  bloqueada ||= s.blocking.length > 0;
}
process.exit(bloqueada ? 1 : 0);
