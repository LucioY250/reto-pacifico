import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { RevisionNoDisponible } from "@/components/Bloqueada";
import { Guia } from "@/components/Guia";
import { aprobaciones } from "@/lib/schema.ts";
import { currentRevision, guideHref, loadRevision, pdfHref } from "@/lib/view.ts";
import { sesionActual } from "@/lib/sesion.ts";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ doc: string; rev: string }>; searchParams: Promise<{ generada?: string; s?: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { doc, rev } = await params;
  const r = await loadRevision(doc, rev, await sesionActual());
  return { title: r ? `Guía de ${r.doc.title}` : "Enlace no disponible" };
}

export default async function Page({ params, searchParams }: Params) {
  const { doc, rev } = await params;
  const q = await searchParams;
  const r = await loadRevision(doc, rev, await sesionActual());
  if (!r) notFound();
  if (r.status !== "demo") return <RevisionNoDisponible r={r} vigente={await currentRevision(doc, await sesionActual())} />;
  const generadaEl = r.events.find((e) => e.type === "generated")?.at ?? null;
  const segundos = Number(q.s);

  return (
    <Guia
      docId={r.doc.id}
      adjuntado={r.doc.origen === "carga"}
      title={r.doc.title}
      insurer={r.doc.insurer}
      fuente={r.doc.kind.split(" ")[0] ?? "Documento"}
      base={guideHref(doc, rev)}
      pdf={pdfHref(r.doc)}
      snapshot={r.snapshot}
      generadaEl={generadaEl}
      aprobada={aprobaciones(r.events, r.snapshot.revision)}
      enlace={`${(await headers()).get("x-forwarded-proto") ?? "http"}://${(await headers()).get("host")}${guideHref(doc, rev)}`}
      // Aviso solo de interfaz: indica si esta visita disparó la generación o la reutilizó. No cambia el contenido.
      aviso={q.generada === "ahora" || q.generada === "previa" ? { tipo: q.generada, segundos: Number.isFinite(segundos) && segundos > 0 ? segundos : null } : null}
    />
  );
}
