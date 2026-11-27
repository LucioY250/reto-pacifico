import { expect, test } from "@playwright/test";
import { accessible, capture, DOCS, expected, generate, noHorizontalScroll, record } from "./helpers";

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
    await noHorizontalScroll(page);
    await accessible(page);

    const { url, seconds } = await generate(page, doc.title);
    await record("tiempos.json", doc.id, {
      segundosHastaVerLaGuia: Number(seconds.toFixed(2)),
      detalleServidor: await page.locator("[data-seconds]").innerText(),
      condiciones: "next start local, Chromium headless 360 px, almacén vacío",
    });
    expect(url).toMatch(new RegExp(`/guia/${doc.id}/r[0-9a-f]{10}$`));

    // Solo aparece el resultado de la muestra elegida.
    await expect(page.locator("[data-result]")).toHaveAttribute("data-result", doc.id);
    await expect(page.getByText("Muestra compartible")).toBeVisible();

    // Alertas esperadas, con sus fuentes, y panel de evidencias completo contra la matriz.
    expect(await page.locator("[data-alert]").evaluateAll((els) => els.map((e) => e.getAttribute("data-alert")))).toEqual([...doc.alerts]);
    const matrix = (await expected())[doc.id] ?? {};
    const panel = page.locator("#t-evidencia").locator("xpath=..");
    expect((await panel.locator("[data-claim]").evaluateAll((els) => els.map((e) => e.getAttribute("data-claim")))).sort()).toEqual(Object.keys(matrix).sort());
    for (const [id, [status, pages]] of Object.entries(matrix)) {
      const row = panel.locator(`[data-claim="${id}"]`);
      await expect(row.getByText(status === "verified" ? "Verificado" : "Dato por verificar")).toBeVisible();
      for (const p of pages) await expect(row.getByRole("link", { name: new RegExp(`^Evidencia de .*página ${p}$`) }).first()).toBeVisible();
    }
    await noHorizontalScroll(page);
    await accessible(page);
    await capture(page, `${doc.id}-gestion`);

    // Canales: dos vistas previas con el mismo enlace exacto, sin pedir contactos ni enviar nada.
    for (const channel of ["email", "whatsapp"]) await expect(page.locator(`[data-channel="${channel}"] a`)).toHaveAttribute("href", url ?? "");
    await expect(page.locator('input[type="email"], input[type="tel"], input[name*="correo" i], input[name*="telefono" i]')).toHaveCount(0);
    await capture(page.locator("#t-compartir").locator("xpath=..").page(), `${doc.id}-canales`);

    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copiar enlace" }).click();
    await expect(page.getByText("Enlace copiado.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
    expect(external, "solicitudes a terceros").toEqual([]);

    // Otra sesión, sin estado: la URL abre directamente la misma revisión.
    const clean = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    const guide = await clean.newPage();
    for (const channel of ["email", "whatsapp"]) {
      const response = await guide.goto((await page.locator(`[data-channel="${channel}"] a`).getAttribute("href")) ?? "");
      expect(response?.status()).toBe(200);
      await expect(guide.getByRole("heading", { level: 1, name: doc.title })).toBeVisible();
    }
    await expect(guide.getByText("Ejemplo de una póliza pública")).toBeVisible();
    await expect(guide.locator('input, form, [type="password"]')).toHaveCount(0);
    const revision = (url ?? "").split("/").pop() ?? "";
    await expect(guide.locator("footer")).toContainText(revision);

    // Bloques requeridos presentes y con contenido; los pendientes se indican, no desaparecen.
    for (const [section, heading] of [["cubre", "Qué cubre"], ["no-cubre", "Qué no cubre"], ["condiciones", /^Condiciones, montos y plazos/], ["que-hacer", "Qué hacer"]] as const) {
      await expect(guide.getByRole("heading", { level: 2, name: heading })).toBeVisible();
      expect(await guide.locator(`#${section} [data-claim]`).count()).toBeGreaterThan(0);
    }
    await guide.getByText("Ver más detalle").click();
    for (const id of doc.alerts) {
      const item = guide.locator(`[data-claim="${id}"]`);
      await expect(item).toHaveAttribute("data-status", /missing|conflict/);
      await expect(item.getByText("Dato por verificar")).toBeVisible();
    }
    await noHorizontalScroll(guide);
    await accessible(guide);
    await capture(guide, `${doc.id}-guia`);

    // «Qué hacer» lleva al primer paso y mueve el foco al bloque.
    await guide.getByRole("link", { name: "Qué hacer", exact: true }).click();
    await expect(guide.locator("#que-hacer")).toBeInViewport();
    await expect(guide.locator("#que-hacer")).toBeFocused();
    await expect(guide.locator("#que-hacer [data-claim]").first()).toContainText("Paso 1");

    // Trazabilidad: toda afirmación tiene cita; cada cita abre su página y muestra el fragmento del PDF.
    const snapshot = ((await (await clean.request.get(`/api/revisions/${doc.id}/${revision}`)).json()) as { snapshot: { claims: { id: string; evidence: { id: string; page: number; quote: string }[] }[] } }).snapshot;
    const unescape = (s: string) => s.replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
    const claims = await guide.locator("[data-claim]").evaluateAll((els) => els.map((e) => ({ id: e.getAttribute("data-claim"), links: [...e.querySelectorAll(".citas a")].map((a) => ({ href: a.getAttribute("href"), name: a.getAttribute("aria-label") })) })));
    const audit: Record<string, string[]> = {};
    for (const claim of claims) {
      const pages = matrix[claim.id ?? ""]?.[1] ?? [];
      expect(claim.links.length, `${claim.id}: citas`).toBe(pages.length);
      for (const [i, link] of claim.links.entries()) {
        expect(link.name).toMatch(new RegExp(`^Fuente de «.+»: \\p{L}+, página ${pages[i]}$`, "u"));
        // La fuente enlazada es la primera sección de la página y trae su cita literal y su página.
        const eid = (link.href ?? "").split("/").pop() ?? "";
        const evidence = snapshot.claims.find((c) => c.id === claim.id)?.evidence.find((e) => e.id === eid);
        expect(evidence?.page, `${claim.id}: página de ${eid}`).toBe(pages[i]);
        const html = await (await clean.request.get(link.href ?? "")).text();
        const section = /<section[^>]*id="(e[0-9a-f]{10})"[\s\S]*?<\/section>/.exec(html);
        expect(section?.[1]).toBe(eid);
        expect(section?.[0]).toContain(`#page=${pages[i]}`);
        expect(unescape(section?.[0] ?? "")).toContain(evidence?.quote ?? "sin cita");
        (audit[claim.id ?? ""] ??= []).push(`p. ${pages[i]} → ${link.href}`);
      }
    }
    await record("citas.json", doc.id, audit);

    const first = guide.locator(`[data-claim="${doc.alerts[0]}"] .citas a`).first();
    await first.click();
    await expect(guide.getByRole("heading", { level: 1, name: /^Fuente: / })).toBeVisible();
    await expect(guide.locator("[data-quote]").first()).not.toBeEmpty();
    await noHorizontalScroll(guide);
    await accessible(guide);
    await capture(guide, `${doc.id}-fuente`);
    const pdfLink = guide.getByRole("link", { name: /^Abrir el PDF original en la página \d+$/ }).first();
    const pdf = await clean.request.get(((await pdfLink.getAttribute("href")) ?? "").split("#")[0] ?? "");
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");
    await guide.getByRole("link", { name: /^Volver a la guía/ }).click();
    await expect(guide.getByRole("heading", { level: 1, name: doc.title })).toBeVisible();

    // Sin pérdida de información a 320 px, y la ruta estable solo navega a la revisión vigente.
    await guide.setViewportSize({ width: 320, height: 640 });
    await guide.reload();
    await expect(guide.getByRole("heading", { level: 1, name: doc.title })).toBeVisible();
    await noHorizontalScroll(guide);
    await guide.goto(`/guia/${doc.id}`);
    await expect(guide).toHaveURL(url ?? "");
    await clean.close();
  });
}

test("generar dos veces la misma muestra devuelve la misma revisión, sin duplicarla", async ({ page }) => {
  const first = await generate(page, "Celu Seguro");
  const second = await generate(page, "Celu Seguro");
  expect(second.url).toBe(first.url);
  await expect(page.getByText("ya existía: mismo PDF y mismas versiones")).toBeVisible();
});
