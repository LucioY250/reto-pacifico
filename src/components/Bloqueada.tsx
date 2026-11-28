import type { Revision } from "@/lib/view.ts";
import { guideHref, pdfHref } from "@/lib/view.ts";
import { PaginaAviso } from "./Aviso";

/** Una revisión bloqueada o retirada nunca se muestra como válida, ni se sustituye por otra en silencio. */
export function RevisionNoDisponible({ r, vigente }: { r: Revision; vigente: string | null }) {
  const retirada = r.status === "withdrawn";
  return (
    <PaginaAviso titulo={retirada ? `Esta guía de ${r.doc.title} fue retirada` : `Esta guía de ${r.doc.title} está en revisión`}>
      <p>
        {retirada
          ? "La revisión que abriste ya no está vigente. No la uses para decidir."
          : "Se detectó una discrepancia que debe resolverse antes de mostrarla. No la uses para decidir."}
      </p>
      <p>Para cualquier decisión sobre tu seguro, consulta el documento original o a tu aseguradora.</p>
      {pdfHref(r.doc) && (
        <p>
          <a href={pdfHref(r.doc) ?? undefined}>Abrir el PDF original</a>
        </p>
      )}
      {retirada && vigente && vigente !== r.snapshot.revision && (
        <p>
          Existe una revisión más reciente de esta muestra. <a href={guideHref(r.doc.id, vigente)}>Abrir la revisión vigente</a>
        </p>
      )}
      <p className="nota">Revisión {r.snapshot.revision}</p>
    </PaginaAviso>
  );
}
