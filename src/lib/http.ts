import { ReadOnlyStoreError } from "./store.ts";

export const fail = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

/** Traduce errores a respuestas sin exponer detalles internos. */
export function failFrom(e: unknown): Response {
  if (e instanceof ReadOnlyStoreError) {
    return fail(503, "read_only", "Este despliegue es de solo lectura: la evaluación y el retiro se ejecutan en una instalación local.");
  }
  console.error(e instanceof Error ? `${e.name}: ${e.message.slice(0, 300)}` : "error");
  return fail(500, "internal", "No se pudo completar la operación. Intenta de nuevo.");
}
