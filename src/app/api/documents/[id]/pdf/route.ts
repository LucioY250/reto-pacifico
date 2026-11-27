import { getDocument, readPdf } from "@/lib/store.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PDF adjuntado: solo quien tiene el enlace de su guía llega aquí. No se indexa ni se guarda en cachés compartidas. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = /^carga-[0-9a-f]{12}$/.test(id) ? await getDocument(id) : null;
  if (!doc || doc.origen !== "carga") return new Response("No encontrado", { status: 404 });
  const pdf = await readPdf(doc);
  return new Response(Buffer.from(pdf), {
    headers: { "content-type": "application/pdf", "cache-control": "private, no-store", "x-robots-tag": "noindex", "content-disposition": `inline; filename="${doc.id}.pdf"` },
  });
}
