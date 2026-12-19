import React, { useState } from "react";
import { Check, ExternalLink, RefreshCw, Settings2 } from "lucide-react";
import { getPlatformConfig, saveStoredApi, useAuth } from "@mch/core-ui";

export default function TrayectoriaModule() {
  const { user } = useAuth();
  const cfg = getPlatformConfig();
  const [apiUrl, setApiUrl] = useState(cfg.apiUrls.trayectoria || "");
  const [configOpen, setConfigOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [frameKey, setFrameKey] = useState(0);

  const handleSaveApi = (e: React.FormEvent) => {
    e.preventDefault();
    saveStoredApi("trayectoria", apiUrl);
    setSaved(true);
    setFrameKey((k) => k + 1);
    window.setTimeout(() => setSaved(false), 2200);
  };

  return (
    <section className="mch-embed-shell" aria-label="Módulo Trayectoria Escolar">
      <div className="mch-embed-toolbar">
        <div className="mch-embed-toolbar__status">
          <span className="mch-embed-dot is-cloud" aria-hidden="true" />
          <span>
            {apiUrl
              ? "Conectado a api-trayectoria (shardeado en MCH-Plataforma)"
              : "Conectado al backend de Trayectoria Escolar (producción)"}
          </span>
        </div>

        <div className="mch-embed-toolbar__actions">
          <button
            type="button"
            className="mch-embed-btn"
            onClick={() => setConfigOpen((v) => !v)}
          >
            <Settings2 size={14} />
            <span>{configOpen ? "Ocultar conexión" : "Conexión Drive"}</span>
          </button>
          <button
            type="button"
            className="mch-embed-btn"
            onClick={() => setFrameKey((k) => k + 1)}
            title="Recargar Trayectoria Escolar"
          >
            <RefreshCw size={14} />
          </button>
          <a
            className="mch-embed-btn"
            href="./trayectoria/index.html"
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir Trayectoria Escolar en pestaña completa"
          >
            <ExternalLink size={14} />
            <span>Pantalla completa</span>
          </a>
        </div>
      </div>

      {configOpen && (
        <form className="mch-embed-config" onSubmit={handleSaveApi}>
          <label className="mch-embed-config__label" htmlFor="trayectoria-api-url">
            URL del despliegue Apps Script (<code>api-trayectoria</code>, termina en <code>/exec</code>):
          </label>
          <div className="mch-embed-config__row">
            <input
              id="trayectoria-api-url"
              type="url"
              className="mch-embed-config__input"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="Vacío = backend actual de producción · O pega la URL de api-trayectoria"
            />
            <button type="submit" className="mch-module-btn">
              {saved ? (
                <>
                  <Check size={15} />
                  Guardado
                </>
              ) : (
                "Guardar y recargar"
              )}
            </button>
          </div>
          <p className="mch-embed-config__hint">
            Déjalo vacío para seguir usando el backend actual de producción sin interrupciones, o
            pega la URL del nuevo despliegue shardeado <code>api-trayectoria</code> cuando migres
            los datos.
          </p>
        </form>
      )}

      <iframe
        key={`${frameKey}-${user?.email || "anon"}`}
        title="Trayectoria Escolar — Colegio Marina de Chile"
        src="./trayectoria/index.html"
        className="mch-embed-frame"
      />
    </section>
  );
}
