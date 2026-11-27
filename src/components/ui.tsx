import type { ReactNode } from "react";

export function Marca({ href }: { href?: string }) {
  const marca = (
    <>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M6 3h8l4 4v14H6z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <path d="M9 12.5l2 2 4-4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>Póliza Clara</span>
    </>
  );
  return (
    <header className="barra">
      {href ? (
        <a className="wordmark" href={href}>
          {marca}
        </a>
      ) : (
        <span className="wordmark">{marca}</span>
      )}
      <span className="nota">Prototipo independiente</span>
    </header>
  );
}

const PATHS = {
  cubierto: "M5 12.5l4.5 4.5L19 7.5",
  excluido: "M6 6l12 12M18 6L6 18",
  pendiente: "M12 8v5m0 3.5v.5M12 3l9.5 17h-19L12 3z",
  contexto: "M12 11v6m0-9.5v.5M12 21a9 9 0 100-18 9 9 0 000 18z",
  atras: "M15 5l-7 7 7 7",
  adelante: "M9 5l7 7-7 7",
} as const;

export type Tono = "cubierto" | "excluido" | "pendiente" | "contexto";

export function Icono({ nombre, size = 18 }: { nombre: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[nombre]} />
    </svg>
  );
}

/** Estado con palabra e icono: nunca depende solo del color. */
export function Etiqueta({ tono, children }: { tono: Tono; children: ReactNode }) {
  return (
    <span className={`etiqueta ${tono}`}>
      <Icono nombre={tono} size={16} />
      {children}
    </span>
  );
}
