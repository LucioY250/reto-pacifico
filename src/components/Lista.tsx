"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icono, type Tono } from "./ui";

export type Renglon = { id: string; titulo: string; resumen: string; tono: Tono; marca?: ReactNode; status?: string };

const ALTO = 66; // alto de un renglón más su separación, en px

/** Lista paginada que muestra solo los renglones que caben: se pasa de página en vez de desplazarse. */
export function Lista({ items, actual, onSelect, nombre, ordenada }: { items: Renglon[]; actual: string | null; onSelect: (id: string) => void; nombre: string; ordenada?: boolean }) {
  const caja = useRef<HTMLDivElement>(null);
  const [porPagina, setPorPagina] = useState(5);
  const [pagina, setPagina] = useState(0);

  // Se mide antes de pintar para que la lista no cambie de tamaño de página a la vista.
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    // Oculta (detalle abierto en móvil) mide cero: se conserva el último tamaño conocido.
    const medir = () => el.clientHeight > 0 && setPorPagina(Math.max(1, Math.floor((el.clientHeight + 6) / ALTO)));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const paginas = Math.max(1, Math.ceil(items.length / porPagina));
  const p = Math.min(pagina, paginas - 1);
  const visibles = items.slice(p * porPagina, (p + 1) * porPagina);
  const Tag = ordenada ? "ol" : "ul";

  return (
    <div className="lista">
      <div ref={caja} style={{ minHeight: 0, overflow: "hidden" }}>
        <Tag aria-label={nombre}>
          {visibles.map((r) => (
            <li key={r.id}>
              <button type="button" className="renglon" data-claim={r.id} data-status={r.status} aria-current={actual === r.id ? "true" : undefined} onClick={() => onSelect(r.id)}>
                <span className={`icono ${r.tono}`}>{r.marca ?? <Icono nombre={r.tono} size={16} />}</span>
                <span style={{ minWidth: 0 }}>
                  <strong>{r.titulo}</strong>
                  <span className="resumen">{r.resumen}</span>
                </span>
                <Icono nombre="adelante" size={16} />
              </button>
            </li>
          ))}
        </Tag>
      </div>
      {paginas > 1 && (
        <nav className="paginas" aria-label={`Páginas de ${nombre}`}>
          <button type="button" onClick={() => setPagina(p - 1)} disabled={p === 0} aria-label="Página anterior">
            <Icono nombre="atras" />
          </button>
          <span aria-live="polite">
            Página {p + 1} de {paginas} · {items.length} en total
          </span>
          <button type="button" onClick={() => setPagina(p + 1)} disabled={p >= paginas - 1} aria-label="Página siguiente">
            <Icono nombre="adelante" />
          </button>
        </nav>
      )}
    </div>
  );
}

export function Pestanas<T extends string>({ tabs, actual, onChange, nombre, sub }: { tabs: { id: T; texto: string; n?: number }[]; actual: T; onChange: (id: T) => void; nombre: string; sub?: boolean }) {
  return (
    <div className={`pestanas${sub ? " sub" : ""}`} role="tablist" aria-label={nombre}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={actual === t.id} aria-controls={actual === t.id ? `panel-${t.id}` : undefined} onClick={() => onChange(t.id)}>
          {t.texto}
          {t.n !== undefined && <span className="n"> {t.n}</span>}
        </button>
      ))}
    </div>
  );
}
