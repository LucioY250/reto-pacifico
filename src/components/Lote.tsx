"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Etiqueta, Marca } from "./ui";

export type FilaLote = { i: number; nombre: string; estado: "subiendo" | "en_cola" | "procesando" | "lista" | "revision"; motivo: string | null; enlace: string | null };

const ROTULO: Record<FilaLote["estado"], string> = { subiendo: "Subiendo", en_cola: "En cola", procesando: "Procesando", lista: "Guía lista", revision: "Requiere revisión" };
const terminado = (f: FilaLote) => f.estado === "lista" || f.estado === "revision";

/** Un lote de PDF: cada archivo avanza por su cuenta y su guía se abre en cuanto está lista. */
export function Lote({ id, inicial }: { id: string; inicial: FilaLote[] }) {
  const [filas, setFilas] = useState(inicial);
  const enCurso = filas.some((f) => !terminado(f));

  useEffect(() => {
    if (!enCurso) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/lotes/${id}`, { cache: "no-store" }).catch(() => null);
      if (r?.ok) setFilas(((await r.json()) as { trabajos: FilaLote[] }).trabajos);
    }, 2000);
    return () => clearInterval(t);
  }, [id, enCurso]);

  return (
    <div className="pagina">
      <Marca />
      <main className="inicio env">
        <div className="inicio-titulo">
          <h1>Tus PDF</h1>
          <p>Cada PDF se procesa por separado: abre una guía en cuanto esté lista, mientras siguen las demás. Si uno falla, los otros avanzan. Solo tú ves este lote y se borra a las 24 horas.</p>
        </div>
        <ul className="opciones" aria-live="polite">
          {filas.map((f) => (
            <li key={f.i} className="opcion" data-trabajo={f.i} data-estado={f.estado} style={{ cursor: "default", gridTemplateColumns: "minmax(0, 1fr)" }}>
              <span>
                <strong>{f.nombre}</strong>{" "}
                <Etiqueta tono={f.estado === "lista" ? "cubierto" : f.estado === "revision" ? "pendiente" : "contexto"}>{ROTULO[f.estado]}</Etiqueta>
                {f.motivo && <span className="nota"> {f.motivo}</span>}
                {f.enlace && (
                  <>
                    {" "}
                    <Link href={f.enlace}>Abrir guía</Link>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
        <p className="nota inicio-pie">
          <Link href="/">Volver al inicio</Link>
          {enCurso ? " · Se actualiza solo." : ""}
        </p>
      </main>
    </div>
  );
}
