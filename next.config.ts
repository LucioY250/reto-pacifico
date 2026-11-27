import type { NextConfig } from "next";

const config: NextConfig = {
  // PDF.js carga su worker con import dinámico: no se empaqueta, se traza como archivo.
  serverExternalPackages: ["pdfjs-dist"],
  outputFileTracingIncludes: {
    "/**": ["./data/**", "./corpus/**", "./public/polizas/**", "./node_modules/pdfjs-dist/legacy/build/**"],
  },
  poweredByHeader: false,
};

export default config;
