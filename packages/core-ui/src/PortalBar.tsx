import React, { useEffect, useRef } from "react";
import {
  BookOpen,
  CalendarDays,
  GraduationCap,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "./auth";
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
  { key: "gestion", label: "Gestión", icon: CalendarDays },
  { key: "material", label: "Banco de Material", icon: BookOpen },
  { key: "trayectoria", label: "Trayectoria Escolar", icon: GraduationCap },
];

export function PortalBar({
  activeApp,
  onSelectApp,
  schoolName = "Colegio Marina de Chile",
}: PortalBarProps) {
  const { user, ready, error, signInWithGoogle, signOut } = useAuth();
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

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
