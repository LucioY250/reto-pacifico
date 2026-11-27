"use client";

import { useRef, useState } from "react";
import type { Claim, Section } from "@/lib/schema.ts";
import { Lista, Pestanas, type Renglon } from "./Lista";
import { Etiqueta, Icono, Marca, type Tono } from "./ui";

type Props = {
  title: string;
  insurer: string;
  fuente: string;
  base: string;
  pdf: string;
  revision: string;
  sha: string;
  claims: Pick<Claim, "id" | "section" | "label" | "status" | "text" | "evidence">[];
};

const BLOQUES: { id: Section; corto: string; titulo: string; estado: string; tono: Tono }[] = [
  { id: "cubre", corto: "Cubre", titulo: "Qué cubre", estado: "Cubierto", tono: "cubierto" },
  { id: "no-cubre", corto: "No cubre", titulo: "Qué no cubre", estado: "No cubre", tono: "excluido" },
  { id: "condiciones", corto: "Condiciones", titulo: "Condiciones, montos y plazos que cambian la respuesta", estado: "Condición", tono: "contexto" },
  { id: "que-hacer", corto: "Qué hacer", titulo: "Qué hacer", estado: "Paso", tono: "contexto" },
  { id: "detalle", corto: "Más", titulo: "Más detalle", estado: "Detalle", tono: "contexto" },
];

/** Guía del asegurado en una sola pantalla: pestañas por bloque, lista paginada y detalle con su fuente. */
export function GuiaApp({ title, insurer, fuente, base, pdf, revision, sha, claims }: Props) {
  const [tab, setTab] = useState<Section>("cubre");
  const [abierto, setAbierto] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  const bloque = BLOQUES.find((b) => b.id === tab) ?? BLOQUES[0]!;
  const delBloque = claims.filter((c) => c.section === tab);
  const pendientes = claims.filter((c) => c.status !== "verified");
  const claim = delBloque.find((c) => c.id === abierto) ?? null;
  const visible = claim ?? delBloque[0] ?? null;

  function ir(a: Section, id: string | null = null) {
    setTab(a);
    setAbierto(id);
    panel.current?.focus();
  }

  const renglones: Renglon[] = delBloque.map((c, i) => {
    const pendiente = c.status !== "verified";
    return {
      id: c.id,
      titulo: c.label,
      resumen: pendiente ? `Dato por verificar. ${c.text}` : c.text,
      tono: pendiente ? "pendiente" : bloque.tono,
      marca: !pendiente && tab === "que-hacer" ? i + 1 : undefined,
      status: c.status,
    };
  });

  return (
    <div className="app" data-leyendo={claim ? "true" : "false"}>
      <Marca />
      <main className="contenido">
      <div className="franja">
        <div className="pila" style={{ gap: "0.375rem" }}>
          <Etiqueta tono="contexto">Ejemplo de una póliza pública</Etiqueta>
          <h1>{title}</h1>
          <p>
            Guía orientativa<span className="solo-ancho"> de un documento de muestra de {insurer}</span>. No determina si tu caso está cubierto.
          </p>
        </div>
        <div className="acciones">
          <button type="button" className="btn" onClick={() => ir("que-hacer")}>
            Qué hacer
          </button>
          {pendientes.length > 0 && (
            <button type="button" className="btn claro chico" onClick={() => ir(pendientes[0]!.section, pendientes[0]!.id)}>
              {pendientes.length === 1 ? "1 dato por verificar" : `${pendientes.length} datos por verificar`}
            </button>
          )}
        </div>
      </div>

      <div className="columna">
        <Pestanas nombre="Bloques de la guía" actual={tab} onChange={(t) => ir(t)} tabs={BLOQUES.map((b) => ({ id: b.id, texto: b.corto, n: claims.filter((c) => c.section === b.id).length }))} />
        <div className="cuerpo" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={-1} ref={panel}>
          <h2 className="sr">{bloque.titulo}</h2>
          {delBloque.length === 0 ? (
            <p className="vacio">El documento no trae información para este bloque.</p>
          ) : (
            <div className="maestro" data-open={claim ? "true" : "false"}>
              <Lista key={tab} items={renglones} actual={visible?.id ?? null} onSelect={setAbierto} nombre={bloque.titulo} ordenada={tab === "que-hacer"} />
              {visible && (
                <article className={`detalle${visible.status !== "verified" ? " pendiente" : ""}`} data-detail={visible.id} aria-live="polite">
                  <button type="button" className="volver" onClick={() => setAbierto(null)}>
                    <Icono nombre="atras" size={16} /> Volver a {bloque.titulo.toLowerCase().split(",")[0]}
                  </button>
                  {visible.status !== "verified" ? (
                    <Etiqueta tono="pendiente">Dato por verificar</Etiqueta>
                  ) : (
                    <Etiqueta tono={bloque.tono}>{tab === "que-hacer" ? `Paso ${delBloque.indexOf(visible) + 1}` : bloque.estado}</Etiqueta>
                  )}
                  <h3>{visible.label}</h3>
                  <p>{visible.text}</p>
                  <div className="citas" aria-label="Fuentes">
                    {visible.evidence.length === 0 && <span className="nota">Sin fuente localizada en el documento.</span>}
                    {visible.evidence.map((e) => (
                      <a key={e.id} className="cita" href={`${base}/fuente/${e.id}`} aria-label={`${fuente}, p. ${e.page}. Fuente de «${visible.label}», página ${e.page}`}>
                        {fuente}, p. {e.page}
                      </a>
                    ))}
                  </div>
                </article>
              )}
            </div>
          )}
        </div>
      </div>

      </main>

      <footer className="pie">
        <a href={pdf}>Abrir el PDF original</a>
        <span className="nota">
          <span className="solo-ancho">Prevalece el documento original. </span>Revisión <code>{revision}</code>
          <span className="solo-ancho">
            {" "}
            · <code>{sha}</code>
          </span>
        </span>
      </footer>
    </div>
  );
}
