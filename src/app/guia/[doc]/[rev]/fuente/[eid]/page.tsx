import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RevisionNoDisponible } from "@/components/Bloqueada";
import { Etiqueta, Icono, Marca } from "@/components/ui";
import { currentRevision, guideHref, loadRevision, pdfHref } from "@/lib/view.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fuente" };

/** Evidencia de una afirmación. Solo resuelve citas de la revisión exacta de la URL. */
export default async function Page({ params }: { params: Promise<{ doc: string; rev: string; eid: string }> }) {
  const { doc, rev, eid } = await params;
  const r = await loadRevision(doc, rev);
  if (!r) notFound();
  const claim = r.snapshot.claims.find((c) => c.evidence.some((e) => e.id === eid));
  const e = claim?.evidence.find((x) => x.id === eid);
  if (!claim || !e) notFound();
  if (r.status !== "demo") return <RevisionNoDisponible r={r} vigente={await currentRevision(doc)} />;
  const fuente = r.doc.kind.split(" ")[0];

  return (
    <div className="app">
      <Marca />
      <main className="contenido">
      <div className="franja">
        <div className="pila" style={{ gap: "0.375rem" }}>
          <h1>Fuente: {claim.label}</h1>
          <p className="solo-ancho">{claim.text}</p>
        </div>
      </div>
      <div className="cuerpo">
        <section className={`detalle fuente${claim.status !== "verified" ? " pendiente" : ""}`} id={e.id} aria-labelledby={`h-${e.id}`}>
          {claim.status !== "verified" && <Etiqueta tono="pendiente">{claim.status === "conflict" ? "Las fuentes no coinciden: no elegimos ninguna" : "Dato por verificar"}</Etiqueta>}
          <h2 id={`h-${e.id}`}>
            {fuente}, página {e.page}
          </h2>
          <blockquote data-quote>{e.quote}</blockquote>
          {claim.evidence.length > 1 && (
            <nav className="citas" aria-label="Todas las fuentes de esta afirmación">
              {claim.evidence.map((x) => (
                <a key={x.id} className="cita" href={`${guideHref(doc, rev)}/fuente/${x.id}`} aria-current={x.id === eid ? "true" : undefined} aria-label={`p. ${x.page}: fuente en la página ${x.page}`}>
                  p. {x.page}
                </a>
              ))}
            </nav>
          )}
          <p className="nota">
            Texto tal cual del PDF{e.printedLabel ? `; numeración impresa «${e.printedLabel}»` : ""}.
          </p>
        </section>
      </div>
      </main>
      <footer className="pie">
        <a className="volver" href={guideHref(doc, rev)}>
          <Icono nombre="atras" size={16} /> Volver a la guía de {r.doc.title}
        </a>
        <a href={pdfHref(r.doc, e.page)}>
          Abrir el PDF en la página {e.page}
        </a>
      </footer>
    </div>
  );
}
