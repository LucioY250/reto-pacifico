import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

/** Cambia cuando cambia la forma de construir bloques: forma parte de la clave de análisis. */
export const PARSER_VERSION = "pdfjs-6.5.438+bloques-1";

export type Block = { id: string; page: number; x: number; y: number; w: number; text: string };
export type Span = { start: number; end: number; blockId: string };
export type PageText = { text: string; spans: Span[] };
export type Page = PageText & { page: number; width: number; printedLabel: string | null; blocks: Block[] };

const LINE_TOLERANCE = 2;
const SEGMENT_GAP = 12;

/** Une bloques en un texto de lectura y recuerda qué tramo viene de qué bloque. */
export function joinBlocks(blocks: Block[]): PageText {
  const spans: Span[] = [];
  let text = "";
  for (const b of blocks) {
    if (text) text += " ";
    spans.push({ start: text.length, end: text.length + b.text.length, blockId: b.id });
    text += b.text;
  }
  return { text, spans };
}

type Item = { x: number; y: number; w: number; str: string };

/**
 * Busca el medianil de una página a dos columnas: una vertical cerca del centro que casi ningún texto cruza
 * y a cuya derecha empiezan muchas líneas anchas. Una tabla de etiqueta y valor no cuenta como dos columnas.
 */
function findGutter(items: Item[], width: number): number | null {
  let best: number | null = null;
  let bestStarts = 0;
  for (let g = width * 0.4; g <= width * 0.6; g += 2) {
    const crossing = items.filter((i) => i.x < g - 1 && i.x + i.w > g + 1).length;
    const starts = items.filter((i) => i.x >= g && i.x < g + 14 && i.w > 150).length;
    if (crossing <= 2 && starts >= 8 && starts > bestStarts) {
      best = g;
      bestStarts = starts;
    }
  }
  return best;
}

function toBlocks(items: Item[], page: number, width: number): Block[] {
  const gutter = findGutter(items, width);
  const column = (x: number) => (gutter !== null && x >= gutter ? 1 : 0);
  const lines: { y: number; items: Item[] }[] = [];
  for (const it of items) {
    const line = lines.find((l) => Math.abs(l.y - it.y) <= LINE_TOLERANCE);
    if (line) line.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  const segments: Omit<Block, "id">[] = [];
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    let current: Omit<Block, "id"> | null = null;
    for (const it of line.items) {
      const gap = current ? it.x - (current.x + current.w) : 0;
      if (current && gap <= SEGMENT_GAP && column(current.x) === column(it.x)) {
        current.text += (gap > 1 && !current.text.endsWith(" ") ? " " : "") + it.str;
        current.w = it.x + it.w - current.x;
      } else {
        current = { page, x: it.x, y: line.y, w: it.w, text: it.str };
        segments.push(current);
      }
    }
  }
  for (const s of segments) s.text = s.text.replace(/\s+/g, " ").trim();
  return segments
    .filter((s) => s.text)
    .sort((a, b) => column(a.x) - column(b.x) || b.y - a.y || a.x - b.x)
    .map((s, i) => ({ ...s, id: `p${page}-b${i}` }));
}

/** Etiqueta impresa en el pie (los dos bloques más bajos), que puede no coincidir con la página física. */
function printedLabel(blocks: Block[]): string | null {
  const footer = [...blocks].sort((a, b) => a.y - b.y).slice(0, 2);
  for (const b of footer) {
    const label = /^Página (\d+ de \d+)$/.exec(b.text)?.[1] ?? /\s(\d+\/\d+)$/.exec(b.text)?.[1];
    if (label) return label;
  }
  return null;
}

/** Extrae texto nativo por página física (base 1) con posición. No hace OCR. */
export async function extractPages(data: Uint8Array): Promise<Page[]> {
  const task = getDocument({ data: data.slice(), verbosity: 0, useSystemFonts: true });
  try {
    const pdf = await task.promise;
    const pages: Page[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const width = page.view[2] ?? 0;
      const content = await page.getTextContent();
      const items: Item[] = [];
      for (const it of content.items) {
        if (!("str" in it) || !it.str.trim()) continue;
        items.push({ x: it.transform[4] as number, y: it.transform[5] as number, w: it.width, str: it.str });
      }
      const blocks = toBlocks(items, n, width);
      const joined = joinBlocks(blocks);
      pages.push({ page: n, width, printedLabel: printedLabel(blocks), blocks, ...joined });
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
