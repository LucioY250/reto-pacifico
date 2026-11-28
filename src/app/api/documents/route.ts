import { listDocuments } from "@/lib/store.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const documents = (await listDocuments()).filter((d) => d.origen === "corpus");
  return Response.json({ documents: documents.map(({ id, title, kind, insurer, pageCount, sha256 }) => ({ id, title, kind, insurer, pageCount, sha256 })) });
}
