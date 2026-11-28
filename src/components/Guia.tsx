import type { Claim, Section, Snapshot } from "@/lib/schema.ts";
import { Icono, Marca, type Tono } from "./ui";

type Props = {
  docId: string;
  adjuntado: boolean;
  title: string;
  insurer: string;
  fuente: string;
  base: string;
  pdf: string | null;
  snapshot: Snapshot;
  generadaEl: string | null;
  aprobada: { legal: string | null; cumplimiento: string | null; validada: boolean };
  aviso: { tipo: "ahora" | "previa"; segundos: number | null } | null;
};

const SECCIONES: { id: Section; titulo: string; tono: Tono; icono: string }[] = [
  { id: "cubre", titulo: "Qué cubre", tono: "cubierto", icono: "cubierto" },
  { id: "no-cubre", titulo: "Qué no cubre", tono: "excluido", icono: "excluido" },
  { id: "que-hacer", titulo: "Qué hacer si pasa algo", tono: "contexto", icono: "contexto" },
  { id: "condiciones", titulo: "Condiciones, montos y plazos", tono: "contexto", icono: "contexto" },
];

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Lima" });

function Fuentes({ c, base, fuente }: { c: Claim; base: string; fuente: string }) {
  if (c.evidence.length === 0) return null;
  return (
    <span className="fuentes-linea">
      {c.evidence.map((e, i) => (
        <a key={e.id} href={`${base}/fuente/${e.id}`} aria-label={`${fuente}, p. ${e.page}. Fuente de «${c.label}», página ${e.page}`}>
          {i === 0 ? `${fuente}, p. ${e.page}` : `p. ${e.page}`}
        </a>
      ))}
    </span>
  );
}

/** Condición que la frase calla, copiada literal del PDF por el segundo lector. */
function Condicion({ c }: { c: Claim }) {
  if (!c.condicion) return null;
  return (
    <span className="nota" data-condicion>
      {" "}
      · Según el documento, p. {c.condicion.pagina}: «{c.condicion.texto}»
    </span>
  );
}

function Frase({ c, base, fuente, n }: { c: Claim; base: string; fuente: string; n?: number }) {
  return (
    <li className="frase" data-claim={c.id} data-status={c.status}>
      {n !== undefined && <span className="numero">{n}</span>}
      <p>
        {c.text} <Fuentes c={c} base={base} fuente={fuente} />
        <Condicion c={c} />
      </p>
    </li>
  );
}

const rangos = (ns: number[]) => ns.map((n) => `${n}`).join(", ");

function Leida({ lectura }: { lectura: NonNullable<Snapshot["lectura"]> }) {
  const de = (f: (l: (typeof lectura)[number]) => boolean) => lectura.filter(f).map((l) => l.page);
  const ocr = de((l) => l.ruta === "ocr" && l.ok);
  const tabla = de((l) => l.ruta === "tabla" && l.proveedor === "llamaparse");
  const sinLeer = de((l) => !l.ok);
  const partes = [ocr.length ? `con OCR la${ocr.length > 1 ? "s páginas" : " página"} ${rangos(ocr)}` : "", tabla.length ? `con estructura de tabla la${tabla.length > 1 ? "s páginas" : " página"} ${rangos(tabla)}` : ""].filter(Boolean);
  return (
    <span data-lectura>
      {partes.length ? `Se leyó ${partes.join(" y ")}; el resto, con su texto nativo.` : "Todas las páginas se leyeron con su texto nativo, sin OCR."}
      {sinLeer.length > 0 && ` No se pudo leer: página${sinLeer.length > 1 ? "s" : ""} ${rangos(sinLeer)}.`}
    </span>
  );
}

/** Tramo literal de la cita alrededor de su primera cifra (o su inicio), sin alterar el texto: la cita completa queda en la fuente. */
function tramo(cita: string, ancho = 110): string {
  if (cita.length <= ancho) return cita;
  const i = Math.max(0, (cita.search(/\d/) + 1 || 1) - 1 - ancho / 2);
  const inicio = i === 0 ? 0 : cita.lastIndexOf(" ", i) + 1;
  const fin = cita.indexOf(" ", Math.min(cita.length, inicio + ancho));
  const corte = cita.slice(inicio, fin === -1 ? cita.length : fin);
  return `${inicio > 0 ? "… " : ""}${corte}${fin === -1 ? "" : " …"}`;
}

function Paso({ c, n, base, fuente }: { c: Claim; n: number; base: string; fuente: string }) {
  const pendiente = c.status !== "verified";
  return (
    <li className={`paso${pendiente ? " pendiente" : ""}`} data-claim={c.id} data-status={c.status}>
      <span className="numero">{pendiente ? "!" : n}</span>
      <div>
        {pendiente ? (
          <p>
            <strong>No pudimos confirmar este paso ({c.label}):</strong> {c.evidence[0] ? <q>{tramo(c.evidence[0].quote)}</q> : c.text} <Fuentes c={c} base={base} fuente={fuente} />
          </p>
        ) : (
          <>
            <p>
              {c.text} <Fuentes c={c} base={base} fuente={fuente} />
              <Condicion c={c} />
            </p>
            {(c.plazo || c.desde) && (
              <p className="plazo" data-plazo>
                {c.plazo && (
                  <>
                    Plazo: <strong>{c.plazo}</strong>
                  </>
                )}
                {c.plazo && c.desde && " · "}
                {c.desde && <>Se cuenta «{c.desde}»</>}
              </p>
            )}
          </>
        )}
      </div>
    </li>
  );
}

/** Guía del asegurado: primero qué hacer ahora; luego qué cubre y qué no; lo pendiente, a la vista; los detalles y el modelo, abajo. */
export function Guia({ docId, adjuntado, title, insurer, fuente, base, pdf, snapshot, generadaEl, aprobada, aviso }: Props) {
  const claims = snapshot.claims;
  const pendientes = claims.filter((c) => c.status !== "verified" && c.section !== "que-hacer");
  const verificados = (s: Section) => claims.filter((c) => c.section === s && c.status === "verified");
  // Orden por urgencia del plazo verificado: «de inmediato», luego horas, luego días; sin plazo, al final y en el orden del documento.
  const urgencia = (c: Claim) => {
    const p = (c.plazo ?? "").toLowerCase();
    if (/inmediat/.test(p)) return 0;
    const n = Number(p.match(/\d+/)?.[0]);
    if (!Number.isFinite(n)) return Infinity;
    return /hora/.test(p) ? n : /d[ií]a/.test(p) ? n * 24 : Infinity;
  };
  const pasos = [...verificados("que-hacer").map((c, i) => ({ c, i })).sort((a, b) => urgencia(a.c) - urgencia(b.c) || a.i - b.i).map((x) => x.c), ...claims.filter((c) => c.section === "que-hacer" && c.status !== "verified")];
  // Arriba, los tres pasos verificados más urgentes y los que no se pudieron confirmar (con su cita); el resto, más abajo.
  // Tres lugares arriba: hasta dos pasos sin confirmar (con su cita) y los confirmados más urgentes; el resto, más abajo.
  const confirmados = pasos.filter((c) => c.status === "verified");
  const sinConfirmar = pasos.filter((c) => c.status !== "verified");
  const nPend = Math.min(sinConfirmar.length, 2);
  const urgentes = [...confirmados.slice(0, 3 - nPend), ...sinConfirmar.slice(0, nPend)];
  const otrosPasos = [...confirmados.slice(3 - nPend), ...sinConfirmar.slice(nPend)];
  const detalle = claims.filter((c) => c.section === "detalle" && c.status === "verified");
  const conIa = Boolean(snapshot.versions.model);
  const ex = snapshot.extraccion;

  return (
    <div className="pagina">
      <Marca />
      <main className="guia env">
        <header className="guia-cabeza">
          <span className="producto">
            <Icono nombre={docId} size={22} />
          </span>
          <div>
            <h1>{title}</h1>
            <p className="estado" data-estado-guia>
              {adjuntado ? "PDF adjuntado" : "Muestra pública"} ·{" "}
              {aprobada.validada ? `Validada por Legal y Cumplimiento el ${fecha(aprobada.cumplimiento! > aprobada.legal! ? aprobada.cumplimiento! : aprobada.legal!)}` : aprobada.legal || aprobada.cumplimiento ? `Aprobada por ${aprobada.legal ? "Legal" : "Cumplimiento"}; falta ${aprobada.legal ? "Cumplimiento" : "Legal"}` : conIa ? "Borrador con IA, no validado" : "Referencia escrita con reglas"}
            </p>
          </div>
        </header>

        <section className="ahora" data-respuesta="que-hacer" aria-labelledby="t-ahora">
          <h2 id="t-ahora">Qué hago ahora si pasa algo</h2>
          {pasos.length === 0 ? (
            <p className="nota">No se pudo confirmar ningún paso con respaldo en el documento. Revisa el PDF original.</p>
          ) : (
            <ol>
              {urgentes.map((c, i) => (
                <Paso key={c.id} c={c} n={i + 1} base={base} fuente={fuente} />
              ))}
            </ol>
          )}
        </section>

        <section className="respuestas" aria-label="Qué cubre y qué no cubre">
          {(["cubre", "no-cubre"] as const).map((s) => {
            const sec = SECCIONES.find((x) => x.id === s)!;
            // Sin resumen confirmado, responde la primera frase confirmada que contesta la pregunta («Cubre…» / «No cubre…»); si no hay, se dice.
            const contesta = s === "cubre" ? /^cubre\b/i : /^no cubre\b/i;
            const c = snapshot.resumen?.[s] ?? verificados(s).find((x) => contesta.test(x.text)) ?? null;
            return (
              <article key={s} className={`respuesta ${sec.tono}`} data-respuesta={s}>
                <span className={`icono ${sec.tono}`}>
                  <Icono nombre={sec.icono} size={16} />
                </span>
                <div>
                  <h2>{sec.titulo}</h2>
                  {c ? (
                    <p>
                      {c.text} <Fuentes c={c} base={base} fuente={fuente} />
                    </p>
                  ) : (
                    <p className="nota">No se pudo confirmar una respuesta con respaldo en el documento.</p>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        {otrosPasos.length > 0 && (
          <section className="ahora mas-pasos" aria-labelledby="t-mas-pasos">
            <h2 id="t-mas-pasos">Después</h2>
            <ol start={4}>
              {otrosPasos.map((c, i) => (
                <Paso key={c.id} c={c} n={i + 4} base={base} fuente={fuente} />
              ))}
            </ol>
          </section>
        )}

        {snapshot.ficha && (
          <section className="ficha" aria-labelledby="t-ficha" data-ficha={snapshot.ficha.tipo}>
            <h2 id="t-ficha">
              Ficha estándar · {snapshot.ficha.nombre}
              <span className="nota"> · ejemplo para la demo, no oficial</span>
            </h2>
            <ul>
              {snapshot.ficha.preguntas.map((p) => {
                const c = [...claims, ...Object.values(snapshot.resumen ?? {})].find((x) => x?.id === p.claimId) ?? null;
                const e = c?.evidence[0];
                return (
                  <li key={p.id} data-pregunta={p.id} data-estado={p.estado}>
                    <span className={`marca ${p.estado}`} aria-hidden="true">
                      {p.estado === "respondida" ? "✓" : "!"}
                    </span>
                    <span>
                      {p.texto}{" "}
                      {p.estado === "respondida" ? (
                        e && <a href={`${base}/fuente/${e.id}`}>p. {e.page}</a>
                      ) : (
                        <span className="nota">{p.estado === "pendiente" ? "No pudimos confirmarlo" : "La guía no encontró la respuesta en la póliza"}</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {pendientes.length > 0 && (
          <section className="pendientes" aria-labelledby="t-pendientes" id="pendientes">
            <h2 id="t-pendientes">
              <Icono nombre="pendiente" /> {pendientes.length === 1 ? "1 dato no se pudo confirmar" : `${pendientes.length} datos no se pudieron confirmar`}
            </h2>
            <ul>
              {pendientes.map((c) => (
                <li key={c.id} className="frase" data-claim={c.id} data-status={c.status}>
                  <p>
                    <strong>{c.label}.</strong> {c.text} <Fuentes c={c} base={base} fuente={fuente} />
                    {c.origen === "verificador" && <span className="nota"> · Detectado por el verificador de reglas.</span>}
                    {c.origen === "juez" && <span className="nota"> · Detectado por el segundo lector.</span>}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {SECCIONES.filter((s) => s.id !== "que-hacer").map((s) => {
          const lista = verificados(s.id);
          if (lista.length === 0) return null;
          return (
            <section key={s.id} className="seccion" id={s.id} aria-labelledby={`t-${s.id}`}>
              <h2 id={`t-${s.id}`}>{s.titulo}</h2>
              <ul className="frases">
                {lista.map((c) => (
                  <Frase key={c.id} c={c} base={base} fuente={fuente} />
                ))}
              </ul>
            </section>
          );
        })}

        {detalle.length > 0 && (
          <details className="seccion detalle-opcional">
            <summary>Más detalle ({detalle.length})</summary>
            <ul className="frases">
              {detalle.map((c) => (
                <Frase key={c.id} c={c} base={base} fuente={fuente} />
              ))}
            </ul>
          </details>
        )}

        <footer className="guia-pie">
          {pdf ? (
            <a className="btn secundario" href={pdf}>
              <Icono nombre="pdf" /> Abrir el PDF original
            </a>
          ) : (
            <p className="nota">El PDF adjuntado no se publica: las citas muestran su texto literal y su página.</p>
          )}
          <p className="nota generacion" data-generacion>
            {conIa
              ? aviso?.tipo === "ahora"
                ? `Generada ahora con ${ex?.modelo ?? snapshot.versions.model}${aviso.segundos ? ` en ${aviso.segundos} s` : ""}.`
                : `Generada previamente${generadaEl ? ` el ${fecha(generadaEl)}` : ""} con ${ex?.modelo ?? snapshot.versions.model}; se reutilizó sin volver a llamar al modelo.`
              : "Esta versión no se generó con IA: es la referencia que usa el verificador."}{" "}
            {snapshot.lectura && <Leida lectura={snapshot.lectura} />}
          </p>
          <p className="nota">
            Guía orientativa de un documento de muestra: no determina si tu caso está cubierto ni es una comunicación de {insurer}. Ante cualquier diferencia prevalece el documento original. Revisión <code>{snapshot.revision}</code>.
          </p>
        </footer>
      </main>
    </div>
  );
}
