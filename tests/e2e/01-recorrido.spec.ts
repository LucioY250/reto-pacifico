import { expect, test } from "@playwright/test";
import { accessible, capture, DOCS, expected, fitsViewport, generate, openRow, record, revisionOf, rows, tab, TABS, type ApiRevision } from "./helpers";

const unescape = (s: string) => s.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">");

// R01–R07: por cada muestra, elegir, generar, revisar citas y alertas, compartir y abrir la revisión desde otra sesión.
for (const doc of DOCS) {
  test(`${doc.title}: generar, revisar, compartir y abrir la revisión exacta en sesión limpia`, async ({ page, browser, context, baseURL }) => {
    const external: string[] = [];
    page.on("request", (r) => {
      if (!r.url().startsWith(baseURL ?? "") && !r.url().startsWith("data:")) external.push(r.url());
    });

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Generar guía de una póliza" })).toBeVisible();
    await expect(page.getByText("Prototipo independiente")).toBeVisible();
    await page.getByRole("button", { name: "Generar guía" }).click();
    await expect(page.getByText("Elige una muestra para generar su guía.")).toBeVisible();
    await fitsViewport(page);
    await accessible(page);

    const { url, seconds } = await generate(page, doc.title);
    const revision = revisionOf(url);
    expect(url).toMatch(new RegExp(`/guia/${doc.id}/r[0-9a-f]{10}$`));
    const api = (await (await page.request.get(`/api/revisions/${doc.id}/${revision}`)).json()) as ApiRevision;
    const matrix = (await expected())[doc.id] ?? {};

    // Solo aparece el resultado de la muestra elegida.
    await expect(page.locator("[data-result]")).toHaveAttribute("data-result", doc.id);
    await expect(page.getByText("Muestra compartible")).toBeVisible();

    // Alertas esperadas, cada una con todas sus fuentes citadas.
    expect((await rows(page)).map((r) => r.id)).toEqual([...doc.alerts]);
    for (const id of doc.alerts) {
      const detail = await openRow(page, id);
      await expect(detail.getByText("Dato por verificar")).toBeVisible();
      for (const p of matrix[id]?.[1] ?? []) await expect(detail.getByRole("link", { name: new RegExp(`evidencia de .*página ${p}$`) }).first()).toBeVisible();
      await detail.getByRole("button", { name: "Volver a la lista" }).click();
    }
    await fitsViewport(page);
    await accessible(page);
    await capture(page, `${doc.id}-gestion-alertas`);

    // Panel de evidencias: el inventario y el estado de cada afirmación coinciden con la matriz esperada.
    await tab(page, /^Evidencias/).click();
    const panel = await rows(page);
    expect(panel.map((r) => r.id).sort()).toEqual(Object.keys(matrix).sort());
    for (const r of panel) expect(r.status, r.id).toBe(matrix[r.id]?.[0]);
    await fitsViewport(page);
    await capture(page, `${doc.id}-gestion-evidencias`);

    await tab(page, /^Vista/).click();
    await expect(page.frameLocator("iframe").getByRole("heading", { level: 1, name: doc.title })).toBeVisible();
    await fitsViewport(page);

    await tab(page, /^Revisión/).click();
    await record("tiempos.json", doc.id, {
      segundosHastaVerLaGuia: Number(seconds.toFixed(2)),
      detalleServidor: await page.locator("[data-seconds]").innerText(),
      condiciones: "next start local, Chromium headless 360 px, almacén vacío",
    });
    await fitsViewport(page);

    // Canales: dos vistas previas con el mismo enlace exacto, sin pedir contactos ni enviar nada.
    await tab(page, /^Compartir/).click();
    for (const channel of ["email", "whatsapp"]) await expect(page.locator(`[data-channel="${channel}"] a`)).toHaveAttribute("href", url);
    await expect(page.locator('input[type="email"], input[type="tel"], input[name*="correo" i], input[name*="telefono" i]')).toHaveCount(0);
    await fitsViewport(page);
    await accessible(page);
    await capture(page, `${doc.id}-canales`);

    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copiar enlace" }).click();
    await expect(page.getByText("Enlace copiado.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
    expect(external, "solicitudes a terceros").toEqual([]);

    // Otra sesión, sin estado: la URL de cada canal abre directamente la misma revisión.
    const clean = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    const guide = await clean.newPage();
    for (const channel of ["email", "whatsapp"]) {
      const response = await guide.goto((await page.locator(`[data-channel="${channel}"] a`).getAttribute("href")) ?? "");
      expect(response?.status()).toBe(200);
      await expect(guide.getByRole("heading", { level: 1, name: doc.title })).toBeVisible();
    }
    await expect(guide.getByText("Ejemplo de una póliza pública")).toBeVisible();
    await expect(guide.locator('input, form, [type="password"]')).toHaveCount(0);
    await expect(guide.locator("footer")).toContainText(revision);
    await expect(guide.getByRole("link", { name: "Abrir el PDF original" })).toBeVisible();
    await fitsViewport(guide);
    await accessible(guide);
    await capture(guide, `${doc.id}-guia`);

    // Los cinco bloques están a un toque, tienen contenido y muestran exactamente las afirmaciones de la revisión.
    const seen: string[] = [];
    for (const [section, name] of Object.entries(TABS)) {
      await tab(guide, name).click();
      await expect(tab(guide, name)).toHaveAttribute("aria-selected", "true");
      const list = await rows(guide);
      expect(list.length, section).toBeGreaterThan(0);
      expect(list.map((r) => r.id)).toEqual(api.snapshot.claims.filter((c) => c.section === section).map((c) => c.id));
      seen.push(...list.map((r) => r.id));
      await fitsViewport(guide);
    }
    expect(seen.sort()).toEqual(Object.keys(matrix).sort());

    // Los pendientes se indican junto a su bloque, no desaparecen, y la guía dice el texto de la revisión.
    for (const id of doc.alerts) {
      const claim = api.snapshot.claims.find((c) => c.id === id);
      await tab(guide, TABS[claim?.section ?? "cubre"]).click();
      const detail = await openRow(guide, id);
      await expect(guide.locator(`.lista [data-claim="${id}"]`)).toHaveAttribute("data-status", /missing|conflict/);
      await expect(detail.getByText("Dato por verificar")).toBeVisible();
      await expect(detail).toContainText(claim?.text ?? "sin texto");
      await fitsViewport(guide);
    }
    await capture(guide, `${doc.id}-guia-pendiente`);
    await guide.getByRole("button", { name: /^Volver a / }).click();

    // «Qué hacer» lleva al primer paso y mueve el foco al bloque.
    await guide.getByRole("button", { name: "Qué hacer", exact: true }).click();
    await expect(tab(guide, TABS["que-hacer"])).toHaveAttribute("aria-selected", "true");
    await expect(guide.locator("#panel-que-hacer")).toBeFocused();
    await expect(guide.locator(".lista [data-claim]").first().locator(".icono")).toHaveText("1");
    await capture(guide, `${doc.id}-guia-que-hacer`);

    // Trazabilidad: toda afirmación tiene cita en las páginas esperadas; cada enlace abre su cita literal y su página.
    const audit: Record<string, string[]> = {};
    for (const claim of api.snapshot.claims) {
      expect(claim.evidence.map((e) => e.page), `${claim.id}: páginas`).toEqual(matrix[claim.id]?.[1]);
      for (const e of claim.evidence) {
        const href = `/guia/${doc.id}/${revision}/fuente/${e.id}`;
        const html = await (await clean.request.get(href)).text();
        const section = /<section[^>]*id="(e[0-9a-f]{10})"[\s\S]*?<\/section>/.exec(html);
        expect(section?.[1], `${claim.id}: fuente enlazada`).toBe(e.id);
        expect(unescape(section?.[0] ?? "")).toContain(e.quote);
        expect(html).toContain(`.pdf#page=${e.page}"`);
        (audit[claim.id] ??= []).push(`p. ${e.page} → ${href}`);
      }
    }
    await record("citas.json", doc.id, audit);

    // La misma cita, a un toque desde la guía.
    const first = api.snapshot.claims.find((c) => c.id === doc.alerts[0]);
    await tab(guide, TABS[first?.section ?? "cubre"]).click();
    const detail = await openRow(guide, doc.alerts[0]);
    const cite = detail.getByRole("link", { name: new RegExp(`Fuente de «.+», página ${first?.evidence[0]?.page}$`) }).first();
    await cite.click();
    await expect(guide.getByRole("heading", { level: 1, name: /^Fuente: / })).toBeVisible();
    await expect(guide.locator("[data-quote]")).toHaveText(first?.evidence[0]?.quote ?? "sin cita");
    await fitsViewport(guide);
    await accessible(guide);
    await capture(guide, `${doc.id}-fuente`);
    const pdfLink = guide.getByRole("link", { name: `Abrir el PDF en la página ${first?.evidence[0]?.page}` });
    const pdf = await clean.request.get(((await pdfLink.getAttribute("href")) ?? "").split("#")[0] ?? "");
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");
    await guide.getByRole("link", { name: /^Volver a la guía/ }).click();
    await expect(guide.getByRole("heading", { level: 1, name: doc.title })).toBeVisible();

    // Sin pérdida de información a 320 px, y la ruta estable solo navega a la revisión vigente.
    await guide.setViewportSize({ width: 320, height: 640 });
    await guide.reload();
    await expect(guide.getByRole("heading", { level: 1, name: doc.title })).toBeVisible();
    await fitsViewport(guide);
    await tab(guide, TABS["no-cubre"]).click();
    expect((await rows(guide)).length).toBe(api.snapshot.claims.filter((c) => c.section === "no-cubre").length);
    await guide.goto(`/guia/${doc.id}`);
    await expect(guide).toHaveURL(url);
    await clean.close();
  });
}

test("escritorio: guía, fuente y gestión caben en la pantalla sin desplazarse", async ({ browser }) => {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await desktop.newPage();
  const { url } = await generate(page, "Protección de Tarjetas Plus");
  for (const name of [/^Alertas/, /^Evidencias/, /^Vista/, /^Compartir/, /^Revisión/]) {
    await tab(page, name).click();
    await fitsViewport(page);
  }
  await accessible(page);
  await capture(page, "escritorio-gestion");
  await page.goto(url);
  for (const name of Object.values(TABS)) {
    await tab(page, name).click();
    await expect(page.locator("[data-detail]")).toBeVisible();
    await fitsViewport(page);
  }
  await accessible(page);
  await capture(page, "escritorio-guia");
  await page.locator(".cita").first().click();
  await expect(page.getByRole("heading", { level: 1, name: /^Fuente: / })).toBeVisible();
  await fitsViewport(page);
  await desktop.close();
});

test("generar dos veces la misma muestra devuelve la misma revisión, sin duplicarla", async ({ page }) => {
  const first = await generate(page, "Celu Seguro");
  const second = await generate(page, "Celu Seguro");
  expect(second.url).toBe(first.url);
  await tab(page, /^Revisión/).click();
  await expect(page.getByText("ya existía: mismo PDF y mismas versiones")).toBeVisible();
});
