// Diagramas de la propuesta: Mermaid → SVG con Pele (https://pele.run), con los colores de la app, y PNG 2x
// con fondo transparente para las láminas. `pnpm diagramas` lee docs/arquitectura/*.mmd y escribe .svg y .png.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { render } from "pele";

const DIR = "docs/arquitectura";
const TEMA = `
  .pele {
    --pele-bg: transparent; --pele-fg: #2f373c; --pele-fg-on-light: #2f373c; --pele-fg-on-dark: #ffffff;
    --pele-muted: #5b6970; --pele-line: #8a979e; --pele-surface: #e8f9ff; --pele-surface-alt: transparent;
    --pele-border: transparent; --pele-accent: #0099cc; --pele-radius: 12px; --pele-font: Arial, Helvetica, sans-serif;
  }
  .pele-edge-label { font-size: 20px; color: #5b6970; }
  body { margin: 0; background: transparent; }`;

const navegador = await chromium.launch();
const pagina = await navegador.newPage({ deviceScaleFactor: 2 });
for (const archivo of (await readdir(DIR)).filter((f) => f.endsWith(".mmd")).sort()) {
  const { svg } = render(await readFile(`${DIR}/${archivo}`, "utf8"), { fontFamily: "Arial, Helvetica, sans-serif", fontSize: 24, padding: 24, responsive: false, autoDirection: false });
  const base = `${DIR}/${archivo.replace(/\.mmd$/, "")}`;
  await writeFile(`${base}.svg`, svg);
  await pagina.setContent(`<html><head><style>${TEMA}</style></head><body><div id="d" class="pele" style="display:inline-block">${svg}</div></body></html>`);
  await pagina.locator("#d").screenshot({ path: `${base}.png`, omitBackground: true });
  console.log(`${base}.svg y .png`);
}
await navegador.close();
