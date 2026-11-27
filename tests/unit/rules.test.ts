// Invariantes que el E2E no aísla: conflictos, faltantes, bloqueo, datos identificatorios y estado de revisión.
import assert from "node:assert/strict";
import { test } from "node:test";
import { joinBlocks, type Page } from "../../src/lib/pdf.ts";
import { evaluateSpec, soles, type Spec } from "../../src/lib/rules.ts";
import { Claim, Evaluation, revisionStatus, type ReviewEvent } from "../../src/lib/schema.ts";

const page = (n: number, ...lines: string[]): Page => {
  const blocks = lines.map((text, i) => ({ id: `p${n}-b${i}`, page: n, x: 50, y: 700 - i * 14, w: 300, text }));
  return { page: n, width: 595, printedLabel: null, blocks, ...joinBlocks(blocks) };
};
const base = { id: "vigencia", section: "condiciones", label: "Vigencia", critical: true } as const;
const fecha = /Inicio: (?<inicio>\d{2}\/\d{2}\/\d{4})/;
const spec: Spec = { ...base, sources: [{ page: 1, pattern: fecha }, { page: 2, pattern: fecha }], agree: ["inicio"], text: (v) => `Inicia el ${v.inicio}.`, pending: "La vigencia no coincide." };

test("fuentes que discrepan: conflicto con ambas citas y sin elegir un valor", () => {
  const { claim, blocking } = evaluateSpec(spec, [page(1, "Inicio: 21/02/2024"), page(2, "Inicio: 21/02/2023")], "r0000000000");
  assert.equal(claim.status, "conflict");
  assert.deepEqual(claim.evidence.map((e) => e.page), [1, 2]);
  assert.doesNotMatch(claim.text, /202[34]/);
  assert.deepEqual(blocking, []);
  assert.ok(Claim.safeParse(claim).success);
});

test("fuentes que coinciden: hecho verificado con su evidencia", () => {
  const { claim } = evaluateSpec(spec, [page(1, "Inicio: 21/02/2024"), page(2, "Inicio: 21/02/2024")], "r0000000000");
  assert.equal(claim.status, "verified");
  assert.equal(claim.text, "Inicia el 21/02/2024.");
});

test("texto esperado ausente: faltante y revisión bloqueada", () => {
  const { claim, blocking } = evaluateSpec(spec, [page(1, "Inicio: 21/02/2024"), page(2, "Sin fecha")], "r0000000000");
  assert.equal(claim.status, "missing");
  assert.equal(blocking.length, 1);
  assert.equal(revisionStatus({ revision: "r0000000000", blocking }, []), "blocked");
});

test("marcador sin completar: pendiente, nunca cero ni un monto", () => {
  const suma: Spec = { ...base, id: "suma", sources: [{ page: 1, pattern: /Suma asegurada (?<valor>\S+)/ }], placeholder: /^X{2,}$/, text: (v) => `La suma es ${v.valor}.`, pending: "La suma no figura." };
  const { claim, blocking } = evaluateSpec(suma, [page(1, "Suma asegurada XXX")], "r0000000000");
  assert.equal(claim.status, "missing");
  assert.equal(claim.text, "La suma no figura.");
  assert.deepEqual(blocking, []);
});

test("ventana de aplicabilidad: una frase fuera de su sección no cuenta", () => {
  const excl: Spec = { ...base, id: "excl", section: "no-cubre", sources: [{ page: 1, after: /EXCLUSIONES/, pattern: /Pérdida del equipo/ }], text: () => "No cubre la pérdida." };
  assert.equal(evaluateSpec(excl, [page(1, "COBERTURAS", "Pérdida del equipo", "EXCLUSIONES", "Otra cosa")], "r0000000000").claim.status, "missing");
  assert.equal(evaluateSpec(excl, [page(1, "EXCLUSIONES", "Pérdida del equipo")], "r0000000000").claim.status, "verified");
});

test("fila de tabla: un monto fuera de la franja de su cobertura no se hereda", () => {
  const row = { starts: [/^Compras/, /^Retiros/], end: /^IMPORTANTE/ };
  const blocks = [
    { id: "p1-b0", page: 1, x: 34, y: 460, w: 380, text: "Compras no reconocidas" },
    { id: "p1-b1", page: 1, x: 440, y: 450, w: 34, text: "S/ 5,000" },
    { id: "p1-b2", page: 1, x: 34, y: 400, w: 380, text: "Retiros no reconocidos" },
    { id: "p1-b3", page: 1, x: 34, y: 340, w: 380, text: "IMPORTANTE" },
  ];
  const p: Page = { page: 1, width: 595, printedLabel: null, blocks, ...joinBlocks(blocks) };
  const cob = (index: number, start: string): Spec => ({ ...base, id: `cob-${index}`, section: "cubre", sources: [{ page: 1, row: { ...row, index }, pattern: new RegExp(`^${start} (?<monto>S\\/ [\\d,]+)$`) }], text: (v) => `Hasta ${v.monto}.` });
  assert.equal(evaluateSpec(cob(0, "Compras no reconocidas"), [p], "r0000000000").claim.text, "Hasta S/ 5,000.");
  const sinMonto = evaluateSpec(cob(1, "Retiros no reconocidos"), [p], "r0000000000");
  assert.equal(sinMonto.claim.status, "missing");
  assert.equal(sinMonto.blocking.length, 1);
});

test("datos identificatorios en una cita: bloquea la revisión", () => {
  const pii: Spec = { ...base, id: "pii", sources: [{ page: 1, pattern: /Correo: \S+/ }], text: () => "Correo registrado." };
  assert.equal(evaluateSpec(pii, [page(1, "Correo: prueba@gmail.com")], "r0000000000").blocking.length, 1);
});

test("las citas pertenecen a su revisión: el mismo hecho tiene otro ID en otra revisión", () => {
  const pages = [page(1, "Inicio: 21/02/2024"), page(2, "Inicio: 21/02/2024")];
  const a = evaluateSpec(spec, pages, "r0000000000").claim.evidence[0]?.id;
  const b = evaluateSpec(spec, pages, "r1111111111").claim.evidence[0]?.id;
  assert.ok(a && b && a !== b);
});

test("estado de revisión: una evaluación crítica bloquea, una menor no, y el retiro prevalece", () => {
  const s = { revision: "r0000000000", blocking: [] };
  const ev = (severity: "critica" | "menor"): ReviewEvent => ({ type: "evaluated", at: "2026-11-27T00:00:00.000Z", documentId: "celu-seguro", revision: s.revision, actor: "revisor-demo", evaluation: { factId: null, severity, before: null, after: null, evidence: "p. 2", reason: "prueba" } });
  const retiro: ReviewEvent = { type: "withdrawn", at: "2026-11-27T00:00:00.000Z", documentId: "celu-seguro", revision: s.revision, actor: "revisor-demo", reason: "prueba" };
  assert.equal(revisionStatus(s, []), "demo");
  assert.equal(revisionStatus(s, [ev("menor")]), "demo");
  assert.equal(revisionStatus(s, [ev("critica")]), "blocked");
  assert.equal(revisionStatus(s, [ev("critica"), retiro]), "withdrawn");
  assert.equal(revisionStatus(s, [{ ...ev("critica"), revision: "r1111111111" }]), "demo");
  assert.ok(Evaluation.safeParse({ factId: null, severity: "menor", before: null, after: "Falta el plazo", evidence: "p. 6", reason: "omisión" }).success);
});

test("montos: formato peruano sin alterar el valor", () => {
  assert.equal(soles("S/ 3000"), "S/ 3,000");
  assert.equal(soles("S/ 38.90"), "S/ 38.90");
  assert.equal(soles("S/ 15,000"), "S/ 15,000");
});
