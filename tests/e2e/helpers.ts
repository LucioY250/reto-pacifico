import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const DOCS = [
  { id: "celu-seguro", title: "Celu Seguro", alerts: ["vigencia", "carencia-desde"] },
  { id: "proteccion-tarjetas-plus", title: "Protección de Tarjetas Plus", alerts: ["transferencias-causas", "prima", "fecha-inicio", "cancelacion"] },
  { id: "efectivo-protegido", title: "Efectivo Protegido", alerts: ["suma-asegurada", "cobertura-elegida", "zona", "horario", "plazo-tras-retiro", "vigencia", "prima", "prima-igv", "forma-pago"] },
] as const;

export const TABS = { cubre: /^Cubre/, "no-cubre": /^No cubre/, condiciones: /^Condiciones/, "que-hacer": /^Qué hacer/, detalle: /^Más/ } as const;
export type SectionId = keyof typeof TABS;

type Expected = Record<string, [string, number[], string[]]>;
export const expected = async () => JSON.parse(await readFile("corpus/expected.json", "utf8")) as Record<string, Expected>;

export type ApiRevision = { status: string; snapshot: { revision: string; claims: { id: string; section: SectionId; status: string; text: string; evidence: { id: string; page: number; quote: string }[] }[] } };

/** Con POLIZA_EVIDENCE=1 las pruebas dejan capturas y registros en evidence/ (`pnpm evidencia`). */
const EVIDENCE = process.env.POLIZA_EVIDENCE === "1";

export async function capture(page: Page, name: string) {
  if (!EVIDENCE) return;
  await mkdir("evidence/capturas", { recursive: true });
  await page.screenshot({ path: path.join("evidence/capturas", `${name}.png`) });
}

export async function record(file: string, key: string, value: unknown) {
  if (!EVIDENCE) return;
  await mkdir("evidence", { recursive: true });
  const target = path.join("evidence", file);
  const current = JSON.parse(await readFile(target, "utf8").catch(() => "{}")) as Record<string, unknown>;
  await writeFile(target, JSON.stringify({ ...current, [key]: value }, null, 2) + "\n");
}

/** La pantalla cabe en el viewport: ni la página ni sus paneles necesitan desplazamiento, y nada queda recortado a lo ancho. */
export async function fitsViewport(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    const clipped = (e: Element) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1;
    const ellipsis = (e: Element) => e.matches(".renglon strong, .renglon .resumen, .sr");
    return {
      pagina: [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight].map((n) => Math.max(0, n)),
      paneles: [...document.querySelectorAll(".app, .app *, .centro *")].filter((e) => getComputedStyle(e).overflow !== "visible" && !ellipsis(e) && e.tagName !== "IFRAME" && clipped(e)).map((e) => e.className || e.tagName),
    };
  });
  expect(overflow, "la pantalla exige desplazarse").toEqual({ pagina: [0, 0], paneles: [] });
}

export async function accessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

/** Recorre las páginas de una lista y devuelve sus renglones en orden. */
export async function rows(scope: Page | Locator) {
  const out: { id: string; status: string }[] = [];
  const first = scope.getByRole("button", { name: "Página anterior" });
  while ((await first.count()) > 0 && (await first.isEnabled())) await first.click();
  for (;;) {
    out.push(...(await scope.locator(".lista [data-claim]").evaluateAll((els) => els.map((e) => ({ id: e.getAttribute("data-claim") ?? "", status: e.getAttribute("data-status") ?? "" })))));
    const next = scope.getByRole("button", { name: "Página siguiente" });
    if ((await next.count()) === 0 || !(await next.isEnabled())) return out;
    await next.click();
  }
}

/** Abre un renglón de la lista visible, pasando de página hasta encontrarlo. */
export async function openRow(scope: Page | Locator, id: string) {
  const row = scope.locator(`.lista [data-claim="${id}"]`);
  await expect(scope.locator(".lista")).toBeVisible();
  const first = scope.getByRole("button", { name: "Página anterior" });
  while ((await first.count()) > 0 && (await first.isEnabled())) await first.click();
  while ((await row.count()) === 0) await scope.getByRole("button", { name: "Página siguiente" }).click();
  await row.click();
  const detail = scope.locator(`[data-detail="${id}"]`);
  await expect(detail).toBeVisible();
  return detail;
}

export const tab = (page: Page, name: RegExp | string) => page.getByRole("tab", { name });

/** Elige una muestra en gestión, genera y devuelve la URL de la guía y los segundos hasta verla. */
export async function generate(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("radio", { name: new RegExp(`^${title}`) }).check();
  const started = Date.now();
  await page.getByRole("button", { name: "Generar guía" }).click();
  await expect(page.getByRole("link", { name: "Abrir guía" })).toBeVisible();
  const seconds = (Date.now() - started) / 1000;
  const href = await page.getByRole("link", { name: "Abrir guía" }).getAttribute("href");
  return { url: new URL(href ?? "", page.url()).toString(), seconds };
}

export const revisionOf = (url: string) => url.split("/").pop() ?? "";
