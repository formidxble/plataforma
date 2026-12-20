import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardPlus, GraduationCap, History, Home, Menu, Users } from "lucide-react";
import { useAuth } from "@mch/core-ui";
import { crearCliente, esDemo, servidorSinV2 } from "./api";
import type { Inicio, Registro } from "./types";
import { Cargando, TrayCtx, useAvisos, type Ctx } from "./ui";
import RegistroForm from "./RegistroForm";
import { CursoVistaDetalle, CursosVista, EstudiantesVista, FichaVista, InicioVista } from "./Vistas";
import "./styles.css";

const SIDE_COLLAPSED_KEY = "mch_side_collapsed";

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
  const [sideCollapsed, setSideCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem(SIDE_COLLAPSED_KEY) === "1"; } catch { return false; }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const toggleSideCollapsed = () => {
    setSideCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem(SIDE_COLLAPSED_KEY, next ? "1" : "0"); } catch { /* sin almacenamiento */ }
      return next;
    });
  };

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
      if (previo) { aviso("No se pudo actualizar Libro de Clases: " + (e as Error).message, "err"); return; }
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
    setMobileNavOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  if (estado === "cargando") return <div className="tv2"><Cargando texto="Abriendo Libro de Clases…" /></div>;
  if (estado === "sinv2" || estado === "error") {
    return (
      <div className="tv2">
        <div className="tv2-card tv2-aviso-grande">
          <GraduationCap size={32} />
          {estado === "sinv2" ? (
            <>
              <h1>Libro de Clases v2 aún no está publicado en el servidor</h1>
              <p>La página nueva ya está lista, pero el servidor todavía tiene la versión anterior. UTP debe publicar la «Nueva versión» de api-trayectoria en Apps Script.</p>
            </>
          ) : (
            <>
              <h1>No se pudo abrir Libro de Clases</h1>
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
  const pendCount = inicio!.pendientes.length;
  const NAV = [
    { k: "inicio", l: "Inicio y pendientes", i: Home, badge: pendCount > 0 ? pendCount : undefined },
    { k: "cursos", l: "Cursos", i: GraduationCap },
    { k: "estudiantes", l: "Estudiantes", i: Users },
  ];

  return (
    <TrayCtx.Provider value={ctx}>
      <div className={`mch-app-shell ${sideCollapsed ? "is-collapsed" : ""} ${mobileNavOpen ? "is-mobile-open" : ""}`}>
        <aside className="mch-side" aria-label="Menú de Libro de Clases">
          <div className="mch-side__top">
            <div className="mch-side__brand">
              <span className="mch-side__mark">
                <GraduationCap size={18} />
              </span>
              <span className="mch-side__txt">
                <span className="mch-side__name">Libro de Clases</span>
                <span className="mch-side__sub">Cursos · Estudiantes · Registros</span>
              </span>
            </div>
            <button
              type="button"
              className="mch-side__collapse"
              onClick={toggleSideCollapsed}
              title={sideCollapsed ? "Expandir menú lateral" : "Contraer menú a íconos"}
              aria-label={sideCollapsed ? "Expandir menú lateral" : "Contraer menú a íconos"}
            >
              {sideCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
            </button>
            <button
              type="button"
              className="mch-side__toggle"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Abrir o cerrar menú"
            >
              <Menu size={18} />
            </button>
          </div>

          <div className="mch-side__body">
            <button
              type="button"
              className="mch-side__cta"
              title="Nuevo registro"
              onClick={() => { setForm({}); setMobileNavOpen(false); }}
            >
              <ClipboardPlus size={16} />
              <span>Nuevo registro</span>
            </button>

            <nav className="mch-nav" aria-label="Secciones de Libro de Clases">
              <div className="mch-nav__group">Principal</div>
              {NAV.map(({ k, l, i: I, badge }) => (
                <button
                  key={k}
                  type="button"
                  className={`mch-nav__item ${badge ? "has-badge" : ""}`}
                  aria-current={activa === k ? "page" : undefined}
                  title={l}
                  onClick={() => ir(k)}
                >
                  <I size={16} />
                  <span className="mch-nav__label">{l}</span>
                  {badge !== undefined && (
                    <span className="mch-nav__badge mch-nav__badge--warn">{badge}</span>
                  )}
                </button>
              ))}

              <div className="mch-nav__group">Más herramientas</div>
              <button
                type="button"
                className="mch-nav__item"
                title="Informes, PIE, traspaso, enfermería, asistencia y administración"
                onClick={onVersionAnterior}
              >
                <History size={16} />
                <span className="mch-nav__label">Versión anterior (v1)</span>
              </button>
            </nav>

            <div className="mch-side__user">
              <p className="mch-side__status" title={inicio!.yo.perfilNombre}>
                <span className="mch-side__dot" />
                <span className="mch-side__detail">
                  Libro de Clases · v2{esDemo() ? " (demo)" : ""}
                </span>
              </p>
              <p className="mch-side__hint mch-side__detail">
                {inicio!.yo.nombre} · {inicio!.yo.perfilNombre}
              </p>
            </div>
          </div>
        </aside>

        <div className="mch-app-main">
          <div className="tv2">
            <main className="tv2-main">
              {activa === "inicio" && <InicioVista />}
              {activa === "cursos" && (seccion === "curso" && param ? <CursoVistaDetalle key={param} curso={param} /> : <CursosVista />)}
              {activa === "estudiantes" && (seccion === "estudiante" && param ? <FichaVista key={param} id={param} onVersionAnterior={onVersionAnterior} /> : <EstudiantesVista />)}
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
        </div>
      </div>
    </TrayCtx.Provider>
  );
}
