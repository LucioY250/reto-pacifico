import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RevisionNoDisponible } from "@/components/Bloqueada";
import { Etiqueta, Marca, type Tono } from "@/components/ui";
import type { Claim, Section } from "@/lib/schema.ts";
import { currentRevision, guideHref, loadRevision, pdfHref, type Revision } from "@/lib/view.ts";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ doc: string; rev: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { doc, rev } = await params;
  const r = await loadRevision(doc, rev);
  return { title: r ? `Guía de ${r.doc.title}` : "Enlace no disponible" };
}

const BLOQUES: { id: Section; titulo: string; estado: string | null; tono: Tono }[] = [
  { id: "cubre", titulo: "Qué cubre", estado: "Cubierto", tono: "cubierto" },
  { id: "no-cubre", titulo: "Qué no cubre", estado: "No cubre", tono: "excluido" },
  { id: "condiciones", titulo: "Condiciones, montos y plazos que cambian la respuesta", estado: "Condición", tono: "contexto" },
  { id: "que-hacer", titulo: "Qué hacer", estado: "Paso", tono: "contexto" },
];

function Hecho({ claim, r, estado, tono, paso }: { claim: Claim; r: Revision; estado: string | null; tono: Tono; paso?: number }) {
  const pendiente = claim.status !== "verified";
  const fuente = r.doc.kind.split(" ")[0];
  return (
    <li className={`hecho${pendiente ? " pendiente" : ""}`} data-claim={claim.id} data-status={claim.status}>
      {pendiente ? (
        <Etiqueta tono="pendiente">Dato por verificar: {claim.label}</Etiqueta>
      ) : (
        estado && <Etiqueta tono={tono}>{paso ? `${estado} ${paso}` : estado}</Etiqueta>
      )}
      <p>{claim.text}</p>
      <p className="citas">
        {claim.evidence.length === 0 && <span>Sin fuente localizada en el documento.</span>}
        {claim.evidence.map((e) => (
          <a key={e.id} href={`${guideHref(r.doc.id, r.snapshot.revision)}/fuente/${e.id}`} aria-label={`Fuente de «${claim.label}»: ${fuente}, página ${e.page}`}>
            {fuente}, p. {e.page}
          </a>
        ))}
      </p>
    </li>
  );
}

export default async function Page({ params }: Params) {
  const { doc, rev } = await params;
  const r = await loadRevision(doc, rev);
  if (!r) notFound();
  if (r.status !== "demo") return <RevisionNoDisponible r={r} vigente={await currentRevision(doc)} />;

  const de = (s: Section) => r.snapshot.claims.filter((c) => c.section === s);
  const pendientes = r.snapshot.claims.filter((c) => c.status !== "verified").length;
  const detalle = de("detalle");

  return (
    <main className="pagina">
      <Marca />
      <div className="pila">
        <Etiqueta tono="contexto">Ejemplo de una póliza pública</Etiqueta>
        <h1>{r.doc.title}</h1>
        <p>
          Guía orientativa de un documento de muestra de {r.doc.insurer}. Te ayuda a ubicar qué cubre, qué no cubre y qué hacer; no determina si tu caso está cubierto.
        </p>
        <div className="fila">
          <a className="btn" href="#que-hacer">
            Qué hacer
          </a>
        </div>
        {pendientes > 0 && (
          <p className="aviso">
            <strong>
              {pendientes === 1 ? "1 dato por verificar." : `${pendientes} datos por verificar.`}
            </strong>
            Están marcados junto a la condición afectada. Lo demás tiene respaldo en el documento.
          </p>
        )}
      </div>

      {BLOQUES.map((b) => {
        const claims = de(b.id);
        const Lista = b.id === "que-hacer" ? "ol" : "ul";
        return (
          <section key={b.id} id={b.id} className="bloque" tabIndex={-1} aria-labelledby={`t-${b.id}`}>
            <h2 id={`t-${b.id}`}>{b.titulo}</h2>
            {claims.length === 0 ? (
              <p className="aviso">El documento no trae información para este bloque.</p>
            ) : (
              <Lista className="hechos">
                {claims.map((c, i) => (
                  <Hecho key={c.id} claim={c} r={r} estado={b.estado} tono={b.tono} paso={b.id === "que-hacer" ? i + 1 : undefined} />
                ))}
              </Lista>
            )}
          </section>
        );
      })}

      <section className="bloque" id="detalle" aria-labelledby="t-detalle">
        <h2 id="t-detalle">Detalle y documento original</h2>
        {detalle.length > 0 && (
          <details className="tarjeta">
            <summary>Ver más detalle</summary>
            <ul className="hechos">
              {detalle.map((c) => (
                <Hecho key={c.id} claim={c} r={r} estado={null} tono="contexto" />
              ))}
            </ul>
          </details>
        )}
        <div className="fila">
          <a className="btn secundario" href={pdfHref(r.doc)}>
            Abrir el PDF original
          </a>
        </div>
        <p className="nota">
          {r.doc.kind}. {r.doc.pageCount} páginas. Los números de página de las fuentes son los del archivo PDF, que pueden diferir de la numeración impresa.
        </p>
      </section>

      <footer className="pila nota">
        <p>Esta guía resume un documento público de muestra y no reproduce todas sus cláusulas (por ejemplo nulidad, modificaciones o solución de controversias); ante cualquier diferencia prevalece el documento original. No reemplaza a tu póliza ni es una comunicación de {r.doc.insurer}.</p>
        <p>
          Revisión <code>{r.snapshot.revision}</code> · documento <code>{r.snapshot.pdfSha256.slice(0, 12)}</code>
        </p>
      </footer>
    </main>
  );
}
