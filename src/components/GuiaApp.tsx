"use client";

import { useEffect, useState } from "react";
import type { Claim, Section } from "@/lib/schema.ts";
import { Filas, FilasEnHoja, Hoja, Pestanas, type Fila } from "./Bloque";
import { Etiqueta, Icono, Marca, type Tono } from "./ui";

type Hecho = Pick<Claim, "id" | "section" | "label" | "status" | "text" | "evidence" | "dato" | "critical">;
type Props = { docId: string; title: string; insurer: string; fuente: string; base: string; pdf: string; revision: string; claims: Hecho[] };
type Principal = Exclude<Section, "detalle">;
type HojaAbierta = { tipo: "hecho"; id: string } | { tipo: "lista"; titulo: string; ids: string[] } | null;

const BLOQUES: { id: Principal; corto: string; titulo: string; estado: string; tono: Tono }[] = [
  { id: "cubre", corto: "Cubre", titulo: "Qué cubre", estado: "Cubierto", tono: "cubierto" },
  { id: "no-cubre", corto: "No cubre", titulo: "Qué no cubre", estado: "No cubre", tono: "excluido" },
  { id: "condiciones", corto: "Condiciones", titulo: "Condiciones, montos y plazos", estado: "Condición", tono: "contexto" },
  { id: "que-hacer", corto: "Qué hacer", titulo: "Qué hacer", estado: "Paso", tono: "contexto" },
];
const TONO: Record<Section, Tono> = { cubre: "cubierto", "no-cubre": "excluido", condiciones: "contexto", "que-hacer": "contexto", detalle: "contexto" };

/** Guía del asegurado en una pantalla: los cuatro bloques a la vista en escritorio y por pestañas en móvil. */
export function GuiaApp({ docId, title, insurer, fuente, base, pdf, revision, claims }: Props) {
  const [tab, setTab] = useState<Principal>("cubre");
  const [hoja, setHoja] = useState<HojaAbierta>(null);
  const [foco, setFoco] = useState(0);

  useEffect(() => {
    if (foco) document.getElementById(`panel-${tab}`)?.focus();
  }, [foco, tab]);

  const pendientes = claims.filter((c) => c.status !== "verified");
  const detalle = claims.filter((c) => c.section === "detalle");

  const fila = (c: Hecho, paso?: number): Fila => {
    const pendiente = c.status !== "verified";
    return {
      id: c.id,
      titulo: c.label,
      dato: pendiente ? "Por verificar" : (c.dato ?? null),
      tono: pendiente ? "pendiente" : TONO[c.section],
      marca: !pendiente && paso ? paso : undefined,
      status: c.status,
      prioridad: pendiente ? 0 : c.critical ? 1 : 2,
    };
  };

  const abrir = (id: string) => setHoja({ tipo: "hecho", id });
  const hecho = hoja?.tipo === "hecho" ? claims.find((c) => c.id === hoja.id) : undefined;
  const bloqueDe = hecho ? BLOQUES.find((b) => b.id === hecho.section) : undefined;

  return (
    <div className="app">
      <Marca />

      <section className="portada" aria-labelledby="titulo-guia">
        <div className="env">
          <span className="producto">
            <Icono nombre={docId} size={26} />
          </span>
          <h1 id="titulo-guia">{title}</h1>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setTab("que-hacer");
              setFoco((n) => n + 1);
            }}
          >
            Qué hacer
          </button>
          <div className="chips">
            <span className="etiqueta">
              <Icono nombre="contexto" size={15} />
              Ejemplo de una póliza pública<span className="solo-ancho"> de {insurer}</span>
            </span>
            {pendientes.length > 0 && (
              <button
                type="button"
                className="etiqueta pendiente"
                onClick={() => {
                  const p = pendientes[0]!;
                  if (p.section !== "detalle") setTab(p.section);
                  abrir(p.id);
                }}
              >
                <Icono nombre="pendiente" size={15} />
                {pendientes.length === 1 ? "1 dato por verificar" : `${pendientes.length} datos por verificar`}
              </button>
            )}
          </div>
        </div>
      </section>

      <main className="contenido env">
        <Pestanas estilo="segmento" nombre="Bloques de la guía" actual={tab} onChange={setTab} tabs={BLOQUES.map((b) => ({ id: b.id, texto: b.corto, n: claims.filter((c) => c.section === b.id).length }))} />
        <div className="bloques">
          {BLOQUES.map((b) => {
            const del = claims.filter((c) => c.section === b.id);
            return (
              <section key={b.id} className="bloque" id={`panel-${b.id}`} role="tabpanel" aria-labelledby={`h-${b.id}`} data-activo={tab === b.id} tabIndex={-1}>
                <h2 id={`h-${b.id}`}>
                  {b.titulo} <span className="n">{del.length}</span>
                </h2>
                {del.length === 0 ? (
                  <p className="vacio">El documento no trae información para este bloque.</p>
                ) : (
                  <Filas
                    items={del.map((c, i) => fila(c, b.id === "que-hacer" ? i + 1 : undefined))}
                    onOpen={abrir}
                    onMas={(ids) => setHoja({ tipo: "lista", titulo: `${b.titulo}: más`, ids })}
                    nombre={b.titulo}
                    ordenada={b.id === "que-hacer"}
                  />
                )}
              </section>
            );
          })}
        </div>
      </main>

      <footer className="pie">
        <div className="env">
          {detalle.length > 0 && (
            <button type="button" className="enlace" onClick={() => setHoja({ tipo: "lista", titulo: "Más detalle", ids: detalle.map((c) => c.id) })}>
              <Icono nombre="lista" /> Más detalle
            </button>
          )}
          <a className="enlace" href={pdf}>
            <Icono nombre="pdf" /> Abrir el PDF original
          </a>
          <span className="nota solo-ancho">
            Prevalece el documento original · <code>{revision}</code>
          </span>
        </div>
      </footer>

      <Hoja abierta={hoja !== null} titulo={hecho ? hecho.label : hoja?.tipo === "lista" ? hoja.titulo : ""} onClose={() => setHoja(null)}>
        {hoja?.tipo === "lista" && <FilasEnHoja nombre={hoja.titulo} onOpen={abrir} items={claims.filter((c) => hoja.ids.includes(c.id)).map((c) => fila(c))} />}
        {hecho && (
          <div className="hecho" data-detail={hecho.id}>
            <div className="chips">
              {hecho.status !== "verified" ? (
                <Etiqueta tono="pendiente">Dato por verificar</Etiqueta>
              ) : (
                <Etiqueta tono={TONO[hecho.section]}>{bloqueDe?.estado ?? "Detalle"}</Etiqueta>
              )}
              {hecho.dato && <span className="etiqueta">{hecho.dato}</span>}
            </div>
            <p>{hecho.text}</p>
            <div className="fuentes" aria-label="Fuentes">
              {hecho.evidence.length === 0 && <span className="nota">Sin fuente localizada en el documento.</span>}
              {hecho.evidence.map((e) => (
                <a key={e.id} className="cita" href={`${base}/fuente/${e.id}`} aria-label={`${fuente}, p. ${e.page}. Fuente de «${hecho.label}», página ${e.page}`}>
                  {fuente}, p. {e.page}
                </a>
              ))}
            </div>
          </div>
        )}
      </Hoja>
    </div>
  );
}
