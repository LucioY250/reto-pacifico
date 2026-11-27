import { expect, test, type Browser } from "@playwright/test";
import { appendFile, copyFile, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { capture, generate } from "./helpers";

const mobile = (browser: Browser) => browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
const NO_GUIDE = ["Qué cubre", "Qué no cubre", "Ejemplo de una póliza pública"];
// Datos identificatorios que el PDF de Celu Seguro trae y que la guía nunca debe copiar.
const PII = ["Lengua", "Torrese", "Bedoya", "PRUEBA@GMAIL", "123456789123456", "NOMBRE NOMBRE", "12345678", "IPHONE", "[NUMDOCIDEN]", "1000001429"];
const SECRET = /(api[_-]?key|secret|password|bearer |authorization|sk-[a-z0-9]{8})/i;

test("fallo de lectura: error recuperable, se conserva la selección y no aparece otra póliza", async ({ page }) => {
  await generate(page, "Celu Seguro");
  const file = ".e2e/polizas/efectivo-protegido.pdf";
  await appendFile(file, "alterado");
  try {
    await page.getByRole("radio", { name: /^Efectivo Protegido/ }).check();
    await page.getByRole("button", { name: "Generar guía" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Intenta de nuevo" })).toContainText("El archivo no coincide con la versión registrada de esta muestra.");
    await expect(page.getByRole("radio", { name: /^Efectivo Protegido/ })).toBeChecked();
    await expect(page.locator("[data-result]")).toHaveCount(0);
    await expect(page.getByText("Celu Seguro lista")).toHaveCount(0);
    await capture(page, "error-recuperable");
  } finally {
    await copyFile("public/polizas/efectivo-protegido.pdf", file);
  }
  await page.getByRole("button", { name: "Generar guía" }).click();
  await expect(page.getByText("Guía de Efectivo Protegido lista.")).toBeVisible();
  await expect(page.locator("[data-result]")).toHaveAttribute("data-result", "efectivo-protegido");
});

test("la API solo acepta IDs del catálogo", async ({ request }) => {
  expect((await request.post("/api/generations", { data: { documentId: "otra-poliza" } })).status()).toBe(404);
  expect((await request.post("/api/generations", { data: { documentId: "celu-seguro", url: "https://example.com/x.pdf" } })).status()).toBe(400);
  expect((await request.post("/api/generations", { data: { documentId: "../../etc/passwd" } })).status()).toBe(400);
  expect((await request.post("/api/generations", { data: "no-json" })).status()).toBe(400);
});

test("una cita o revisión de otro documento no se resuelve", async ({ page, request }) => {
  const celu = (await generate(page, "Celu Seguro")).url ?? "";
  const tarjetas = (await generate(page, "Protección de Tarjetas Plus")).url ?? "";
  const tarjetasRev = tarjetas.split("/").pop();
  const evidence = await page.locator('[data-claim="cob-compras-locales"] a[href*="/fuente/"]').first().getAttribute("href");
  const eid = evidence?.split("/").pop();

  expect((await request.get(evidence ?? "")).status()).toBe(200);
  expect((await request.get(`${celu}/fuente/${eid}`)).status()).toBe(404);
  expect((await request.get(`/guia/celu-seguro/${tarjetasRev}`)).status()).toBe(404);
  expect((await request.get(`/api/revisions/celu-seguro/${tarjetasRev}`)).status()).toBe(404);
  expect((await request.get("/guia/celu-seguro/r0000000000")).status()).toBe(404);

  const evaluation = { factId: "cob-compras-locales", severity: "menor", before: null, after: null, evidence: "p. 1", reason: "prueba" };
  expect((await request.post(`/api/revisions/celu-seguro/${celu.split("/").pop()}/evaluations`, { data: evaluation })).status()).toBe(422);

  await page.goto("/guia/celu-seguro/r0000000000");
  await expect(page.getByRole("heading", { level: 1, name: "Este enlace no está disponible" })).toBeVisible();
  for (const text of NO_GUIDE) await expect(page.getByText(text, { exact: true })).toHaveCount(0);
  await capture(page, "enlace-no-disponible");
});

test("evaluar una omisión con factId nulo no bloquea ni aprueba", async ({ page }) => {
  await generate(page, "Celu Seguro");
  await page.getByText("Registrar una omisión").click();
  const form = page.locator("form").filter({ hasText: "Qué debería decir la guía" });
  await form.getByLabel("Qué debería decir la guía").fill("Indicar que el contrato se extingue a los 90 días de impago.");
  await form.getByLabel("Evidencia (página y cita del documento)").fill("p. 6: «Transcurridos noventa (90) días…»");
  await form.getByLabel("Motivo").fill("Dato complementario que la guía no menciona.");
  await form.getByRole("button", { name: "Registrar evaluación" }).click();
  await expect(page.getByText("Evaluación registrada.")).toBeVisible();
  await expect(page.locator('[data-evaluation="omision"]')).toContainText("p. 6");
  await expect(page.getByText("Muestra compartible")).toBeVisible();
  await expect(page.getByText("No es una aprobación de Legal ni de Cumplimiento")).toBeVisible();
});

test("discrepancia bloqueante: la revisión compartida deja de mostrarse como válida, también desde el enlace directo y tras recargar", async ({ page, browser, request }) => {
  const { url } = await generate(page, "Protección de Tarjetas Plus");
  const other = await mobile(browser);
  const shared = await other.newPage();
  await shared.goto(url ?? "");
  await expect(shared.getByRole("heading", { level: 2, name: "Qué cubre" })).toBeVisible();
  const evidence = await shared.locator('[data-claim="cob-transferencias"] .citas a').first().getAttribute("href");

  const row = page.locator("#t-evidencia").locator("xpath=..").locator('[data-claim="cob-transferencias"]');
  await row.getByText("Evaluar esta afirmación").click();
  await row.getByLabel("Gravedad").selectOption("critica");
  await row.getByLabel("Texto propuesto (después)").fill("No afirmar la cobertura hasta resolver las causas con Legal.");
  await row.getByLabel("Evidencia (página y cita del documento)").fill("p. 1 incluye hurto; p. 6 no lo menciona.");
  await row.getByLabel("Motivo").fill("Discrepancia material entre certificado y resumen.");
  await row.getByRole("button", { name: "Registrar evaluación" }).click();

  await expect(page.getByText("Evaluación crítica registrada: la revisión quedó bloqueada.")).toBeVisible();
  await expect(page.getByText("Bloqueada: no se puede compartir")).toBeVisible();
  await expect(page.getByText("Esta revisión no se puede compartir.")).toBeVisible();
  await expect(page.locator("[data-channel]")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Abrir guía del asegurado" })).toHaveCount(0);
  await expect(page.locator('[data-evaluation="cob-transferencias"]')).toContainText("Error crítico");
  await capture(page, "gestion-revision-bloqueada");

  // Misma sesión que ya la tenía abierta: recargar no sirve una copia válida.
  await shared.reload();
  await expect(shared.getByRole("heading", { level: 1, name: "Esta guía de Protección de Tarjetas Plus está en revisión" })).toBeVisible();
  for (const text of NO_GUIDE) await expect(shared.getByText(text, { exact: true })).toHaveCount(0);
  await expect(shared.getByRole("link", { name: "Abrir el PDF original" })).toBeVisible();
  await capture(shared, "guia-bloqueada");
  await shared.goBack().catch(() => null);
  await shared.goto(evidence ?? "");
  await expect(shared.getByRole("heading", { level: 1, name: /está en revisión$/ })).toBeVisible();
  await expect(shared.locator("[data-quote]")).toHaveCount(0);

  // Sesión nueva, API y ruta estable.
  expect(((await (await request.get(`/api/revisions/proteccion-tarjetas-plus/${url?.split("/").pop()}`)).json()) as { status: string }).status).toBe("blocked");
  await shared.goto("/guia/proteccion-tarjetas-plus");
  await expect(shared.getByRole("heading", { level: 1, name: "Aún no hay una guía disponible de Protección de Tarjetas Plus" })).toBeVisible();

  // Regenerar no la desbloquea: el mismo PDF y las mismas versiones dan la misma revisión.
  await page.goto("/");
  await page.getByRole("radio", { name: /^Protección de Tarjetas Plus/ }).check();
  await page.getByRole("button", { name: "Generar guía" }).click();
  await expect(page.getByText("La revisión de Protección de Tarjetas Plus está bloqueada: no hay una guía que compartir.")).toBeVisible();
  await expect(page.getByText("Bloqueada: no se puede compartir")).toBeVisible();
  await expect(page.getByText("lista.")).toHaveCount(0);
  await expect(page.locator("[data-channel]")).toHaveCount(0);
  await other.close();
});

test("retirada: el enlace compartido muestra un aviso y no se sustituye en silencio", async ({ page, browser, request }) => {
  const { url } = await generate(page, "Efectivo Protegido");
  const other = await mobile(browser);
  const shared = await other.newPage();
  await shared.goto(url ?? "");
  await expect(shared.getByRole("heading", { level: 2, name: "Qué cubre" })).toBeVisible();

  await page.getByText("Retirar esta revisión").click();
  await page.getByLabel("Motivo del retiro").fill("Prueba de retiro de una revisión compartida.");
  await page.getByRole("button", { name: "Retirar revisión" }).click();
  await expect(page.getByText("Revisión retirada: el enlace compartido ahora muestra un aviso.")).toBeVisible();
  await expect(page.getByText("Retirada", { exact: true })).toBeVisible();
  await expect(page.locator("[data-channel]")).toHaveCount(0);

  await shared.reload();
  await expect(shared).toHaveURL(url ?? "");
  await expect(shared.getByRole("heading", { level: 1, name: "Esta guía de Efectivo Protegido fue retirada" })).toBeVisible();
  for (const text of NO_GUIDE) await expect(shared.getByText(text, { exact: true })).toHaveCount(0);
  await expect(shared.getByRole("link", { name: "Abrir el PDF original" })).toBeVisible();
  await capture(shared, "guia-retirada");
  expect(((await (await request.get(`/api/revisions/efectivo-protegido/${url?.split("/").pop()}`)).json()) as { status: string }).status).toBe("withdrawn");

  // Una evaluación posterior no revive la revisión retirada.
  const evaluation = { factId: null, severity: "menor", before: null, after: null, evidence: "p. 2", reason: "prueba" };
  await request.post(`/api/revisions/efectivo-protegido/${url?.split("/").pop()}/evaluations`, { data: evaluation });
  await shared.reload();
  await expect(shared.getByRole("heading", { level: 1, name: /fue retirada$/ })).toBeVisible();
  await other.close();
});

test("ni la interfaz ni los artefactos exponen datos identificatorios o secretos", async ({ page, request }) => {
  const texts: Record<string, string> = {};
  // Celu sigue compartible; las otras dos quedaron bloqueada y retirada, y sus avisos tampoco deben filtrar nada.
  for (const [id, title] of [["celu-seguro", "Celu Seguro"], ["proteccion-tarjetas-plus", "Protección de Tarjetas Plus"], ["efectivo-protegido", "Efectivo Protegido"]] as const) {
    await page.goto("/");
    await page.getByRole("radio", { name: new RegExp(`^${title}`) }).check();
    await page.getByRole("button", { name: "Generar guía" }).click();
    await expect(page.locator("[data-result]")).toHaveAttribute("data-result", id);
    const revision = (await page.locator("#t-revision").locator("xpath=..").locator("code").first().innerText()).trim();
    texts[`gestion ${id}`] = await page.content();
    texts[`guia ${id}`] = await (await request.get(`/guia/${id}/${revision}`)).text();
    texts[`api ${id}`] = await (await request.get(`/api/revisions/${id}/${revision}`)).text();
    for (const href of await page.locator('a[href*="/fuente/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href") ?? ""))])) {
      texts[href] = await (await request.get(href)).text();
    }
  }
  for (const dir of [".e2e/data", "data", "evidence"]) {
    for (const entry of await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])) {
      if (entry.isFile() && /\.(json|jsonl|md)$/.test(entry.name)) texts[path.join(entry.parentPath, entry.name)] = await readFile(path.join(entry.parentPath, entry.name), "utf8");
    }
  }
  expect(Object.keys(texts).length).toBeGreaterThan(100);
  for (const [where, text] of Object.entries(texts)) {
    for (const pii of PII) expect(text.includes(pii), `${where} contiene «${pii}»`).toBe(false);
    expect(SECRET.test(text), `${where} contiene un posible secreto`).toBe(false);
  }
});
