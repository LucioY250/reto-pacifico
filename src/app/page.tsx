import { Gestion } from "@/components/Gestion";
import { Marca } from "@/components/ui";
import { isReadOnly, listDocuments } from "@/lib/store.ts";

export const dynamic = "force-dynamic";

export default async function Page() {
  const documents = (await listDocuments()).map(({ id, title, kind, pageCount }) => ({ id, title, kind, pageCount }));
  return (
    <main className="pagina ancha">
      <Marca />
      <div className="pila">
        <h1>Generar guía de una póliza</h1>
        <p>Elige una de las tres muestras públicas. La guía se arma solo con datos localizados en el PDF y cada afirmación enlaza a su página.</p>
      </div>
      <Gestion documents={documents} readOnly={isReadOnly()} />
    </main>
  );
}
