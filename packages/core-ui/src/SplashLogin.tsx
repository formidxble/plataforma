import React, { useEffect, useRef } from "react";
import {
  BookOpen,
  CalendarDays,
  GraduationCap,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "./auth";

interface SplashLoginProps {
  schoolName?: string;
  logoSrc?: string;
}

export function SplashLogin({
  schoolName = "Colegio Marina de Chile",
  logoSrc = "./logo-70.png",
}: SplashLoginProps) {
  const { ready, error, signInWithGoogle } = useAuth();
  const btnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (ready && btnRef.current) {
      signInWithGoogle(btnRef.current);
    }
  }, [ready, signInWithGoogle]);

  return (
    <main className="mch-splash" aria-label="Inicio de sesión institucional">
      <div className="mch-splash__card">
        <div className="mch-splash__brand">
          <img
            src={logoSrc}
            alt={`Escudo ${schoolName}`}
            className="mch-splash__logo"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <p className="mch-splash__kicker">{schoolName}</p>
          <h1 className="mch-splash__title">Plataforma Institucional</h1>
          <p className="mch-splash__sub">
            Gestión diaria, planificación docente y trayectoria escolar en un solo lugar.
          </p>
        </div>

        <ul className="mch-splash__modules" aria-label="Módulos integrados">
          <li>
            <CalendarDays size={15} />
            <span>Gestión y Hoy</span>
          </li>
          <li>
            <BookOpen size={15} />
            <span>Banco de Material</span>
          </li>
          <li>
            <GraduationCap size={15} />
            <span>Trayectoria Escolar</span>
          </li>
        </ul>

        <div className="mch-splash__action">
          <p className="mch-splash__prompt">
            Ingresa con tu cuenta institucional para continuar
          </p>
          <div className="mch-splash__gbtn" ref={btnRef} />
          {!ready && (
            <p className="mch-splash__loading">
              Cargando acceso con Google...
            </p>
          )}
          {error && (
            <div className="mch-splash__error" role="alert">
              {error}
            </div>
          )}
        </div>

        <p className="mch-splash__foot">
          <ShieldCheck size={14} />
          <span>Acceso exclusivo para funcionarios @andaliensur.cl</span>
        </p>
      </div>
    </main>
  );
}
