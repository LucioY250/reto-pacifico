import { z } from "zod";
import { fail, failFrom } from "@/lib/http.ts";
import { crearLote, LIMITES, LoteError } from "@/lib/lotes.ts";
import { asegurarSesion } from "@/lib/sesion.ts";
import { cargasHabilitadas, isReadOnly } from "@/lib/store.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.strictObject({
  consentimiento: z.literal("si"),
  archivos: z.array(z.strictObject({ nombre: z.string().min(1).max(200), bytes: z.number().int().nonnegative() })).min(1).max(LIMITES.archivos),
});

// ponytail: límite por IP en memoria de cada instancia; los topes diarios del lote sí son compartidos.
const intentos = new Map<string, number[]>();
function limitar(ip: string): boolean {
  const ahora = Date.now();
  const recientes = (intentos.get(ip) ?? []).filter((t) => ahora - t < 3_600_000);
  if (recientes.length >= 5) return false;
  intentos.set(ip, [...recientes, ahora]);
  return true;
}

/** Crea un lote de hasta 3 PDF para la sesión del visitante. Los archivos llegan después, por partes. */
export async function POST(request: Request) {
  if (!cargasHabilitadas()) return fail(403, "uploads_disabled", "Subir PDF está deshabilitado en esta demo. Elige una póliza del catálogo.");
  if (isReadOnly()) return fail(503, "read_only", "Este despliegue no puede guardar archivos.");
  const crudo = (await request.json().catch(() => null)) as { consentimiento?: unknown } | null;
  const body = Body.safeParse(crudo);
  if (!body.success) {
    return fail(400, "invalid_request", crudo?.consentimiento === "si" ? `Sube entre 1 y ${LIMITES.archivos} PDF por lote.` : "Confirma que los PDF son públicos o sintéticos y no tienen datos personales.");
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!limitar(ip)) return fail(429, "rate_limited", "Llegaste al límite de lotes por hora. Intenta más tarde.");
  try {
    const lote = await crearLote(await asegurarSesion(), body.data.archivos);
    return Response.json({ lote: lote.id, trabajos: lote.trabajos.map(({ i, nombre, estado, motivo }) => ({ i, nombre, estado, motivo })) }, { status: 201 });
  } catch (e) {
    if (e instanceof LoteError) return fail(e.status, "lote", e.message);
    return failFrom(e);
  }
}
