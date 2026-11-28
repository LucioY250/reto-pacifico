import type { Metadata } from "next";
import { Inicio } from "@/components/Inicio";
import { cargasHabilitadas, listDocuments } from "@/lib/store.ts";
import { pdfHref } from "@/lib/view.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Genera la guía de tu póliza" };

export default async function Page() {
  const documents = (await listDocuments()).filter((d) => d.origen === "corpus").map((d) => ({ id: d.id, title: d.title, kind: d.kind, pageCount: d.pageCount, pdf: pdfHref(d) ?? "" }));
  return <Inicio documents={documents} cargas={cargasHabilitadas()} />;
}
