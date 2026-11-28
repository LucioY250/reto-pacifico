// Ficha estándar por tipo de producto: las preguntas que toda guía de ese tipo debe responder, al estilo del IPID europeo.
// Son fichas DE EJEMPLO para la demo, no un formato oficial de Pacífico. En producción las aprueban Legal y Cumplimiento
// una vez por tipo de producto.
import type { Section } from "./schema.ts";

export const FICHA_VERSION = "1";
export type Pregunta = { id: string; texto: string; seccion: Section };
export type Ficha = { tipo: string; nombre: string; preguntas: Pregunta[] };

const COMUNES: Pregunta[] = [
  { id: "que-cubre", texto: "¿Qué te cubre y hasta cuánto?", seccion: "cubre" },
  { id: "no-cubre", texto: "¿Qué no te cubre?", seccion: "no-cubre" },
  { id: "cuanto-pagas", texto: "¿Cuánto pagas tú si pasa algo?", seccion: "condiciones" },
  { id: "desde-cuando", texto: "¿Desde cuándo y hasta cuándo estás cubierto?", seccion: "condiciones" },
  { id: "primer-paso", texto: "¿Qué haces primero y en qué plazo?", seccion: "que-hacer" },
  { id: "a-quien-avisas", texto: "¿A quién avisas y en qué plazo?", seccion: "que-hacer" },
  { id: "documentos", texto: "¿Qué documentos necesitas?", seccion: "que-hacer" },
  { id: "cancelar", texto: "¿Cómo cancelas o te arrepientes?", seccion: "detalle" },
];

export const FICHAS: Record<string, Ficha> = {
  "robo-equipo": { tipo: "robo-equipo", nombre: "Robo de equipos", preguntas: [...COMUNES, { id: "denuncia", texto: "¿En qué plazo haces la denuncia policial?", seccion: "que-hacer" }] },
  "fraude-tarjetas": {
    tipo: "fraude-tarjetas",
    nombre: "Fraude con tarjetas",
    preguntas: [...COMUNES, { id: "bloquear", texto: "¿Qué haces con tu tarjeta y cuándo?", seccion: "que-hacer" }, { id: "denuncia", texto: "¿En qué plazo haces la denuncia policial?", seccion: "que-hacer" }],
  },
  "robo-efectivo": {
    tipo: "robo-efectivo",
    nombre: "Robo de efectivo",
    preguntas: [...COMUNES, { id: "donde-cuando", texto: "¿En qué horario y lugares te cubre?", seccion: "condiciones" }, { id: "denuncia", texto: "¿En qué plazo haces la denuncia policial?", seccion: "que-hacer" }],
  },
  general: { tipo: "general", nombre: "Seguro general", preguntas: COMUNES },
};

/** Tipo de producto de las pólizas del catálogo. Un PDF subido usa la ficha general. */
const DEL_CATALOGO: Record<string, string> = { "celu-seguro": "robo-equipo", "proteccion-tarjetas-plus": "fraude-tarjetas", "efectivo-protegido": "robo-efectivo" };
export const fichaDe = (documentId: string, sha256: string, catalogo: { id: string; sha256: string }[]): Ficha => {
  const id = catalogo.find((d) => d.id === documentId || d.sha256 === sha256)?.id ?? documentId;
  return FICHAS[DEL_CATALOGO[id] ?? "general"]!;
};
