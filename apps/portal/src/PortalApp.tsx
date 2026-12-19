import React, { useEffect, useState } from "react";
import { AuthProvider, PortalBar, type AppKey } from "@mch/core-ui";
import MaterialApp from "./modules/material/App";
import GestionModule from "./modules/gestion/GestionModule";
import TrayectoriaModule from "./modules/trayectoria/TrayectoriaModule";

function parseHashApp(): AppKey {
  const hash = window.location.hash.replace(/^#\/?/, "").split("/")[0].toLowerCase();
  if (hash === "gestion") return "gestion";
  if (hash === "trayectoria") return "trayectoria";
  return "material";
}

export default function PortalApp() {
  const [activeApp, setActiveApp] = useState<AppKey>(() => parseHashApp());

  useEffect(() => {
    const onHash = () => setActiveApp(parseHashApp());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const selectApp = (next: AppKey) => {
    setActiveApp(next);
    const targetHash = `#/${next}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  return (
    <AuthProvider>
      <PortalBar activeApp={activeApp} onSelectApp={selectApp} />
      {activeApp === "material" && <MaterialApp />}
      {activeApp === "gestion" && <GestionModule />}
      {activeApp === "trayectoria" && <TrayectoriaModule />}
    </AuthProvider>
  );
}
