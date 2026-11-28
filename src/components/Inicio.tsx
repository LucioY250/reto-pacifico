"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Icono, Marca } from "./ui";

type Doc = { id: string; title: string; kind: string; pageCount: number; pdf: string };
type Fase = { tipo: "inicial" } | { tipo: "vacio" } | { tipo: "generando"; desde: number } | { tipo: "error"; mensaje: string };

const PASOS = ["Leyendo cada página (texto, OCR o tabla)", "Redactando la guía con IA", "Verificando montos, plazos y citas"];
const ADJUNTO = "adjunto";

/** Recorrido principal: elegir una póliza pública, generar su guía con IA y abrirla. */
export function Inicio({ documents, cargas }: { documents: Doc[]; cargas: boolean }) {
  const router = useRouter();
  const [elegido, setElegido] = useState("");
  const [fase, setFase] = useState<Fase>({ tipo: "inicial" });
  const [ahora, setAhora] = useState(0);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [consiente, setConsiente] = useState(false);

  useEffect(() => {
    if (fase.tipo !== "generando") return;
    const t = setInterval(() => setAhora(Date.now()), 500);
    return () => clearInterval(t);
  }, [fase]);

  async function generar(e: FormEvent) {
    e.preventDefault();
    if (!elegido) return setFase({ tipo: "vacio" });
    if (elegido === ADJUNTO && (!archivo || !consiente)) return setFase({ tipo: "error", mensaje: !archivo ? "Elige un archivo PDF." : "Confirma que el PDF es público o sintético y no tiene datos personales." });
    const desde = Date.now();
    setAhora(desde);
    setFase({ tipo: "generando", desde });
    try {
      let documentId = elegido;
      if (elegido === ADJUNTO && archivo) {
        const form = new FormData();
        form.append("file", archivo);
        form.append("consentimiento", "si");
        const subida = await fetch("/api/documents", { method: "POST", body: form });
        const s = (await subida.json().catch(() => null)) as { documentId?: string; error?: { message?: string } } | null;
        if (!subida.ok || !s?.documentId) throw new Error(s?.error?.message ?? "No se pudo adjuntar el PDF.");
        documentId = s.documentId;
      }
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
                  <input type="radio" name="documentId" value={d.id} checked={elegido === d.id} onChange={() => setElegido(d.id)} disabled={fase.tipo === "generando"} />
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
                <input type="radio" name="documentId" value={ADJUNTO} checked={elegido === ADJUNTO} onChange={() => setElegido(ADJUNTO)} disabled={fase.tipo === "generando"} />
                <span>
                  <strong>Adjuntar PDF de prueba</strong>
                  <span className="nota" style={{ fontWeight: 400 }}>
                    Público o sintético, sin datos personales · hasta 4 MB y 20 páginas · no se publica
                  </span>
                </span>
              </label>
              )}
            </div>
            {elegido === ADJUNTO && (
              <div className="adjunto">
                <label>
                  Archivo PDF
                  <input type="file" accept="application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} disabled={fase.tipo === "generando"} />
                </label>
                <label className="check">
                  <input type="checkbox" checked={consiente} onChange={(e) => setConsiente(e.target.checked)} />
                  Confirmo que es un PDF público o sintético y que no contiene datos personales.
                </label>
              </div>
            )}
          </fieldset>
          <button className="btn grande" type="submit" disabled={fase.tipo === "generando"}>
            {fase.tipo === "generando" ? "Generando…" : "Generar guía"}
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
