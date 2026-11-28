// Muestra el texto de lectura por página física, para auditar a mano: `node scripts/paginas.ts celu-seguro 2 4`.
import { extractPages } from "../src/lib/pdf.ts";
import { getDocument, readPdf } from "../src/lib/store.ts";

const [id = "", ...only] = process.argv.slice(2);
const doc = await getDocument(id, null);
if (!doc) throw new Error(`Documento desconocido: ${id}`);
for (const p of await extractPages(await readPdf(doc))) {
  if (only.length === 0 || only.includes(String(p.page))) console.log(`\n== página ${p.page} (impresa: ${p.printedLabel ?? "sin etiqueta"})\n${p.text}`);
}
