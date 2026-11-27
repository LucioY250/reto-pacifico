import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RevisionNoDisponible } from "@/components/Bloqueada";
import { GuiaApp } from "@/components/GuiaApp";
import { currentRevision, guideHref, loadRevision, pdfHref } from "@/lib/view.ts";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ doc: string; rev: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { doc, rev } = await params;
  const r = await loadRevision(doc, rev);
  return { title: r ? `Guía de ${r.doc.title}` : "Enlace no disponible" };
}

export default async function Page({ params }: Params) {
  const { doc, rev } = await params;
  const r = await loadRevision(doc, rev);
  if (!r) notFound();
  if (r.status !== "demo") return <RevisionNoDisponible r={r} vigente={await currentRevision(doc)} />;

  return (
    <GuiaApp
      docId={r.doc.id}
      title={r.doc.title}
      insurer={r.doc.insurer}
      fuente={r.doc.kind.split(" ")[0] ?? "Documento"}
      base={guideHref(doc, rev)}
      pdf={pdfHref(r.doc)}
      revision={r.snapshot.revision}
      // Al navegador solo va lo que el asegurado ve: sin bloques internos ni motivos de las reglas.
      claims={r.snapshot.claims.map(({ id, section, label, status, text, evidence, dato, critical }) => ({ id, section, label, status, text, evidence, dato, critical }))}
    />
  );
}
