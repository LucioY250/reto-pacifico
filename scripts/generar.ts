// Prepara y versiona las revisiones de las tres muestras: `pnpm generar`.
import { generate } from "../src/lib/pipeline.ts";
import { listDocuments, readSnapshot } from "../src/lib/store.ts";

let failed = false;
for (const doc of await listDocuments()) {
  const g = await generate(doc.id);
  const s = await readSnapshot(doc.id, g.revision);
  const count = (status: string) => s?.claims.filter((c) => c.status === status).length ?? 0;
  console.log(`${doc.id} ${g.revision} estado=${g.status} reutilizada=${g.reused} verificados=${count("verified")} pendientes=${count("missing")} conflictos=${count("conflict")} ms=${JSON.stringify(g.timings)}`);
  for (const b of s?.blocking ?? []) console.log(`  BLOQUEO ${b}`);
  failed ||= g.status === "blocked";
}
process.exit(failed ? 1 : 0);
