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
  enlace: string;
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
      {c.evidence.map((e) => (
        <a key={e.id} href={`${base}/fuente/${e.id}`} aria-label={`${fuente}, p. ${e.page}. Fuente de «${c.label}», página ${e.page}`}>
          p. {e.page}
        </a>
      ))}
    </span>
  );
}

/** Condición que la frase calla, copiada literal del PDF por el segundo lector. */
function Condicion({ c }: { c: Claim }) {
  if (!c.condicion) return null;
  return (
    <details className="condicion" data-condicion>
      <summary>Ojo: condición</summary>
      <p>
        «{c.condicion.texto}» · p. {c.condicion.pagina}
      </p>
    </details>
  );
}

function Frase({ c, base, fuente, n }: { c: Claim; base: string; fuente: string; n?: number }) {
  return (
    <li className="frase" data-claim={c.id} data-status={c.status}>
      {n !== undefined && <span className="numero">{n}</span>}
      <div>
        <p>
          {c.text} <Fuentes c={c} base={base} fuente={fuente} />
        </p>
        <Condicion c={c} />
      </div>
    </li>
  );
}

/** Sección plegable de la guía: mismo encabezado y misma tipografía en todas; las tres respuestas abren al entrar. */
function Desplegable({ id, titulo, icono, tono, cuenta, abierto, datos, children }: { id: string; titulo: string; icono?: string; tono?: string; cuenta?: number | string; abierto?: boolean; datos?: Record<string, string>; children: React.ReactNode }) {
  return (
    <details className={`desplegable${tono ? ` ${tono}` : ""}`} id={id} open={abierto} {...datos}>
      <summary>
        {icono && (
          <span className="icono-desplegable" aria-hidden="true">
            <Icono nombre={icono} size={16} />
          </span>
        )}
        <span className="titulo-desplegable">{titulo}</span>
        {cuenta !== undefined && <span className="cuenta">{cuenta}</span>}
      </summary>
      <div className="contenido">{children}</div>
    </details>
  );
}

/** Solo la primera oración: el detalle completo está en la cita. */
const primeraFrase = (t: string) => t.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? t;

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
            <strong>No pudimos confirmar este paso:</strong> {c.evidence[0] ? <q>{tramo(c.evidence[0].quote, 90)}</q> : c.label} <Fuentes c={c} base={base} fuente={fuente} />
          </p>
        ) : (
          <>
            <p className="paso-texto">
              {c.text} <Fuentes c={c} base={base} fuente={fuente} />
            </p>
            {(c.plazo || c.desde || c.condicion) && (
              <div className="paso-meta">
                {(c.plazo || c.desde) && (
                  <span className="plazo-linea" data-plazo>
                    {c.plazo && <b className="chip-plazo">{c.plazo}</b>} {c.desde}
                  </span>
                )}
                <Condicion c={c} />
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
}

/** Guía del asegurado: primero qué hacer ahora; luego qué cubre y qué no; lo pendiente, a la vista; los detalles y el modelo, abajo. */
export function Guia({ docId, adjuntado, title, insurer, fuente, base, pdf, snapshot, generadaEl, aprobada, enlace, aviso }: Props) {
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

  const resumen = (sec: "cubre" | "no-cubre") => {
    // Sin resumen confirmado, responde la primera frase confirmada que contesta la pregunta («Cubre…» / «No cubre…»); si no hay, se dice.
    const contesta = sec === "cubre" ? /^cubre\b/i : /^no cubre\b/i;
    return snapshot.resumen?.[sec] ?? verificados(sec).find((x) => contesta.test(x.text)) ?? null;
  };
  const listas = [
    ...SECCIONES.filter((x) => x.id !== "que-hacer").map((x) => ({ id: x.id, titulo: x.id === "cubre" ? "Todo lo que cubre" : x.id === "no-cubre" ? "Todo lo que no cubre" : x.titulo, lista: verificados(x.id) })),
    { id: "detalle" as Section, titulo: "Más detalle", lista: detalle },
  ].filter((x) => x.lista.length > 0);
  const respondidas = snapshot.ficha?.preguntas.filter((p) => p.estado === "respondida").length ?? 0;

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
              {adjuntado ? "PDF subido" : "Muestra pública"} ·{" "}
              {aprobada.validada ? `Validada por Legal y Cumplimiento el ${fecha(aprobada.cumplimiento! > aprobada.legal! ? aprobada.cumplimiento! : aprobada.legal!)}` : aprobada.legal || aprobada.cumplimiento ? `Aprobada por ${aprobada.legal ? "Legal" : "Cumplimiento"}; falta ${aprobada.legal ? "Cumplimiento" : "Legal"}` : conIa ? "Borrador con IA, no validado" : "Referencia escrita con reglas"}
            </p>
          </div>
        </header>

        <div className="desplegables">
          <Desplegable id="ahora" titulo="Qué hago ahora" icono="contexto" tono="accion" abierto datos={{ "data-respuesta": "que-hacer" }}>
            {pasos.length === 0 ? (
              <p className="nota">No se pudo confirmar ningún paso con respaldo en el documento. Revisa el PDF original.</p>
            ) : (
              <ol className="pasos-guia">
                {urgentes.map((c, i) => (
                  <Paso key={c.id} c={c} n={i + 1} base={base} fuente={fuente} />
                ))}
              </ol>
            )}
          </Desplegable>

          {(["cubre", "no-cubre"] as const).map((sec) => {
            const c = resumen(sec);
            return (
              <Desplegable key={sec} id={`resumen-${sec}`} titulo={sec === "cubre" ? "Qué cubre" : "Qué no cubre"} icono={sec === "cubre" ? "cubierto" : "excluido"} tono={sec === "cubre" ? "cubierto" : "excluido"} abierto datos={{ "data-respuesta": sec }}>
                {c ? (
                  <p>
                    {c.text} <Fuentes c={c} base={base} fuente={fuente} />
                  </p>
                ) : (
                  <p className="nota">No se pudo confirmar una respuesta con respaldo en el documento.</p>
                )}
              </Desplegable>
            );
          })}

          {pendientes.length > 0 && (
            <Desplegable id="pendientes" titulo="Sin confirmar" icono="pendiente" tono="pendiente" cuenta={pendientes.length}>
              <ul className="frases">
                {pendientes.map((c) => (
                  <li key={c.id} className="frase" data-claim={c.id} data-status={c.status}>
                    <p>
                      <strong>{c.label}.</strong> {primeraFrase(c.text)} <Fuentes c={c} base={base} fuente={fuente} />
                    </p>
                  </li>
                ))}
              </ul>
            </Desplegable>
          )}

          {snapshot.ficha && (
            <Desplegable id="ficha" titulo="Ficha estándar" cuenta={`${respondidas}/${snapshot.ficha.preguntas.length}`} datos={{ "data-ficha": snapshot.ficha.tipo }}>
              <ul className="ficha-lista">
                {snapshot.ficha.preguntas.map((p) => {
                  const c = [...claims, ...Object.values(snapshot.resumen ?? {})].find((x) => x?.id === p.claimId) ?? null;
                  const e = c?.evidence[0];
                  return (
                    <li key={p.id} data-pregunta={p.id} data-estado={p.estado}>
                      <span className={`marca ${p.estado}`} aria-hidden="true">
                        {p.estado === "respondida" ? "✓" : "!"}
                      </span>
                      <span>
                        {p.texto} {p.estado === "respondida" ? e && <a href={`${base}/fuente/${e.id}`}>p. {e.page}</a> : <span className="nota">sin confirmar</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="nota">Ficha de ejemplo para la demo, no oficial.</p>
            </Desplegable>
          )}

          {otrosPasos.length > 0 && (
            <Desplegable id="mas-pasos" titulo="Más pasos" cuenta={otrosPasos.length}>
              <ol className="pasos-guia" start={4}>
                {otrosPasos.map((c, i) => (
                  <Paso key={c.id} c={c} n={i + 4} base={base} fuente={fuente} />
                ))}
              </ol>
            </Desplegable>
          )}

          {listas.map(({ id, titulo, lista }) => (
            <Desplegable key={id} id={id} titulo={titulo} cuenta={lista.length}>
              <ul className="frases">
                {lista.map((c) => (
                  <Frase key={c.id} c={c} base={base} fuente={fuente} />
                ))}
              </ul>
            </Desplegable>
          ))}

          <Desplegable id="asegurado" titulo="Así le llega al asegurado" datos={{ "data-compartir": "" }}>
            <div className="burbuja whatsapp">
              <strong>WhatsApp</strong>
              <p>
                Hola. Esta es la guía rápida de tu seguro {title}: qué hacer si pasa algo, qué cubre y qué no. {enlace}
              </p>
            </div>
            <div className="burbuja correo">
              <strong>Correo · Tu guía rápida de {title}</strong>
              <p>Qué hacer si pasa algo, qué cubre y qué no cubre, con la página de la póliza que lo respalda: {enlace}</p>
            </div>
            <p className="nota">Vista previa: la demo no envía mensajes.</p>
          </Desplegable>

          <Desplegable id="como" titulo="Cómo se hizo esta guía">
            <p className="nota generacion" data-generacion>
              {conIa
                ? aviso?.tipo === "ahora"
                  ? `Generada ahora con ${ex?.modelo ?? snapshot.versions.model}${aviso.segundos ? ` en ${aviso.segundos} s` : ""}.`
                  : `Generada previamente${generadaEl ? ` el ${fecha(generadaEl)}` : ""} con ${ex?.modelo ?? snapshot.versions.model}; se reutilizó sin volver a llamar al modelo.`
                : "Esta versión no se generó con IA: es la referencia que usa el verificador."}{" "}
              {snapshot.lectura && <Leida lectura={snapshot.lectura} />}
            </p>
            <p className="nota">
              Guía orientativa: no determina si tu caso está cubierto ni es una comunicación de {insurer}. Revisión <code>{snapshot.revision}</code>.
            </p>
          </Desplegable>
        </div>

        <footer className="guia-pie">
          {pdf ? (
            <a className="btn secundario" href={pdf}>
              <Icono nombre="pdf" /> Abrir el PDF original
            </a>
          ) : (
            <p className="nota">El PDF subido no se publica: cada cita muestra su texto y su página.</p>
          )}
          <p className="nota">Ante cualquier diferencia, prevalece la póliza.</p>
        </footer>
      </main>
    </div>
  );
}
