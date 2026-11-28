import { after } from "next/server";
import { fail, failFrom } from "@/lib/http.ts";
import { avanzar, LIMITES, LoteError, recibirParte } from "@/lib/lotes.ts";
import { sesionActual } from "@/lib/sesion.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// La guía del PDF se genera después de responder, en esta misma función.
export const maxDuration = 300;

/** Recibe la parte `parte` de `partes` del archivo `i` del lote. Con la última, el PDF entra en la cola. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string; i: string }> }) {
  const { id, i } = await params;
  const q = new URL(request.url).searchParams;
  const sesion = await sesionActual();
  if (Number(request.headers.get("content-length") ?? 0) > LIMITES.parte) return fail(413, "too_large", "Cada parte debe pesar menos de 4 MB.");
  try {
    const listo = await recibirParte(id, sesion, Number(i), Number(q.get("parte")), Number(q.get("partes")), new Uint8Array(await request.arrayBuffer()));
    if (listo && sesion) after(() => avanzar(id, sesion));
    return Response.json({ listo });
  } catch (e) {
    if (e instanceof LoteError) return fail(e.status, "lote", e.message);
    return failFrom(e);
  }
}
