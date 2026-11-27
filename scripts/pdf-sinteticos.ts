// Genera PDF sintéticos de prueba, sin datos personales: `node scripts/pdf-sinteticos.ts`.
//   escaneado.pdf: dos páginas solo imagen (sin capa de texto).
//   mixto.pdf: página 1 con texto y tabla; página 2 escaneada.
import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import PDFDocument from "pdfkit";

const PAGINA_1 = `<h1>SEGURO BICI SEGURA (EJEMPLO SINTÉTICO)</h1>
<p>Condiciones particulares. Moneda: soles. Prima mensual: S/ 15.00. Periodo de carencia: 15 días desde el inicio de vigencia.</p>
<table><tr><th>Cobertura</th><th>Suma asegurada</th><th>Deducible</th></tr>
<tr><td>Robo de la bicicleta con violencia</td><td>S/ 2,500</td><td>10%</td></tr>
<tr><td>Daños por accidente de tránsito</td><td>S/ 800</td><td>Sin deducible</td></tr></table>`;
const PAGINA_2 = `<h1>EXCLUSIONES Y PROCEDIMIENTO</h1>
<p>Exclusiones. No se cubre: a) el robo de la bicicleta dejada sin candado en la vía pública; b) los daños ocurridos durante competencias deportivas.</p>
<p>Aviso del siniestro. El asegurado deberá presentar la denuncia policial dentro de las 48 horas de ocurrido el robo y avisar a la aseguradora dentro de los 5 días desde que tome conocimiento del hecho.</p>`;

const navegador = await chromium.launch();
async function imagen(html: string) {
  const p = await navegador.newPage({ viewport: { width: 1240, height: 1754 } });
  await p.setContent(`<body style="font:28px/1.5 serif;padding:90px;color:#222">${html}</body><style>table{border-collapse:collapse;width:100%}td,th{border:2px solid #444;padding:14px;text-align:left}</style>`);
  const png = await p.screenshot({ type: "png" });
  await p.close();
  return png;
}

function pdf(construir: (d: PDFKit.PDFDocument) => void): Promise<Buffer> {
  // Fechas fijas para que el archivo, y su huella, sean reproducibles.
  const d = new PDFDocument({ size: "A4", autoFirstPage: false, info: { CreationDate: new Date(0), ModDate: new Date(0), Producer: "poliza-clara", Creator: "poliza-clara" } });
  const partes: Buffer[] = [];
  d.on("data", (c: Buffer) => partes.push(c));
  const fin = new Promise<Buffer>((r) => d.on("end", () => r(Buffer.concat(partes))));
  construir(d);
  d.end();
  return fin;
}

const img1 = await imagen(PAGINA_1);
const img2 = await imagen(PAGINA_2);
await navegador.close();

const escaneado = await pdf((d) => {
  for (const img of [img1, img2]) d.addPage({ margin: 0 }).image(img, 0, 0, { width: 595.28, height: 841.89 });
});
const mixto = await pdf((d) => {
  d.addPage({ margin: 56 }).font("Helvetica-Bold").fontSize(16).text("SEGURO BICI SEGURA (EJEMPLO SINTÉTICO)").moveDown();
  d.font("Helvetica").fontSize(11).text("Condiciones particulares. Moneda: soles. Prima mensual: S/ 15.00. Periodo de carencia: 15 días desde el inicio de vigencia.").moveDown();
  const filas = [["Cobertura", "Suma asegurada", "Deducible"], ["Robo de la bicicleta con violencia", "S/ 2,500", "10%"], ["Daños por accidente de tránsito", "S/ 800", "Sin deducible"]];
  let y = d.y + 10;
  for (const f of filas) {
    d.text(f[0]!, 56, y, { width: 250 }).text(f[1]!, 330, y).text(f[2]!, 450, y);
    y += 28;
  }
  d.addPage({ margin: 0 }).image(img2, 0, 0, { width: 595.28, height: 841.89 });
});
await writeFile("tests/fixtures/pdf/escaneado.pdf", escaneado);
await writeFile("tests/fixtures/pdf/mixto.pdf", mixto);
console.log("escaneado.pdf", escaneado.length, "bytes; mixto.pdf", mixto.length, "bytes");
