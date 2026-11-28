import { createHash } from "node:crypto";
import { extractPages, PARSER_VERSION, type Page } from "./pdf.ts";
import { leerDocumento, OCR_VERSION, type LecturaPagina } from "./lectura.ts";
import { bloquearAlertas, cotejar, leerConModelo, ModeloNoConfigurado, MODELO, PROMPT_VERSION, VERIFICADOR_VERSION, verificarPropuesta } from "./modelo.ts";
import { FICHA_VERSION, fichaDe, type Ficha } from "./fichas.ts";
import { aplicarJuicio, fraseDe, JUEZ_MODELO, JUEZ_VERSION, juzgar, pasajes } from "./juez.ts";
import { REPARAR_VERSION, reparar, repararActivo } from "./reparar.ts";
import { evaluateSpec, evidenceId, RULES_VERSION } from "./rules.ts";
import { revisionStatus, SCHEMA_VERSION, Snapshot, type Claim, type CorpusDocument, type RevisionStatus } from "./schema.ts";
import { SPECS } from "./specs/index.ts";
import { appendEvent, contentHashOf, getDocument, isReadOnly, listDocuments, readEvents, readPdf, readSnapshot, writeSnapshot } from "./store.ts";

/** Versión de la plantilla de la guía. Un cambio de plantilla crea otra revisión. */
export const TEMPLATE_VERSION = "3";

const hex = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");

export class GenerationError extends Error {
  code: "unknown_document" | "unreadable" | "not_persisted" | "not_configured" | "model_failed";
  constructor(code: GenerationError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

/** Idempotencia: huella del PDF + versiones de esquema, lector, reglas y plantilla, y del modelo y prompt si se usan. */
export function analysisKey(pdfSha256: string, modelo: string | null = null): string {
  const lectura = modelo ? `ocr=${OCR_VERSION()}|modelo=${modelo}|prompt=${PROMPT_VERSION}|verificador=${VERIFICADOR_VERSION}|ficha=${FICHA_VERSION}|juez=${JUEZ_MODELO}-${JUEZ_VERSION}${repararActivo() ? `|reparar=${REPARAR_VERSION}` : ""}` : "modelo=ninguno";
  return `${pdfSha256}|esquema=${SCHEMA_VERSION}|lector=${PARSER_VERSION}|reglas=${RULES_VERSION}|plantilla=${TEMPLATE_VERSION}|${lectura}`;
}

const modeloEnUso = () => (process.env.POLIZA_MODELO === "fixture" ? "respuesta-grabada" : MODELO);

function sellar(doc: CorpusDocument, pages: Page[], key: string, claims: Claim[], blocking: string[], extra: Pick<Snapshot, "extraccion" | "resumen" | "lectura" | "ficha"> & { model: string | null }): Snapshot {
  if (pages.length !== doc.pageCount) blocking.push(`El PDF tiene ${pages.length} páginas y el registro declara ${doc.pageCount}.`);
  if (claims.length === 0) blocking.push("No quedó ningún hecho verificable.");
  const body: Omit<Snapshot, "contentHash"> = {
    schemaVersion: SCHEMA_VERSION,
    documentId: doc.id,
    revision: revisionOf(key),
    pdfSha256: doc.sha256,
    pageCount: doc.pageCount,
    versions: { schema: SCHEMA_VERSION, parser: PARSER_VERSION, rules: RULES_VERSION, template: TEMPLATE_VERSION, model: extra.model },
    analysisKey: key,
    ...(extra.extraccion ? { extraccion: extra.extraccion } : {}),
    ...(extra.resumen ? { resumen: extra.resumen } : {}),
    ...(extra.ficha ? { ficha: extra.ficha } : {}),
    ...(extra.lectura ? { lectura: extra.lectura } : {}),
    claims,
    blocking,
  };
  return Snapshot.parse({ ...body, contentHash: contentHashOf(body) });
}

export const revisionOf = (key: string) => "r" + hex(key).slice(0, 10);

/**
 * Guía de referencia escrita con reglas por documento. No es el resultado de «Generar guía»:
 * sirve de verificador (discrepancias y faltantes conocidos) y de respuesta esperada en las pruebas.
 */
export function buildSnapshot(doc: CorpusDocument, pages: Page[]): Snapshot {
  const specs = SPECS[doc.id];
  if (!specs) throw new GenerationError("unknown_document", `No hay reglas para ${doc.id}.`);
  const key = analysisKey(doc.sha256);
  const results = specs.map((s) => evaluateSpec(s, pages, revisionOf(key)));
  return sellar(doc, pages, key, results.map((r) => r.claim), results.flatMap((r) => r.blocking), { model: null });
}

const MARCADOR = /\bX{3,}\b|\[[A-Z0-9_]{3,}\]/;

/**
 * Faltantes genéricos: en cualquier PDF, una página con marcadores sin completar (XXX, [CAMPO]) queda como pendiente,
 * aunque el modelo no lo haya señalado. Se omite si el modelo o el verificador ya marcaron un pendiente en esa página.
 */
function camposSinCompletar(pages: Page[], claims: Claim[], revision: string): Claim[] {
  const yaSenaladas = new Set(claims.filter((c) => c.status !== "verified").flatMap((c) => c.evidence.map((e) => e.page)));
  return pages.flatMap((p) => {
    const bloques = p.blocks.filter((b) => MARCADOR.test(b.text));
    if (bloques.length === 0 || yaSenaladas.has(p.page)) return [];
    const id = `pagina-${p.page}-campos-sin-completar`;
    return [
      {
        id,
        section: "condiciones" as const,
        label: `Campos sin completar en la página ${p.page}`,
        critical: true,
        status: "missing" as const,
        text: "Este documento trae campos sin completar. No se muestran como ceros ni como exclusiones: revisa tu certificado o condiciones particulares.",
        reason: `Marcadores sin completar: ${[...new Set(bloques.map((b) => b.text.match(MARCADOR)?.[0]))].join(", ")}.`,
        origen: "lector" as const,
        evidence: [{ id: evidenceId(revision, id, 0), page: p.page, printedLabel: p.printedLabel, blockIds: bloques.slice(0, 6).map((b) => b.id), quote: bloques.slice(0, 6).map((b) => b.text).join(" … ") }],
      },
    ];
  });
}

/** Un pendiente por un campo en blanco o un dato que el documento no trae: no es información del PDF. */
const faltaEnElPdf = (c: Claim) => c.status === "missing" && (c.id.endsWith("campos-sin-completar") || /sin completar|no figura|XXX|en blanco|no lo precisa|no visible|no se indica|no aparece en el documento/i.test(`${c.reason ?? ""} ${c.text}`));

/** Una página que no se pudo leer es un dato pendiente visible: la guía no afirma nada a partir de ella. */
function paginasSinLeer(lectura: LecturaPagina[]): Claim[] {
  return lectura
    .filter((l) => !l.ok)
    .map((l) => ({
      id: `pagina-${l.page}-sin-leer`,
      section: "detalle" as const,
      label: `Página ${l.page} sin leer`,
      critical: true,
      status: "missing" as const,
      text: `No se pudo leer la página ${l.page}, así que la guía no afirma nada a partir de ella. Revísala en el PDF original.`,
      reason: l.motivo,
      origen: "lector" as const,
      evidence: [],
    }));
}

export type Generation = {
  documentId: string;
  revision: string;
  status: RevisionStatus;
  reused: boolean;
  timings: { hashMs: number; extractMs: number; rulesMs: number; totalMs: number };
  pages: number;
};

const ms = (from: number) => Math.round((performance.now() - from) * 10) / 10;

/** Cada pregunta de la ficha: respondida por una afirmación verificada, pendiente con su cita, o sin respuesta (nunca se omite en silencio). */
function estadoFicha(ficha: Ficha, claims: Claim[]): NonNullable<Snapshot["ficha"]> {
  return {
    tipo: ficha.tipo,
    nombre: ficha.nombre,
    // Solo las preguntas que la póliza responde: lo que no está en el PDF no se lista.
    preguntas: ficha.preguntas.flatMap((p) => {
      const propias = claims.filter((c) => c.pregunta === p.id);
      const c = propias.find((x) => x.status === "verified") ?? propias.find((x) => x.evidence.length > 0) ?? propias[0];
      return c ? [{ id: p.id, texto: p.texto, estado: c.status === "verified" ? ("respondida" as const) : ("pendiente" as const), claimId: c.id }] : [];
    }),
  };
}

/** Lee el PDF versionado, verifica su huella, extrae, aplica reglas y persiste una revisión inmutable. */
export async function generate(documentId: string, sesion: string | null): Promise<Generation> {
  const t0 = performance.now();
  const doc = await getDocument(documentId, sesion);
  if (!doc) throw new GenerationError("unknown_document", "Esa muestra no está en el catálogo.");

  let data: Uint8Array;
  try {
    data = await readPdf(doc);
  } catch {
    throw new GenerationError("unreadable", "No se pudo leer esta muestra.");
  }
  if (hex(data) !== doc.sha256) throw new GenerationError("unreadable", "El archivo no coincide con la versión registrada de esta muestra.");
  const hashMs = ms(t0);

  const t1 = performance.now();
  let pages: Page[];
  try {
    pages = await extractPages(data);
  } catch {
    throw new GenerationError("unreadable", "No se pudo leer esta muestra.");
  }
  const extractMs = ms(t1);

  const t2 = performance.now();
  let snapshot: Snapshot;
  {
    // Si este PDF ya se analizó con el mismo modelo, prompt y versiones, se reutiliza: no se vuelve a llamar al modelo.
    const key = analysisKey(doc.sha256, modeloEnUso());
    const previa = await readSnapshot(doc.id, revisionOf(key));
    if (previa) snapshot = previa;
    else {
      if (isReadOnly()) throw new GenerationError("not_persisted", "Este despliegue no puede guardar análisis nuevos.");
      // Cada página por su ruta: texto nativo, OCR o tabla con estructura. Las que no se pudieron leer quedan vacías.
      const leido = await leerDocumento(data, pages, doc.file);
      const ficha = fichaDe(doc.id, doc.sha256, await listDocuments());
      let lectura;
      try {
        // Si ninguna página tiene texto, no se llama al modelo: no hay nada que redactar con respaldo.
        lectura = leido.pages.every((p) => p.blocks.length === 0)
          ? { propuesta: { resumen: { cubre: { texto: "-", fuentes: [] }, noCubre: { texto: "-", fuentes: [] } }, hechos: [] }, tokensEntrada: 0, tokensSalida: 0, costoUsd: 0, segundos: 0, modelo: "no llamado" }
          : await leerConModelo(doc.sha256, leido.pages, undefined, ficha);
      } catch (e) {
        if (e instanceof ModeloNoConfigurado) throw new GenerationError("not_configured", "La lectura con IA no está configurada en este despliegue.");
        console.error("modelo", e instanceof Error ? `${e.name}: ${e.message.slice(0, 300)}` : "error");
        throw new GenerationError("model_failed", "La lectura con IA no respondió bien.");
      }
      let v = verificarPropuesta(lectura.propuesta, leido.pages, revisionOf(key));
      // Un PDF idéntico a una muestra del catálogo (misma huella) se coteja con su referencia, aunque se haya adjuntado.
      const referencia = SPECS[doc.id] ? doc : (await listDocuments()).find((d) => d.origen === "corpus" && d.sha256 === doc.sha256 && SPECS[d.id]);
      if (referencia) v = cotejar(v, buildSnapshot(referencia, pages).claims, revisionOf(key));
      v.claims.push(...paginasSinLeer(leido.lectura), ...camposSinCompletar(leido.pages, v.claims, revisionOf(key)));
      // Segundo lector: cada frase verificada contra su pasaje. Si falla, no se publica una guía sin esa revisión.
      const t3 = performance.now();
      const verificadas = v.claims.filter((c) => c.status === "verified");
      const items = verificadas.map((c) => ({ id: c.id, frase: fraseDe(c), pasajes: pasajes(c, leido.pages) }));
      const pendientes = v.claims.filter((c) => c.status !== "verified").map((c) => `${c.label}: ${c.text}`);
      let juicio;
      let reparacion = { reparados: new Set<string>(), tokensEntrada: 0, tokensSalida: 0, costoUsd: 0 };
      try {
        juicio = await juzgar(doc.sha256, items, pendientes);
        // Generador–crítico: el redactor reescribe lo que el juez marcó; lo reparado ya no se vuelve a marcar.
        if (repararActivo()) {
          const r = await reparar(doc.sha256, v, juicio.juicio, items, leido.pages, pendientes, revisionOf(key));
          v = r.v;
          reparacion = r;
        }
      } catch (e) {
        console.error("juez", e instanceof Error ? `${e.name}: ${e.message.slice(0, 300)}` : "error");
        throw new GenerationError("model_failed", "La segunda lectura con IA no respondió bien.");
      }
      const resto = items.filter((i) => !reparacion.reparados.has(i.id));
      v = aplicarJuicio(v, { veredictos: juicio.juicio.veredictos.filter((x) => !reparacion.reparados.has(x.id)) }, resto);
      // Los campos vacíos bloquean cualquier afirmación que los cite (por ejemplo «00:00») y después se retiran:
      // lo que no está en el PDF no es información para la guía ni para el doble chequeo.
      const bloqueado = bloquearAlertas(v);
      const { descartados, resumen } = bloqueado;
      const claims = bloqueado.claims.filter((c) => !faltaEnElPdf(c));
      const { tokensEntrada, tokensSalida, costoUsd, segundos, modelo } = {
        ...lectura,
        tokensEntrada: lectura.tokensEntrada + juicio.tokensEntrada + reparacion.tokensEntrada,
        tokensSalida: lectura.tokensSalida + juicio.tokensSalida + reparacion.tokensSalida,
        costoUsd: Math.round((lectura.costoUsd + juicio.costoUsd + reparacion.costoUsd) * 10000) / 10000,
        segundos: Math.round((lectura.segundos + (performance.now() - t3) / 1000) * 10) / 10,
      };
      snapshot = sellar(doc, pages, key, claims, [], {
        model: modelo,
        resumen,
        ficha: estadoFicha(ficha, claims),
        lectura: leido.lectura,
        extraccion: { modelo, prompt: PROMPT_VERSION, tokensEntrada, tokensSalida, costoUsd, segundos, descartados },
      });
    }
  }
  const rulesMs = ms(t2);

  let existing = await readSnapshot(doc.id, snapshot.revision);
  let created = false;
  if (!existing) {
    if (isReadOnly()) throw new GenerationError("not_persisted", "Esta revisión no está preparada en el despliegue y aquí no se puede guardar.");
    created = await writeSnapshot(snapshot);
    // Si otra solicitud la guardó primero, se compara contra la suya.
    if (!created) existing = await readSnapshot(doc.id, snapshot.revision);
  }
  if (existing && existing.contentHash !== snapshot.contentHash) {
    throw new GenerationError("not_persisted", "La revisión guardada no coincide con el resultado de este análisis.");
  }
  if (!isReadOnly()) await appendEvent({ type: "generated", at: new Date().toISOString(), documentId: doc.id, revision: snapshot.revision, actor: "sistema" });

  const status = revisionStatus(snapshot, await readEvents());
  return { documentId: doc.id, revision: snapshot.revision, status, reused: !created, timings: { hashMs, extractMs, rulesMs, totalMs: ms(t0) }, pages: pages.length };
}
