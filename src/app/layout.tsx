import type { Metadata, Viewport } from "next";
import { Roboto } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

// Roboto, la tipografía de texto del portal de Pacífico, con licencia abierta. No se usa Foco.
const fuente = Roboto({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--fuente", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Póliza Clara", template: "%s · Póliza Clara" },
  description: "Prototipo independiente que convierte una póliza pública en una guía móvil con fuentes verificables.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-PE" className={fuente.variable}>
      <body>{children}</body>
    </html>
  );
}
