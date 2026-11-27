// Comprueba que la clave del servidor tenga acceso al modelo configurado, sin generar nada: `pnpm verificar-modelo`.
import OpenAI from "openai";
import { MODELO } from "../src/lib/modelo.ts";

if (!process.env.OPENAI_API_KEY) throw new Error("Falta OPENAI_API_KEY.");
const m = await new OpenAI().models.retrieve(MODELO);
console.log(`Acceso confirmado a ${m.id} (propietario: ${m.owned_by}).`);
