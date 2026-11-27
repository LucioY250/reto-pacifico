import type { Spec } from "../rules.ts";
import { celuSeguro } from "./celu-seguro.ts";
import { efectivoProtegido } from "./efectivo-protegido.ts";
import { proteccionTarjetasPlus } from "./proteccion-tarjetas-plus.ts";

/** Inventario esperado por documento. Un hecho no localizado bloquea la revisión: los faltantes también se validan. */
export const SPECS: Record<string, Spec[]> = {
  "celu-seguro": celuSeguro,
  "proteccion-tarjetas-plus": proteccionTarjetasPlus,
  "efectivo-protegido": efectivoProtegido,
};
