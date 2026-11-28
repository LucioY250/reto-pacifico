import { fail } from "@/lib/http.ts";
import { loadRevision } from "@/lib/view.ts";
import { sesionActual } from "@/lib/sesion.ts";

export const dynamic = "force-dynamic";

/** Vista de gestión de una revisión exacta: hechos, citas, estado y evaluaciones. */
export async function GET(_: Request, { params }: { params: Promise<{ doc: string; rev: string }> }) {
  const { doc, rev } = await params;
  const r = await loadRevision(doc, rev, await sesionActual());
  if (!r) return fail(404, "not_found", "Esa revisión no existe para este documento.");
  const { id, title, kind, insurer, file, sha256, pageCount, sourceUrl, sourceNote } = r.doc;
  return Response.json(
    { document: { id, title, kind, insurer, file, sha256, pageCount, sourceUrl, sourceNote }, status: r.status, snapshot: r.snapshot, events: r.events },
    { headers: { "Cache-Control": "no-store" } },
  );
}
