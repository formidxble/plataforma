import React, { useState } from "react";
import { useAuth } from "@mch/core-ui";
import TrayectoriaV2 from "./v2/TrayectoriaV2";

const CLAVE_VISTA = "mch_tray_vista";

/** Trayectoria v2 es la vista principal; la versión anterior queda a un clic para lo que aún no está migrado. */
export default function TrayectoriaModule() {
  const { user } = useAuth();
  const [vista, setVista] = useState<"v2" | "v1">(() => {
    try { return localStorage.getItem(CLAVE_VISTA) === "v1" ? "v1" : "v2"; } catch { return "v2"; }
  });
  const cambiar = (v: "v2" | "v1") => {
    setVista(v);
    try { localStorage.setItem(CLAVE_VISTA, v); } catch { /* sin almacenamiento */ }
  };

  if (vista === "v2") return <TrayectoriaV2 onVersionAnterior={() => cambiar("v1")} />;

  return (
    <section className="mch-embed-shell" aria-label="Módulo Trayectoria Escolar">
      <div className="mch-embed-toolbar">
        <span className="mch-embed-toolbar__status">Trayectoria Escolar · versión anterior</span>
        <div className="mch-embed-toolbar__actions">
          <button type="button" className="mch-embed-btn" onClick={() => cambiar("v2")}>Volver a Trayectoria v2</button>
        </div>
      </div>
      <iframe
        key={user?.email || "anon"}
        title="Trayectoria Escolar — Colegio Marina de Chile"
        src="./trayectoria/index.html"
        className="mch-embed-frame"
      />
    </section>
  );
}
