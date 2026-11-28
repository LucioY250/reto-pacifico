import { z } from "zod";

export const SCHEMA_VERSION = "1";

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
export const DocumentId = z.string().regex(/^[a-z0-9-]{3,40}$/);
export const RevisionId = z.string().regex(/^r[0-9a-f]{10}$/);

export const CorpusDocument = z.object({
  id: DocumentId,
  title: z.string().min(1),
  kind: z.string().min(1),
  insurer: z.string().min(1),
  file: z.string().regex(/^[a-z0-9-]+\.pdf$/),
  sha256,
  pageCount: z.number().int().positive(),
  /** Nulo en documentos cargados por el usuario. */
  sourceUrl: z.url().nullable(),
  /** corpus: muestra versionada con reglas propias. carga: PDF subido, leído con el modelo. */
  origen: z.enum(["corpus", "carga"]).default("corpus"),
  sourceNote: z.string().min(1),
  /** Huella de la sesión que subió el PDF. Solo esa sesión puede leerlo. */
  sesion: z.string().optional(),
});
export type CorpusDocument = z.infer<typeof CorpusDocument>;
export const Manifest = z.object({ documents: z.array(CorpusDocument).min(1) });

export const Section = z.enum(["cubre", "no-cubre", "condiciones", "que-hacer", "detalle"]);
export type Section = z.infer<typeof Section>;

/** verified: respaldado por el texto. missing: el documento no trae el dato. conflict: las fuentes discrepan. */
export const ClaimStatus = z.enum(["verified", "missing", "conflict"]);
export type ClaimStatus = z.infer<typeof ClaimStatus>;

export const Evidence = z.object({
  id: z.string().regex(/^e[0-9a-f]{10}$/),
  page: z.number().int().positive(),
  printedLabel: z.string().nullable(),
  /** b: PDF.js; o: OCR; t: tabla con estructura. */
  blockIds: z.array(z.string().regex(/^p\d+-[bot]\d+$/)).min(1),
  quote: z.string().min(1),
});
export type Evidence = z.infer<typeof Evidence>;

export const Claim = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    section: Section,
    label: z.string().min(1),
    critical: z.boolean(),
    status: ClaimStatus,
    text: z.string().min(1),
    reason: z.string().nullable(),
    evidence: z.array(Evidence),
    /** Cifra o plazo clave, para mostrar junto al título. Solo en hechos verificados. */
    // Opcional para que las revisiones anteriores a este campo conserven su huella.
    dato: z.string().min(1).max(32).nullable().optional(),
    /** ia: propuesto por el modelo y aceptado por las reglas. verificador: discrepancia que detectaron las reglas. */
    origen: z.enum(["ia", "verificador", "lector", "juez"]).optional(),
    /** Solo en pasos: plazo tal como aparece y el hecho desde el que corre, ambos respaldados por la cita. */
    plazo: z.string().min(1).max(40).nullable().optional(),
    desde: z.string().min(1).max(80).nullable().optional(),
    /** Condición del documento que la frase calla, copiada literal del PDF por el segundo lector. Solo en hechos verificados. */
    condicion: z.object({ texto: z.string().min(8).max(160), pagina: z.number().int().positive() }).nullable().optional(),
    /** Pregunta de la ficha estándar del producto que responde esta afirmación. */
    pregunta: z.string().nullable().optional(),
  })
  .refine((c) => c.status !== "conflict" || c.evidence.length >= 2, "Un conflicto conserva al menos dos fuentes")
  .refine((c) => c.status !== "verified" || c.evidence.length >= 1, "Un hecho verificado exige evidencia")
  .refine((c) => c.status === "verified" || c.reason !== null, "Un dato pendiente explica por qué")
  .refine((c) => c.status === "verified" || c.dato == null, "Un dato pendiente no muestra cifra");
export type Claim = z.infer<typeof Claim>;

export const Snapshot = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    documentId: DocumentId,
    revision: RevisionId,
    pdfSha256: sha256,
    pageCount: z.number().int().positive(),
    versions: z.object({
      schema: z.string(),
      parser: z.string(),
      rules: z.string(),
      template: z.string(),
      model: z.string().nullable(),
    }),
    analysisKey: z.string().min(1),
    /** Solo en documentos leídos con el modelo: consumo y propuestas que las reglas rechazaron. */
    /** Cómo se leyó cada página: texto nativo, OCR o tabla con estructura. */
    lectura: z
      .array(z.object({ page: z.number().int().positive(), ruta: z.enum(["texto", "ocr", "tabla"]), proveedor: z.enum(["pdfjs", "llamaparse", "ninguno"]), ok: z.boolean(), motivo: z.string() }))
      .optional(),
    extraccion: z
      .object({
        modelo: z.string(),
        prompt: z.string(),
        tokensEntrada: z.number().int().nonnegative(),
        tokensSalida: z.number().int().nonnegative(),
        costoUsd: z.number().nonnegative(),
        segundos: z.number().nonnegative(),
        descartados: z.array(z.object({ etiqueta: z.string(), motivo: z.string(), cita: z.string().optional() })),
      })
      .optional(),
    /** Las tres respuestas de la primera pantalla. Nulo si la frase del modelo no pasó la verificación. */
    resumen: z.object({ cubre: Claim.nullable(), "no-cubre": Claim.nullable(), "que-hacer": Claim.nullable() }).optional(),
    /** Ficha estándar del tipo de producto: cada pregunta respondida con su afirmación, pendiente o sin respuesta. */
    ficha: z
      .object({
        tipo: z.string(),
        nombre: z.string(),
        preguntas: z.array(z.object({ id: z.string(), texto: z.string(), estado: z.enum(["respondida", "pendiente", "sin-respuesta"]), claimId: z.string().nullable() })),
      })
      .optional(),
    claims: z.array(Claim).min(1),
    /** Fallos de integridad detectados al generar. Si hay alguno, la revisión nace bloqueada. */
    blocking: z.array(z.string()),
    contentHash: sha256,
  })
  .refine((s) => new Set(s.claims.map((c) => c.id)).size === s.claims.length, "IDs de afirmación duplicados")
  .refine((s) => {
    const todas = [...s.claims, ...Object.values(s.resumen ?? {}).filter((c): c is Claim => c !== null)];
    const ids = todas.flatMap((c) => c.evidence.map((e) => e.id));
    return new Set(ids).size === ids.length;
  }, "IDs de evidencia duplicados")
  .refine((s) => s.claims.every((c) => c.evidence.every((e) => e.page <= s.pageCount)), "Cita fuera del rango de páginas");
export type Snapshot = z.infer<typeof Snapshot>;

/** Todas las afirmaciones que la guía puede mostrar, incluidas las del resumen: cualquier cita emitida debe resolverse aquí. */
export const afirmaciones = (s: Snapshot): Claim[] => [...s.claims, ...Object.values(s.resumen ?? {}).filter((c): c is Claim => c !== null)];

export const Evaluation = z.object({
  /** null cuando se evalúa una omisión: algo que la guía debió decir y no dice. */
  factId: z.string().regex(/^[a-z0-9-]+$/).nullable(),
  severity: z.enum(["critica", "menor"]),
  before: z.string().max(600).nullable(),
  after: z.string().max(600).nullable(),
  evidence: z.string().min(3).max(300),
  reason: z.string().min(3).max(600),
});
export type Evaluation = z.infer<typeof Evaluation>;

export const ReviewEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("generated"), at: z.iso.datetime(), documentId: DocumentId, revision: RevisionId, actor: z.literal("sistema") }),
  z.object({ type: z.literal("evaluated"), at: z.iso.datetime(), documentId: DocumentId, revision: RevisionId, actor: z.literal("revisor-demo"), evaluation: Evaluation }),
  z.object({
    type: z.literal("sent"),
    at: z.iso.datetime(),
    documentId: DocumentId,
    revision: RevisionId,
    actor: z.literal("revisor-demo"),
    canal: z.enum(["email", "whatsapp"]),
    /** Solo el destino enmascarado: el dato completo nunca se guarda. */
    destino: z.string().regex(/^[^@\s]{0,2}\*+@[^\s]+$|^\+51 9\*\* \*\*\* \d{3}$/),
  }),
  /** Aprobación de una versión exacta por Legal o Cumplimiento. Un contenido distinto es otra revisión y necesita su propia aprobación. */
  z.object({ type: z.literal("approved"), at: z.iso.datetime(), documentId: DocumentId, revision: RevisionId, actor: z.enum(["legal-demo", "cumplimiento-demo"]), nota: z.string().max(300).nullable() }),
  z.object({ type: z.literal("withdrawn"), at: z.iso.datetime(), documentId: DocumentId, revision: RevisionId, actor: z.literal("revisor-demo"), reason: z.string().min(3).max(300) }),
]);
export type ReviewEvent = z.infer<typeof ReviewEvent>;

/** demo: muestra compartible. blocked: no se muestra como válida. withdrawn: retirada, con aviso. */
export type RevisionStatus = "demo" | "blocked" | "withdrawn";

/** Quién aprobó una revisión: la guía se presenta como validada solo con las dos firmas. */
export function aprobaciones(events: ReviewEvent[], revision: string) {
  const de = (actor: "legal-demo" | "cumplimiento-demo") => events.find((e) => e.type === "approved" && e.revision === revision && e.actor === actor)?.at ?? null;
  const legal = de("legal-demo");
  const cumplimiento = de("cumplimiento-demo");
  return { legal, cumplimiento, validada: Boolean(legal && cumplimiento) };
}

export function revisionStatus(snapshot: Pick<Snapshot, "revision" | "blocking">, events: ReviewEvent[]): RevisionStatus {
  const own = events.filter((e) => e.revision === snapshot.revision);
  if (own.some((e) => e.type === "withdrawn")) return "withdrawn";
  if (snapshot.blocking.length > 0) return "blocked";
  if (own.some((e) => e.type === "evaluated" && e.evaluation.severity === "critica")) return "blocked";
  return "demo";
}
