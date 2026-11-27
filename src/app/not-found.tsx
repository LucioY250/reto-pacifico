import { PaginaAviso } from "@/components/Aviso";

export default function NotFound() {
  return (
    <PaginaAviso titulo="Este enlace no está disponible">
      <p>No encontramos una guía para este enlace. Revisa que esté completo o pide uno nuevo a quien te lo compartió.</p>
      <p>Para cualquier decisión sobre tu seguro, consulta tu póliza o a tu aseguradora.</p>
    </PaginaAviso>
  );
}
