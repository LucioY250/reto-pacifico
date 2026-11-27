import { Etiqueta, Marca } from "./ui";

type Props = { titulo: string; children: React.ReactNode };

/** Pantalla para enlaces que no muestran una guía válida: inexistente, bloqueada o retirada. */
export function PaginaAviso({ titulo, children }: Props) {
  return (
    <main className="pagina">
      <Marca />
      <Etiqueta tono="pendiente">Guía no disponible</Etiqueta>
      <h1>{titulo}</h1>
      <div className="pila">{children}</div>
    </main>
  );
}
