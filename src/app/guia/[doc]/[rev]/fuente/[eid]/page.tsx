import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RevisionNoDisponible } from "@/components/Bloqueada";
import { Etiqueta, Icono, Marca } from "@/components/ui";
import { afirmaciones } from "@/lib/schema.ts";
import { currentRevision, guideHref, loadRevision, pdfHref } from "@/lib/view.ts";
import { sesionActual } from "@/lib/sesion.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fuente" };

/** Evidencia de una afirmación. Solo resuelve citas de la revisión exacta de la URL. */
export default async function Page({ params }: { params: Promise<{ doc: string; rev: string; eid: string }> }) {
  const { doc, rev, eid } = await params;
  const r = await loadRevision(doc, rev, await sesionActual());
  if (!r) notFound();
  const claim = afirmaciones(r.snapshot).find((c) => c.evidence.some((e) => e.id === eid));
  const e = claim?.evidence.find((x) => x.id === eid);
  if (!claim || !e) notFound();
  if (r.status !== "demo") return <RevisionNoDisponible r={r} vigente={await currentRevision(doc, await sesionActual())} />;
  const fuente = r.doc.kind.split(" ")[0];

  return (
    <div className="app" style={{ gridTemplateRows: "auto minmax(0, 1fr) auto" }}>
      <Marca />
      <main className="fuente-main env">
        <a className="enlace" href={guideHref(doc, rev)}>
          <Icono nombre="atras" size={16} /> Volver a la guía de {r.doc.title}
        </a>
        <h1>Fuente: {claim.label}</h1>
        {claim.status !== "verified" ? (
          <Etiqueta tono="pendiente">{claim.status === "conflict" ? "Las fuentes no coinciden: no elegimos ninguna" : "Dato por verificar"}</Etiqueta>
        ) : (
          <p className="nota">Texto tal cual del PDF{e.printedLabel ? `; numeración impresa «${e.printedLabel}»` : ""}.</p>
        )}
        <section id={e.id} aria-labelledby={`h-${e.id}`} style={{ minHeight: 0, display: "grid", gridTemplateRows: "auto minmax(0, 1fr)", gap: "0.5rem" }}>
          <h2 id={`h-${e.id}`}>
            {fuente}, página {e.page}
          </h2>
          <blockquote data-quote>{e.quote}</blockquote>
        </section>
        <div className="fila-botones">
          {pdfHref(r.doc, e.page) && (
            <a className="btn" href={pdfHref(r.doc, e.page) ?? undefined}>
              Abrir el PDF en la página {e.page}
            </a>
          )}
          {claim.evidence.length > 1 &&
            claim.evidence.map((x) => (
              <a key={x.id} className="cita" href={`${guideHref(doc, rev)}/fuente/${x.id}`} aria-current={x.id === eid ? "true" : undefined} aria-label={`p. ${x.page}: fuente en la página ${x.page}`}>
                p. {x.page}
              </a>
            ))}
        </div>
      </main>
    </div>
  );
}
