import { createHash } from "node:crypto";
import { fail, failFrom } from "@/lib/http.ts";
import { extractPages } from "@/lib/pdf.ts";
import { cargasHabilitadas, isReadOnly, listDocuments, reservarCarga, saveUpload } from "@/lib/store.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const documents = (await listDocuments()).filter((d) => d.origen === "corpus");
  return Response.json({ documents: documents.map(({ id, title, kind, insurer, pageCount, sha256 }) => ({ id, title, kind, insurer, pageCount, sha256 })) });
}

const MAX_BYTES = 4_000_000; // bajo el límite de 4,5 MB del cuerpo de una función en Vercel
const MAX_PAGINAS = 20;
// ponytail: límite en memoria por instancia; usar un contador compartido (Blob o KV) si hay abuso real.
const intentos = new Map<string, number[]>();
const POR_HORA = 5;
const POR_DIA = 30;

function limitar(ip: string): boolean {
  const ahora = Date.now();
  const recientes = (intentos.get(ip) ?? []).filter((t) => ahora - t < 3_600_000);
  if (recientes.length >= POR_HORA) return false;
  intentos.set(ip, [...recientes, ahora]);
  return true;
}

const titulo = (nombre: string) =>
  nombre
    .replace(/\.pdf$/i, "")
    .replace(/[^\p{L}\p{N} _-]+/gu, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60) || "PDF adjuntado";

/** Adjuntar un PDF de prueba: se valida en el servidor y se guarda en privado. El binario nunca se sirve ni se lista. */
export async function POST(request: Request) {
  if (!cargasHabilitadas()) return fail(403, "uploads_disabled", "La carga de PDF está deshabilitada en esta demo. Elige una póliza del catálogo.");
  if (isReadOnly()) return fail(503, "read_only", "Este despliegue no puede guardar archivos adjuntos.");
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!limitar(ip)) return fail(429, "rate_limited", "Llegaste al límite de PDF adjuntados por hora. Intenta más tarde.");
  const form = await request.formData().catch(() => null);
  const archivo = form?.get("file");
  if (!(archivo instanceof File)) return fail(400, "invalid_request", "Adjunta un archivo PDF.");
  if (form?.get("consentimiento") !== "si") return fail(400, "invalid_request", "Confirma que el PDF es público o sintético y no tiene datos personales.");
  if (archivo.size === 0 || archivo.size > MAX_BYTES) return fail(413, "too_large", "El PDF debe pesar menos de 4 MB.");
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return fail(415, "not_pdf", "El archivo no es un PDF.");
  let paginas: number;
  try {
    paginas = (await extractPages(bytes)).length;
  } catch {
    return fail(422, "unreadable", "No se pudo abrir el PDF. Puede estar dañado o protegido con contraseña.");
  }
  if (paginas > MAX_PAGINAS) return fail(413, "too_many_pages", `El PDF tiene ${paginas} páginas; el máximo para la demo es ${MAX_PAGINAS}.`);
  if (!(await reservarCarga(POR_DIA))) return fail(429, "daily_limit", "La demo llegó a su límite de PDF adjuntados por hoy. Elige una póliza del catálogo.");

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const id = `carga-${sha256.slice(0, 12)}`;
  try {
    await saveUpload(
      {
        id,
        title: titulo(archivo.name),
        kind: "PDF adjuntado",
        insurer: "la aseguradora del documento",
        file: `${id}.pdf`,
        sha256,
        pageCount: paginas,
        sourceUrl: null,
        sourceNote: `Adjuntado para la demo el ${new Date().toISOString().slice(0, 10)}. Se guarda en privado y no se lista.`,
        origen: "carga",
      },
      bytes,
    );
  } catch (e) {
    return failFrom(e);
  }
  return Response.json({ documentId: id, pageCount: paginas }, { status: 201 });
}
