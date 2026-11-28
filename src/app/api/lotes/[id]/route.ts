import { after } from "next/server";
import { fail } from "@/lib/http.ts";
import { avanzar, enlaceDe, estadoLote } from "@/lib/lotes.ts";
import { sesionActual } from "@/lib/sesion.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Estado de cada PDF del lote, solo para la sesión que lo subió. Si la cola quedó quieta, la reanuda. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sesion = await sesionActual();
  const e = await estadoLote(id, sesion);
  if (!e || !sesion) return fail(404, "not_found", "Ese lote no existe.");
  if (e.quieta) after(() => avanzar(id, sesion));
  const trabajos = await Promise.all(e.trabajos.map(async (t) => ({ i: t.i, nombre: t.nombre, estado: t.estado, motivo: t.motivo, enlace: await enlaceDe(t, sesion) })));
  return Response.json({ trabajos }, { headers: { "Cache-Control": "no-store" } });
}
