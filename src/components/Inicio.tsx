"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Icono, Marca } from "./ui";

type Doc = { id: string; title: string; kind: string; pageCount: number; pdf: string };
type Fase = { tipo: "inicial" } | { tipo: "vacio" } | { tipo: "generando"; desde: number } | { tipo: "subiendo"; texto: string } | { tipo: "error"; mensaje: string };

const PASOS = ["Leyendo cada página (texto, OCR o tabla)", "Redactando la guía con IA", "Verificando montos, plazos y citas"];
const SUBIR = "subir";
const MAX_ARCHIVOS = 3;
// Vercel limita el cuerpo de una función a 4,5 MB: cada archivo viaja en partes de 3 MB.
const PARTE = 3 * 1024 * 1024;

/** Recorrido principal: elegir una póliza pública, generar su guía con IA y abrirla. */
export function Inicio({ documents, cargas }: { documents: Doc[]; cargas: boolean }) {
  const router = useRouter();
  const [elegido, setElegido] = useState("");
  const [fase, setFase] = useState<Fase>({ tipo: "inicial" });
  const [ahora, setAhora] = useState(0);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [consiente, setConsiente] = useState(false);

  useEffect(() => {
    if (fase.tipo !== "generando") return;
    const t = setInterval(() => setAhora(Date.now()), 500);
    return () => clearInterval(t);
  }, [fase]);

  /** Lote: se crea, se sube cada archivo por partes (uno tras otro) y se abre la página del lote. Un archivo que falla no detiene a los demás. */
  async function subir() {
    if (archivos.length === 0) return setFase({ tipo: "error", mensaje: "Elige entre 1 y 3 archivos PDF." });
    if (archivos.length > MAX_ARCHIVOS) return setFase({ tipo: "error", mensaje: `Puedes subir hasta ${MAX_ARCHIVOS} PDF por lote.` });
    if (!consiente) return setFase({ tipo: "error", mensaje: "Confirma que los PDF son públicos o sintéticos y no tienen datos personales." });
    setFase({ tipo: "subiendo", texto: "Creando el lote…" });
    try {
      const r = await fetch("/api/lotes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ consentimiento: "si", archivos: archivos.map((f) => ({ nombre: f.name, bytes: f.size })) }) });
      const lote = (await r.json().catch(() => null)) as { lote?: string; trabajos?: { i: number; estado: string }[]; error?: { message?: string } } | null;
      if (!r.ok || !lote?.lote || !lote.trabajos) throw new Error(lote?.error?.message ?? "No se pudo crear el lote.");
      for (const t of lote.trabajos.filter((x) => x.estado === "subiendo")) {
        const f = archivos[t.i]!;
        const partes = Math.max(1, Math.ceil(f.size / PARTE));
        for (let j = 0; j < partes; j++) {
          setFase({ tipo: "subiendo", texto: `Subiendo ${t.i + 1} de ${archivos.length}: ${f.name}${partes > 1 ? ` (parte ${j + 1} de ${partes})` : ""}` });
          const ok = await fetch(`/api/lotes/${lote.lote}/${t.i}?parte=${j}&partes=${partes}`, { method: "PUT", body: f.slice(j * PARTE, (j + 1) * PARTE) }).then((x) => x.ok).catch(() => false);
          if (!ok) break;
        }
      }
      router.push(`/lote/${lote.lote}`);
    } catch (err) {
      setFase({ tipo: "error", mensaje: err instanceof Error ? err.message : "No se pudo subir los PDF." });
    }
  }

  async function generar(e: FormEvent) {
    e.preventDefault();
    if (!elegido) return setFase({ tipo: "vacio" });
    if (elegido === SUBIR) return subir();
    const desde = Date.now();
    setAhora(desde);
    setFase({ tipo: "generando", desde });
    try {
      const documentId = elegido;
      const res = await fetch("/api/generations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ documentId }) });
      const data = (await res.json().catch(() => null)) as { documentId?: string; revision?: string; reused?: boolean; status?: string; error?: { message?: string } } | null;
      if (!res.ok || !data?.revision) throw new Error(data?.error?.message ?? "No se pudo generar la guía. Intenta de nuevo.");
      // Nunca se abre la guía de otra póliza: la respuesta debe corresponder a la elegida.
      if (data.documentId !== documentId) throw new Error("No se pudo generar la guía. Intenta de nuevo.");
      const segundos = Math.round((Date.now() - desde) / 100) / 10;
      router.push(`/guia/${data.documentId}/${data.revision}?generada=${data.reused ? "previa" : "ahora"}&s=${segundos}`);
    } catch (err) {
      setFase({ tipo: "error", mensaje: err instanceof Error ? err.message : "No se pudo generar la guía. Intenta de nuevo." });
    }
  }

  const ocupado = fase.tipo === "generando" || fase.tipo === "subiendo";
  const transcurrido = fase.tipo === "generando" ? Math.max(0, Math.floor((ahora - fase.desde) / 1000)) : 0;
  const paso = Math.min(PASOS.length - 1, Math.floor(transcurrido / 4));

  return (
    <div className="pagina">
      <Marca />
      <main className="inicio env">
        <div className="inicio-titulo">
          <h1>Entiende tu póliza en un minuto</h1>
          <p>Elige una póliza pública y genera una guía en español claro: qué cubre, qué no cubre y qué hacer si pasa algo. La IA la redacta a partir del PDF y cada dato enlaza a la página que lo respalda.</p>
        </div>
        <form className="inicio-form" onSubmit={generar}>
          <fieldset>
            <legend>Póliza de ejemplo</legend>
            <div className="opciones">
              {documents.map((d) => (
                <label key={d.id} className="opcion">
                  <input type="radio" name="documentId" value={d.id} checked={elegido === d.id} onChange={() => setElegido(d.id)} disabled={ocupado} />
                  <span>
                    <strong>{d.title}</strong>
                    <span className="nota" style={{ fontWeight: 400 }}>
                      {d.kind} · {d.pageCount} páginas
                    </span>
                  </span>
                </label>
              ))}
              {cargas && (
                <label className="opcion">
                  <input type="radio" name="documentId" value={SUBIR} checked={elegido === SUBIR} onChange={() => setElegido(SUBIR)} disabled={ocupado} />
                  <span>
                    <strong>Subir PDFs</strong>
                    <span className="nota" style={{ fontWeight: 400 }}>
                      Hasta 3 a la vez, públicos o sintéticos · 10 MB y 40 páginas cada uno · solo tú los ves y se borran en 24 horas
                    </span>
                  </span>
                </label>
              )}
            </div>
            {elegido === SUBIR && (
              <div className="adjunto">
                <label>
                  Archivos PDF
                  <input type="file" accept="application/pdf" multiple onChange={(e) => setArchivos([...(e.target.files ?? [])])} disabled={ocupado} />
                </label>
                <label className="check">
                  <input type="checkbox" checked={consiente} onChange={(e) => setConsiente(e.target.checked)} />
                  Confirmo que son PDF públicos o sintéticos y que no contienen datos personales.
                </label>
              </div>
            )}
          </fieldset>
          <button className="btn grande" type="submit" disabled={ocupado}>
            {fase.tipo === "generando" ? "Generando…" : fase.tipo === "subiendo" ? "Subiendo…" : elegido === SUBIR ? "Subir y generar guías" : "Generar guía"}
          </button>
          <div aria-live="polite" role="status">
            {fase.tipo === "vacio" && <p className="aviso">Elige una póliza para generar su guía.</p>}
            {fase.tipo === "generando" && (
              <ol className="pasos">
                {PASOS.map((t, i) => (
                  <li key={t} data-estado={i < paso ? "hecho" : i === paso ? "actual" : "pendiente"}>
                    <span className="icono">{i < paso ? <Icono nombre="cubierto" size={14} /> : i + 1}</span>
                    {t}
                    {i === paso && <span className="nota"> · {transcurrido} s</span>}
                  </li>
                ))}
              </ol>
            )}
            {fase.tipo === "subiendo" && <p className="nota">{fase.texto}</p>}
            {fase.tipo === "error" && (
              <p className="aviso error">
                {fase.mensaje} No mostramos una guía escrita a mano en su lugar.
              </p>
            )}
          </div>
        </form>
        <p className="nota inicio-pie">
          Prototipo para el reto de Pacífico. La guía es orientativa: ante cualquier diferencia prevalece la póliza. <Link href="/gestion">Panel del equipo</Link>
        </p>
      </main>
    </div>
  );
}
