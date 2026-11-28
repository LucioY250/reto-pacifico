// Reglas de aceptación de lo que propone el modelo: lo que el E2E no aísla.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { aplicarJuicio, opcionesDe, veredictoDeJev } from "../../src/lib/juez.ts";
import { aceptar, bloquearAlertas, cotejar, plazoCorto, verificarPropuesta, type Propuesta } from "../../src/lib/modelo.ts";
import { joinBlocks, type Page } from "../../src/lib/pdf.ts";
import type { Claim } from "../../src/lib/schema.ts";

const pagina = (n: number, ...lineas: string[]): Page => {
  const blocks = lineas.map((text, i) => ({ id: `p${n}-b${i}`, page: n, x: 50, y: 700 - i * 14, w: 300, text }));
  return { page: n, width: 595, printedLabel: null, blocks, ...joinBlocks(blocks) };
};
const pages = [pagina(1, "SUMA ASEGURADA S/ 3000", "Deducible: 35% restado de la Suma Asegurada.", "Nombre: Jorge Pérez DNI 12345678"), pagina(2, "Vigencia: 21/02/2024", "Prima comercial: XXX")];
type Hecho = Propuesta["hechos"][number];
const hecho = (h: Partial<Hecho>): Hecho => ({ seccion: "cubre", etiqueta: "Suma asegurada", texto: "La suma asegurada es S/ 3,000.", dato: "S/ 3,000", critico: true, estado: "verificado", motivo: null, plazo: null, desde: null, fuentes: [{ bloques: ["p1-b0"], cita: "SUMA ASEGURADA S/ 3000" }], ...h });
const esClaim = (x: ReturnType<typeof aceptar>): x is Claim => "id" in x;

test("acepta una frase cuya cifra está en la cita literal", () => {
  const r = aceptar(hecho({}), "suma", pages, "r0000000000");
  assert.ok(esClaim(r));
  assert.equal(r.status, "verified");
  assert.equal(r.evidence[0]?.page, 1);
  assert.equal(r.dato, "S/ 3,000");
});

test("descarta una cifra que no está en ninguna cita", () => {
  const r = aceptar(hecho({ texto: "La suma asegurada es S/ 5,000." }), "suma", pages, "r0000000000");
  assert.ok(!esClaim(r) && r.motivo.includes("5000"));
});

test("descarta una cita que no aparece tal cual; un bloque inexistente solo sirve si la cita está literal en el documento", () => {
  assert.ok(!esClaim(aceptar(hecho({ fuentes: [{ bloques: ["p1-b0"], cita: "SUMA ASEGURADA S/ 5000" }] }), "x", pages, "r0000000000")));
  assert.ok(!esClaim(aceptar(hecho({ fuentes: [{ bloques: ["p9-b0"], cita: "SUMA ASEGURADA S/ 5000" }] }), "x", pages, "r0000000000")));
  const ubicada = aceptar(hecho({ fuentes: [{ bloques: ["p9-b0"], cita: "SUMA ASEGURADA S/ 3000" }] }), "x", pages, "r0000000000");
  assert.ok(esClaim(ubicada));
  assert.deepEqual(ubicada.evidence.map((e) => [e.page, e.blockIds]), [[1, ["p1-b0"]]]);
});

test("descarta citas con datos personales", () => {
  const r = aceptar(hecho({ texto: "Figura un nombre.", dato: null, fuentes: [{ bloques: ["p1-b2"], cita: "Nombre: Jorge Pérez DNI 12345678" }] }), "x", pages, "r0000000000");
  assert.ok(!esClaim(r));
});

test("un dato pendiente no puede afirmar un monto ni una fecha", () => {
  const conValor = aceptar(hecho({ estado: "falta", texto: "La prima es S/ 3,000.", motivo: "Sin completar", fuentes: [{ bloques: ["p1-b0"], cita: "SUMA ASEGURADA S/ 3000" }] }), "x", pages, "r0000000000");
  assert.ok(!esClaim(conValor));
  const neutro = aceptar(hecho({ estado: "falta", texto: "La prima no figura en este documento.", dato: "XXX", motivo: "Campo sin completar", fuentes: [{ bloques: ["p2-b1"], cita: "Prima comercial: XXX" }] }), "x", pages, "r0000000000");
  assert.ok(esClaim(neutro));
  assert.equal(neutro.status, "missing");
  assert.equal(neutro.dato, null);
});

test("un conflicto con una sola fuente queda como faltante, no como verificado", () => {
  const r = aceptar(hecho({ estado: "conflicto", texto: "La vigencia no coincide.", dato: null, motivo: "Discrepa", fuentes: [{ bloques: ["p2-b0"], cita: "Vigencia: 21/02/2024" }] }), "x", pages, "r0000000000");
  assert.ok(esClaim(r));
  assert.equal(r.status, "missing");
});

test("acepta una cita de tabla en el orden en que el modelo lista los bloques", () => {
  const tabla = [pagina(1, "Compras no reconocidas", "S/ 5,000 Sin deducible", "en locales comerciales.")];
  const r = aceptar(hecho({ texto: "Compras no reconocidas en locales comerciales: hasta S/ 5,000.", dato: null, fuentes: [{ bloques: ["p1-b0", "p1-b2", "p1-b1"], cita: "Compras no reconocidas en locales comerciales. S/ 5,000" }] }), "x", tabla, "r0000000000");
  assert.ok(esClaim(r));
});

test("el verificador descarta un valor en disputa y añade la alerta que el modelo omitió", () => {
  const regla: Claim = {
    id: "vigencia",
    section: "condiciones",
    label: "Vigencia del seguro",
    critical: true,
    status: "conflict",
    text: "La vigencia no coincide entre páginas.",
    reason: "Las fuentes no coinciden.",
    evidence: [
      { id: "e0000000001", page: 2, printedLabel: null, blockIds: ["p2-b0"], quote: "Vigencia: 21/02/2024" },
      { id: "e0000000002", page: 4, printedLabel: null, blockIds: ["p4-b0"], quote: "Inicio de vigencia: 21/02/2023" },
    ],
  };
  const afirma = aceptar(hecho({ seccion: "condiciones", etiqueta: "Vigencia", texto: "Estás cubierto desde el 21/02/2024.", dato: null, fuentes: [{ bloques: ["p2-b0"], cita: "Vigencia: 21/02/2024" }] }), "vig", pages, "r0000000000");
  assert.ok(esClaim(afirma));
  const v = cotejar({ resumen: { cubre: null, "no-cubre": null, "que-hacer": null }, claims: [afirma], descartados: [] }, [regla], "r0000000000");
  assert.equal(v.claims.some((c) => c.id === "vig"), false);
  assert.equal(v.claims.find((c) => c.id === "verificador-vigencia")?.status, "conflict");
  assert.ok(v.descartados.some((d) => d.etiqueta === "Vigencia"));
});

test("sin clave del modelo la generación falla y no guarda ni muestra una guía curada", async () => {
  process.env.POLIZA_DATA_DIR = await mkdtemp(path.join(tmpdir(), "pc-"));
  delete process.env.OPENAI_API_KEY;
  delete process.env.POLIZA_MODELO;
  const { generate, GenerationError } = await import("../../src/lib/pipeline.ts");
  await assert.rejects(generate("celu-seguro", null), (e: unknown) => e instanceof GenerationError && e.code === "not_configured");
  const { readEvents } = await import("../../src/lib/store.ts");
  assert.deepEqual(await readEvents(), []);
});

test("un dato crítico que no se pudo verificar queda como pendiente, sin su cifra", () => {
  const frase = { texto: "Cubre el robo del equipo.", fuentes: [{ bloques: ["p1-b0"], cita: "SUMA ASEGURADA S/ 3000" }] };
  const v = verificarPropuesta({ resumen: { cubre: frase, noCubre: frase }, hechos: [hecho({ etiqueta: "Suma asegurada", texto: "La suma asegurada es S/ 9,999." }), hecho({ etiqueta: "Dato menor", critico: false, texto: "Algo de S/ 7,777." })] }, pages, "r0000000000");
  const pendiente = v.claims.find((c) => c.label === "Suma asegurada");
  assert.equal(pendiente?.status, "missing");
  assert.doesNotMatch(pendiente?.text ?? "", /\d/);
  assert.equal(v.claims.some((c) => c.label === "Dato menor"), false);
  assert.equal(v.descartados.length, 2);
});

test("un paso publica su plazo y desde cuándo corre solo si la cita los respalda", () => {
  const p = [pagina(1, "c. Denuncia policial del robo o hurto, efectuada en el plazo máximo de tres (3) días de ocurrido el siniestro.")];
  const fuentes = [{ bloques: ["p1-b0"], cita: "Denuncia policial del robo o hurto, efectuada en el plazo máximo de tres (3) días de ocurrido el siniestro." }];
  const bien = aceptar(hecho({ seccion: "que-hacer", texto: "Haz la denuncia policial dentro de 3 días de ocurrido el robo.", dato: null, plazo: "3 días", desde: "desde que ocurre el siniestro", fuentes }), "d", p, "r0000000000");
  assert.ok(esClaim(bien));
  assert.equal(bien.plazo, "3 días");
  assert.equal(bien.desde, "desde que ocurre el siniestro");
  const mal = aceptar(hecho({ seccion: "que-hacer", texto: "Haz la denuncia policial dentro de 3 días.", dato: null, plazo: "5 días", desde: "desde que te enteras por la prensa", fuentes }), "d", p, "r0000000000");
  assert.ok(esClaim(mal));
  assert.equal(mal.plazo, null);
  assert.equal(mal.desde, null);
});

test("un dato en alerta no reaparece como cierto en el detalle ni en el resumen", () => {
  const ps = [pagina(1, "Portada"), pagina(2, "Hora y fecha de inicio: 00:00 horas a partir de la hora del retiro del dinero en efectivo")];
  const cita = "Hora y fecha de inicio: 00:00 horas a partir de la hora del retiro del dinero en efectivo";
  const afirma = aceptar(hecho({ seccion: "condiciones", etiqueta: "Inicio", texto: "La cobertura inicia a las 00:00 horas desde el retiro.", dato: null, fuentes: [{ bloques: ["p2-b0"], cita }] }), "inicio", ps, "r0000000000");
  assert.ok(esClaim(afirma));
  const alerta: Claim = { ...afirma, id: "vigencia", status: "missing", text: "La vigencia aparece como 00:00.", reason: "Sin completar", origen: "verificador" };
  const v = bloquearAlertas({ resumen: { cubre: { ...afirma, id: "resumen-cubre" }, "no-cubre": null, "que-hacer": null }, claims: [afirma, alerta], descartados: [] });
  assert.equal(v.claims.some((c) => c.id === "inicio"), false);
  assert.equal(v.resumen.cubre, null);
  assert.ok(v.claims.some((c) => c.id === "vigencia"));
});

test("un paso no puede añadir una urgencia que la cita no dice", () => {
  const p = [pagina(1, "1. Presentar la denuncia ante la autoridad policial correspondiente.")];
  const fuentes = [{ bloques: ["p1-b0"], cita: "Presentar la denuncia ante la autoridad policial correspondiente." }];
  const inventada = aceptar(hecho({ seccion: "que-hacer", texto: "Presenta de inmediato la denuncia ante la policía.", dato: null, fuentes }), "d", p, "r0000000000");
  assert.ok(!esClaim(inventada) && inventada.motivo.includes("de inmediato"));
  assert.ok(esClaim(aceptar(hecho({ seccion: "que-hacer", texto: "Presenta la denuncia ante la policía.", dato: null, fuentes }), "d", p, "r0000000000")));
});

test("un paso incluido por la IA con cita en fragmentos, o desde otra página con el mismo texto, no se repite como omitido", () => {
  const bloqueo = "a. Bloquear de inmediato la Tarjeta de Crédito y/o Débito mediante llamada a la central telefónica de la entidad del sistema financiero emisora, y obtener el código de bloqueo correspondiente.";
  const p = [pagina(1, "Portada"), pagina(2, "Portada"), pagina(3, bloqueo), pagina(4, "-"), pagina(5, "-"), pagina(6, "-"), pagina(7, bloqueo)];
  for (const n of [3, 7]) {
    const ia = aceptar(hecho({ seccion: "que-hacer", etiqueta: "Bloquear la tarjeta", texto: "Bloquea de inmediato tu tarjeta y obtén el código de bloqueo.", dato: null, fuentes: [{ bloques: [`p${n}-b0`], cita: "Bloquear de inmediato la Tarjeta de Crédito y/o Débito … obtener el código de bloqueo correspondiente." }] }), "bloqueo", p, "r0000000000");
    assert.ok(esClaim(ia));
    const ref: Claim = { id: "bloqueo", section: "que-hacer", label: "Bloqueo de la tarjeta", critical: true, status: "verified", text: "Bloquea la tarjeta.", reason: null, evidence: [{ id: "e0000000009", page: 3, printedLabel: null, blockIds: ["p3-b0"], quote: "a. Bloquear de inmediato la Tarjeta de Crédito y/o Débito mediante llamada a la central telefónica de la entidad del sistema financiero emisora, y obtener el código de bloqueo correspondiente." }] };
    const v = cotejar({ resumen: { cubre: null, "no-cubre": null, "que-hacer": null }, claims: [ia], descartados: [] }, [ref], "r0000000000");
    assert.equal(v.claims.filter((c) => c.section === "que-hacer").length, 1, `IA en p. ${n}`);
  }
});

test("un plazo que el documento ancla a un hecho no se publica sin ese hecho", () => {
  const p = [pagina(1, "Las coberturas por hurto alcanzan las veinticuatro (24) horas previas al bloqueo de la tarjeta.")];
  const fuentes = [{ bloques: ["p1-b0"], cita: "Las coberturas por hurto alcanzan las veinticuatro (24) horas previas al bloqueo de la tarjeta." }];
  const sin = aceptar(hecho({ seccion: "condiciones", texto: "El hurto se cubre 24 horas.", dato: null, fuentes }), "x", p, "r0000000000");
  assert.ok(!esClaim(sin) && sin.motivo.includes("24 horas"));
  assert.ok(esClaim(aceptar(hecho({ seccion: "condiciones", texto: "El hurto se cubre hasta 24 horas antes del bloqueo.", dato: null, fuentes }), "x", p, "r0000000000")));
});

test("una frase que afirma la palabra en disputa de una discrepancia, sobre el mismo pasaje, no se publica como cierta", () => {
  const fila = "Transferencias no reconocidas por canales virtuales como consecuencia del robo, hurto, pérdida o cambiazo de las tarjetas.";
  const p = [pagina(1, fila), pagina(2, "Transferencias: como consecuencia del robo, pérdida o cambiazo.")];
  const evidencia = (n: number, quote: string) => ({ id: `e00000000${n}0`, page: n, printedLabel: null, blockIds: [`p${n}-b0`], quote });
  const conflicto: Claim = { id: "causas", section: "condiciones", label: "Causas en transferencias", critical: true, status: "conflict", text: "No coinciden.", reason: "Las fuentes no coinciden en: causas.", evidence: [evidencia(1, "como consecuencia del robo, hurto, pérdida o cambiazo"), evidencia(2, "como consecuencia del robo, pérdida o cambiazo")] };
  const cobertura: Claim = { id: "cob", section: "cubre", label: "Transferencias", critical: true, status: "verified", text: "Cubre transferencias.", reason: null, evidence: [evidencia(1, fila)] };
  const ia = (texto: string) => aceptar(hecho({ etiqueta: "Transferencias", texto, dato: null, fuentes: [{ bloques: ["p1-b0"], cita: "Transferencias no reconocidas por canales virtuales" }] }), "t", p, "r0000000000");
  const v = (c: ReturnType<typeof aceptar>) => cotejar({ resumen: { cubre: null, "no-cubre": null, "que-hacer": null }, claims: [c as Claim], descartados: [] }, [conflicto, cobertura], "r0000000000");
  assert.equal(v(ia("Cubre transferencias no reconocidas por robo o hurto.")).claims.filter((c) => c.status === "verified").length, 0);
  assert.equal(v(ia("Cubre transferencias no reconocidas por canales virtuales.")).claims.filter((c) => c.status === "verified").length, 1);
});

test("segundo lector: añade el texto literal del pasaje, retira solo lo que cambia una cifra o queda sin revisar", () => {
  const ev = (quote: string) => [{ id: "e0000000001", page: 3, printedLabel: null, blockIds: ["p3-b0"], quote }];
  const c = (id: string, text: string): Claim => ({ id, section: "que-hacer", label: id, critical: true, status: "verified", text, reason: null, evidence: ev("Presenta los documentos") });
  const pasaje = [{ pagina: 3, texto: "Presenta los documentos en original o con certificación notarial." }];
  const items = ["docs", "inventada", "monto", "callado", "resumen-cubre"].map((id) => ({ id, frase: "x", pasajes: pasaje }));
  const veredicto = (id: string, veredicto: "omite_condicion" | "cambia_dato", falta: string) => ({ id, veredicto, grave: true, falta, motivo: "m" });
  const v = aplicarJuicio(
    { resumen: { cubre: { ...c("resumen-cubre", "Cubre robos."), section: "cubre" }, "no-cubre": null, "que-hacer": null }, claims: [c("docs", "Presenta los documentos."), c("inventada", "Avisa."), c("monto", "Recibes S/ 3,000."), c("callado", "Llama.")], descartados: [] },
    { veredictos: [veredicto("docs", "omite_condicion", "EN ORIGINAL o con certificación notarial"), veredicto("inventada", "omite_condicion", "solo en días hábiles"), veredicto("monto", "cambia_dato", "S/ 1,950"), veredicto("resumen-cubre", "omite_condicion", "en original")] },
    items,
  );
  const por = new Map(v.claims.map((x) => [x.id, x]));
  assert.deepEqual(por.get("docs")?.condicion, { texto: "en original o con certificación notarial", pagina: 3 });
  assert.equal(por.get("inventada")?.condicion ?? null, null);
  assert.equal(por.get("monto")?.status, "missing");
  assert.equal(por.get("monto")?.dato ?? null, null);
  assert.equal(por.get("callado")?.status, "missing", "sin veredicto no queda como verificado");
  assert.equal(v.resumen.cubre?.condicion ?? null, null, "el resumen no se juzga");
});

test("Jev como juez: su elección apunta a una oración literal y, sin confianza suficiente, la frase queda como está", () => {
  const item = { id: "arrep", frase: "Puedes arrepentirte en 15 días.", pasajes: [{ pagina: 8, texto: "Puedes arrepentirte en 15 días. Solo en tanto no haya utilizado ninguna de las coberturas." }] };
  const opciones = opcionesDe(item, ["Vigencia: las fuentes no coinciden."]);
  assert.equal(opciones.get("o2"), "Solo en tanto no haya utilizado ninguna de las coberturas.");
  assert.equal(opciones.get("p1"), "Vigencia: las fuentes no coinciden.");
  const seguro = veredictoDeJev("arrep", { answers: { veredicto: { choice: "omite_condicion", confidence: 0.91 }, grave: { noul: 0.8 }, oracion: { choice: "o2" } } }, opciones);
  assert.deepEqual([seguro.veredicto, seguro.grave, seguro.falta], ["omite_condicion", true, "Solo en tanto no haya utilizado ninguna de las coberturas."]);
  const dudoso = veredictoDeJev("arrep", { answers: { veredicto: { choice: "omite_condicion", confidence: 0.42 }, grave: { noul: 0.9 }, oracion: { choice: "o2" } } }, opciones);
  assert.deepEqual([dudoso.veredicto, dudoso.grave], ["fiel", false]);
});

test("«u» solo antes de «o»: una frase con «asalto u hurto» se publica como «asalto o hurto»", () => {
  const p = [pagina(1, "Robo, asalto u hurto del equipo móvil del ASEGURADO.")];
  const r = aceptar(hecho({ texto: "Cubre robo, asalto u hurto u otros hechos del equipo.", dato: null, fuentes: [{ bloques: ["p1-b0"], cita: "Robo, asalto u hurto del equipo móvil del ASEGURADO." }] }), "x", p, "r0000000000");
  assert.ok(esClaim(r));
  assert.equal(r.text, "Cubre robo, asalto o hurto u otros hechos del equipo.");
});

test("el disparador de un plazo se acepta aunque cambie la conjugación («percataste» frente a «percatado»)", () => {
  const p = [pagina(1, "Denuncia Policial en un plazo máximo de 48 horas posteriores al siniestro o de haberse percatado del hecho.")];
  const r = aceptar(hecho({ seccion: "que-hacer", texto: "Presenta la denuncia policial.", dato: null, plazo: "48 horas", desde: "desde el siniestro o desde que te percataste", fuentes: [{ bloques: ["p1-b0"], cita: "Denuncia Policial en un plazo máximo de 48 horas posteriores al siniestro o de haberse percatado del hecho." }] }), "x", p, "r0000000000");
  assert.ok(esClaim(r));
  assert.equal(r.desde, "desde el siniestro o desde que te percataste");
});

test("un plazo largo se muestra como etiqueta corta, o no se muestra", () => {
  assert.equal(plazoCorto("48 horas"), "48 horas");
  assert.equal(plazoCorto("dentro del menor plazo posible y no mayor de tres (3) días calendarios"), "3 días calendarios");
  assert.equal(plazoCorto("inmediatamente después de ocurrido el hecho"), "de inmediato");
  assert.equal(plazoCorto("dentro del menor plazo posible según corresponda"), null);
});

test("lecciones de los pendientes: «DNI» como documento no es dato personal y «un» respalda la cifra 1", () => {
  const p = [pagina(1, "Presentar copia del DNI del asegurado y la denuncia policial.", "Las coberturas están limitadas a un evento por año.")];
  const dni = aceptar(hecho({ seccion: "que-hacer", texto: "Presenta copia de tu DNI y la denuncia.", dato: null, fuentes: [{ bloques: ["p1-b0"], cita: "Presentar copia del DNI del asegurado y la denuncia policial." }] }), "dni", p, "r0000000000");
  assert.ok(esClaim(dni), "pedir el DNI no es copiar un DNI");
  const uno = aceptar(hecho({ seccion: "condiciones", texto: "Te cubren 1 evento por año.", dato: null, fuentes: [{ bloques: ["p1-b1"], cita: "Las coberturas están limitadas a un evento por año." }] }), "uno", p, "r0000000000");
  assert.ok(esClaim(uno) && uno.status === "verified");
});

test("un campo vacío que la referencia ya señala no se repite como pendiente del modelo", () => {
  const ev = (quote: string) => [{ id: "e0000000001", page: 2, printedLabel: null, blockIds: ["p2-b0"], quote }];
  const delModelo: Claim = { id: "prima-no-visible", section: "condiciones", label: "Prima no visible", critical: true, status: "missing", text: "La prima no figura.", reason: "El documento muestra XXX.", evidence: ev("Prima: XXX"), origen: "ia" };
  const referencia: Claim = { id: "prima", section: "condiciones", label: "Prima comercial", critical: true, status: "missing", text: "La prima comercial no figura.", reason: "Campo sin completar.", evidence: ev("Prima comercial (incluye IGV): XXX") };
  const v = cotejar({ resumen: { cubre: null, "no-cubre": null, "que-hacer": null }, claims: [delModelo], descartados: [] }, [referencia], "r0000000000");
  assert.deepEqual(v.claims.map((c) => c.label), ["Prima comercial"]);
});

test("una cita que une trozos separados del PDF se acepta si cada trozo es literal; uno inventado no", () => {
  const p = [pagina(1, "Zona de Cobertura: NACIONAL (PERÚ)", "Moneda: soles"), pagina(2, "Esta Póliza sólo es exigible por siniestros ocurridos dentro del territorio peruano.")];
  const unida = "Zona de Cobertura: NACIONAL (PERÚ) Esta Póliza sólo es exigible por siniestros ocurridos dentro del territorio peruano";
  const ok = aceptar(hecho({ seccion: "condiciones", texto: "Solo te cubre en el Perú.", dato: null, fuentes: [{ bloques: [], cita: unida }] }), "zona", p, "r0000000000");
  assert.ok(esClaim(ok) && ok.status === "verified");
  assert.deepEqual(ok.evidence.map((e) => e.page).sort(), [1, 2]);
  const inventada = aceptar(hecho({ seccion: "condiciones", texto: "Solo te cubre en el Perú.", dato: null, fuentes: [{ bloques: [], cita: "Zona de Cobertura: NACIONAL (PERÚ) y también en el extranjero por viajes cortos" }] }), "zona", p, "r0000000000");
  assert.ok(!esClaim(inventada));
});
