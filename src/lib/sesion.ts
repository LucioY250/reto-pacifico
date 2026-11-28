import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

// Sesión anónima del visitante: una cookie httpOnly con un token al azar. Solo se guarda su huella junto a lo que sube.
const NOMBRE = "pc_sesion";
const VALIDO = /^[A-Za-z0-9_-]{32,64}$/;
const huella = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 32);

export async function sesionActual(): Promise<string | null> {
  const t = (await cookies()).get(NOMBRE)?.value;
  return t && VALIDO.test(t) ? huella(t) : null;
}

/** Devuelve la sesión del visitante y la crea si no existe. Solo en rutas que responden (pueden fijar la cookie). */
export async function asegurarSesion(): Promise<string> {
  const c = await cookies();
  const actual = c.get(NOMBRE)?.value;
  if (actual && VALIDO.test(actual)) return huella(actual);
  const token = randomBytes(32).toString("base64url");
  c.set(NOMBRE, token, { httpOnly: true, secure: Boolean(process.env.VERCEL), sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 });
  return huella(token);
}
