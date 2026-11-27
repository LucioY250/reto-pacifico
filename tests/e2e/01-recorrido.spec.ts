import { expect, test, type Page } from "@playwright/test";
import { accessible, capture, record } from "./helpers";

// Recorrido del reto, en móvil y desde una sesión limpia: elegir o adjuntar una póliza, generar la guía con IA y leerla.
// El modelo se reproduce con respuestas reales grabadas (POLIZA_MODELO=fixture); la generación real se mide en evidence/.
const CATALOGO = [
  { id: "celu-seguro", title: "Celu Seguro", pendiente: /vigencia/i },
  { id: "proteccion-tarjetas-plus", title: "Protección de Tarjetas Plus", pendiente: /transferencias/i },
  { id: "efectivo-protegido", title: "Efectivo Protegido", pendiente: /suma asegurada|zona|prima/i },
] as const;

async function sinDesbordeHorizontal(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

async function generar(page: Page, opcion: string) {
  await page.goto("/");
  await page.getByRole("radio", { name: new RegExp(`^${opcion}`) }).check();
  const inicio = Date.now();
  await page.getByRole("button", { name: "Generar guía" }).click();
  await page.waitForURL(/\/guia\/[a-z0-9-]+\/r[0-9a-f]{10}/, { timeout: 60_000 });
  await expect(page).toHaveTitle(/^Guía de /);
  return (Date.now() - inicio) / 1000;
}

/** Las tres respuestas caben en la primera pantalla, sin clics, y cada una es una frase completa. */
async function tresRespuestasALaVista(page: Page) {
  const alto = page.viewportSize()?.height ?? 740;
  for (const r of ["cubre", "no-cubre", "que-hacer"]) {
    const caja = page.locator(`[data-respuesta="${r}"]`);
    await expect(caja).toBeVisible();
    const borde = await caja.boundingBox();
    expect(borde && borde.y + borde.height, `«${r}» queda bajo el pliegue`).toBeLessThanOrEqual(alto);
    expect((await caja.locator("p").innerText()).split(" ").length).toBeGreaterThanOrEqual(4);
  }
}

for (const doc of CATALOGO) {
  test(`${doc.title}: elegir, generar con IA y leer las tres respuestas con sus fuentes`, async ({ browser }) => {
    const contexto = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    const page = await contexto.newPage();
    const segundos = await generar(page, doc.title);
    await expect(page).toHaveURL(new RegExp(`/guia/${doc.id}/r[0-9a-f]{10}\\?generada=ahora`));
    await expect(page.getByRole("heading", { level: 1, name: doc.title })).toBeVisible();
    await expect(page.locator("[data-estado-guia]")).toHaveText(/Borrador generado con IA · no validado/);
    await expect(page.locator("[data-generacion]")).toContainText("Generada ahora con");
    const guia = new URL(page.url()).pathname;
    await tresRespuestasALaVista(page);
    await sinDesbordeHorizontal(page);
    await accessible(page);
    await capture(page, `${doc.id}-guia-primera-pantalla`);
    await record("tiempos.json", doc.id, { segundosHastaVerLaGuia: Number(segundos.toFixed(2)), condiciones: "next start local, respuesta grabada del modelo, Chromium 360 px" });

    // Lo que no se pudo confirmar se ve con su fuente, sin abrir nada.
    const pendientes = page.locator("#pendientes");
    await expect(pendientes).toBeVisible();
    await expect(pendientes).toContainText(doc.pendiente);
    await expect(pendientes.locator('a[href*="/fuente/"]').first()).toBeVisible();

    // La fuente de un monto o plazo abre la cita literal en su página.
    const frase = page.locator(".frase", { hasText: /S\/ ?\d|\d+ (días|horas)/ }).first();
    const cifra = ((await frase.locator("p").innerText()).match(/\d[\d,.]*/) ?? [""])[0].replace(/[.,]/g, "");
    await frase.locator('a[href*="/fuente/"]').first().click();
    await expect(page.getByRole("heading", { level: 1, name: /^Fuente: / })).toBeVisible();
    const cita = (await page.locator("[data-quote]").innerText()).replace(/[.,]/g, "");
    expect(cita, "la cita respalda la cifra").toContain(cifra);
    await expect(page.getByRole("link", { name: /^Abrir el PDF en la página \d+$/ })).toBeVisible();
    await capture(page, `${doc.id}-fuente`);

    // Otra sesión: reutiliza la revisión guardada, sin volver a llamar al modelo.
    const otra = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true });
    const segunda = await otra.newPage();
    await generar(segunda, doc.title);
    await expect(segunda.locator("[data-generacion]")).toContainText("se reutilizó sin volver a llamar al modelo");
    expect(new URL(segunda.url()).pathname).toBe(guia);
    await otra.close();
    await contexto.close();
  });
}

test("PDF mixto adjuntado: la página escaneada sin OCR queda señalada y no se inventa nada a partir de ella", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: /^Adjuntar PDF de prueba/ }).check();
  await page.getByLabel("Archivo PDF").setInputFiles("tests/fixtures/pdf/mixto.pdf");
  await page.getByRole("button", { name: "Generar guía" }).click();
  await expect(page.getByText("Confirma que el PDF es público o sintético")).toBeVisible();
  await page.getByLabel(/Confirmo que es un PDF público o sintético/).check();
  await page.getByRole("button", { name: "Generar guía" }).click();
  await page.waitForURL(/\/guia\/carga-[0-9a-f]{12}\//, { timeout: 60_000 });
  await expect(page.locator("[data-lectura]")).toContainText("No se pudo leer: página 2");
  await expect(page.locator("#pendientes")).toContainText("Página 2 sin leer");
  await expect(page.locator(".frase a", { hasText: /p\. 2$/ })).toHaveCount(0);
  await expect(page.locator('.frase a[href*="/fuente/"]').first()).toHaveText(/p\. 1$/);
  await tresRespuestasALaVista(page);
  await capture(page, "adjunto-mixto");
  const pdf = await page.request.get((await page.getByRole("link", { name: /Abrir el PDF original/ }).getAttribute("href")) ?? "");
  expect(pdf.headers()["cache-control"]).toContain("no-store");
  expect(pdf.headers()["x-robots-tag"]).toBe("noindex");
});

test("PDF escaneado sin OCR configurado: explica qué páginas no se leyeron y no muestra respuestas sin respaldo", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: /^Adjuntar PDF de prueba/ }).check();
  await page.getByLabel("Archivo PDF").setInputFiles("tests/fixtures/pdf/escaneado.pdf");
  await page.getByLabel(/Confirmo que es un PDF público o sintético/).check();
  await page.getByRole("button", { name: "Generar guía" }).click();
  await page.waitForURL(/\/guia\/carga-[0-9a-f]{12}\//, { timeout: 60_000 });
  await expect(page.locator("[data-lectura]")).toContainText("No se pudo leer: páginas 1, 2");
  for (const r of ["cubre", "no-cubre", "que-hacer"]) await expect(page.locator(`[data-respuesta="${r}"]`)).toContainText("No se pudo confirmar");
  await expect(page.locator(".frase", { hasText: /S\/ ?\d/ })).toHaveCount(0);
  await capture(page, "adjunto-escaneado");
});

test("adjuntar valida el archivo en el servidor y no lista los PDF subidos", async ({ request }) => {
  const enviar = (nombre: string, cuerpo: Buffer, consentimiento = "si") => request.post("/api/documents", { multipart: { file: { name: nombre, mimeType: "application/pdf", buffer: cuerpo }, consentimiento } });
  expect((await enviar("falso.pdf", Buffer.from("no soy un pdf"))).status()).toBe(415);
  expect((await enviar("vacio.pdf", Buffer.alloc(0))).status()).toBe(413);
  expect((await enviar("ok.pdf", Buffer.from("%PDF-1.4"), "no")).status()).toBe(400);
  const catalogo = (await (await request.get("/api/documents")).json()) as { documents: { id: string }[] };
  expect(catalogo.documents.map((d) => d.id).sort()).toEqual(["celu-seguro", "efectivo-protegido", "proteccion-tarjetas-plus"]);
});

test("escritorio: la guía generada se lee en una columna y la gestión sigue disponible", async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await contexto.newPage();
  await generar(page, "Protección de Tarjetas Plus");
  await tresRespuestasALaVista(page);
  await accessible(page);
  await capture(page, "escritorio-guia");
  await page.goto("/gestion");
  await expect(page.getByRole("heading", { level: 1, name: "Generar guía de una póliza" })).toBeVisible();
  await contexto.close();
});
