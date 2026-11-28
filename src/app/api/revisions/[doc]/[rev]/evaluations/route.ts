import { fail, failFrom } from "@/lib/http.ts";
import { Evaluation } from "@/lib/schema.ts";
import { appendEvent } from "@/lib/store.ts";
import { loadRevision } from "@/lib/view.ts";
import { sesionActual } from "@/lib/sesion.ts";

export const dynamic = "force-dynamic";

/** Registra la evaluación de una afirmación (o de una omisión, con factId nulo). No es una aprobación de Legal. */
export async function POST(request: Request, { params }: { params: Promise<{ doc: string; rev: string }> }) {
  const { doc, rev } = await params;
  const r = await loadRevision(doc, rev, await sesionActual());
  if (!r) return fail(404, "not_found", "Esa revisión no existe para este documento.");
  const body = Evaluation.strict().safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid_request", "Completa evidencia y motivo de la evaluación.");
  if (body.data.factId && !r.snapshot.claims.some((c) => c.id === body.data.factId)) {
    return fail(422, "unknown_fact", "Esa afirmación no pertenece a esta revisión.");
  }
  try {
    await appendEvent({ type: "evaluated", at: new Date().toISOString(), documentId: doc, revision: rev, actor: "revisor-demo", evaluation: body.data });
  } catch (e) {
    return failFrom(e);
  }
  return Response.json({ status: (await loadRevision(doc, rev, await sesionActual()))?.status }, { status: 201 });
}
