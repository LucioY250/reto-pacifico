import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export function Marca({ derecha }: { derecha?: ReactNode }) {
  return (
    <header className="barra">
      <div className="env">
        <Link href="/" aria-label="Póliza Clara, inicio">
          <Image className="logo" src="/marca/pacifico.svg" alt="Pacífico Seguros" width={181} height={39} priority unoptimized />
        </Link>
        <span className="sello">Póliza Clara</span>
        {derecha ?? <span className="nota">Prototipo</span>}
      </div>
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
  mas: "M12 5v14M5 12h14",
  pdf: "M7 3h7l4 4v14H7zM14 3v4h4M10 13h5M10 17h5",
  lista: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  "celu-seguro": "M8.5 2.5h7a1.5 1.5 0 011.5 1.5v16a1.5 1.5 0 01-1.5 1.5h-7A1.5 1.5 0 017 20V4a1.5 1.5 0 011.5-1.5zM11 18.5h2",
  "proteccion-tarjetas-plus": "M3.5 5.5h17a1 1 0 011 1v11a1 1 0 01-1 1h-17a1 1 0 01-1-1v-11a1 1 0 011-1zM2.5 9.5h19M6 14.5h4",
  "efectivo-protegido": "M2.5 6.5h19v11h-19zM12 14.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM6 9.5v.01M18 14.5v.01",
} as const;

export type IconoNombre = keyof typeof PATHS;
export type Tono = "cubierto" | "excluido" | "pendiente" | "contexto";

export function Icono({ nombre, size = 18 }: { nombre: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[nombre as IconoNombre] ?? PATHS.contexto} />
    </svg>
  );
}

/** Estado con palabra e icono: nunca depende solo del color. */
export function Etiqueta({ tono, children }: { tono: Tono; children: ReactNode }) {
  return (
    <span className={`etiqueta ${tono}`}>
      <Icono nombre={tono} size={15} />
      {children}
    </span>
  );
}
