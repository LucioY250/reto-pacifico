import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RevisionNoDisponible } from "@/components/Bloqueada";
import { Etiqueta, Marca } from "@/components/ui";
import { currentRevision, guideHref, loadRevision, pdfHref } from "@/lib/view.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fuente" };

/** Evidencia de una afirmación. Solo resuelve citas de la revisión exacta de la URL. */
export default async function Page({ params }: { params: Promise<{ doc: string; rev: string; eid: string }> }) {
  const { doc, rev, eid } = await params;
  const r = await loadRevision(doc, rev);
  if (!r) notFound();
  const claim = r.snapshot.claims.find((c) => c.evidence.some((e) => e.id === eid));
  if (!claim) notFound();
  if (r.status !== "demo") return <RevisionNoDisponible r={r} vigente={await currentRevision(doc)} />;
  const fuente = r.doc.kind.split(" ")[0];
  const sources = [...claim.evidence].sort((a, b) => Number(b.id === eid) - Number(a.id === eid));

  return (
    <main className="pagina">
      <Marca />
      <div className="pila">
        <p>
          <a href={`${guideHref(doc, rev)}#${claim.section}`}>Volver a la guía de {r.doc.title}</a>
        </p>
        <h1>Fuente: {claim.label}</h1>
        {claim.status !== "verified" && <Etiqueta tono="pendiente">Dato por verificar</Etiqueta>}
        <p>
          <strong>Lo que dice la guía:</strong> {claim.text}
        </p>
        {claim.status === "conflict" && <p className="aviso">Estas fuentes no coinciden entre sí. Las mostramos todas y no elegimos ninguna.</p>}
      </div>

      {sources.map((e) => (
        <section key={e.id} className="tarjeta" id={e.id} aria-labelledby={`h-${e.id}`}>
          <h2 id={`h-${e.id}`}>
            {fuente}, página {e.page}
          </h2>
          {e.printedLabel && <p className="nota">Numeración impresa en el documento: «{e.printedLabel}».</p>}
          <blockquote data-quote>{e.quote}</blockquote>
          <div className="fila">
            <a className="btn secundario" href={pdfHref(r.doc, e.page)} aria-label={`Abrir el PDF original en la página ${e.page}`}>
              Abrir el PDF en la página {e.page}
            </a>
          </div>
        </section>
      ))}

      <p className="nota">
        Texto tomado tal cual del PDF. Si tu lector no salta a la página indicada, búscala por su número. Revisión <code>{rev}</code>.
      </p>
    </main>
  );
}
