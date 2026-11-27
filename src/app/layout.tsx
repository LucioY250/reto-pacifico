import type { Metadata, Viewport } from "next";
import { Nunito_Sans } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

// Tipografía de licencia abierta, alojada con la app. No se usa Foco, la fuente propia del portal de Pacífico.
const fuente = Nunito_Sans({ subsets: ["latin"], weight: ["400", "700", "800"], variable: "--fuente", display: "swap" });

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
