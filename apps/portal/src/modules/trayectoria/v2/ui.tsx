import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Ban, CheckCircle2, Circle, Lock, Pencil, X } from "lucide-react";
import type { Inicio, Registro } from "./types";
import { GRUPO_COLOR, fechaCorta } from "./types";
import type { Cliente } from "./api";

export interface Ctx {
  inicio: Inicio;
  cliente: Cliente;
  aviso: (texto: string, tipo?: "ok" | "err") => void;
  ir: (ruta: string) => void;
  recargar: () => Promise<void>;
  editar: (r: Registro) => void;
  nuevo: (p: { estudianteIds?: string[]; tipo?: string; curso?: string }) => void;
}
export const TrayCtx = createContext<Ctx | null>(null);
export function useTray(): Ctx {
  const c = useContext(TrayCtx);
  if (!c) throw new Error("Fuera de Trayectoria");
  return c;
}

export function useAvisos() {
  const [lista, setLista] = useState<{ id: number; texto: string; tipo: "ok" | "err" }[]>([]);
  const aviso = useCallback((texto: string, tipo: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setLista((l) => [...l, { id, texto, tipo }]);
    window.setTimeout(() => setLista((l) => l.filter((x) => x.id !== id)), tipo === "err" ? 7000 : 3500);
  }, []);
  const nodo = (
    <div className="tv2-avisos" role="status" aria-live="polite">
      {lista.map((a) => <div key={a.id} className={`tv2-aviso is-${a.tipo}`}>{a.texto}</div>)}
    </div>
  );
  return { aviso, nodo };
}

export function Modal({ titulo, onCerrar, children, pie, ancho }: { titulo: string; onCerrar: () => void; children: React.ReactNode; pie?: React.ReactNode; ancho?: number }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCerrar]);
  return (
    <div className="tv2-ovl" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="tv2-modal" role="dialog" aria-modal="true" aria-label={titulo} style={ancho ? { maxWidth: ancho } : undefined}>
        <div className="tv2-modal__h">
          <h2>{titulo}</h2>
          <button type="button" className="tv2-ibtn" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="tv2-modal__b">{children}</div>
        {pie && <div className="tv2-modal__f">{pie}</div>}
      </div>
    </div>
  );
}

export function Cargando({ texto = "Cargando…" }: { texto?: string }) {
  return <div className="tv2-cargando"><span className="tv2-spin" aria-hidden="true" />{texto}</div>;
}

export function Vacio({ children }: { children: React.ReactNode }) {
  return <div className="tv2-vacio">{children}</div>;
}

export function Etiqueta({ tipo }: { tipo: string }) {
  const { inicio } = useTray();
  const t = inicio.tipos[tipo];
  return <span className={`tv2-tag is-${GRUPO_COLOR[t?.grupo || ""] || "mut"}`}>{t?.nombre || tipo}</span>;
}

/** Un registro en la línea de tiempo. */
export function RegistroItem({ r, conEstudiante, onCambio }: { r: Registro; conEstudiante?: boolean; onCambio?: () => void }) {
  const { inicio, cliente, aviso, ir, editar } = useTray();
  const t = inicio.tipos[r.tipo];
  const est = conEstudiante ? inicio.estudiantes.find((s) => s.id === r.estudianteId) : null;
  const nombre = (id: string) => inicio.directorio.find((p) => p.id === id)?.nombre || "";
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const anular = async () => {
    setOcupado(true);
    try {
      await cliente.llamar("v2.anular", { id: r.id, motivo });
      aviso("Registro anulado");
      setAnulando(false);
      onCambio?.();
    } catch (e) { aviso((e as Error).message, "err"); } finally { setOcupado(false); }
  };
  const acuerdo = async (i: number, hecho: boolean) => {
    try {
      await cliente.llamar("v2.acuerdo", { id: r.id, indice: i, hecho });
      onCambio?.();
    } catch (e) { aviso((e as Error).message, "err"); }
  };

  return (
    <article className={`tv2-reg${r.estado === "anulado" ? " is-anulado" : ""}`}>
      <div className="tv2-reg__h">
        <Etiqueta tipo={r.tipo} />
        {r.sensible && <span className="tv2-sens" title="Registro sensible"><Lock size={13} /> Sensible</span>}
        {r.estado === "anulado" && <span className="tv2-tag is-err">Anulado</span>}
        <span className="tv2-reg__f">{fechaCorta(r.fecha)}</span>
      </div>
      {est && (
        <button type="button" className="tv2-link" onClick={() => ir(`estudiante/${est.id}`)}>
          {est.nombre} <span className="tv2-mut">· {est.curso}</span>
        </button>
      )}
      {r.restringido ? (
        <p className="tv2-mut tv2-small">Registro sensible: solo se muestra que se realizó.</p>
      ) : (
        <>
          {(t?.campos || []).filter((c) => r.datos[c.k]).map((c) => (
            <div key={c.k} className={c.t === "parrafo" ? "tv2-campo is-largo" : "tv2-campo"}>
              <span>{c.l}</span>
              <p>{r.datos[c.k]}</p>
            </div>
          ))}
          {r.acuerdos.length > 0 && (
            <ul className="tv2-acuerdos">
              {r.acuerdos.map((a, i) => {
                const puede = r.estado !== "anulado" && (inicio.yo.perfil === "gestion" || r.autorId === inicio.yo.id || a.responsableId === inicio.yo.id);
                return (
                  <li key={i} className={a.hecho ? "is-hecho" : ""}>
                    <button type="button" className="tv2-check" disabled={!puede} onClick={() => acuerdo(i, !a.hecho)} aria-label={a.hecho ? "Reabrir acuerdo" : "Marcar como cumplido"}>
                      {a.hecho ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                    </button>
                    <span>
                      {a.texto}
                      <small className="tv2-mut">
                        {[a.responsableId ? nombre(a.responsableId) : a.responsable, a.plazo ? `plazo ${fechaCorta(a.plazo)}` : ""].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {r.anulacion && <p className="tv2-small tv2-err">Anulado: {r.anulacion.motivo}</p>}
        </>
      )}
      <div className="tv2-reg__pie">
        <span className="tv2-mut tv2-small">{r.autor || "Sin autor registrado"}{r.origen ? " · traído de la versión anterior" : ""}</span>
        {r.puedeEditar && !anulando && (
          <span className="tv2-row">
            <button type="button" className="tv2-btn is-sm is-ghost" onClick={() => editar(r)}><Pencil size={14} /> Editar</button>
            <button type="button" className="tv2-btn is-sm is-ghost" onClick={() => setAnulando(true)}><Ban size={14} /> Anular</button>
          </span>
        )}
      </div>
      {anulando && (
        <div className="tv2-anular">
          <input className="tv2-input" placeholder="Motivo de la anulación" value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
          <button type="button" className="tv2-btn is-sm is-danger" disabled={ocupado || motivo.trim().length < 5} onClick={anular}>Anular</button>
          <button type="button" className="tv2-btn is-sm" onClick={() => setAnulando(false)}>Cancelar</button>
        </div>
      )}
    </article>
  );
}
