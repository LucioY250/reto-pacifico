// Compara modelos sobre las tres muestras con las mismas reglas: `pnpm comparar-modelos gpt-6-luna gpt-5.4-mini-2026-03-17`.
// Cobertura = datos críticos verificados de la guía de referencia que la guía con IA respalda con el mismo fragmento del PDF.
import { mkdir, writeFile } from "node:fs/promises";
import { cotejar, leerConModelo, verificarPropuesta } from "../src/lib/modelo.ts";
import { extractPages } from "../src/lib/pdf.ts";
import { buildSnapshot } from "../src/lib/pipeline.ts";
import { listDocuments, readPdf } from "../src/lib/store.ts";

const modelos = process.argv.slice(2);
const filas: Record<string, unknown>[] = [];
for (const modelo of modelos) {
  for (const doc of (await listDocuments()).filter((d) => d.origen === "corpus")) {
    const pages = await extractPages(await readPdf(doc));
    const ref = buildSnapshot(doc, pages).claims;
    const l = await leerConModelo(doc.sha256, pages, modelo);
    const v = cotejar(verificarPropuesta(l.propuesta, pages, "r0000000000"), ref, "r0000000000");
    const criticos = ref.filter((c) => c.critical && c.status === "verified");
    const bloques = (ids: string[]) => new Set(ids);
    const cubiertos = criticos.filter((r) => v.claims.some((c) => c.origen === "ia" && c.status === "verified" && c.evidence.some((e) => e.blockIds.some((b) => bloques(r.evidence.flatMap((x) => x.blockIds)).has(b)))));
    const fila = {
      modelo: l.modelo,
      documento: doc.id,
      segundos: l.segundos,
      tokensEntrada: l.tokensEntrada,
      tokensSalida: l.tokensSalida,
      costoUsd: l.costoUsd,
      propuestos: l.propuesta.hechos.length,
      aceptados: v.claims.filter((c) => c.origen === "ia").length,
      descartados: v.descartados.length,
      alertasDelVerificador: v.claims.filter((c) => c.origen === "verificador").length,
      resumenVerificado: Object.values(v.resumen).filter(Boolean).length,
      criticosCubiertos: `${cubiertos.length}/${criticos.length}`,
      criticosOmitidos: criticos.filter((c) => !cubiertos.includes(c)).map((c) => c.label),
      motivosDescarte: v.descartados.map((d) => `${d.etiqueta}: ${d.motivo}`),
    };
    filas.push(fila);
    console.log(`${fila.modelo} · ${doc.id} · ${fila.segundos} s · USD ${fila.costoUsd} · aceptados ${fila.aceptados}/${fila.propuestos} · resumen ${fila.resumenVerificado}/3 · críticos ${fila.criticosCubiertos} · alertas del verificador ${fila.alertasDelVerificador}`);
  }
}
await mkdir("evidence", { recursive: true });
await writeFile("evidence/comparacion-modelos.json", JSON.stringify({ fecha: new Date().toISOString(), filas }, null, 2) + "\n");
