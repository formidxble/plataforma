import React from "react";
import { CalendarDays, ExternalLink } from "lucide-react";
import { getPlatformConfig } from "@mch/core-ui";

export default function GestionModule() {
  const cfg = getPlatformConfig();
  const legacyUrl = cfg.legacyUrls.gestion || "https://formidxble.github.io/mch-gestion/";

  return (
    <main className="mch-module-placeholder">
      <h1>
        <CalendarDays size={22} style={{ verticalAlign: "-3px", marginRight: 8 }} />
        Gestión Institucional (Fase 2)
      </h1>
      <p>
        Este módulo integrará calendario escolar, vista Semana y Hoy, ausencias y coberturas,
        parte diario, horarios y matriz semanal compartiendo la misma base de funcionarios y cursos
        (<code>Base_Maestra.gsheet</code>) que Banco de Material y Trayectoria Escolar.
      </p>
      <p>
        Mientras completamos la migración de <code>mch-gestion</code> a este portal unificado, la
        versión productiva actual sigue operando con normalidad en su enlace habitual:
      </p>
      <div className="mch-module-placeholder__actions">
        <a
          className="mch-module-btn"
          href={legacyUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink size={16} />
          Abrir Gestión actual (producción)
        </a>
      </div>
    </main>
  );
}
