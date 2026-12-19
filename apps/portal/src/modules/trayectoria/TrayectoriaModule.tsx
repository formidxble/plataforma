import React from "react";
import { useAuth } from "@mch/core-ui";

export default function TrayectoriaModule() {
  const { user } = useAuth();

  return (
    <section className="mch-embed-shell" aria-label="Módulo Trayectoria Escolar">
      <iframe
        key={user?.email || "anon"}
        title="Trayectoria Escolar — Colegio Marina de Chile"
        src="./trayectoria/index.html"
        className="mch-embed-frame"
      />
    </section>
  );
}
