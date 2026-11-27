import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const DOCS = [
  { id: "celu-seguro", title: "Celu Seguro", alerts: ["vigencia", "carencia-desde"] },
  { id: "proteccion-tarjetas-plus", title: "Protección de Tarjetas Plus", alerts: ["transferencias-causas", "prima", "fecha-inicio", "cancelacion"] },
  { id: "efectivo-protegido", title: "Efectivo Protegido", alerts: ["suma-asegurada", "cobertura-elegida", "zona", "horario", "plazo-tras-retiro", "vigencia", "prima", "prima-igv", "forma-pago"] },
] as const;

/** Pestañas de la guía en móvil. «Más detalle» no es pestaña: se abre desde el pie. */
export const TABS = { cubre: /^Cubre/, "no-cubre": /^No cubre/, condiciones: /^Condiciones/, "que-hacer": /^Qué hacer/ } as const;
export type SectionId = keyof typeof TABS | "detalle";

type Expected = Record<string, [string, number[], string[]]>;
export const expected = async () => JSON.parse(await readFile("corpus/expected.json", "utf8")) as Record<string, Expected>;

export type ApiRevision = { status: string; snapshot: { revision: string; claims: { id: string; section: SectionId; status: string; text: string; dato?: string | null; evidence: { id: string; page: number; quote: string }[] }[] } };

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
    const ignorar = (e: Element) => e.matches(".titulo, .sr, iframe, [role=tabpanel] > h2") || e.closest("dialog") !== null;
    const anchos = [...document.querySelectorAll("[role=tablist]")].filter((e) => e.scrollWidth > e.clientWidth + 1);
    return {
      pagina: [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight].map((n) => Math.max(0, n)),
      paneles: [...document.querySelectorAll(".app *, .centro *")].filter((e) => getComputedStyle(e).overflow !== "visible" && !ignorar(e) && clipped(e)).map((e) => e.className || e.tagName),
      pestanas: anchos.map((e) => e.getAttribute("aria-label")),
    };
  });
  expect(overflow, "la pantalla exige desplazarse").toEqual({ pagina: [0, 0], paneles: [], pestanas: [] });
}

export async function accessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

const visibleList = (page: Page) => page.locator(".filas:visible").first();
export const sheet = (page: Page) => page.locator("dialog[open]");

async function closeSheet(page: Page) {
  await sheet(page).getByRole("button", { name: "Cerrar" }).click();
  await expect(sheet(page)).toHaveCount(0);
}

/** Filas de la lista visible, incluidas las que quedan en «Ver N más». */
export async function rows(page: Page) {
  const list = visibleList(page);
  const read = (scope: ReturnType<Page["locator"]>) => scope.locator("[data-claim]").evaluateAll((els) => els.map((e) => ({ id: e.getAttribute("data-claim") ?? "", status: e.getAttribute("data-status") ?? "" })));
  const out = await read(list);
  const more = list.locator("[data-mas]");
  if ((await more.count()) > 0) {
    await more.click();
    out.push(...(await read(sheet(page))));
    await closeSheet(page);
  }
  return out;
}

/** Abre el detalle de una afirmación de la lista visible (o de «Más detalle») y devuelve la hoja. */
export async function openRow(page: Page, id: string, desde: "lista" | "detalle" = "lista") {
  if (desde === "detalle") await page.getByRole("button", { name: "Más detalle" }).click();
  else {
    const row = visibleList(page).locator(`[data-claim="${id}"]`);
    if ((await row.count()) === 0) await visibleList(page).locator("[data-mas]").click();
  }
  const scope = (await sheet(page).count()) > 0 ? sheet(page) : visibleList(page);
  await scope.locator(`[data-claim="${id}"]`).click();
  const detail = sheet(page).locator(`[data-detail="${id}"]`);
  await expect(detail).toBeVisible();
  return detail;
}

export const close = closeSheet;
export const tab = (page: Page, name: RegExp | string) => page.getByRole("tab", { name });

/** Elige una muestra en gestión, genera y devuelve la URL de la guía y los segundos hasta verla. */
export async function generate(page: Page, title: string) {
  await page.goto("/gestion");
  await page.getByRole("radio", { name: new RegExp(`^${title}`) }).check();
  const started = Date.now();
  await page.getByRole("button", { name: "Generar guía" }).click();
  await expect(page.getByRole("link", { name: "Abrir guía" })).toBeVisible();
  const seconds = (Date.now() - started) / 1000;
  const href = await page.getByRole("link", { name: "Abrir guía" }).getAttribute("href");
  return { url: new URL(href ?? "", page.url()).toString(), seconds };
}

export const revisionOf = (url: string) => new URL(url, "http://x").pathname.split("/").pop() ?? "";

/** ID de la afirmación cuyo título coincide: las guías generadas con IA no tienen IDs fijos. */
export async function claimId(page: Page, doc: string, rev: string, etiqueta: RegExp) {
  const api = (await (await page.request.get(`/api/revisions/${doc}/${rev}`)).json()) as { snapshot: { claims: { id: string; label: string; text: string; status: string }[] } };
  const c = api.snapshot.claims.find((x) => x.status === "verified" && (etiqueta.test(x.label) || etiqueta.test(x.text)));
  if (!c) throw new Error(`Sin afirmación ${etiqueta} en ${doc}`);
  return c.id;
}
