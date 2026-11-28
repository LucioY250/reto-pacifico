import { notFound, redirect } from "next/navigation";
import { PaginaAviso } from "@/components/Aviso";
import { getDocument } from "@/lib/store.ts";
import { currentRevision, guideHref, pdfHref } from "@/lib/view.ts";
import { sesionActual } from "@/lib/sesion.ts";

export const dynamic = "force-dynamic";

/** Ruta estable de producto: solo navega a la revisión compartible vigente. No muestra contenido propio. */
export default async function Page({ params }: { params: Promise<{ doc: string }> }) {
  const { doc: id } = await params;
  const sesion = await sesionActual();
  const doc = await getDocument(id, sesion);
  if (!doc) notFound();
  const revision = await currentRevision(id, sesion);
  if (revision) redirect(guideHref(id, revision));
  return (
    <PaginaAviso titulo={`Aún no hay una guía disponible de ${doc.title}`}>
      <p>No hay una revisión que se pueda compartir en este momento.</p>
      {pdfHref(doc) && (
        <p>
          <a href={pdfHref(doc) ?? undefined}>Abrir el PDF original</a>
        </p>
      )}
    </PaginaAviso>
  );
}
