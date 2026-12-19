import React from "react";
import { ExternalLink, GraduationCap } from "lucide-react";
import { getPlatformConfig } from "@mch/core-ui";

export default function TrayectoriaModule() {
  const cfg = getPlatformConfig();
  const legacyUrl = cfg.legacyUrls.trayectoria || "https://colegiomarinadechile.github.io/";

  return (
    <main className="mch-module-placeholder">
      <h1>
        <GraduationCap size={22} style={{ verticalAlign: "-3px", marginRight: 8 }} />
        Trayectoria Escolar (Fase 3)
      </h1>
      <p>
        Este módulo integrará fichas de estudiantes, convivencia escolar, PIE, enfermería,
        asistencia, actas, traspaso y planes de apoyo con <em>sharding</em> por año escolar en
        Google Drive y aislamiento de datos sensibles (Ley N° 21.719).
      </p>
      <p>
        Mientras migramos progresivamente los módulos desde <code>FICHASESTUDIANTES</code> sin
        interrumpir la operación del colegio, la versión actual sigue disponible aquí:
      </p>
      <div className="mch-module-placeholder__actions">
        <a
          className="mch-module-btn"
          href={legacyUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink size={16} />
          Abrir Trayectoria Escolar actual (producción)
        </a>
      </div>
    </main>
  );
}
