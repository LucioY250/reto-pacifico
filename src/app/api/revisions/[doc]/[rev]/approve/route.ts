import { z } from "zod";
import { fail, failFrom } from "@/lib/http.ts";
import { sesionActual } from "@/lib/sesion.ts";
import { appendEvent } from "@/lib/store.ts";
import { loadRevision } from "@/lib/view.ts";

export const dynamic = "force-dynamic";

const Body = z.strictObject({ rol: z.enum(["legal", "cumplimiento"]), nota: z.string().max(300).nullable().optional() });

/** Aprueba la versión exacta. Solo una revisión compartible; una bloqueada o retirada no se aprueba. ponytail: sin login en la demo; en piloto, SSO y roles. */
export async function POST(request: Request, { params }: { params: Promise<{ doc: string; rev: string }> }) {
  const { doc, rev } = await params;
  const r = await loadRevision(doc, rev, await sesionActual());
  if (!r) return fail(404, "not_found", "Esa revisión no existe para este documento.");
  if (r.status !== "demo") return fail(409, "not_approvable", "Una revisión bloqueada o retirada no se puede aprobar.");
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid_request", "Indica si apruebas como Legal o como Cumplimiento.");
  try {
    await appendEvent({ type: "approved", at: new Date().toISOString(), documentId: doc, revision: rev, actor: body.data.rol === "legal" ? "legal-demo" : "cumplimiento-demo", nota: body.data.nota?.trim() || null });
  } catch (e) {
    return failFrom(e);
  }
  return Response.json({ ok: true }, { status: 201 });
}
