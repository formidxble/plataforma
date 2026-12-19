import React, { useState } from "react";
import {
  Check,
  ExternalLink,
  RefreshCw,
  Settings2,
} from "lucide-react";
import {
  getPlatformConfig,
  saveStoredApi,
  useAuth,
} from "@mch/core-ui";

export default function GestionModule() {
  const { user } = useAuth();
  const cfg = getPlatformConfig();
  const [apiUrl, setApiUrl] = useState(cfg.apiUrls.gestion || "");
  const [configOpen, setConfigOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [frameKey, setFrameKey] = useState(0);

  const handleSaveApi = (e: React.FormEvent) => {
    e.preventDefault();
    saveStoredApi("gestion", apiUrl);
    setSaved(true);
    setFrameKey((k) => k + 1);
    window.setTimeout(() => setSaved(false), 2200);
  };

  return (
    <section className="mch-embed-shell" aria-label="Módulo Gestión Institucional">
      <div className="mch-embed-toolbar">
        <div className="mch-embed-toolbar__status">
          <span
            className={`mch-embed-dot ${apiUrl ? "is-cloud" : "is-local"}`}
            aria-hidden="true"
          />
          <span>
            {apiUrl
              ? "Conectado a Google Sheets (api-gestion)"
              : "Modo local (sin URL de api-gestion configurada)"}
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
            title="Recargar Gestión"
          >
            <RefreshCw size={14} />
          </button>
          <a
            className="mch-embed-btn"
            href="./gestion/index.html"
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir Gestión en pestaña completa"
          >
            <ExternalLink size={14} />
            <span>Pantalla completa</span>
          </a>
        </div>
      </div>

      {configOpen && (
        <form className="mch-embed-config" onSubmit={handleSaveApi}>
          <label className="mch-embed-config__label" htmlFor="gestion-api-url">
            URL del despliegue Apps Script (<code>api-gestion</code>, termina en <code>/exec</code>):
          </label>
          <div className="mch-embed-config__row">
            <input
              id="gestion-api-url"
              type="url"
              className="mch-embed-config__input"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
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
            Déjalo vacío para trabajar en modo local (con carga de Excel). Al pegar la URL de{" "}
            <code>api-gestion</code>, la sesión de Google del portal se reutiliza automáticamente.
          </p>
        </form>
      )}

      <iframe
        key={`${frameKey}-${user?.email || "anon"}`}
        title="Gestión Institucional — Colegio Marina de Chile"
        src="./gestion/index.html"
        className="mch-embed-frame"
      />
    </section>
  );
}
