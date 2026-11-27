import { joinBlocks, type Block, type Page } from "./pdf.ts";

/**
 * Elige cómo leer cada página. texto: capa de texto utilizable (PDF.js). ocr: escaneo o texto ilegible.
 * tabla: el texto existe pero hay montos sueltos de su fila; necesita extracción con estructura de tabla.
 */
export type Ruta = "texto" | "ocr" | "tabla";
export type LecturaPagina = { page: number; ruta: Ruta; proveedor: "pdfjs" | "llamaparse" | "ninguno"; ok: boolean; motivo: string };

const MONTO_SUELTO = /^(S\/|US\$|\$)\s?[\d.,]+(\s|$)/;

export function clasificar(p: Page): { ruta: Ruta; motivo: string } {
  const visibles = p.text.replace(/\s+/g, "");
  if (visibles.length < 40) return { ruta: "ocr", motivo: "sin capa de texto utilizable (posible escaneo)" };
  const letras = (visibles.match(/\p{L}/gu) ?? []).length;
  const raros = (p.text.match(/�|\(cid:\d+\)/g) ?? []).length;
  if (letras / visibles.length < 0.55 || raros > 5) return { ruta: "ocr", motivo: "texto ilegible en la capa del PDF" };
  const sueltos = p.blocks.filter((b) => MONTO_SUELTO.test(b.text) && b.text.length <= 24).length;
  if (sueltos >= 3) return { ruta: "tabla", motivo: `${sueltos} montos separados de su descripción` };
  return { ruta: "texto", motivo: "capa de texto utilizable" };
}

/* LlamaParse (API v2): solo las páginas que lo necesitan, conservando su número original. */

const BASE = "https://api.cloud.llamaindex.ai/api/v2/parse";
export const OCR_VERSION = () => (process.env.LLAMA_CLOUD_API_KEY ? `llamaparse-v2-${process.env.POLIZA_OCR_TIER ?? "cost_effective"}` : "sin-ocr");

type Caja = { x: number; y: number; w: number; h: number };
type Item = { type: string; md?: string; value?: string; rows?: string[][]; bbox?: Caja[] | null; items?: Item[] };
type PaginaItems = { page_number: number; page_width?: number; page_height?: number; success?: boolean; items?: Item[] };

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Convierte los elementos de LlamaParse en bloques: una fila de tabla es un bloque, así monto, moneda y cobertura quedan juntos. */
export function bloquesDesdeItems(p: PaginaItems, prefijo: "o" | "t"): Page {
  const alto = p.page_height ?? 842;
  const blocks: Block[] = [];
  const agregar = (text: string, caja?: Caja | null) => {
    const t = text.replace(/\s+/g, " ").trim();
    if (!t) return;
    blocks.push({ id: `p${p.page_number}-${prefijo}${blocks.length}`, page: p.page_number, x: caja?.x ?? 0, y: caja ? alto - caja.y : alto - blocks.length * 14, w: caja?.w ?? 0, text: t });
  };
  const recorrer = (items: Item[]) => {
    for (const it of items) {
      if (it.type === "table" && it.rows) for (const fila of it.rows) agregar(fila.filter(Boolean).join(" | "), it.bbox?.[0]);
      else if (it.items) recorrer(it.items);
      else agregar(it.value ?? (it.md ?? "").replace(/[#*_`>|]/g, " "), it.bbox?.[0]);
    }
  };
  recorrer(p.items ?? []);
  return { page: p.page_number, width: p.page_width ?? 595, printedLabel: null, blocks, ...joinBlocks(blocks) };
}

export class OcrNoConfigurado extends Error {}

/** Lee páginas con LlamaParse. modo ocr: OCR en español. modo tabla: estructura de tablas. Devuelve las páginas leídas por número. */
export async function leerConProveedor(pdf: Uint8Array, paginas: number[], modo: "ocr" | "tabla", nombre: string): Promise<Map<number, Page>> {
  const clave = process.env.LLAMA_CLOUD_API_KEY;
  if (!clave) throw new OcrNoConfigurado("Falta LLAMA_CLOUD_API_KEY.");
  const configuracion = {
    tier: modo === "tabla" ? "agentic" : (process.env.POLIZA_OCR_TIER ?? "cost_effective"),
    version: "latest",
    page_ranges: { target_pages: paginas.join(",") },
    processing_options: { ocr_parameters: { languages: ["es"] } },
    output_options: { markdown: { tables: { output_tables_as_markdown: false } } },
  };
  const form = new FormData();
  form.append("file", new Blob([pdf.slice()], { type: "application/pdf" }), nombre);
  form.append("configuration", JSON.stringify(configuracion));
  const auth = { Authorization: `Bearer ${clave}` };
  const subida = await fetch(`${BASE}/upload`, { method: "POST", headers: auth, body: form });
  if (!subida.ok) throw new Error(`LlamaParse rechazó el archivo (${subida.status}).`);
  const { id } = (await subida.json()) as { id: string };
  const limite = Date.now() + 180_000;
  for (;;) {
    const estado = (await (await fetch(`${BASE}/${id}`, { headers: auth })).json()) as { job?: { status?: string } };
    const s = estado.job?.status;
    if (s === "COMPLETED") break;
    if (s === "FAILED" || s === "CANCELLED") throw new Error(`LlamaParse no pudo leer las páginas (${s}).`);
    if (Date.now() > limite) throw new Error("LlamaParse no respondió a tiempo.");
    await espera(2000);
  }
  const res = (await (await fetch(`${BASE}/${id}?expand=items`, { headers: auth })).json()) as { items?: { pages?: PaginaItems[] } };
  const leidas = new Map<number, Page>();
  const resultado = res.items?.pages ?? [];
  resultado.forEach((p, i) => {
    // Numeración original: si el proveedor devuelve páginas relativas a la selección, se mapean por orden.
    const n = paginas.includes(p.page_number) ? p.page_number : paginas[i];
    if (n === undefined || p.success === false) return;
    const pagina = bloquesDesdeItems({ ...p, page_number: n }, modo === "tabla" ? "t" : "o");
    if (pagina.text.replace(/\s+/g, "").length >= 20) leidas.set(n, pagina);
  });
  return leidas;
}

/** Decide la ruta de cada página y reemplaza las que necesitan OCR o tabla. Sin clave, explica qué páginas quedaron sin leer. */
export async function leerDocumento(pdf: Uint8Array, pdfjs: Page[], nombre: string): Promise<{ pages: Page[]; lectura: LecturaPagina[] }> {
  const decision = pdfjs.map((p) => ({ p, ...clasificar(p) }));
  const pages = [...pdfjs];
  const lectura: LecturaPagina[] = decision.map((d) => ({ page: d.p.page, ruta: d.ruta, proveedor: "pdfjs", ok: true, motivo: d.motivo }));
  for (const modo of ["ocr", "tabla"] as const) {
    const objetivo = decision.filter((d) => d.ruta === modo).map((d) => d.p.page);
    if (objetivo.length === 0) continue;
    let leidas = new Map<number, Page>();
    let error = "";
    try {
      leidas = await leerConProveedor(pdf, objetivo, modo, nombre);
    } catch (e) {
      error = e instanceof OcrNoConfigurado ? "falta configurar el servicio de OCR" : e instanceof Error ? e.message : "error del servicio de lectura";
    }
    for (const n of objetivo) {
      const l = lectura[n - 1]!;
      const leida = leidas.get(n);
      if (leida) {
        pages[n - 1] = leida;
        l.proveedor = "llamaparse";
      } else if (modo === "ocr") {
        // Sin OCR la página no se puede leer: se vacía para que nada se afirme a partir de ella.
        pages[n - 1] = { ...pages[n - 1]!, blocks: [], spans: [], text: "" };
        l.ok = false;
        l.proveedor = "ninguno";
        l.motivo = `${l.motivo}; no se pudo leer: ${error || "el OCR no devolvió texto"}`;
      } else {
        // Tabla sin proveedor: se conserva el texto nativo; el verificador exige que el monto esté en la fila de su descripción.
        l.motivo = `${l.motivo}; leída con texto nativo y control de filas (${error || "sin estructura de tabla del proveedor"})`;
      }
    }
  }
  return { pages, lectura };
}
