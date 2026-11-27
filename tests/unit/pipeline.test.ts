// Fidelidad de las tres muestras: deriva, matriz esperado–observado y citas contrastadas con el PDF crudo.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { test } from "node:test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { extractPages } from "../../src/lib/pdf.ts";
import { analysisKey, buildSnapshot, revisionOf } from "../../src/lib/pipeline.ts";
import { listDocuments, readPdf, readSnapshot } from "../../src/lib/store.ts";

type Expected = Record<string, [string, number[], string[]]>;
const expected = JSON.parse(await readFile("corpus/expected.json", "utf8")) as Record<string, Expected>;
const docs = await listDocuments();
const rows: string[] = [];

const words = (s: string) => s.toLowerCase().normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? [];

for (const doc of docs) {
  const data = await readPdf(doc);
  const snapshot = buildSnapshot(doc, await extractPages(data));

  test(`${doc.id}: el PDF versionado coincide con el manifiesto`, () => {
    assert.equal(createHash("sha256").update(data).digest("hex"), doc.sha256);
    assert.equal(snapshot.revision, revisionOf(analysisKey(doc.sha256)));
  });

  test(`${doc.id}: la revisión versionada es la que produce el código actual`, async () => {
    const stored = await readSnapshot(doc.id, snapshot.revision);
    assert.ok(stored, "Falta la revisión versionada: ejecuta `pnpm generar` y versiona data/.");
    assert.equal(stored.contentHash, snapshot.contentHash);
    assert.deepEqual(snapshot.blocking, []);
  });

  test(`${doc.id}: matriz esperado–observado sin errores ni omisiones`, () => {
    const exp = expected[doc.id];
    assert.ok(exp);
    assert.deepEqual(snapshot.claims.map((c) => c.id).sort(), Object.keys(exp).sort(), "El inventario emitido difiere del esperado");
    for (const claim of snapshot.claims) {
      const [status, pages, contains] = exp[claim.id] as Expected[string];
      const observedPages = claim.evidence.map((e) => e.page);
      const lost = contains.filter((c) => !claim.text.toLowerCase().includes(c.toLowerCase()));
      const ok = claim.status === status && JSON.stringify(observedPages) === JSON.stringify(pages) && lost.length === 0;
      rows.push(`| ${doc.id} | ${claim.id} | ${claim.critical ? "sí" : "no"} | ${status} · p. ${pages.join(", ")} · ${contains.join(" / ")} | ${claim.status} · p. ${observedPages.join(", ")} · ${claim.text} | ${ok ? "correcto" : "ERROR"} |`);
      assert.equal(claim.status, status, `${claim.id}: estado`);
      assert.deepEqual(observedPages, pages, `${claim.id}: páginas`);
      assert.deepEqual(lost, [], `${claim.id}: la guía perdió datos esperados`);
    }
  });

  test(`${doc.id}: cada cita existe en la página física citada del PDF`, async () => {
    const task = getDocument({ data: data.slice(), verbosity: 0 });
    const pdf = await task.promise;
    for (const claim of snapshot.claims) {
      for (const e of claim.evidence) {
        const content = await (await pdf.getPage(e.page)).getTextContent();
        const raw = words(content.items.map((i) => ("str" in i ? i.str : "")).join(" "));
        const page = new Set(raw);
        const quote = words(e.quote);
        assert.deepEqual(quote.filter((w) => !page.has(w)), [], `${claim.id}: la cita no está en la página ${e.page}`);
        // Contigüidad: los tríos de palabras de la cita aparecen seguidos en el texto crudo, salvo en los saltos de columna o de fila.
        const trios = new Set(raw.map((_, i) => raw.slice(i, i + 3).join(" ")));
        const seguidos = quote.slice(0, -2).filter((_, i) => trios.has(quote.slice(i, i + 3).join(" "))).length;
        assert.ok(quote.length < 3 || seguidos / (quote.length - 2) >= 0.8, `${claim.id}: la cita de la página ${e.page} no es un fragmento contiguo (${seguidos}/${quote.length - 2})`);
      }
    }
    await task.destroy();
  });

  test(`${doc.id}: la cifra destacada de cada fila sale del texto de su afirmación`, () => {
    for (const claim of snapshot.claims.filter((c) => c.dato)) {
      for (const n of claim.dato?.match(/\d[\d,.]*/g) ?? []) assert.ok(claim.text.includes(n), `${claim.id}: «${claim.dato}» no está en el texto`);
    }
  });

  test(`${doc.id}: un dato pendiente nunca se afirma con un valor`, () => {
    for (const claim of snapshot.claims.filter((c) => c.status !== "verified")) {
      assert.doesNotMatch(claim.text, /S\/ ?\d|\d{2}\/\d{2}\/\d{4}|XXX/, `${claim.id} afirma un valor sin respaldo`);
      assert.ok(claim.reason);
    }
  });
}

test("evidencia: se escribe la matriz esperado–observado", async () => {
  await mkdir("evidence", { recursive: true });
  const head = "# Matriz esperado–observado\n\nGenerada por `pnpm test:unit` a partir de `corpus/expected.json` y de la salida del pipeline sobre los tres PDF.\n\n| Documento | Afirmación | Crítico | Esperado | Observado | Veredicto |\n| - | - | - | - | - | - |\n";
  await writeFile("evidence/matriz-esperado-observado.md", head + rows.join("\n") + "\n");
  assert.ok(rows.length > 0 && rows.every((r) => r.endsWith("| correcto |")));
});
