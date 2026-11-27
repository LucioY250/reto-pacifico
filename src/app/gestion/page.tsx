import { Gestion } from "@/components/Gestion";
import { isReadOnly, listDocuments } from "@/lib/store.ts";

export const dynamic = "force-dynamic";

export default async function Page() {
  const documents = (await listDocuments()).filter((d) => d.origen === "corpus").map(({ id, title, kind, pageCount }) => ({ id, title, kind, pageCount }));
  return <Gestion documents={documents} readOnly={isReadOnly()} />;
}
