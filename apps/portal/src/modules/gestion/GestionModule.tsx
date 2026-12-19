import React from "react";
import { useAuth } from "@mch/core-ui";

export default function GestionModule() {
  const { user } = useAuth();

  return (
    <section className="mch-embed-shell" aria-label="Módulo Gestión Institucional">
      <iframe
        key={user?.email || "anon"}
        title="Gestión Institucional — Colegio Marina de Chile"
        src="./gestion/index.html#hoy"
        className="mch-embed-frame"
      />
    </section>
  );
}
