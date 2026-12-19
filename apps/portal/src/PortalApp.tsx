import React, { useEffect, useState } from "react";
import {
  AuthProvider,
  PortalBar,
  SplashLogin,
  useAuth,
  type AppKey,
} from "@mch/core-ui";
import MaterialApp from "./modules/material/App";
import GestionModule from "./modules/gestion/GestionModule";
import TrayectoriaModule from "./modules/trayectoria/TrayectoriaModule";

function parseHashApp(): AppKey {
  const hash = window.location.hash.replace(/^#\/?/, "").split("/")[0].toLowerCase();
  if (hash === "material") return "material";
  if (hash === "trayectoria") return "trayectoria";
  return "gestion";
}

function PortalShell() {
  const { user } = useAuth();
  const [activeApp, setActiveApp] = useState<AppKey>(() => parseHashApp());

  useEffect(() => {
    const onHash = () => setActiveApp(parseHashApp());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (!user) {
    return <SplashLogin />;
  }

  const selectApp = (next: AppKey) => {
    setActiveApp(next);
    const targetHash = `#/${next}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  return (
    <>
      <PortalBar activeApp={activeApp} onSelectApp={selectApp} />
      {activeApp === "gestion" && <GestionModule />}
      {activeApp === "material" && <MaterialApp />}
      {activeApp === "trayectoria" && <TrayectoriaModule />}
    </>
  );
}

export default function PortalApp() {
  return (
    <AuthProvider>
      <PortalShell />
    </AuthProvider>
  );
}
