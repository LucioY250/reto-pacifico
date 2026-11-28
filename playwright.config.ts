import { defineConfig } from "@playwright/test";

const PORT = 3210;

// El servidor de pruebas arranca con almacén vacío y una copia del corpus: cada corrida genera desde cero.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"]],
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    locale: "es-PE",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `rm -rf .e2e && mkdir -p .e2e/data && cp -r public/polizas .e2e/polizas && pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/documents`,
    reuseExistingServer: false,
    timeout: 180_000,
    // Las pruebas reproducen respuestas grabadas del modelo: no gastan ni dependen de la red.
    // Claves vacías: las pruebas nunca llaman al modelo ni al OCR reales, aunque exista .env.local.
    // Salvo `pnpm grabar-juez`, que deja pasar la clave de OpenAI solo para grabar las respuestas del segundo lector.
    env: {
      POLIZA_DATA_DIR: ".e2e/data",
      POLIZA_CORPUS_DIR: ".e2e/polizas",
      POLIZA_MODELO: "fixture",
      OPENAI_API_KEY: process.env.POLIZA_JUEZ_GRABAR === "si" ? (process.env.OPENAI_API_KEY ?? "") : "",
      POLIZA_JUEZ_GRABAR: process.env.POLIZA_JUEZ_GRABAR ?? "",
      LLAMA_CLOUD_API_KEY: "",
      POLIZA_CARGAS: "si",
    },
  },
});
