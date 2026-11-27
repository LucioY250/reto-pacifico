import { z } from "zod";
import { fail, failFrom } from "@/lib/http.ts";
import { generate, GenerationError } from "@/lib/pipeline.ts";
import { DocumentId } from "@/lib/schema.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Solo se acepta un ID del catálogo: nunca un PDF ni una URL.
const Body = z.strictObject({ documentId: DocumentId });

export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "invalid_request", "Elige una de las muestras del catálogo.");
  try {
    return Response.json(await generate(body.data.documentId));
  } catch (e) {
    if (e instanceof GenerationError) {
      const status = e.code === "unknown_document" ? 404 : e.code === "unreadable" ? 422 : 500;
      return fail(status, e.code, e.code === "unknown_document" ? e.message : `${e.message} Intenta de nuevo.`);
    }
    return failFrom(e);
  }
}
