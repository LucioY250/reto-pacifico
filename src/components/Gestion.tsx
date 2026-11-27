"use client";

import { useState, type FormEvent } from "react";
import type { Claim, Evaluation, ReviewEvent, RevisionStatus, Snapshot } from "@/lib/schema.ts";
import { Etiqueta, type Tono } from "./ui";

type Doc = { id: string; title: string; kind: string; pageCount: number };
type Timings = { hashMs: number; extractMs: number; rulesMs: number; totalMs: number };
type Result = {
  document: Doc & { file: string; sourceUrl: string; sourceNote: string; sha256: string };
  status: RevisionStatus;
  snapshot: Snapshot;
  events: ReviewEvent[];
  generation: { reused: boolean; timings: Timings; seconds: number };
};
type Phase = { kind: "idle" } | { kind: "empty" } | { kind: "generating" } | { kind: "error"; message: string } | { kind: "ready" };

const ESTADO: Record<Claim["status"], { texto: string; tono: Tono }> = {
  verified: { texto: "Verificado", tono: "cubierto" },
  missing: { texto: "Dato por verificar: falta en el documento", tono: "pendiente" },
  conflict: { texto: "Dato por verificar: las fuentes discrepan", tono: "pendiente" },
};
const REVISION: Record<RevisionStatus, { texto: string; tono: Tono }> = {
  demo: { texto: "Muestra compartible", tono: "cubierto" },
  blocked: { texto: "Bloqueada: no se puede compartir", tono: "excluido" },
  withdrawn: { texto: "Retirada", tono: "excluido" },
};
const SECCION: Record<Claim["section"], string> = { cubre: "Qué cubre", "no-cubre": "Qué no cubre", condiciones: "Condiciones", "que-hacer": "Qué hacer", detalle: "Detalle" };

async function call<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { error?: { message?: string } } | null)?.error?.message;
    throw new Error(message ?? "No se pudo completar la operación. Intenta de nuevo.");
  }
  return data as T;
}

export function Gestion({ documents, readOnly }: { documents: Doc[]; readOnly: boolean }) {
  const [selected, setSelected] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [result, setResult] = useState<Result | null>(null);
  const [note, setNote] = useState("");

  const guidePath = result ? `/guia/${result.snapshot.documentId}/${result.snapshot.revision}` : "";
  const guideUrl = result ? `${window.location.origin}${guidePath}` : "";
  const api = result ? `/api/revisions/${result.snapshot.documentId}/${result.snapshot.revision}` : "";

  async function generar(e: FormEvent) {
    e.preventDefault();
    if (!selected) return setPhase({ kind: "empty" });
    setPhase({ kind: "generating" });
    setResult(null);
    setNote("");
    const started = performance.now();
    try {
      const g = await call<{ documentId: string; revision: string; reused: boolean; timings: Timings }>("/api/generations", { documentId: selected });
      // Nunca se muestra el resultado de otra póliza: la respuesta debe corresponder a la muestra elegida.
      if (g.documentId !== selected) throw new Error("No se pudo leer esta muestra. Intenta de nuevo.");
      const r = await call<Omit<Result, "generation">>(`/api/revisions/${g.documentId}/${g.revision}`);
      setResult({ ...r, generation: { reused: g.reused, timings: g.timings, seconds: Math.round((performance.now() - started) / 100) / 10 } });
      setPhase({ kind: "ready" });
    } catch (err) {
      setPhase({ kind: "error", message: err instanceof Error ? err.message : "No se pudo leer esta muestra. Intenta de nuevo." });
    }
  }

  async function refrescar(mensaje: string) {
    if (!result) return;
    const r = await call<Omit<Result, "generation">>(api);
    setResult({ ...r, generation: result.generation });
    setNote(mensaje);
  }

  async function evaluar(e: FormEvent<HTMLFormElement>, claim: Claim | null) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const evaluation: Evaluation = {
      factId: claim?.id ?? null,
      severity: f.get("severity") === "critica" ? "critica" : "menor",
      before: claim?.text ?? null,
      after: String(f.get("after") ?? "").trim() || null,
      evidence: String(f.get("evidence") ?? "").trim(),
      reason: String(f.get("reason") ?? "").trim(),
    };
    try {
      await call(`${api}/evaluations`, evaluation);
      form.reset();
      await refrescar(evaluation.severity === "critica" ? "Evaluación crítica registrada: la revisión quedó bloqueada." : "Evaluación registrada.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "No se pudo registrar la evaluación.");
    }
  }

  async function retirar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      await call(`${api}/withdraw`, { reason: String(new FormData(e.currentTarget).get("reason") ?? "").trim() });
      await refrescar("Revisión retirada: el enlace compartido ahora muestra un aviso.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "No se pudo retirar la revisión.");
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(guideUrl);
      setNote("Enlace copiado.");
    } catch {
      setNote("No se pudo copiar. Selecciona el enlace y cópialo manualmente.");
    }
  }

  const alertas = result?.snapshot.claims.filter((c) => c.status !== "verified") ?? [];
  const evaluaciones = result?.events.filter((e) => e.type === "evaluated") ?? [];

  return (
    <>
      <form className="pila" onSubmit={generar}>
        <fieldset>
          <legend>Documento de muestra</legend>
          {documents.map((d) => (
            <label key={d.id} className="opcion">
              <input type="radio" name="documentId" value={d.id} checked={selected === d.id} onChange={() => setSelected(d.id)} />
              <span>
                {d.title}
                <span className="nota" style={{ display: "block", fontWeight: 400 }}>
                  {d.kind} · muestra pública · {d.pageCount} páginas
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="fila">
          <button className="btn" type="submit" disabled={phase.kind === "generating"}>
            Generar guía
          </button>
        </div>
        <div aria-live="polite" role="status">
          {phase.kind === "empty" && <p className="aviso">Elige una muestra para generar su guía.</p>}
          {phase.kind === "generating" && <p className="aviso">Generando la guía…</p>}
          {phase.kind === "error" && <p className="aviso error">{phase.message}</p>}
          {phase.kind === "ready" && result && result.status === "demo" && <p className="aviso ok">Guía de {result.document.title} lista.</p>}
          {phase.kind === "ready" && result && result.status !== "demo" && (
            <p className="aviso error">
              La revisión de {result.document.title} está {result.status === "withdrawn" ? "retirada" : "bloqueada"}: no hay una guía que compartir.
            </p>
          )}
        </div>
      </form>

      {result && (
        <div className="pila" data-result={result.snapshot.documentId}>
          <section className="tarjeta" aria-labelledby="t-revision">
            <h2 id="t-revision">Revisión de {result.document.title}</h2>
            <Etiqueta tono={REVISION[result.status].tono}>{REVISION[result.status].texto}</Etiqueta>
            <dl>
              <div>
                <dt>Revisión</dt>
                <dd>
                  <code>{result.snapshot.revision}</code> {result.generation.reused ? "(ya existía: mismo PDF y mismas versiones)" : "(nueva)"}
                </dd>
              </div>
              <div>
                <dt>PDF (SHA-256)</dt>
                <dd>
                  <code>{result.snapshot.pdfSha256.slice(0, 16)}…</code>
                </dd>
              </div>
              <div>
                <dt>Tiempo</dt>
                <dd data-seconds={result.generation.seconds}>
                  {result.generation.seconds} s hasta ver el resultado · servidor {result.generation.timings.totalMs} ms (lectura {result.generation.timings.extractMs} ms, reglas {result.generation.timings.rulesMs} ms)
                </dd>
              </div>
              <div>
                <dt>Versiones</dt>
                <dd>
                  lector {result.snapshot.versions.parser} · reglas {result.snapshot.versions.rules} · plantilla {result.snapshot.versions.template} · sin modelo de IA
                </dd>
              </div>
              <div>
                <dt>Origen</dt>
                <dd>
                  {result.document.sourceNote} <a href={result.document.sourceUrl}>URL de referencia</a>
                </dd>
              </div>
            </dl>
            {result.snapshot.blocking.length > 0 && (
              <div className="aviso error">
                <strong>Bloqueada al generar:</strong>
                <ul>
                  {result.snapshot.blocking.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            )}
            {result.status === "demo" && (
              <div className="fila">
                <a className="btn" href={guidePath}>
                  Abrir guía del asegurado
                </a>
                <button className="btn secundario" type="button" onClick={copiar}>
                  Copiar enlace
                </button>
              </div>
            )}
            <p aria-live="polite" role="status" className="nota" data-note>
              {note}
            </p>
          </section>

          <section className="tarjeta" aria-labelledby="t-alertas">
            <h2 id="t-alertas">Datos pendientes y discrepancias ({alertas.length})</h2>
            {alertas.length === 0 ? (
              <p>Sin datos pendientes en esta revisión.</p>
            ) : (
              <ul className="pila">
                {alertas.map((c) => (
                  <li key={c.id} className="aviso" data-alert={c.id}>
                    <strong>
                      {c.label}: {c.status === "conflict" ? "las fuentes discrepan" : "falta en el documento"}
                    </strong>
                    <span>{c.text}</span>
                    {c.evidence.map((e) => (
                      <span key={e.id}>
                        p. {e.page}: «{e.quote}»
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="dos">
            <section className="pila" aria-labelledby="t-preview">
              <h2 id="t-preview">Vista previa del asegurado</h2>
              <iframe className="marco" src={guidePath} title={`Vista previa de la guía de ${result.document.title}`} />
            </section>

            <section className="tarjeta" aria-labelledby="t-evidencia">
              <h2 id="t-evidencia">Panel de evidencias ({result.snapshot.claims.length} afirmaciones)</h2>
              <div>
                {result.snapshot.claims.map((c) => (
                  <article key={c.id} className="evidencia" data-claim={c.id}>
                    <p className="nota">
                      {SECCION[c.section]} · {c.critical ? "dato crítico" : "dato complementario"}
                    </p>
                    <h3>{c.label}</h3>
                    <Etiqueta tono={ESTADO[c.status].tono}>{ESTADO[c.status].texto}</Etiqueta>
                    <p>{c.text}</p>
                    {c.reason && <p className="nota">{c.reason}</p>}
                    <p className="citas">
                      {c.evidence.map((e) => (
                        <span key={e.id}>
                          <a href={`${guidePath}/fuente/${e.id}`} aria-label={`Evidencia de «${c.label}», página ${e.page}`}>
                            p. {e.page}
                            {e.printedLabel ? ` (impresa ${e.printedLabel})` : ""}
                          </a>{" "}
                          ·{" "}
                          <a href={`/polizas/${result.document.file}#page=${e.page}`} aria-label={`PDF original de «${c.label}», página ${e.page}`}>
                            original
                          </a>
                        </span>
                      ))}
                    </p>
                    {!readOnly && result.status === "demo" && <FormularioEvaluacion claim={c} onSubmit={evaluar} />}
                  </article>
                ))}
              </div>
            </section>
          </div>

          <section className="tarjeta" aria-labelledby="t-evaluacion">
            <h2 id="t-evaluacion">Evaluación y retiro</h2>
            <p className="nota">Una evaluación registra lo que observó quien revisa. No es una aprobación de Legal ni de Cumplimiento.</p>
            {readOnly && <p className="aviso">Este despliegue es de solo lectura: la evaluación y el retiro se ejecutan en una instalación local (ver README).</p>}
            {evaluaciones.length > 0 && (
              <ul className="pila">
                {evaluaciones.map((e, i) =>
                  e.type === "evaluated" ? (
                    <li key={i} className={`aviso${e.evaluation.severity === "critica" ? " error" : ""}`} data-evaluation={e.evaluation.factId ?? "omision"}>
                      <strong>
                        {e.evaluation.severity === "critica" ? "Error crítico" : "Observación"} · {e.evaluation.factId ?? "omisión"}
                      </strong>
                      {e.evaluation.before && <span>Antes: {e.evaluation.before}</span>}
                      {e.evaluation.after && <span>Después propuesto: {e.evaluation.after}</span>}
                      <span>Evidencia: {e.evaluation.evidence}</span>
                      <span>Motivo: {e.evaluation.reason}</span>
                    </li>
                  ) : null,
                )}
              </ul>
            )}
            {!readOnly && result.status === "demo" && (
              <>
                <FormularioEvaluacion claim={null} onSubmit={evaluar} />
                <details>
                  <summary>Retirar esta revisión</summary>
                  <form className="pila" onSubmit={retirar}>
                    <label>
                      Motivo del retiro
                      <input type="text" name="reason" required minLength={3} maxLength={300} />
                    </label>
                    <div className="fila">
                      <button className="btn secundario" type="submit">
                        Retirar revisión
                      </button>
                    </div>
                  </form>
                </details>
              </>
            )}
          </section>

          <section className="tarjeta" aria-labelledby="t-compartir">
            <h2 id="t-compartir">Compartir: vistas previas</h2>
            {result.status !== "demo" ? (
              <p className="aviso error">Esta revisión no se puede compartir.</p>
            ) : (
              <>
                <p className="nota">Simulación. No se envía nada ni se piden correos o teléfonos. Ambos canales llevan a la misma revisión.</p>
                <div className="dos">
                  <article className="canal" data-channel="email" aria-label="Vista previa de correo">
                    <Etiqueta tono="contexto">Correo (vista previa)</Etiqueta>
                    <p>
                      <strong>Asunto:</strong> Tu guía de {result.document.title}
                    </p>
                    <p>Hola. Preparamos una guía de una página con lo que cubre tu seguro, lo que no cubre y qué hacer si pasa algo.</p>
                    <p>
                      <a href={guideUrl}>{guideUrl}</a>
                    </p>
                  </article>
                  <article className="canal" data-channel="whatsapp" aria-label="Vista previa de WhatsApp">
                    <Etiqueta tono="contexto">WhatsApp (vista previa)</Etiqueta>
                    <div className="burbuja">
                      <p>Tu guía de {result.document.title}: qué cubre, qué no y qué hacer.</p>
                      <p>
                        <a href={guideUrl}>{guideUrl}</a>
                      </p>
                    </div>
                  </article>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function FormularioEvaluacion({ claim, onSubmit }: { claim: Claim | null; onSubmit: (e: FormEvent<HTMLFormElement>, claim: Claim | null) => void }) {
  return (
    <details>
      <summary>{claim ? "Evaluar esta afirmación" : "Registrar una omisión"}</summary>
      <form className="pila" onSubmit={(e) => onSubmit(e, claim)}>
        <label>
          Gravedad
          <select name="severity" defaultValue="menor">
            <option value="menor">Observación menor</option>
            <option value="critica">Error crítico: bloquea la revisión</option>
          </select>
        </label>
        <label>
          {claim ? "Texto propuesto (después)" : "Qué debería decir la guía"}
          <textarea name="after" rows={2} maxLength={600} />
        </label>
        <label>
          Evidencia (página y cita del documento)
          <input type="text" name="evidence" required minLength={3} maxLength={300} />
        </label>
        <label>
          Motivo
          <input type="text" name="reason" required minLength={3} maxLength={600} />
        </label>
        <div className="fila">
          <button className="btn secundario" type="submit">
            Registrar evaluación
          </button>
        </div>
      </form>
    </details>
  );
}
