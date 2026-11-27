import type { Claim, Section, Snapshot } from "@/lib/schema.ts";
import { Icono, Marca, type Tono } from "./ui";

type Props = {
  docId: string;
  adjuntado: boolean;
  title: string;
  insurer: string;
  fuente: string;
  base: string;
  pdf: string;
  snapshot: Snapshot;
  generadaEl: string | null;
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

function Frase({ c, base, fuente, n }: { c: Claim; base: string; fuente: string; n?: number }) {
  return (
    <li className="frase" data-claim={c.id} data-status={c.status}>
      {n !== undefined && <span className="numero">{n}</span>}
      <p>
        {c.text} <Fuentes c={c} base={base} fuente={fuente} />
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

/** Guía del asegurado: las tres respuestas en la primera pantalla; lo pendiente, a la vista; el resto, en listas completas. */
export function Guia({ docId, adjuntado, title, insurer, fuente, base, pdf, snapshot, generadaEl, aviso }: Props) {
  const claims = snapshot.claims;
  const pendientes = claims.filter((c) => c.status !== "verified");
  const verificados = (s: Section) => claims.filter((c) => c.section === s && c.status === "verified");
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
              {adjuntado ? "PDF adjuntado, no se publica" : "Ejemplo de póliza pública"} · {conIa ? "Borrador generado con IA · no validado" : "Guía de referencia escrita con reglas"}
            </p>
          </div>
        </header>

        <section className="respuestas" aria-label="Respuestas principales">
          {(["cubre", "no-cubre", "que-hacer"] as const).map((s) => {
            const sec = SECCIONES.find((x) => x.id === s)!;
            const c = snapshot.resumen?.[s] ?? verificados(s)[0] ?? null;
            return (
              <article key={s} className={`respuesta ${sec.tono}`} data-respuesta={s}>
                <span className={`icono ${sec.tono}`}>
                  <Icono nombre={s === "que-hacer" ? "lista" : sec.icono} size={16} />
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

        <p className="nota generacion" data-generacion>
          {conIa
            ? aviso?.tipo === "ahora"
              ? `Generada ahora con ${ex?.modelo ?? snapshot.versions.model}${aviso.segundos ? ` en ${aviso.segundos} s` : ""}.`
              : `Generada previamente${generadaEl ? ` el ${fecha(generadaEl)}` : ""} con ${ex?.modelo ?? snapshot.versions.model}; se reutilizó sin volver a llamar al modelo.`
            : "Esta versión no se generó con IA: es la referencia que usa el verificador."}{" "}
          {snapshot.lectura && <Leida lectura={snapshot.lectura} />}{" "}
          Prevalece el documento original.
        </p>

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
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {SECCIONES.map((s) => {
          const lista = verificados(s.id);
          if (lista.length === 0) return null;
          const Tag = s.id === "que-hacer" ? "ol" : "ul";
          return (
            <section key={s.id} className="seccion" id={s.id} aria-labelledby={`t-${s.id}`}>
              <h2 id={`t-${s.id}`}>{s.titulo}</h2>
              <Tag className="frases">
                {lista.map((c, i) => (
                  <Frase key={c.id} c={c} base={base} fuente={fuente} n={s.id === "que-hacer" ? i + 1 : undefined} />
                ))}
              </Tag>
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
          <a className="btn secundario" href={pdf}>
            <Icono nombre="pdf" /> Abrir el PDF original
          </a>
          <p className="nota">
            Guía orientativa de un documento de muestra: no determina si tu caso está cubierto ni es una comunicación de {insurer}. Revisión <code>{snapshot.revision}</code>.
          </p>
        </footer>
      </main>
    </div>
  );
}
