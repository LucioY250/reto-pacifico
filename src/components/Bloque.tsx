"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icono, type Tono } from "./ui";

export type Fila = { id: string; titulo: string; dato: string | null; tono: Tono; marca?: ReactNode; status?: string; prioridad: number };


function Renglon({ f, onOpen }: { f: Fila; onOpen: (id: string) => void }) {
  return (
    <li>
      <button type="button" className="fila" data-claim={f.id} data-status={f.status} onClick={() => onOpen(f.id)}>
        <span className={`icono ${f.tono}`}>{f.marca ?? <Icono nombre={f.tono} size={15} />}</span>
        <span className="texto">
          <span className="titulo">{f.titulo}</span>
          <span className={`dato ${f.tono === "pendiente" ? "pendiente" : f.tono === "cubierto" ? "cubierto" : ""}`}>{f.dato}</span>
        </span>
        <Icono nombre="adelante" size={16} />
      </button>
    </li>
  );
}

/**
 * Lista sin desplazamiento: muestra las filas que caben, priorizando datos pendientes y críticos,
 * y agrupa el resto en una fila «Ver N más» que abre una hoja.
 */
export function Filas({ items, onOpen, onMas, nombre, ordenada }: { items: Fila[]; onOpen: (id: string) => void; onMas: (ids: string[]) => void; nombre: string; ordenada?: boolean }) {
  const caja = useRef<HTMLDivElement>(null);
  const [cabe, setCabe] = useState(items.length);

  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    // Oculta (pestaña inactiva) mide cero: se conserva el último tamaño conocido.
    // El alto de fila cambia entre móvil y escritorio: se toma de la fila renderizada, más 1px de separador.
    const medir = () => {
      const alto = (el.querySelector<HTMLElement>(".fila")?.offsetHeight ?? 56) + 1;
      if (el.clientHeight > 0) setCabe(Math.max(1, Math.floor((el.clientHeight + 1) / alto)));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  let visibles = items;
  let resto: Fila[] = [];
  if (items.length > cabe) {
    const elegidos = new Set(
      items
        .map((f, i) => ({ f, i }))
        .sort((a, b) => a.f.prioridad - b.f.prioridad || a.i - b.i)
        .slice(0, cabe - 1)
        .map((x) => x.f.id),
    );
    visibles = items.filter((f) => elegidos.has(f.id));
    resto = items.filter((f) => !elegidos.has(f.id));
  }
  const Tag = ordenada ? "ol" : "ul";

  return (
    <div className="filas" ref={caja}>
      <Tag aria-label={nombre}>
        {visibles.map((f) => (
          <Renglon key={f.id} f={f} onOpen={onOpen} />
        ))}
        {resto.length > 0 && (
          <li>
            <button type="button" className="fila mas" data-mas={resto.length} onClick={() => onMas(resto.map((f) => f.id))}>
              <span className="icono">
                <Icono nombre="mas" size={15} />
              </span>
              <span className="texto">
                <span className="titulo">Ver {resto.length} más</span>
                <span className="dato" />
              </span>
              <Icono nombre="adelante" size={16} />
            </button>
          </li>
        )}
      </Tag>
    </div>
  );
}

/** Lista completa dentro de una hoja (sin límite de filas). */
export function FilasEnHoja({ items, onOpen, nombre }: { items: Fila[]; onOpen: (id: string) => void; nombre: string }) {
  return (
    <ul aria-label={nombre}>
      {items.map((f) => (
        <Renglon key={f.id} f={f} onOpen={onOpen} />
      ))}
    </ul>
  );
}

/** Hoja inferior en móvil, diálogo centrado en escritorio. Usa <dialog> nativo: foco atrapado y Escape. */
export function Hoja({ abierta, titulo, onClose, children }: { abierta: boolean; titulo: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierta && !d.open) d.showModal();
    if (!abierta && d.open) d.close();
  }, [abierta]);
  return (
    <dialog
      ref={ref}
      className="hoja"
      aria-labelledby="hoja-titulo"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="hoja-cuerpo">
        <div className="hoja-cabeza">
          <h2 id="hoja-titulo">{titulo}</h2>
          <button type="button" className="cerrar" onClick={onClose} aria-label="Cerrar">
            <Icono nombre="excluido" size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Pestanas<T extends string>({ tabs, actual, onChange, nombre, estilo }: { tabs: { id: T; texto: string; n?: number }[]; actual: T; onChange: (id: T) => void; nombre: string; estilo: "segmento" | "subrayado" }) {
  return (
    <div className={estilo} role="tablist" aria-label={nombre}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={actual === t.id} aria-controls={`panel-${t.id}`} onClick={() => onChange(t.id)}>
          {t.texto}
          {t.n !== undefined && <span className="n"> {t.n}</span>}
        </button>
      ))}
    </div>
  );
}
