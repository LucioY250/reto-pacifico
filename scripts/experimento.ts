// Experimento de arquitectura: genera las tres pólizas de punta a punta con la configuración del entorno y mide
// cobertura de datos críticos, legibilidad, reparaciones, costo y tiempo. Escribe evidence/experimento-<nombre>.json.
//   POLIZA_MODELO_IA=gpt-6-luna POLIZA_REPARAR=si node --env-file=.env.local scripts/experimento.ts luna-reparar
// Sin OCR (LLAMA_CLOUD_API_KEY vacía) para comparar coberturas con la misma lectura que la referencia.
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.POLIZA_DATA_DIR = await mkdtemp(path.join(tmpdir(), "experimento-"));
process.env.LLAMA_CLOUD_API_KEY = "";
const { buildSnapshot, generate } = await import("../src/lib/pipeline.ts");
const { extractPages } = await import("../src/lib/pdf.ts");
const { listDocuments, readPdf, readSnapshot } = await import("../src/lib/store.ts");
const { MODELO } = await import("../src/lib/modelo.ts");
const { JUEZ_MODELO } = await import("../src/lib/juez.ts");

const nombre = process.argv[2] ?? "sin-nombre";
const silabas = (w: string) => Math.max(1, (w.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[aeiouy]+/g) ?? []).length);
const filas = [];
for (const doc of (await listDocuments()).filter((d) => d.origen === "corpus")) {
  const t0 = Date.now();
  const g = await generate(doc.id, null);
  const s = (await readSnapshot(doc.id, g.revision))!;
  const pages = await extractPages(await readPdf(doc));
  const criticos = buildSnapshot(doc, pages).claims.filter((c) => c.critical && c.status === "verified");
  const ia = s.claims.filter((c) => c.origen === "ia" && c.status === "verified");
  const cubiertos = criticos.filter((r) => ia.some((c) => c.evidence.some((e) => e.blockIds.some((b) => r.evidence.some((x) => x.blockIds.includes(b))))));
  const frases = [...Object.values(s.resumen ?? {}).filter((c) => c !== null), ...ia].map((c) => c!.text);
  const palabras = frases.flatMap((f) => f.split(/\s+/).filter(Boolean));
  const fh = 206.84 - 0.6 * ((100 * palabras.reduce((a, w) => a + silabas(w), 0)) / palabras.length) - 1.02 * (palabras.length / frases.length);
  const fila = {
    documento: doc.id,
    criticos: `${cubiertos.length}/${criticos.length}`,
    omitidos: criticos.filter((c) => !cubiertos.includes(c)).map((c) => c.label),
    verificadas: s.claims.filter((c) => c.status === "verified").length,
    pendientes: s.claims.filter((c) => c.status !== "verified").length,
    conNotaLiteral: s.claims.filter((c) => c.condicion).length,
    reparadas: (s.extraccion?.descartados ?? []).filter((d) => d.motivo.startsWith("Reescrita tras")).length,
    palabrasPorFrase: Math.round((palabras.length / frases.length) * 10) / 10,
    fernandezHuerta: Math.round(fh),
    costoUsd: s.extraccion?.costoUsd,
    segundos: Math.round((Date.now() - t0) / 100) / 10,
  };
  filas.push(fila);
  console.log(`${nombre} · ${doc.id} · críticos ${fila.criticos} · verificadas ${fila.verificadas} · pendientes ${fila.pendientes} · nota literal ${fila.conNotaLiteral} · reparadas ${fila.reparadas} · ${fila.palabrasPorFrase} pal/frase · F-H ${fila.fernandezHuerta} · USD ${fila.costoUsd} · ${fila.segundos} s`);
}
await mkdir("evidence", { recursive: true });
await writeFile(`evidence/experimento-${nombre}.json`, JSON.stringify({ fecha: new Date().toISOString(), redactor: MODELO, juez: JUEZ_MODELO, reparar: process.env.POLIZA_REPARAR === "si", filas }, null, 2) + "\n");
