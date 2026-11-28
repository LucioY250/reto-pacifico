import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Lote } from "@/components/Lote";
import { enlaceDe, estadoLote } from "@/lib/lotes.ts";
import { sesionActual } from "@/lib/sesion.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tus PDF" };

/** El lote solo existe para la sesión que lo subió. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sesion = await sesionActual();
  const e = await estadoLote(id, sesion);
  if (!e) notFound();
  const inicial = await Promise.all(e.trabajos.map(async (t) => ({ i: t.i, nombre: t.nombre, estado: t.estado, motivo: t.motivo, enlace: await enlaceDe(t, sesion) })));
  return <Lote id={id} inicial={inicial} />;
}
