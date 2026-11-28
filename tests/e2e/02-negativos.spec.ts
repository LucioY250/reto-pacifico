import { expect, test, type Browser } from "@playwright/test";
import { createHash } from "node:crypto";
import { appendFile, copyFile, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { capture, claimId, fitsViewport, generate, openRow, revisionOf, tab, type ApiRevision } from "./helpers";

const mobile = (browser: Browser) => browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
const NO_GUIDE = ["Qué cubre", "Qué no cubre", "Ejemplo de una póliza pública"];
// Datos identificatorios del PDF original de Celu (nombre, DNI, IMEI, equipo, póliza), guardados como huella para no repetirlos aquí.
const PII = new Set(["9e005e25151f221b","f2c5c2522d48979a","fbe815df8cb4a1df","8235c034a4de9f2d","2a092838c6d1267f","ef797c8118f02dfb","893405996539f2c0","f165f1c8d02f3d00","c46f77dc141bcdfa"]);
const EMAIL = /[\w.+-]+@(?!grupopacifico)[\w-]+\.[\w.]+/i;
const huella = (s: string) => createHash("sha256").update(s.toUpperCase()).digest("hex").slice(0, 16);
function datoPersonal(texto: string) {
  const palabras = texto.match(/[\p{L}\d]+/gu) ?? [];
  return palabras.flatMap((p, i) => [p, `${p} ${palabras[i + 1] ?? ""}`]).find((p) => PII.has(huella(p))) ? "dato del PDF original" : EMAIL.exec(texto)?.[0] && "correo";
}
// Formatos reales de claves (OpenAI, LlamaParse, Vercel, Blob) y cabeceras con token: lo que nunca debe filtrarse.
const SECRET = /(sk-(proj-)?[A-Za-z0-9_-]{20,}|llx-[A-Za-z0-9]{20,}|vcp_[A-Za-z0-9]{20,}|vercel_blob_rw_[A-Za-z0-9_]{10,}|Bearer [A-Za-z0-9._-]{20,})/;

test("fallo de lectura: error recuperable, se conserva la selección y no aparece otra póliza", async ({ page }) => {
  await generate(page, "Celu Seguro");
  const file = ".e2e/polizas/efectivo-protegido.pdf";
  await appendFile(file, "alterado");
  try {
    await page.getByRole("button", { name: "Cambiar de muestra" }).click();
    await page.getByRole("radio", { name: /^Efectivo Protegido/ }).check();
    await page.getByRole("button", { name: "Generar guía" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Intenta de nuevo" })).toContainText("El archivo no coincide con la versión registrada de esta muestra.");
    await expect(page.getByRole("radio", { name: /^Efectivo Protegido/ })).toBeChecked();
    await expect(page.locator("[data-result]")).toHaveCount(0);
    await expect(page.getByText("Celu Seguro lista")).toHaveCount(0);
    await fitsViewport(page);
    await capture(page, "error-recuperable");
  } finally {
    await copyFile("public/polizas/efectivo-protegido.pdf", file);
  }
  await page.getByRole("button", { name: "Generar guía" }).click();
  await expect(page.locator("[data-result]")).toHaveAttribute("data-result", "efectivo-protegido");
  await expect(page.getByText("Muestra compartible")).toBeVisible();
});

test("la API solo acepta IDs del catálogo", async ({ request }) => {
  expect((await request.post("/api/generations", { data: { documentId: "otra-poliza" } })).status()).toBe(404);
  expect((await request.post("/api/generations", { data: { documentId: "celu-seguro", url: "https://example.com/x.pdf" } })).status()).toBe(400);
  expect((await request.post("/api/generations", { data: { documentId: "../../etc/passwd" } })).status()).toBe(400);
  expect((await request.post("/api/generations", { data: "no-json" })).status()).toBe(400);
});

test("una cita o revisión de otro documento no se resuelve", async ({ page, request }) => {
  const celu = (await generate(page, "Celu Seguro")).url;
  const tarjetas = (await generate(page, "Protección de Tarjetas Plus")).url;
  const tarjetasRev = revisionOf(tarjetas);
  await tab(page, /^Evidencias/).click();
  const compras = await claimId(page, "proteccion-tarjetas-plus", tarjetasRev, /compras|retiros?|robo de dinero/i);
  const detail = await openRow(page, compras);
  const evidence = await detail.locator('a[href*="/fuente/"]').first().getAttribute("href");
  const eid = evidence?.split("/").pop();

  expect((await request.get(evidence ?? "")).status()).toBe(200);
  expect((await request.get(`${celu}/fuente/${eid}`)).status()).toBe(404);
  expect((await request.get(`/guia/celu-seguro/${tarjetasRev}`)).status()).toBe(404);
  expect((await request.get(`/api/revisions/celu-seguro/${tarjetasRev}`)).status()).toBe(404);
  expect((await request.get("/guia/celu-seguro/r0000000000")).status()).toBe(404);

  const evaluation = { factId: compras, severity: "menor", before: null, after: null, evidence: "p. 1", reason: "prueba" };
  expect((await request.post(`/api/revisions/celu-seguro/${revisionOf(celu)}/evaluations`, { data: evaluation })).status()).toBe(422);

  await page.goto("/guia/celu-seguro/r0000000000");
  await expect(page.getByRole("heading", { level: 1, name: "Este enlace no está disponible" })).toBeVisible();
  for (const text of NO_GUIDE) await expect(page.getByText(text, { exact: true })).toHaveCount(0);
  await fitsViewport(page);
  await capture(page, "enlace-no-disponible");
});

test("evaluar una omisión con factId nulo no bloquea ni aprueba", async ({ page }) => {
  await generate(page, "Celu Seguro");
  await tab(page, /^Revisión/).click();
  await tab(page, /^Evaluar/).click();
  await fitsViewport(page);
  await expect(page.getByLabel("Qué se evalúa")).toHaveValue("");
  await page.getByLabel("Qué debería decir la guía").fill("Indicar el plazo de prescripción de 10 años.");
  await page.getByLabel("Evidencia (página y cita del documento)").fill("p. 17: «prescriben en el plazo de 10 años»");
  await page.getByLabel("Motivo").fill("Dato complementario que la guía no menciona.");
  await page.getByRole("button", { name: "Registrar evaluación" }).click();
  await expect(page.getByText("Evaluación registrada.")).toBeVisible();
  await expect(page.locator('[data-evaluation="omision"]')).toContainText("p. 17");
  await expect(page.getByText("Muestra compartible")).toBeVisible();
  await expect(page.getByText("No es una aprobación de Legal ni de Cumplimiento")).toBeVisible();
});

test("discrepancia bloqueante: la revisión compartida deja de mostrarse como válida, también desde el enlace directo y tras recargar", async ({ page, browser, request }) => {
  const { url } = await generate(page, "Protección de Tarjetas Plus");
  const api = (await (await request.get(`/api/revisions/proteccion-tarjetas-plus/${revisionOf(url)}`)).json()) as ApiRevision;
  const transferencias = await claimId(page, "proteccion-tarjetas-plus", revisionOf(url), /transferencias|compras|retiros?|robo de dinero/i);
  const evidence = `${url}/fuente/${api.snapshot.claims.find((c) => c.id === transferencias)?.evidence[0]?.id}`;
  const other = await mobile(browser);
  const shared = await other.newPage();
  await shared.goto(url);
  await expect(shared.locator('[data-respuesta="cubre"]')).toBeVisible();
  expect((await request.get(evidence)).status()).toBe(200);

  await tab(page, /^Evidencias/).click();
  const detail = await openRow(page, transferencias);
  await detail.getByRole("button", { name: "Evaluar esta afirmación" }).click();
  await expect(page.getByLabel("Qué se evalúa")).toHaveValue(transferencias);
  await page.getByLabel("Gravedad").selectOption("critica");
  await page.getByLabel("Qué debería decir la guía").fill("No afirmar la cobertura hasta resolver las causas con Legal.");
  await page.getByLabel("Evidencia (página y cita del documento)").fill("p. 1 incluye hurto; p. 6 no lo menciona.");
  await page.getByLabel("Motivo").fill("Discrepancia material entre certificado y resumen.");
  await page.getByRole("button", { name: "Registrar evaluación" }).click();

  await expect(page.getByText("Evaluación crítica registrada: la revisión quedó bloqueada.")).toBeVisible();
  await expect(page.getByText("Bloqueada: no se puede compartir")).toBeVisible();
  await expect(page.locator(`[data-evaluation="${transferencias}"]`)).toContainText("Error crítico");
  await expect(page.getByRole("link", { name: "Abrir guía" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copiar enlace" })).toHaveCount(0);
  await expect(tab(page, /^Evaluar/)).toHaveCount(0);
  await capture(page, "gestion-revision-bloqueada");
  await tab(page, /^Compartir/).click();
  await expect(page.getByText("Esta revisión no se puede compartir.")).toBeVisible();
  await expect(page.locator("[data-channel]")).toHaveCount(0);
  await tab(page, /^Vista/).click();
  await expect(page.locator("iframe")).toHaveCount(0);

  // Misma sesión que ya la tenía abierta: recargar no sirve una copia válida.
  await shared.reload();
  await expect(shared.getByRole("heading", { level: 1, name: "Esta guía de Protección de Tarjetas Plus está en revisión" })).toBeVisible();
  for (const text of NO_GUIDE) await expect(shared.getByText(text, { exact: true })).toHaveCount(0);
  await expect(shared.getByRole("tab")).toHaveCount(0);
  await expect(shared.getByRole("link", { name: "Abrir el PDF original" })).toBeVisible();
  await fitsViewport(shared);
  await capture(shared, "guia-bloqueada");
  await shared.goto(evidence);
  await expect(shared.getByRole("heading", { level: 1, name: /está en revisión$/ })).toBeVisible();
  await expect(shared.locator("[data-quote]")).toHaveCount(0);

  // API y ruta estable.
  expect(((await (await request.get(`/api/revisions/proteccion-tarjetas-plus/${revisionOf(url)}`)).json()) as ApiRevision).status).toBe("blocked");
  await shared.goto("/guia/proteccion-tarjetas-plus");
  await expect(shared.getByRole("heading", { level: 1, name: "Aún no hay una guía disponible de Protección de Tarjetas Plus" })).toBeVisible();

  // Regenerar no la desbloquea: el mismo PDF y las mismas versiones dan la misma revisión.
  await page.goto("/gestion");
  await page.getByRole("radio", { name: /^Protección de Tarjetas Plus/ }).check();
  await page.getByRole("button", { name: "Generar guía" }).click();
  await expect(page.getByText("Bloqueada: no se puede compartir")).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir guía" })).toHaveCount(0);
  await page.getByRole("button", { name: "Cambiar de muestra" }).click();
  await expect(page.getByText("La revisión de Protección de Tarjetas Plus está bloqueada: no hay una guía que compartir.")).toBeVisible();
  await expect(page.getByText("lista.")).toHaveCount(0);
  await other.close();
});

test("retirada: el enlace compartido muestra un aviso y no se sustituye en silencio", async ({ page, browser, request }) => {
  const { url } = await generate(page, "Efectivo Protegido");
  const other = await mobile(browser);
  const shared = await other.newPage();
  await shared.goto(url);
  await expect(shared.locator('[data-respuesta="cubre"]')).toBeVisible();

  await tab(page, /^Revisión/).click();
  await tab(page, /^Retirar/).click();
  await page.getByLabel("Motivo del retiro").fill("Prueba de retiro de una revisión compartida.");
  await page.getByRole("button", { name: "Retirar revisión" }).click();
  await expect(page.getByText("Revisión retirada: el enlace compartido ahora muestra un aviso.")).toBeVisible();
  await expect(page.getByText("Retirada", { exact: true })).toBeVisible();
  await tab(page, /^Compartir/).click();
  await expect(page.locator("[data-channel]")).toHaveCount(0);

  await shared.reload();
  await expect(shared).toHaveURL(url);
  await expect(shared.getByRole("heading", { level: 1, name: "Esta guía de Efectivo Protegido fue retirada" })).toBeVisible();
  for (const text of NO_GUIDE) await expect(shared.getByText(text, { exact: true })).toHaveCount(0);
  await expect(shared.getByRole("link", { name: "Abrir el PDF original" })).toBeVisible();
  await fitsViewport(shared);
  await capture(shared, "guia-retirada");
  expect(((await (await request.get(`/api/revisions/efectivo-protegido/${revisionOf(url)}`)).json()) as ApiRevision).status).toBe("withdrawn");

  // Una evaluación posterior no revive la revisión retirada.
  const evaluation = { factId: null, severity: "menor", before: null, after: null, evidence: "p. 2", reason: "prueba" };
  await request.post(`/api/revisions/efectivo-protegido/${revisionOf(url)}/evaluations`, { data: evaluation });
  await shared.reload();
  await expect(shared.getByRole("heading", { level: 1, name: /fue retirada$/ })).toBeVisible();
  await other.close();
});

test("ni la interfaz ni los artefactos exponen datos identificatorios o secretos", async ({ page, request }) => {
  const texts: Record<string, string> = {};
  // Celu sigue compartible; las otras dos quedaron bloqueada y retirada, y sus avisos tampoco deben filtrar nada.
  for (const [id, title] of [["celu-seguro", "Celu Seguro"], ["proteccion-tarjetas-plus", "Protección de Tarjetas Plus"], ["efectivo-protegido", "Efectivo Protegido"]] as const) {
    await page.goto("/gestion");
    await page.getByRole("radio", { name: new RegExp(`^${title}`) }).check();
    await page.getByRole("button", { name: "Generar guía" }).click();
    await expect(page.locator("[data-result]")).toHaveAttribute("data-result", id);
    const revision = (await page.locator("[data-revision]").textContent()) ?? "";
    for (const name of [/^Alertas/, /^Evidencias/, /^Revisión/]) {
      await tab(page, name).click();
      texts[`gestion ${id} ${name.source}`] = await page.content();
    }
    texts[`guia ${id}`] = await (await request.get(`/guia/${id}/${revision}`)).text();
    const api = await request.get(`/api/revisions/${id}/${revision}`);
    texts[`api ${id}`] = await api.text();
    for (const claim of ((await api.json()) as ApiRevision).snapshot.claims) {
      for (const e of claim.evidence) texts[`fuente ${id} ${e.id}`] = await (await request.get(`/guia/${id}/${revision}/fuente/${e.id}`)).text();
    }
  }
  for (const dir of [".e2e/data", "data", "evidence"]) {
    for (const entry of await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])) {
      if (entry.isFile() && /\.(json|jsonl|md)$/.test(entry.name)) texts[path.join(entry.parentPath, entry.name)] = await readFile(path.join(entry.parentPath, entry.name), "utf8");
    }
  }
  expect(Object.keys(texts).length).toBeGreaterThan(100);
  for (const [where, text] of Object.entries(texts)) {
    expect(datoPersonal(text), `${where} contiene un dato personal`).toBeFalsy();
    expect(SECRET.test(text), `${where} contiene un posible secreto`).toBe(false);
  }
});

test("aprobación: la guía pasa de borrador a validada solo con Legal y Cumplimiento, sobre la versión exacta", async ({ page, browser }) => {
  const { url } = await generate(page, "Celu Seguro");
  const lector = await (await mobile(browser)).newPage();
  await lector.goto(url);
  await expect(lector.locator("[data-estado-guia]")).toContainText("Borrador con IA, no validado");

  await tab(page, /^Revisión/).click();
  await tab(page, /^Aprobar/).click();
  await expect(page.locator('[data-revisar="pendientes"]')).toContainText("datos sin confirmar");
  // Lo no confirmado es el doble chequeo del equipo: cada dato con su motivo y su cita.
  await expect(page.locator("[data-doble-chequeo] li").first()).toBeVisible();
  await expect(page.locator('[data-doble-chequeo] a[href*="/fuente/"]').first()).toBeVisible();
  // La ficha estándar es para el equipo: cada pregunta respondida o marcada, nunca omitida en silencio.
  expect(await page.locator("[data-ficha] li").count()).toBeGreaterThanOrEqual(8);
  for (const estado of await page.locator("[data-ficha] li").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-estado")))) expect(["respondida", "pendiente", "sin-respuesta"]).toContain(estado);
  await page.getByRole("button", { name: "Aprobar como Legal" }).click();
  await expect(page.locator("[data-estado-aprobacion]")).toHaveText("Legal: aprobó · Cumplimiento: pendiente");
  await lector.reload();
  await expect(lector.locator("[data-estado-guia]")).toContainText("Aprobada por Legal; falta Cumplimiento");

  await page.getByRole("button", { name: "Aprobar como Cumplimiento" }).click();
  await expect(page.locator("[data-estado-aprobacion]")).toHaveText("Legal: aprobó · Cumplimiento: aprobó");
  await lector.reload();
  await expect(lector.locator("[data-estado-guia]")).toContainText("Validada por Legal y Cumplimiento");
  await capture(lector, "guia-validada");
  await lector.context().close();
});
