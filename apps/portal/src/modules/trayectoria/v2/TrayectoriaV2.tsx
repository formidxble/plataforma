import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardPlus, GraduationCap, History, Home, Users } from "lucide-react";
import { useAuth } from "@mch/core-ui";
import { crearCliente, esDemo, servidorSinV2 } from "./api";
import type { Inicio, Registro } from "./types";
import { Cargando, TrayCtx, useAvisos, type Ctx } from "./ui";
import RegistroForm from "./RegistroForm";
import { CursoVistaDetalle, CursosVista, EstudiantesVista, FichaVista, InicioVista } from "./Vistas";
import "./styles.css";

function rutaActual(): string[] {
  const partes = window.location.hash.replace(/^#\/?/, "").split("/");
  return partes[0].toLowerCase() === "trayectoria" ? partes.slice(1).map(decodeURIComponent) : [];
}

type Formulario = { registro?: Registro; estudianteIds?: string[]; tipo?: string; curso?: string } | null;

export default function TrayectoriaV2({ onVersionAnterior }: { onVersionAnterior: () => void }) {
  const { user } = useAuth();
  const cliente = useMemo(() => crearCliente(user!), [user]);
  const { aviso, nodo: avisos } = useAvisos();
  const [inicio, setInicio] = useState<Inicio | null>(null);
  const [estado, setEstado] = useState<"cargando" | "listo" | "sinv2" | "error">("cargando");
  const [error, setError] = useState("");
  const [ruta, setRuta] = useState<string[]>(rutaActual);
  const [form, setForm] = useState<Formulario>(null);

  useEffect(() => {
    // Con la pestaña oculta (otro módulo activo) se conserva la última vista de Trayectoria.
    const f = () => { if (/^#\/?trayectoria/i.test(window.location.hash)) setRuta(rutaActual()); };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);

  // La última portada se guarda en esta pestaña del navegador: al volver a entrar se muestra al instante
  // y se actualiza por detrás. Se borra al cerrar sesión o al cerrar la pestaña.
  const claveCache = `mch_tray_v2_inicio:${user!.email}`;
  const cargar = useCallback(async () => {
    let previo: Inicio | null = null;
    if (!esDemo()) {
      try { previo = JSON.parse(sessionStorage.getItem(claveCache) || "null"); } catch { previo = null; }
    }
    if (previo) { setInicio(previo); setEstado("listo"); } else setEstado("cargando");
    try {
      const nuevo = await cliente.entrar();
      setInicio(nuevo);
      setEstado("listo");
      if (!esDemo()) { try { sessionStorage.setItem(claveCache, JSON.stringify(nuevo)); } catch { /* sin espacio */ } }
    } catch (e) {
      if (previo) { aviso("No se pudo actualizar Trayectoria: " + (e as Error).message, "err"); return; }
      if (servidorSinV2(e)) { setEstado("sinv2"); return; }
      setError((e as Error).message);
      setEstado("error");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente, claveCache]);
  useEffect(() => { cargar(); }, [cargar]);

  const recargar = useCallback(async () => {
    try {
      const nuevo = await cliente.llamar<Inicio>("v2.inicio");
      setInicio(nuevo);
      if (!esDemo()) { try { sessionStorage.setItem(claveCache, JSON.stringify(nuevo)); } catch { /* sin espacio */ } }
    } catch (e) { aviso((e as Error).message, "err"); }
  }, [cliente, aviso, claveCache]);

  const ir = useCallback((r: string) => {
    const destino = `#/trayectoria/${r}`;
    if (window.location.hash !== destino) window.location.hash = destino;
    window.scrollTo({ top: 0 });
  }, []);

  if (estado === "cargando") return <div className="tv2"><Cargando texto="Abriendo Trayectoria Escolar…" /></div>;
  if (estado === "sinv2" || estado === "error") {
    return (
      <div className="tv2">
        <div className="tv2-card tv2-aviso-grande">
          <GraduationCap size={32} />
          {estado === "sinv2" ? (
            <>
              <h1>Trayectoria v2 aún no está publicada en el servidor</h1>
              <p>La página nueva ya está lista, pero el servidor de Trayectoria todavía tiene la versión anterior. Gestión debe publicar la «Nueva versión» de api-trayectoria en Apps Script.</p>
            </>
          ) : (
            <>
              <h1>No se pudo abrir Trayectoria</h1>
              <p>{error}</p>
            </>
          )}
          <div className="tv2-row">
            <button type="button" className="tv2-btn is-primary" onClick={onVersionAnterior}>Usar la versión anterior</button>
            <button type="button" className="tv2-btn" onClick={cargar}>Reintentar</button>
          </div>
        </div>
      </div>
    );
  }

  const ctx: Ctx = {
    inicio: inicio!, cliente, aviso, ir, recargar,
    editar: (registro) => setForm({ registro }),
    nuevo: (p) => setForm(p),
  };
  const [seccion, param] = ruta;
  const activa = seccion === "estudiante" ? "estudiantes" : seccion === "curso" ? "cursos" : seccion || "inicio";
  const NAV = [
    { k: "inicio", l: "Inicio", i: Home },
    { k: "estudiantes", l: "Estudiantes", i: Users },
    { k: "cursos", l: "Cursos", i: GraduationCap },
  ];

  return (
    <TrayCtx.Provider value={ctx}>
      <div className="tv2">
        <nav className="tv2-top" aria-label="Trayectoria Escolar">
          <div className="tv2-brand">Trayectoria <span>v2{esDemo() ? " · demostración" : ""}</span></div>
          <div className="tv2-seg tv2-nav">
            {NAV.map(({ k, l, i: I }) => (
              <button key={k} type="button" className={activa === k ? "is-on" : ""} aria-current={activa === k ? "page" : undefined} onClick={() => ir(k)}><I size={16} /> {l}</button>
            ))}
            <button type="button" onClick={() => setForm({})}><ClipboardPlus size={16} /> Registrar</button>
          </div>
          <button type="button" className="tv2-btn is-sm is-ghost tv2-anterior" onClick={onVersionAnterior} title="Informes, administración, documentos y todo lo que aún no está en la v2">
            <History size={15} /> Versión anterior
          </button>
        </nav>
        <main className="tv2-main">
          {activa === "inicio" && <InicioVista />}
          {activa === "estudiantes" && (seccion === "estudiante" && param ? <FichaVista key={param} id={param} onVersionAnterior={onVersionAnterior} /> : <EstudiantesVista />)}
          {activa === "cursos" && (seccion === "curso" && param ? <CursoVistaDetalle key={param} curso={param} /> : <CursosVista />)}
        </main>
        {form && (
          <RegistroForm
            {...form}
            onCerrar={() => setForm(null)}
            onListo={() => { setForm(null); recargar(); window.dispatchEvent(new Event("tv2:cambio")); }}
          />
        )}
        {avisos}
      </div>
    </TrayCtx.Provider>
  );
}
