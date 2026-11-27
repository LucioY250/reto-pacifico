import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const DOCS = [
  { id: "celu-seguro", title: "Celu Seguro", alerts: ["vigencia", "carencia-desde"] },
  { id: "proteccion-tarjetas-plus", title: "Protección de Tarjetas Plus", alerts: ["transferencias-causas", "prima", "fecha-inicio", "cancelacion"] },
  { id: "efectivo-protegido", title: "Efectivo Protegido", alerts: ["suma-asegurada", "cobertura-elegida", "zona", "horario", "plazo-tras-retiro", "vigencia", "prima", "prima-igv", "forma-pago"] },
] as const;

type Expected = Record<string, [string, number[], string[]]>;
export const expected = async () => JSON.parse(await readFile("corpus/expected.json", "utf8")) as Record<string, Expected>;

/** Con POLIZA_EVIDENCE=1 las pruebas dejan capturas y registros en evidence/ (`pnpm evidencia`). */
const EVIDENCE = process.env.POLIZA_EVIDENCE === "1";

export async function capture(page: Page, name: string) {
  if (!EVIDENCE) return;
  await mkdir("evidence/capturas", { recursive: true });
  await page.screenshot({ path: path.join("evidence/capturas", `${name}.png`), fullPage: true });
}

export async function record(file: string, key: string, value: unknown) {
  if (!EVIDENCE) return;
  await mkdir("evidence", { recursive: true });
  const target = path.join("evidence", file);
  const current = JSON.parse(await readFile(target, "utf8").catch(() => "{}")) as Record<string, unknown>;
  await writeFile(target, JSON.stringify({ ...current, [key]: value }, null, 2) + "\n");
}

export async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "desplazamiento horizontal").toBeLessThanOrEqual(0);
}

export async function accessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

/** Elige una muestra en gestión, genera y devuelve la URL de la guía y los segundos hasta verla. */
export async function generate(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("radio", { name: new RegExp(`^${title}`) }).check();
  const started = Date.now();
  await page.getByRole("button", { name: "Generar guía" }).click();
  await expect(page.getByText(`Guía de ${title} lista.`)).toBeVisible();
  const seconds = (Date.now() - started) / 1000;
  const url = await page.locator('[data-channel="email"] a').getAttribute("href");
  return { url, seconds };
}
