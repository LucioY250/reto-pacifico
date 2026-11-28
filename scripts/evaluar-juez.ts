// Mide al segundo lector contra el examen de Tarjetas: cuántos problemas reales atiende (condición literal o pendiente)
// y qué hace con las frases que la revisión independiente dio por fieles. `pnpm evaluar-juez [modelo] [low|medium]`. Llama al modelo real.
import { readFile } from "node:fs/promises";
import { decidir, JUEZ_MODELO, juzgar, type Esfuerzo, type ItemJuez } from "../src/lib/juez.ts";

type Examen = { guias: { guia: string; pendientes: string[]; items: (ItemJuez & { esperado: "fiel" | "problema" | "menor" })[] }[] };
const modelo = process.argv[2] ?? JUEZ_MODELO;
const esfuerzo = (process.argv[3] ?? "low") as Esfuerzo;
const { guias } = JSON.parse(await readFile("tests/fixtures/juez/examen-tarjetas.json", "utf8")) as Examen;
const n = { problemas: 0, atendidos: 0, fieles: 0, bajadas: 0, condiciones: 0 };
let costo = 0;
for (const g of guias) {
  const t0 = performance.now();
  const l = await juzgar("examen", g.items.map(({ id, frase, pasajes }) => ({ id, frase, pasajes })), g.pendientes, modelo, esfuerzo);
  costo += l.costoUsd;
  const por = new Map(l.juicio.veredictos.map((v) => [v.id, v]));
  console.log(`\n${g.guia} · ${((performance.now() - t0) / 1000).toFixed(1)} s · USD ${l.costoUsd}`);
  for (const i of g.items) {
    const v = por.get(i.id);
    // El resumen no se juzga en la guía: aquí tampoco cuenta como atendido.
    const d = i.id.startsWith("resumen-") ? "sin cambio" : decidir(v, { text: i.frase, dato: null });
    const efecto = d === "nota" ? "condición literal" : d === "pendiente" ? (v ? "pendiente" : "pendiente (sin veredicto)") : "sin cambio";
    if (i.esperado === "problema") {
      n.problemas++;
      if (efecto !== "sin cambio") n.atendidos++;
    }
    if (i.esperado === "fiel") {
      n.fieles++;
      if (efecto.startsWith("pendiente")) n.bajadas++;
      if (efecto === "condición literal") n.condiciones++;
    }
    if (i.esperado === "problema" || efecto !== "sin cambio") console.log(`  ${i.esperado.padEnd(8)} → ${efecto.padEnd(17)} ${i.id}: ${v?.veredicto ?? ""} ${v?.falta ? `«${v.falta}»` : ""}`);
  }
}
console.log(`\n${modelo} (${esfuerzo}): atiende ${n.atendidos} de ${n.problemas} problemas · de ${n.fieles} frases fieles: ${n.bajadas} a pendiente, ${n.condiciones} con condición literal añadida · USD ${costo.toFixed(4)}`);
