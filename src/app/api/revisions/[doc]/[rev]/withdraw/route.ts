import { z } from "zod";
import { fail, failFrom } from "@/lib/http.ts";
import { appendEvent } from "@/lib/store.ts";
import { loadRevision } from "@/lib/view.ts";
import { sesionActual } from "@/lib/sesion.ts";

export const dynamic = "force-dynamic";

const Body = z.strictObject({ reason: z.string().min(3).max(300) });

/** Retira una revisión compartida. El enlace ya distribuido pasa a mostrar un aviso; no se reemplaza en silencio. */
export async function POST(request: Request, { params }: { params: Promise<{ doc: string; rev: string }> }) {
  const { doc, rev } = await params;
  const r = await loadRevision(doc, rev, await sesionActual());
  if (!r) return fail(404, "not_found", "Esa revisión no existe para este documento.");
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid_request", "Indica el motivo del retiro.");
  try {
    await appendEvent({ type: "withdrawn", at: new Date().toISOString(), documentId: doc, revision: rev, actor: "revisor-demo", reason: body.data.reason });
  } catch (e) {
    return failFrom(e);
  }
  return Response.json({ status: "withdrawn" }, { status: 201 });
}
