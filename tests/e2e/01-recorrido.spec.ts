import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { accessible, capture, record } from "./helpers";

// Recorrido del reto, en móvil y desde una sesión limpia: elegir o adjuntar una póliza, generar la guía con IA y leerla.
// El modelo se reproduce con respuestas reales grabadas (POLIZA_MODELO=fixture); la generación real se mide en evidence/.
const CATALOGO = [
  { id: "celu-seguro", title: "Celu Seguro", pendiente: /vigencia/i, paso: { texto: /denuncia/i, plazo: /3 días/, desde: /ocurrid/i } },
  { id: "proteccion-tarjetas-plus", title: "Protección de Tarjetas Plus", pendiente: /transferencias/i, paso: { texto: /denuncia/i, plazo: /48 horas/, desde: /siniestro|percatado/i } },
  { id: "efectivo-protegido", title: "Efectivo Protegido", pendiente: /suma asegurada|zona|prima/i, paso: { texto: /informa|avisa/i, plazo: /3 días/, desde: /ocurrid/i } },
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

/** Sin clics: «Qué hago ahora» arriba con su primer paso, y qué cubre y qué no cubre en frases completas, dentro de la primera pantalla. */
async function tresRespuestasALaVista(page: Page) {
  const alto = page.viewportSize()?.height ?? 740;
  const bloque = page.locator('[data-respuesta="que-hacer"]');
  await expect(bloque).toBeVisible();
  const primerPaso = (await bloque.locator("li").count()) > 0 ? bloque.locator("li").first() : bloque.locator("p").first();
  const paso = await primerPaso.boundingBox();
  expect(paso && paso.y + paso.height, "el primer paso queda bajo el pliegue").toBeLessThanOrEqual(alto);
  for (const r of ["cubre", "no-cubre"]) {
    const caja = page.locator(`[data-respuesta="${r}"]`);
    await expect(caja).toBeVisible();
    const borde = await caja.boundingBox();
    expect(borde && borde.y, `«${r}» empieza bajo el pliegue`).toBeLessThan(alto);
    expect((await caja.locator("p").first().innerText()).split(" ").length).toBeGreaterThanOrEqual(4);
  }
}

/** Cada enlace de cita que emite la guía abre su fuente con la cita literal. */
async function todasLasCitasAbren(page: Page, minimo = 6) {
  const enlaces = await page.locator('a[href*="/fuente/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href") ?? ""))]);
  expect(enlaces.length).toBeGreaterThanOrEqual(minimo);
  for (const href of enlaces) {
    const res = await page.request.get(href);
    expect(res.status(), `cita rota: ${href}`).toBe(200);
    expect(await res.text(), `sin cita literal: ${href}`).toContain("data-quote");
  }
  return enlaces.length;
}

for (const doc of CATALOGO) {
  test(`${doc.title}: elegir, generar con IA y leer las tres respuestas con sus fuentes`, async ({ browser }) => {
    const contexto = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    const page = await contexto.newPage();
    const segundos = await generar(page, doc.title);
    await expect(page).toHaveURL(new RegExp(`/guia/${doc.id}/r[0-9a-f]{10}\\?generada=ahora`));
    await expect(page.getByRole("heading", { level: 1, name: doc.title })).toBeVisible();
    await expect(page.locator("[data-estado-guia]")).toHaveText(/Borrador con IA, no validado/);
    await expect(page.locator("[data-generacion]")).toContainText("Generada ahora con");
    const guia = new URL(page.url()).pathname;
    await tresRespuestasALaVista(page);
    await sinDesbordeHorizontal(page);
    await accessible(page);
    await capture(page, `${doc.id}-guia-primera-pantalla`);
    await record("tiempos.json", doc.id, { segundosHastaVerLaGuia: Number(segundos.toFixed(2)), condiciones: "next start local, respuesta grabada del modelo, Chromium 360 px" });

    // Los pasos llevan su plazo y desde cuándo corre, con las palabras del documento.
    // El paso clave está arriba: verificado con su plazo y disparador, o —si la IA lo omitió— como «no pudimos confirmar» con la cita que trae el plazo.
    const pasoClave = page.locator('[data-respuesta="que-hacer"] li', { hasText: doc.paso.texto }).first();
    await expect(pasoClave, "el paso clave está entre los primeros").toBeVisible();
    if ((await pasoClave.getAttribute("data-status")) === "verified") {
      await expect(pasoClave.locator("[data-plazo]")).toContainText(doc.paso.plazo);
      await expect(pasoClave.locator("[data-plazo]")).toContainText(doc.paso.desde);
    } else {
      await expect(pasoClave).toContainText("No pudimos confirmar este paso");
      await expect(pasoClave.locator("q")).toContainText(doc.paso.plazo.source.replace(/\\/g, "").split(" ")[0]!);
    }
    if (doc.id === "proteccion-tarjetas-plus") await expect(page.locator('[data-respuesta="que-hacer"] li').first()).toContainText(/bloquea.*inmediato/i);
    // La ficha estándar del tipo de producto: cada pregunta queda respondida con su cita o marcada, nunca omitida en silencio.
    await page.locator("[data-ficha] summary").click();
    const ficha = page.locator("[data-ficha] li");
    expect(await ficha.count()).toBeGreaterThanOrEqual(8);
    for (const estado of await ficha.evaluateAll((ls) => ls.map((l) => l.getAttribute("data-estado")))) expect(["respondida", "pendiente", "sin-respuesta"]).toContain(estado);
    await expect(page.locator('[data-ficha] li[data-estado="respondida"] a[href*="/fuente/"]').first()).toBeVisible();
    // Un dato en alerta no reaparece como cierto.
    if (doc.id === "efectivo-protegido") await expect(page.locator('[data-status="verified"]', { hasText: "00:00" })).toHaveCount(0);
    await record("citas.json", doc.id, { enlacesProbados: await todasLasCitasAbren(page) });

    // Lo que no se pudo confirmar se ve con su fuente, sin abrir nada.
    const pendientes = page.locator("#pendientes");
    await expect(pendientes).toBeVisible();
    await pendientes.locator("summary").click();
    await expect(pendientes).toContainText(doc.pendiente);
    await expect(pendientes.locator('a[href*="/fuente/"]').first()).toBeVisible();

    // La fuente de un monto o plazo abre la cita literal en su página.
    const frase = page.locator(".frase:visible, .paso[data-status='verified']", { hasText: /S\/ ?\d|\d+ (días|horas)/ }).first();
    const cifra = ((await frase.locator("p").first().innerText()).match(/\d[\d,.]*/) ?? [""])[0].replace(/[.,]/g, "");
    const fuentes = await frase.locator('a[href*="/fuente/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    const citas = await Promise.all(fuentes.map(async (h) => (await (await page.request.get(h)).text()).replace(/[.,]/g, "")));
    expect(citas.some((c) => c.includes(cifra)), "alguna cita del dato respalda la cifra").toBe(true);
    await frase.locator('a[href*="/fuente/"]').first().click();
    await expect(page.getByRole("heading", { level: 1, name: /^Fuente: / })).toBeVisible();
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

/** Sube archivos como lote desde la portada y espera a que todos terminen. Devuelve la página del lote. */
async function subirLote(page: Page, archivos: Parameters<ReturnType<Page["getByLabel"]>["setInputFiles"]>[0]) {
  await page.goto("/");
  await page.getByRole("radio", { name: /^Subir PDFs/ }).check();
  await page.getByLabel("Archivos PDF").setInputFiles(archivos);
  await page.getByLabel(/Confirmo que son PDF públicos o sintéticos/).check();
  await page.getByRole("button", { name: "Subir y generar guías" }).click();
  await page.waitForURL(/\/lote\/l[0-9a-f]{16}$/, { timeout: 60_000 });
  await expect(page.locator('[data-estado="subiendo"], [data-estado="en_cola"], [data-estado="procesando"]')).toHaveCount(0, { timeout: 60_000 });
  return new URL(page.url()).pathname;
}

test("subir 3 PDF en una acción: cada uno avanza por su cuenta, uno roto no detiene a los demás y otra sesión no ve nada", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: /^Subir PDFs/ }).check();
  await page.getByRole("button", { name: "Subir y generar guías" }).click();
  await expect(page.getByText("Elige entre 1 y 3 archivos PDF")).toBeVisible();
  const pdf = (ruta: string) => ({ name: ruta.split("/").pop()!, mimeType: "application/pdf", buffer: readFileSync(ruta) });
  const lote = await subirLote(page, [pdf("public/polizas/efectivo-protegido.pdf"), pdf("tests/fixtures/pdf/escaneado.pdf"), { name: "no-es-pdf.pdf", mimeType: "application/pdf", buffer: Buffer.from("no soy un pdf") }]);
  const fila = (i: number) => page.locator(`[data-trabajo="${i}"]`);
  await expect(fila(0)).toHaveAttribute("data-estado", "lista");
  await expect(fila(0)).toContainText("Guía lista");
  await expect(fila(1)).toHaveAttribute("data-estado", "revision");
  await expect(fila(1)).toContainText("No se pudo leer: páginas 1, 2");
  await expect(fila(2)).toHaveAttribute("data-estado", "revision");
  await expect(fila(2)).toContainText("no es un PDF");
  await expect(fila(2).getByRole("link", { name: "Abrir guía" })).toHaveCount(0);
  await accessible(page);
  await capture(page, "lote");

  // La guía de un PDF subido se abre desde el lote, con sus citas; el binario nunca se sirve.
  await fila(0).getByRole("link", { name: "Abrir guía" }).click();
  await expect(page).toHaveTitle(/^Guía de /);
  const guia = new URL(page.url()).pathname;
  const fuente = (await page.locator('a[href*="/fuente/"]').first().getAttribute("href")) ?? "";
  await todasLasCitasAbren(page);
  await expect(page.getByRole("link", { name: /Abrir el PDF original/ })).toHaveCount(0);
  const [, , documentId, revision] = guia.split("/");

  // El escaneado sin OCR configurado explica qué no se leyó y no inventa respuestas.
  await page.goto(lote);
  await fila(1).getByRole("link", { name: "Abrir guía" }).click();
  await expect(page.locator("[data-lectura]")).toContainText("No se pudo leer: páginas 1, 2");
  for (const r of ["cubre", "no-cubre", "que-hacer"]) await expect(page.locator(`[data-respuesta="${r}"]`)).toContainText("No se pudo confirmar");

  // Otra sesión no puede leer el lote, la guía, sus citas ni su revisión, ni generarla.
  const otra = await (await browser.newContext()).newPage();
  for (const url of [lote, guia, fuente, `/api/lotes/${lote.split("/")[2]}`, `/api/revisions/${documentId}/${revision}`, `/guia/${documentId}`]) {
    expect((await otra.request.get(url)).status(), `otra sesión abre ${url}`).toBe(404);
  }
  expect((await otra.request.post("/api/generations", { data: { documentId } })).status()).toBe(404);
  await otra.context().close();
});

test("PDF mixto subido: la página escaneada sin OCR queda señalada y no se inventa nada a partir de ella", async ({ page }) => {
  await subirLote(page, "tests/fixtures/pdf/mixto.pdf");
  await page.locator('[data-trabajo="0"]').getByRole("link", { name: "Abrir guía" }).click();
  await expect(page.locator("[data-lectura]")).toContainText("No se pudo leer: página 2");
  await expect(page.locator("#pendientes")).toContainText("Página 2 sin leer");
  await expect(page.locator(".frase a", { hasText: /p\. 2$/ })).toHaveCount(0);
  await expect(page.locator('.frase a[href*="/fuente/"]').first()).toHaveText(/p\. 1$/);
  await tresRespuestasALaVista(page);
  await capture(page, "adjunto-mixto");
  await todasLasCitasAbren(page, 1);
});

test("el lote se valida en el servidor y el catálogo no lista lo subido", async ({ request }) => {
  const crear = (data: unknown) => request.post("/api/lotes", { data });
  expect((await crear({ consentimiento: "no", archivos: [{ nombre: "a.pdf", bytes: 10 }] })).status()).toBe(400);
  expect((await crear({ consentimiento: "si", archivos: Array(4).fill({ nombre: "a.pdf", bytes: 10 }) })).status()).toBe(400);
  const grande = (await (await crear({ consentimiento: "si", archivos: [{ nombre: "grande.pdf", bytes: 11 * 1024 * 1024 }] })).json()) as { lote: string; trabajos: { estado: string; motivo: string }[] };
  expect(grande.trabajos[0]).toMatchObject({ estado: "revision", motivo: "Pesa más de 10 MB." });
  expect((await request.put(`/api/lotes/${grande.lote}/0?parte=0&partes=1`, { data: Buffer.alloc(5 * 1024 * 1024) })).status()).toBe(413);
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
