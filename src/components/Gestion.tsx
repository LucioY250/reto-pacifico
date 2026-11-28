"use client";

import { useState, type FormEvent } from "react";
import { aprobaciones, type Claim, type Evaluation, type ReviewEvent, type RevisionStatus, type Snapshot } from "@/lib/schema.ts";
import { Filas, FilasEnHoja, Hoja, Pestanas, type Fila } from "./Bloque";
import { Etiqueta, Icono, Marca, type Tono } from "./ui";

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
type Tab = "alertas" | "evidencias" | "vista" | "compartir" | "revision";
type Sub = "datos" | "evaluar" | "historial" | "retirar" | "aprobar";
type HojaAbierta = { tipo: "hecho"; id: string } | { tipo: "lista"; ids: string[] } | null;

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

/** Gestión: elegir y generar a la izquierda; revisar, previsualizar, compartir y evaluar a la derecha. */
export function Gestion({ documents, readOnly }: { documents: Doc[]; readOnly: boolean }) {
  const [selected, setSelected] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [result, setResult] = useState<Result | null>(null);
  const [view, setView] = useState<"elegir" | "resultado">("elegir");
  const [tab, setTab] = useState<Tab>("alertas");
  const [sub, setSub] = useState<Sub>("datos");
  const [hoja, setHoja] = useState<HojaAbierta>(null);
  const [evaluando, setEvaluando] = useState("");
  const [note, setNote] = useState("");

  const guidePath = result ? `/guia/${result.snapshot.documentId}/${result.snapshot.revision}` : "";
  const guideUrl = result ? `${window.location.origin}${guidePath}` : "";
  const api = result ? `/api/revisions/${result.snapshot.documentId}/${result.snapshot.revision}` : "";
  const editable = !readOnly && result?.status === "demo";

  async function generar(e: FormEvent) {
    e.preventDefault();
    if (!selected) return setPhase({ kind: "empty" });
    setPhase({ kind: "generating" });
    setResult(null);
    setNote("");
    setHoja(null);
    const started = performance.now();
    try {
      const g = await call<{ documentId: string; revision: string; reused: boolean; timings: Timings }>("/api/generations", { documentId: selected });
      // Nunca se muestra el resultado de otra póliza: la respuesta debe corresponder a la muestra elegida.
      if (g.documentId !== selected) throw new Error("No se pudo leer esta muestra. Intenta de nuevo.");
      const r = await call<Omit<Result, "generation">>(`/api/revisions/${g.documentId}/${g.revision}`);
      setResult({ ...r, generation: { reused: g.reused, timings: g.timings, seconds: Math.round((performance.now() - started) / 100) / 10 } });
      setPhase({ kind: "ready" });
      setTab("alertas");
      setSub("datos");
      setView("resultado");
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

  async function evaluar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const claim = result?.snapshot.claims.find((c) => c.id === f.get("factId")) ?? null;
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
      setEvaluando("");
      setSub("historial");
      await refrescar(evaluation.severity === "critica" ? "Evaluación crítica registrada: la revisión quedó bloqueada." : "Evaluación registrada.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "No se pudo registrar la evaluación.");
    }
  }

  async function aprobar(rol: "legal" | "cumplimiento") {
    try {
      await call(`${api}/approve`, { rol, nota: null });
      await refrescar(rol === "legal" ? "Aprobada por Legal." : "Aprobada por Cumplimiento.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "No se pudo registrar la aprobación.");
    }
  }

  async function retirar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      await call(`${api}/withdraw`, { reason: String(new FormData(e.currentTarget).get("reason") ?? "").trim() });
      setSub("datos");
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

  const claims = result?.snapshot.claims ?? [];
  const alertas = claims.filter((c) => c.status !== "verified");
  const evaluaciones = (result?.events ?? []).flatMap((e) => (e.type === "evaluated" ? [e.evaluation] : []));
  const fila = (c: Claim): Fila => ({
    id: c.id,
    titulo: c.label,
    dato: c.status === "conflict" ? "Discrepan" : c.status === "missing" ? "Falta" : (c.dato ?? null),
    tono: ESTADO[c.status].tono,
    status: c.status,
    prioridad: c.status !== "verified" ? 0 : c.critical ? 1 : 2,
  });
  const hecho = hoja?.tipo === "hecho" ? claims.find((c) => c.id === hoja.id) : undefined;

  return (
    <div className="app gestion" data-view={view}>
      <Marca derecha={<span className="nota">Gestión · prototipo</span>} />
      <main className="tablero">
        <aside className="lado">
          <h1>Generar guía de una póliza</h1>
          <form style={{ display: "grid", gap: "1rem" }} onSubmit={generar}>
            <fieldset>
              <legend>Documento de muestra</legend>
              <div className="opciones">
                {documents.map((d) => (
                  <label key={d.id} className="opcion">
                    <input type="radio" name="documentId" value={d.id} checked={selected === d.id} onChange={() => setSelected(d.id)} />
                    <span>
                      <strong>{d.title}</strong>
                      <span className="nota" style={{ fontWeight: 400 }}>
                        {d.kind} · {d.pageCount} páginas
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="fila-botones">
              <button className="btn" type="submit" disabled={phase.kind === "generating"}>
                Generar guía
              </button>
              {result && (
                <button className="btn secundario solo-movil" type="button" onClick={() => setView("resultado")}>
                  Ver resultado
                </button>
              )}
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
          <p className="nota">La guía se arma solo con datos localizados en el PDF; cada afirmación enlaza a su página.</p>
        </aside>

        {!result ? (
          <section className="principal vacio" aria-label="Resultado">
            <p>Elige una póliza y genera su guía para revisarla aquí.</p>
          </section>
        ) : (
          <section className="principal" data-result={result.snapshot.documentId} aria-labelledby="t-revision">
            <div className="cabecera">
              <div className="linea">
                <button type="button" className="cerrar solo-movil" onClick={() => setView("elegir")} aria-label="Cambiar de muestra">
                  <Icono nombre="atras" size={18} />
                </button>
                <h2 id="t-revision">{result.document.title}</h2>
                <Etiqueta tono={REVISION[result.status].tono}>{REVISION[result.status].texto}</Etiqueta>
              </div>
              <div className="fila-botones">
                {result.status === "demo" && (
                  <>
                    <a className="btn" href={guidePath}>
                      Abrir guía
                    </a>
                    <button className="btn secundario" type="button" onClick={copiar}>
                      Copiar enlace
                    </button>
                  </>
                )}
                <span aria-live="polite" role="status" className="nota" data-note>
                  {note || (
                    <span className="solo-ancho">
                      Revisión <code data-revision>{result.snapshot.revision}</code> · {result.generation.seconds} s
                    </span>
                  )}
                </span>
              </div>
            </div>

            <Pestanas
              estilo="subrayado"
              nombre="Resultado"
              actual={tab}
              onChange={setTab}
              tabs={[
                { id: "alertas", texto: "Alertas", n: alertas.length },
                { id: "evidencias", texto: "Evidencias", n: claims.length },
                { id: "vista", texto: "Vista" },
                { id: "compartir", texto: "Compartir" },
                { id: "revision", texto: "Revisión", n: evaluaciones.length || undefined },
              ]}
            />

            <div className={`panel${tab === "revision" ? " con-sub" : ""}`} role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
              {(tab === "alertas" || tab === "evidencias") &&
                ((tab === "alertas" ? alertas : claims).length === 0 ? (
                  <p className="vacio">Sin datos pendientes en esta revisión.</p>
                ) : (
                  <Filas
                    key={tab}
                    items={(tab === "alertas" ? alertas : claims).map(fila)}
                    onOpen={(id) => setHoja({ tipo: "hecho", id })}
                    onMas={(ids) => setHoja({ tipo: "lista", ids })}
                    nombre={tab === "alertas" ? "Datos pendientes y discrepancias" : "Panel de evidencias"}
                  />
                ))}

              {tab === "vista" &&
                (result.status === "demo" ? <iframe className="telefono" src={guidePath} title={`Vista previa de la guía de ${result.document.title}`} /> : <p className="vacio">Esta revisión no tiene una guía que mostrar.</p>)}

              {tab === "compartir" &&
                (result.status !== "demo" ? (
                  <p className="aviso error" style={{ alignSelf: "start" }}>
                    Esta revisión no se puede compartir.
                  </p>
                ) : (
                  <div className="canales">
                    <article className="canal" data-channel="email" aria-label="Vista previa de correo">
                      <Etiqueta tono="contexto">Correo · vista previa</Etiqueta>
                      <div className="correo">
                        <p>
                          <strong>Asunto:</strong> Tu guía de {result.document.title}
                        </p>
                        <p>Preparamos una guía de una pantalla con lo que cubre tu seguro, lo que no cubre y qué hacer si pasa algo.</p>
                        <a href={guideUrl}>{guideUrl}</a>
                      </div>
                    </article>
                    <article className="canal" data-channel="whatsapp" aria-label="Vista previa de WhatsApp">
                      <Etiqueta tono="contexto">WhatsApp · vista previa</Etiqueta>
                      <div className="chat">
                        <div className="burbuja">
                          <p>Tu guía de {result.document.title}: qué cubre, qué no y qué hacer.</p>
                          <a href={guideUrl}>{guideUrl}</a>
                        </div>
                      </div>
                    </article>
                    <p className="nota" style={{ gridColumn: "1 / -1" }}>
                      Simulación: no se envía nada ni se piden correos o teléfonos. Ambos canales llevan a la misma revisión.
                    </p>
                  </div>
                ))}

              {tab === "revision" && (
                <>
                  <Pestanas
                    estilo="segmento"
                    nombre="Revisión"
                    actual={sub}
                    onChange={setSub}
                    tabs={[
                      { id: "datos", texto: "Datos" },
                      { id: "historial", texto: "Historial", n: evaluaciones.length },
                      ...(editable ? [{ id: "aprobar" as const, texto: "Aprobar" }, { id: "evaluar" as const, texto: "Evaluar" }, { id: "retirar" as const, texto: "Retirar" }] : []),
                    ]}
                  />
                  <div className="contenedor-sub" role="tabpanel" id={`panel-${sub}`} aria-labelledby={`tab-${sub}`}>
                    {sub === "datos" && (
                      <dl className="datos">
                        <div>
                          <dt>Revisión</dt>
                          <dd>
                            <code>{result.snapshot.revision}</code> {result.generation.reused ? "(ya existía: mismo PDF y mismas versiones)" : "(nueva)"} · PDF <code>{result.snapshot.pdfSha256.slice(0, 16)}…</code>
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
                        {result.snapshot.blocking.length > 0 && (
                          <div>
                            <dt>Bloqueos</dt>
                            {result.snapshot.blocking.map((b) => (
                              <dd key={b}>{b}</dd>
                            ))}
                          </div>
                        )}
                        {readOnly && <p className="aviso">Este despliegue es de solo lectura: la evaluación y el retiro se ejecutan en una instalación local.</p>}
                      </dl>
                    )}

                    {sub === "historial" && (
                      <>
                        <p className="nota">Una evaluación registra lo que observó quien revisa. No es una aprobación de Legal ni de Cumplimiento.</p>
                        {evaluaciones.length === 0 && <p>Aún no hay evaluaciones de esta revisión.</p>}
                        <ul style={{ display: "grid", gap: "0.5rem" }}>
                          {evaluaciones.map((e, i) => (
                            <li key={i} className={`aviso${e.severity === "critica" ? " error" : ""}`} data-evaluation={e.factId ?? "omision"}>
                              <strong>
                                {e.severity === "critica" ? "Error crítico" : "Observación"} · {e.factId ?? "omisión"}
                              </strong>
                              {e.after && <> · Propuesto: {e.after}</>} · Evidencia: {e.evidence} · Motivo: {e.reason}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}

                    {sub === "evaluar" && editable && (
                      <form className="formulario" onSubmit={evaluar}>
                        <label>
                          Qué se evalúa
                          <select name="factId" value={evaluando} onChange={(e) => setEvaluando(e.target.value)}>
                            <option value="">Una omisión: algo que la guía no dice</option>
                            {claims.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Gravedad
                          <select name="severity" defaultValue="menor">
                            <option value="menor">Observación menor</option>
                            <option value="critica">Error crítico: bloquea la revisión</option>
                          </select>
                        </label>
                        <label className="ancho">
                          Qué debería decir la guía
                          <textarea name="after" rows={1} maxLength={600} />
                        </label>
                        <label>
                          Evidencia (página y cita del documento)
                          <input type="text" name="evidence" required minLength={3} maxLength={300} />
                        </label>
                        <label>
                          Motivo
                          <input type="text" name="reason" required minLength={3} maxLength={600} />
                        </label>
                        <div className="fila-botones ancho">
                          <button className="btn" type="submit">
                            Registrar evaluación
                          </button>
                        </div>
                      </form>
                    )}

                    {sub === "aprobar" && editable && (() => {
                      const a = aprobaciones(result.events, result.snapshot.revision);
                      const completadas = result.snapshot.claims.filter((c) => c.condicion);
                      const reescritas = (result.snapshot.extraccion?.descartados ?? []).filter((d) => d.motivo.startsWith("Reescrita tras"));
                      const pendientes = result.snapshot.claims.filter((c) => c.status !== "verified");
                      return (
                        <div style={{ display: "grid", gap: "0.75rem" }} data-aprobacion>
                          <p>Aprueban la versión exacta <code>{result.snapshot.revision}</code>. Si el contenido cambia, es otra revisión y necesita su propia aprobación. Revisa primero lo que marcó el juez:</p>
                          <ul className="nota" style={{ margin: 0, paddingLeft: "1.25rem" }}>
                            <li data-revisar="reescritas">{reescritas.length} frases que el redactor reescribió tras el juez: {reescritas.map((d) => d.etiqueta).join(", ") || "ninguna"}.</li>
                            <li data-revisar="completadas">{completadas.length} frases con una condición copiada del PDF: {completadas.map((c) => c.label).join(", ") || "ninguna"}.</li>
                            <li data-revisar="pendientes">{pendientes.length} datos sin confirmar: Legal decide qué dice el contrato y corrige el documento en su origen.</li>
                          </ul>
                          {pendientes.length > 0 && (
                            <ul className="nota" style={{ margin: 0, paddingLeft: "1.25rem", display: "grid", gap: "0.25rem" }} data-doble-chequeo>
                              {pendientes.map((c) => (
                                <li key={c.id}>
                                  <strong>{c.label}</strong> · {c.reason ?? c.text}{" "}
                                  {c.evidence.map((e) => (
                                    <a key={e.id} href={`/guia/${result.snapshot.documentId}/${result.snapshot.revision}/fuente/${e.id}`}>
                                      p. {e.page}{" "}
                                    </a>
                                  ))}
                                </li>
                              ))}
                            </ul>
                          )}
                          {result.snapshot.ficha && (
                            <div data-ficha={result.snapshot.ficha.tipo}>
                              <p>
                                <strong>Ficha estándar · {result.snapshot.ficha.nombre}</strong> (ejemplo, no oficial):{" "}
                                {result.snapshot.ficha.preguntas.filter((q) => q.estado === "respondida").length} de {result.snapshot.ficha.preguntas.length} preguntas respondidas.
                              </p>
                              <ul className="nota" style={{ margin: 0, paddingLeft: "1.25rem" }}>
                                {result.snapshot.ficha.preguntas.map((q) => (
                                  <li key={q.id} data-pregunta={q.id} data-estado={q.estado}>
                                    {q.estado === "respondida" ? "✓" : "!"} {q.texto}
                                    {q.estado !== "respondida" && " — sin confirmar"}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          <p data-estado-aprobacion>
                            Legal: {a.legal ? "aprobó" : "pendiente"} · Cumplimiento: {a.cumplimiento ? "aprobó" : "pendiente"}
                          </p>
                          <div className="fila-botones">
                            <button className="btn" type="button" disabled={Boolean(a.legal)} onClick={() => aprobar("legal")}>
                              Aprobar como Legal
                            </button>
                            <button className="btn" type="button" disabled={Boolean(a.cumplimiento)} onClick={() => aprobar("cumplimiento")}>
                              Aprobar como Cumplimiento
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {sub === "retirar" && editable && (
                      <form style={{ display: "grid", gap: "0.75rem" }} onSubmit={retirar}>
                        <p>Al retirar, el enlace ya compartido deja de mostrar la guía y pasa a mostrar un aviso. No se puede deshacer.</p>
                        <label>
                          Motivo del retiro
                          <input type="text" name="reason" required minLength={3} maxLength={300} />
                        </label>
                        <div className="fila-botones">
                          <button className="btn" type="submit">
                            Retirar revisión
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </>
              )}
            </div>
          </section>
        )}
      </main>

      <Hoja abierta={hoja !== null} titulo={hecho ? hecho.label : "Todas las afirmaciones"} onClose={() => setHoja(null)}>
        {hoja?.tipo === "lista" && (
          <FilasEnHoja nombre="Todas las afirmaciones" onOpen={(id) => setHoja({ tipo: "hecho", id })} items={claims.filter((c) => hoja.ids.includes(c.id)).map(fila)} />
        )}
        {hecho && result && (
          <div className="hecho" data-detail={hecho.id}>
            <div className="chips">
              <Etiqueta tono={ESTADO[hecho.status].tono}>{ESTADO[hecho.status].texto}</Etiqueta>
              {hecho.dato && <span className="etiqueta">{hecho.dato}</span>}
            </div>
            <p className="nota">
              {SECCION[hecho.section]} · {hecho.critical ? "dato crítico" : "dato complementario"}
              {hecho.reason ? ` · ${hecho.reason}` : ""}
            </p>
            <p>{hecho.text}</p>
            <ul className="evidencias">
              {hecho.evidence.map((e) => (
                <li key={e.id}>
                  <a href={`${guidePath}/fuente/${e.id}`} aria-label={`p. ${e.page}: evidencia de «${hecho.label}», página ${e.page}`}>
                    p. {e.page}
                    {e.printedLabel ? ` (impresa ${e.printedLabel})` : ""}
                  </a>{" "}
                  ·{" "}
                  <a href={`/polizas/${result.document.file}#page=${e.page}`} aria-label={`original: PDF de «${hecho.label}», página ${e.page}`}>
                    original
                  </a>{" "}
                  · «{e.quote}»
                </li>
              ))}
            </ul>
            {editable && (
              <div className="fila-botones">
                <button
                  type="button"
                  className="btn secundario"
                  onClick={() => {
                    setEvaluando(hecho.id);
                    setHoja(null);
                    setTab("revision");
                    setSub("evaluar");
                  }}
                >
                  Evaluar esta afirmación
                </button>
              </div>
            )}
          </div>
        )}
      </Hoja>
    </div>
  );
}
