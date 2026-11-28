import { createHash } from "node:crypto";
import { joinBlocks, type Page, type PageText } from "./pdf.ts";
import type { Claim, Evidence, Section } from "./schema.ts";

/** Cambia cuando cambian las reglas o las especificaciones de hechos: forma parte de la clave de análisis. */
export const RULES_VERSION = "3";

export type Source = {
  page: number;
  pattern: RegExp;
  /** Ventana de aplicabilidad: el texto debe estar después/antes de estos encabezados en la misma página. */
  after?: RegExp;
  before?: RegExp;
  /** Fila de tabla delimitada por geometría: el dato debe caer en la franja vertical de su cobertura. */
  row?: { starts: RegExp[]; index: number; end: RegExp };
};

export type Spec = {
  id: string;
  section: Section;
  label: string;
  critical: boolean;
  sources: Source[];
  /** Grupos con nombre que deben coincidir entre fuentes. Si difieren, hay conflicto. */
  agree?: string[];
  /** Si algún grupo `valor*` coincide, el documento trae el campo sin completar. */
  placeholder?: RegExp;
  /** Coherencia entre valores (por ejemplo aritmética). Devuelve el motivo del conflicto. */
  check?: (v: Record<string, string>) => string | null;
  text: (v: Record<string, string>) => string;
  /** Cifra o plazo clave tomado de los valores leídos, para el título de la fila. */
  dato?: (v: Record<string, string>) => string;
  /** Texto neutral cuando el dato queda pendiente o en conflicto. Nunca elige un valor. */
  pending?: string;
};

type Located = { groups: Record<string, string>; evidence: Omit<Evidence, "id"> };

const VALIDATORS: [RegExp, RegExp][] = [
  [/^monto/, /^S\/ ?\d{1,3}(,?\d{3})*(\.\d{2})?$/],
  [/^(dias|horas|pct|meses)/, /^\d{1,3}$/],
  [/^(inicio|fin)$/, /^\d{2}\/\d{2}\/\d{4}$/],
];

/** Datos identificatorios que nunca deben salir del PDF hacia la guía. */
export const PII = [/[\w.+-]+@(?!grupopacifico)[\w-]+\.[\w.]+/i, /\bDNI\b\s*(?:N[°º.]?\s*)?:?\s*\d{6,}/i, /\bIMEI\b\s*:?\s*\d{8,}/i, /\b(Marca|Modelo):\s*\S/i, /Señor\(a\)/i, /P[óo]liza N[°º] ?\d/i, /NOMBRE NOMBRE/];

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

function rowText(page: Page, row: NonNullable<Source["row"]>): PageText | null {
  const anchorY = (re: RegExp) => page.blocks.find((b) => re.test(b.text))?.y;
  const tops = row.starts.map(anchorY);
  const end = anchorY(row.end);
  if (end === undefined || tops.some((y) => y === undefined)) return null;
  const ys = [...(tops as number[]), end];
  if (ys.some((y, i) => i > 0 && y >= (ys[i - 1] as number))) return null;
  const top = ys[row.index] as number;
  const bottom = ys[row.index + 1] as number;
  const inRow = page.blocks.filter((b) => b.y <= top + 2 && b.y > bottom + 2);
  // Primero la descripción (izquierda), luego las celdas de valor (derecha).
  const valueColumn = page.width * 0.65;
  const side = (x: number) => (x >= valueColumn ? 1 : 0);
  return joinBlocks(inRow.sort((a, b) => side(a.x) - side(b.x) || b.y - a.y || a.x - b.x));
}

function locate(source: Source, pages: Page[]): Located | null {
  const page = pages[source.page - 1];
  if (!page) return null;
  const scope = source.row ? rowText(page, source.row) : page;
  if (!scope) return null;
  let start = 0;
  let end = scope.text.length;
  if (source.after) {
    const m = source.after.exec(scope.text);
    if (!m) return null;
    start = m.index + m[0].length;
  }
  if (source.before) {
    const m = source.before.exec(scope.text.slice(start));
    if (!m) return null;
    end = start + m.index;
  }
  const m = source.pattern.exec(scope.text.slice(start, end));
  if (!m) return null;
  const from = start + m.index;
  const to = from + m[0].length;
  const blockIds = scope.spans.filter((s) => s.start < to && s.end > from).map((s) => s.blockId);
  const quote = m[0].trim();
  if (blockIds.length === 0 || !quote) return null;
  return { groups: { ...m.groups }, evidence: { page: page.page, printedLabel: page.printedLabel, blockIds, quote } };
}

export const evidenceId = (revision: string, claimId: string, i: number) =>
  "e" + createHash("sha256").update(`${revision}|${claimId}|${i}`).digest("hex").slice(0, 10);

/** Convierte una especificación y las páginas leídas en una afirmación con estado. No resuelve conflictos. */
export function evaluateSpec(spec: Spec, pages: Page[], revision: string): { claim: Claim; blocking: string[] } {
  const blocking: string[] = [];
  const located = spec.sources.map((s) => locate(s, pages));
  const evidence: Evidence[] = located.flatMap((l, i) => (l ? [{ id: evidenceId(revision, spec.id, i), ...l.evidence }] : []));
  const base = { id: spec.id, section: spec.section, label: spec.label, critical: spec.critical, evidence, dato: null };
  const pending = spec.pending ?? `${spec.label}: dato por verificar en el documento original.`;

  const lost = spec.sources.filter((_, i) => !located[i]).map((s) => s.page);
  if (lost.length > 0) {
    const reason = `No se localizó el texto esperado en la página ${lost.join(", ")}.`;
    blocking.push(`${spec.id}: ${reason}`);
    return { claim: { ...base, status: "missing", text: pending, reason }, blocking };
  }
  const found = located as Located[];

  for (const e of evidence) if (PII.some((re) => re.test(e.quote))) blocking.push(`${spec.id}: la cita de la página ${e.page} contiene datos identificatorios.`);

  const values: Record<string, string> = {};
  for (const l of found) for (const [k, v] of Object.entries(l.groups)) values[k] ??= v;

  const disagree = (spec.agree ?? []).filter((k) => new Set(found.filter((l) => k in l.groups).map((l) => norm(l.groups[k] as string))).size > 1);
  if (disagree.length > 0) {
    return { claim: { ...base, status: "conflict", text: pending, reason: `Las fuentes no coinciden en: ${disagree.join(", ")}.` }, blocking };
  }

  if (spec.placeholder && Object.entries(values).some(([k, v]) => k.startsWith("valor") && spec.placeholder?.test(v))) {
    return { claim: { ...base, status: "missing", text: pending, reason: "El documento trae este campo sin completar." }, blocking };
  }

  for (const [k, v] of Object.entries(values)) {
    const rule = VALIDATORS.find(([name]) => name.test(k));
    if (rule && !rule[1].test(v)) blocking.push(`${spec.id}: el valor «${v}» de ${k} no tiene el formato esperado.`);
  }

  const incoherent = spec.check?.(values) ?? null;
  if (incoherent) return { claim: { ...base, status: "conflict", text: pending, reason: incoherent }, blocking };

  return { claim: { ...base, status: "verified", text: spec.text(values), reason: null, dato: spec.dato?.(values) ?? null }, blocking };
}

export function parseSoles(raw: string): number {
  return Number(raw.replace(/^S\/\s*/, "").replaceAll(",", ""));
}

/** Formato peruano: coma de millares y punto decimal, como en los documentos. */
export function soles(raw: string): string {
  const n = parseSoles(raw);
  return `S/ ${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
}
