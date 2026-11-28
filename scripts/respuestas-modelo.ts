// Respuestas del modelo para las pruebas E2E, sin gastar en cada corrida.
//   node scripts/respuestas-modelo.ts provisional   deriva respuestas de prueba de la guía de referencia (no es IA)
//   node scripts/respuestas-modelo.ts grabar        llama al modelo real con OPENAI_API_KEY y graba sus respuestas
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { leerDocumento } from "../src/lib/lectura.ts";
import { extractPages } from "../src/lib/pdf.ts";
import { fichaDe } from "../src/lib/fichas.ts";
import { leerConModelo, MODELO, verificarPropuesta, type Propuesta } from "../src/lib/modelo.ts";
import { buildSnapshot } from "../src/lib/pipeline.ts";
import { listDocuments, readPdf } from "../src/lib/store.ts";

const modo = process.argv[2];
if (modo !== "provisional" && modo !== "grabar") throw new Error("Uso: respuestas-modelo.ts provisional|grabar");

for (const doc of (await listDocuments()).filter((d) => d.origen === "corpus")) {
  const pages = await extractPages(await readPdf(doc));
  let propuesta: Propuesta & { _origen?: string };
  if (modo === "grabar") {
    const l = await leerConModelo(doc.sha256, pages, undefined, fichaDe(doc.id, doc.sha256, await listDocuments()));
    const v = verificarPropuesta(l.propuesta, pages, "r0000000000");
    console.log(`${doc.id}: ${l.modelo} · ${l.tokensEntrada} tokens de entrada, ${l.tokensSalida} de salida · USD ${l.costoUsd} · ${l.segundos} s · ${v.claims.length} aceptados, ${v.descartados.length} descartados`);
    propuesta = { _origen: `Respuesta real de ${l.modelo} grabada el ${new Date().toISOString().slice(0, 10)}`, ...l.propuesta };
  } else {
    // Prueba de la canalización, no del modelo: se omite una alerta para ejercitar al verificador y se añaden dos propuestas inválidas.
    const ref = buildSnapshot(doc, pages).claims;
    const omitida = ref.find((c) => c.status !== "verified");
    const hechos = ref
      .filter((c) => c !== omitida)
      .map((c) => ({
        seccion: c.section,
        etiqueta: c.label,
        texto: c.text,
        dato: c.dato ?? null,
        critico: c.critical,
        estado: c.status === "verified" ? ("verificado" as const) : c.status === "missing" ? ("falta" as const) : ("conflicto" as const),
        motivo: c.reason,
        plazo: c.plazo ?? null,
        desde: c.desde ?? null,
        fuentes: c.evidence.map((e) => ({ bloques: e.blockIds, cita: e.quote })),
      }));
    const primera = (s: string) => hechos.find((h) => h.seccion === s && h.estado === "verificado")!;
    const frase = (s: string) => ({ texto: primera(s).texto, fuentes: primera(s).fuentes });
    const unaFuente = primera("cubre").fuentes[0]!;
    hechos.push({ ...primera("cubre"), etiqueta: "Cifra inventada", texto: "Cubre hasta S/ 999,999 en cualquier caso.", dato: null });
    hechos.push({ ...primera("no-cubre"), etiqueta: "Cita inexistente", fuentes: [{ bloques: unaFuente.bloques, cita: "Texto que no está en el documento." }] });
    propuesta = { _origen: "Provisional para pruebas: derivada de la guía de referencia, no generada por un modelo.", resumen: { cubre: frase("cubre"), noCubre: frase("no-cubre") }, hechos };
  }
  await writeFile(`tests/fixtures/modelo/${doc.sha256}.json`, JSON.stringify(propuesta, null, 2) + "\n");
}
// PDF sintéticos de prueba: se leen por la misma ruta por página que en producción (sin OCR configurado, la página escaneada queda vacía).
if (modo === "grabar") {
  for (const nombre of (await readdir("tests/fixtures/pdf")).filter((n) => n.endsWith(".pdf"))) {
    const datos = new Uint8Array(await readFile(`tests/fixtures/pdf/${nombre}`));
    const sha = createHash("sha256").update(datos).digest("hex");
    const { pages } = await leerDocumento(datos, await extractPages(datos), nombre);
    if (pages.every((p) => p.blocks.length === 0)) {
      console.log(`${nombre}: sin páginas legibles; no se llama al modelo.`);
      continue;
    }
    const l = await leerConModelo(sha, pages, undefined, fichaDe("", sha, await listDocuments()));
    console.log(`${nombre}: ${l.modelo} · ${l.tokensEntrada}/${l.tokensSalida} tokens · USD ${l.costoUsd} · ${l.segundos} s`);
    await writeFile(`tests/fixtures/modelo/${sha}.json`, JSON.stringify({ _origen: `Respuesta real de ${l.modelo} grabada el ${new Date().toISOString().slice(0, 10)}`, ...l.propuesta }, null, 2) + "\n");
  }
}
console.log(modo === "grabar" ? `Grabadas con ${MODELO}.` : "Respuestas provisionales escritas.");
