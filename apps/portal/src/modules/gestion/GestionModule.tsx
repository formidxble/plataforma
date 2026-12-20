import React, { useEffect, useRef } from "react";
import { useAuth } from "@mch/core-ui";
import { crearCliente } from "../trayectoria/v2/api";
import type { Inicio } from "../trayectoria/v2/types";

export default function GestionModule() {
  const { user } = useAuth();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!user) return;
    try {
      if (user.idToken) sessionStorage.setItem("sigutp:tok", user.idToken);
    } catch {
      /* sin sessionStorage */
    }
    const cliente = crearCliente(user);
    const cacheKey = `mch_tray_v2_inicio:${user.email}`;

    const post = (payload: Record<string, unknown>) => {
      const win = iframeRef.current?.contentWindow;
      if (win) win.postMessage(payload, window.location.origin);
    };

    if (user.idToken) {
      post({ type: "mch:auth-token", token: user.idToken });
    }

    const cargarInicio = async (forceFresh = false) => {
      let cached: Inicio | null = null;
      if (!forceFresh) {
        try {
          cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null") as Inicio | null;
        } catch {
          cached = null;
        }
        if (cached) post({ type: "mch:tray-data", ok: true, inicio: cached });
      }
      try {
        const fresh = await cliente.entrar();
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify(fresh));
        } catch {
          /* sin espacio */
        }
        post({ type: "mch:tray-data", ok: true, inicio: fresh });
      } catch (err) {
        if (!cached) {
          post({
            type: "mch:tray-data",
            ok: false,
            error: (err as Error)?.message || "No se pudo cargar Libro de Clases",
          });
        }
      }
    };

    const onMessage = async (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.source !== iframeRef.current?.contentWindow) return;
      const d = e.data as { type?: string; registroId?: string; indice?: number; hash?: string } | null;
      if (!d || typeof d.type !== "string") return;

      if (d.type === "mch:auth-request") {
        if (user.idToken) post({ type: "mch:auth-token", token: user.idToken });
      } else if (d.type === "mch:tray-load") {
        await cargarInicio(false);
      } else if (d.type === "mch:tray-reload") {
        await cargarInicio(true);
      } else if (d.type === "mch:tray-acuerdo" && d.registroId != null && typeof d.indice === "number") {
        try {
          await cliente.llamar("v2.acuerdo", {
            id: d.registroId,
            indice: d.indice,
            hecho: true,
          });
          const fresh = await cliente.llamar<Inicio>("v2.inicio");
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify(fresh));
          } catch {
            /* sin espacio */
          }
          post({ type: "mch:tray-data", ok: true, inicio: fresh });
        } catch (err) {
          post({
            type: "mch:tray-data",
            ok: false,
            error: (err as Error)?.message || "No se pudo marcar el acuerdo",
          });
        }
      } else if (d.type === "mch:navigate-app" && typeof d.hash === "string") {
        if (d.hash.startsWith("#/")) {
          window.location.hash = d.hash;
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [user]);

  return (
    <section className="mch-embed-shell" aria-label="Módulo Actividades">
      <iframe
        ref={iframeRef}
        key={user?.email || "anon"}
        title="Actividades — Colegio Marina de Chile"
        src="./gestion/index.html?v=88#hoy"
        className="mch-embed-frame"
        onLoad={() => {
          if (user?.idToken && iframeRef.current?.contentWindow) {
            iframeRef.current.contentWindow.postMessage(
              { type: "mch:auth-token", token: user.idToken },
              window.location.origin,
            );
          }
        }}
      />
    </section>
  );
}
