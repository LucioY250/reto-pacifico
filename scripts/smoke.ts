// Recorrido del evaluador contra un despliegue: genera la guía, abre cada cita y busca datos personales.
// `pnpm smoke https://poliza-clara-seven.vercel.app proteccion-tarjetas-plus`. Sale con 1 si algo falla.
import { PII } from "../src/lib/rules.ts";

const [base = "https://poliza-clara-seven.vercel.app", doc = "proteccion-tarjetas-plus"] = process.argv.slice(2);
const fallos: string[] = [];
// «Marca:» y «Modelo:» como rótulos del PDF, con mayúscula: la guía dice «en este modelo:» para referirse a la plantilla.
const PATRONES = PII.map((re) => (re.source.includes("Marca|Modelo") ? new RegExp(re.source) : re));
const t0 = Date.now();
const r = await fetch(`${base}/api/generations`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ documentId: doc }) });
const g = (await r.json()) as { revision?: string; reused?: boolean; error?: { code: string; message: string } };
const segundos = ((Date.now() - t0) / 1000).toFixed(1);
if (!r.ok || !g.revision) {
  console.error(`Generar guía: HTTP ${r.status} ${g.error?.code ?? ""} ${g.error?.message ?? ""}`);
  process.exit(1);
}
const guia = `${base}/guia/${doc}/${g.revision}`;
const html = await (await fetch(guia)).text();
const citas = [...new Set([...html.matchAll(/href="([^"]*\/fuente\/[^"]+)"/g)].map((m) => m[1]!))];
if (citas.length < 6) fallos.push(`solo ${citas.length} citas en la guía`);
for (const c of citas) {
  const res = await fetch(new URL(c, base));
  const cuerpo = await res.text();
  if (res.status !== 200 || !cuerpo.includes("data-quote")) fallos.push(`cita rota ${res.status}: ${c}`);
  if (PATRONES.some((re) => re.test(cuerpo.replace(/<[^>]+>/g, " ")))) fallos.push(`dato personal en ${c}`);
}
if (PATRONES.some((re) => re.test(html.replace(/<[^>]+>/g, " ")))) fallos.push("dato personal en la guía");
console.log(`${guia} · ${g.reused ? "reutilizada" : "generada ahora"} en ${segundos} s · ${citas.length} citas probadas · ${fallos.length} fallos`);
for (const f of fallos) console.error(`  ${f}`);
process.exit(fallos.length ? 1 : 0);
