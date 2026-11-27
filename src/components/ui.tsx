import type { ReactNode } from "react";

export function Marca({ href }: { href?: string }) {
  return (
    <header className="marca">
      {href ? (
        <a className="wordmark" href={href}>
          Póliza Clara
        </a>
      ) : (
        <span className="wordmark">Póliza Clara</span>
      )}
      <span className="nota">Prototipo independiente. No es un servicio de Pacífico Seguros.</span>
    </header>
  );
}

const PATHS = {
  cubierto: "M5 12.5l4.5 4.5L19 7.5",
  excluido: "M6 6l12 12M18 6L6 18",
  pendiente: "M12 7v6m0 3.5v.5M12 3l9.5 17h-19L12 3z",
  contexto: "M12 11v6m0-9.5v.5M12 21a9 9 0 100-18 9 9 0 000 18z",
} as const;

export type Tono = keyof typeof PATHS;

/** Estado con palabra e icono: nunca depende solo del color. */
export function Etiqueta({ tono, children }: { tono: Tono; children: ReactNode }) {
  return (
    <span className={`etiqueta ${tono}`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={PATHS[tono]} />
      </svg>
      {children}
    </span>
  );
}
