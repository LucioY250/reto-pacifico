import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", "evidence/**", "test-results/**", "playwright-report/**", "next-env.d.ts"] },
  ...next,
  ...ts,
  {
    rules: {
      // Los secretos y el acceso a disco viven solo en servidor: el cliente no importa el almacén ni el pipeline.
      "no-restricted-imports": ["error", { patterns: [{ group: ["**/lib/store*", "**/lib/pipeline*", "**/lib/pdf*", "node:*"], message: "Solo servidor: no importar desde componentes cliente." }] }],
    },
    files: ["src/components/**"],
  },
];

export default config;
