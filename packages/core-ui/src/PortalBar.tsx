import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  GraduationCap,
  LogOut,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { useAuth } from "./auth";
import { callAppApi } from "./api";
import type { AppKey } from "./types";

interface PortalBarProps {
  activeApp: AppKey;
  onSelectApp: (app: AppKey) => void;
  schoolName?: string;
}

const APPS: Array<{
  key: AppKey;
  label: string;
  badge?: string;
  icon: React.ComponentType<{ size?: number }>;
}> = [
  { key: "gestion", label: "Actividades", icon: CalendarDays },
  { key: "material", label: "Clases y Material", icon: BookOpen },
  { key: "trayectoria", label: "Libro de Clases", icon: GraduationCap },
];

export function PortalBar({
  activeApp,
  onSelectApp,
  schoolName = "Colegio Marina de Chile",
}: PortalBarProps) {
  const { user, ready, error, signInWithGoogle, signOut } = useAuth();
  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const puedePlanificar = usePermisoPlanificacion(user?.email, user?.idToken);

  useEffect(() => {
    if (!user && ready && googleBtnRef.current) {
      signInWithGoogle(googleBtnRef.current);
    }
  }, [user, ready, signInWithGoogle]);

  return (
    <div className="mch-portal-bar" role="navigation" aria-label="Selector de aplicaciones">
      <div className="mch-portal-bar__inner">
        <div className="mch-portal-brand">
          <img
            src="./escudo.png"
            alt={`Escudo ${schoolName}`}
            className="mch-portal-brand__logo"
          />
          <span className="mch-portal-brand__school">{schoolName}</span>
        </div>

        <div className="mch-portal-tabs">
          {APPS.map(({ key, label, badge, icon: Icon }) => {
            const isActive = activeApp === key;
            return (
              <button
                key={key}
                type="button"
                className={`mch-portal-tab ${isActive ? "is-active" : ""}`}
                onClick={() => onSelectApp(key)}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon size={15} />
                <span>{label}</span>
                {badge && <span className="mch-portal-badge">{badge}</span>}
              </button>
            );
          })}
          {puedePlanificar && (
            <a className="mch-portal-tab" href="./planificacion/" title="Mantenimiento: dotación, sedes, horarios y entrega de carga">
              <Wrench size={15} />
              <span>Mantenimiento</span>
            </a>
          )}
        </div>

        <div className="mch-portal-user">
          {user ? (
            <>
              <span className="mch-portal-user__pill" title={user.email}>
                <ShieldCheck size={14} />
                <span>{user.name}</span>
              </span>
              <button
                type="button"
                className="mch-portal-logout"
                onClick={signOut}
                title="Cerrar sesión"
              >
                <LogOut size={14} />
                <span>Salir</span>
              </button>
            </>
          ) : (
            <div className="mch-portal-google-slot">
              <div ref={googleBtnRef} />
              {!ready && (
                <span className="mch-portal-hint">Cuenta @andaliensur.cl</span>
              )}
            </div>
          )}
        </div>
      </div>
      {error && (
        <div className="mch-portal-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

/** Pregunta una vez por sesión al servidor de Gestión si la cuenta puede entrar a Planificación (PLANIFICACION_CORREOS). */
function usePermisoPlanificacion(email?: string, idToken?: string): boolean {
  const clave = email ? `mch_plan_ok:${email}` : "";
  const [ok, setOk] = useState<boolean>(() => {
    try { return !!clave && sessionStorage.getItem(clave) === "1"; } catch { return false; }
  });
  useEffect(() => {
    if (!clave || !idToken) { setOk(false); return; }
    let guardado: string | null = null;
    try { guardado = sessionStorage.getItem(clave); } catch { /* sin sessionStorage */ }
    if (guardado !== null) { setOk(guardado === "1"); return; }
    let vivo = true;
    const t = window.setTimeout(() => {
      callAppApi<{ anios: number[] }>("gestion", "planAnios", { token: idToken, anio: new Date().getFullYear() + 1 }, { timeoutMs: 45_000 })
        .then((r) => {
          const si = Array.isArray(r.data?.anios);
          try { sessionStorage.setItem(clave, si ? "1" : "0"); } catch { /* sin sessionStorage */ }
          if (vivo) setOk(si);
        })
        .catch((e: { code?: string | number }) => {
          if (e?.code === "PLAN" || String(e?.code) === "403") { try { sessionStorage.setItem(clave, "0"); } catch { /* sin sessionStorage */ } }
          if (vivo) setOk(false);
        });
    }, 2500);
    return () => { vivo = false; window.clearTimeout(t); };
  }, [clave, idToken]);
  return ok;
}
