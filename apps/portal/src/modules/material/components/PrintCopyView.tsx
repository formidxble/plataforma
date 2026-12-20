import React, { useEffect, useMemo, useState } from "react";
import { Copy, Mail, Printer, Trash2 } from "lucide-react";
import { sortCursos, type BancoDataset, type LessonPlanState, type MaterialItem } from "../types";

interface CopyRequest {
  id: string;
  createdAt: string;
  recurso: string;
  enlace: string;
  curso: string;
  copias: number;
  entrega: string;
  caras: "Doble cara" | "Una cara";
  color: "Blanco y negro" | "Color";
  terminacion: "Corcheteado" | "Suelto";
  observaciones: string;
}

interface PrintCopyViewProps {
  dataset: BancoDataset;
  plan: LessonPlanState;
  onCopyText: (text: string, label: string) => void;
  onOpenPlanner: () => void;
}

const STORAGE_KEY = "mch_copy_requests_v1";

function hoyIso(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function buildRequestText(r: Omit<CopyRequest, "id" | "createdAt">): string {
  return [
    "SOLICITUD DE FOTOCOPIADO — COLEGIO MARINA DE CHILE",
    `Material: ${r.recurso}`,
    r.enlace ? `Enlace Drive: ${r.enlace}` : "",
    `Curso: ${r.curso}`,
    `Cantidad de copias: ${r.copias}`,
    `Fecha requerida de entrega: ${r.entrega}`,
    `Configuración: ${r.caras} · ${r.color} · ${r.terminacion}`,
    r.observaciones ? `Observaciones: ${r.observaciones}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export default function PrintCopyView({
  dataset,
  plan,
  onCopyText,
  onOpenPlanner,
}: PrintCopyViewProps) {
  const cursos = useMemo(
    () =>
      sortCursos(
        Array.from(
          new Set(
            dataset.materials
              .map((m) => m.curso)
              .filter((c) => c && c !== "Profesores" && c !== "Transversal"),
          ),
        ),
      ),
    [dataset.materials],
  );

  const planMaterials = useMemo(() => {
    const byId = new Map<string, MaterialItem>();
    for (const m of dataset.materials) byId.set(m.id, m);
    return plan.items
      .map((it) => byId.get(it.materialId))
      .filter((x): x is MaterialItem => Boolean(x));
  }, [dataset.materials, plan.items]);

  const [history, setHistory] = useState<CopyRequest[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved) as CopyRequest[];
    } catch {
      // ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch {
      // ignore storage errors
    }
  }, [history]);

  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [recurso, setRecurso] = useState("");
  const [enlace, setEnlace] = useState("");
  const [curso, setCurso] = useState(() => cursos[0] || "1° Medio");
  const [copias, setCopias] = useState(35);
  const [entrega, setEntrega] = useState(hoyIso);
  const [caras, setCaras] = useState<"Doble cara" | "Una cara">("Doble cara");
  const [color, setColor] = useState<"Blanco y negro" | "Color">("Blanco y negro");
  const [terminacion, setTerminacion] = useState<"Corcheteado" | "Suelto">("Corcheteado");
  const [observaciones, setObservaciones] = useState("");

  const handlePickFromPlan = (id: string) => {
    setSelectedPlanId(id);
    if (!id) return;
    const mat = planMaterials.find((m) => m.id === id);
    if (!mat) return;
    setRecurso(`${mat.name} (${mat.tipo})`);
    setEnlace(mat.driveId ? `https://drive.google.com/file/d/${mat.driveId}/view` : "");
    if (cursos.includes(mat.curso)) setCurso(mat.curso);
  };

  const currentPayload = {
    recurso: recurso.trim(),
    enlace: enlace.trim(),
    curso,
    copias: Math.max(1, Number(copias) || 1),
    entrega,
    caras,
    color,
    terminacion,
    observaciones: observaciones.trim(),
  };

  const saveToHistory = () => {
    if (!currentPayload.recurso) return null;
    const next: CopyRequest = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toLocaleString("es-CL"),
      ...currentPayload,
    };
    setHistory((prev) => [next, ...prev]);
    return next;
  };

  const handleCopy = () => {
    if (!currentPayload.recurso) return;
    saveToHistory();
    onCopyText(buildRequestText(currentPayload), "Solicitud copiada y guardada en historial");
  };

  const handleMail = () => {
    if (!currentPayload.recurso) return;
    saveToHistory();
    const subject = encodeURIComponent(`Solicitud de fotocopias · ${currentPayload.curso} · ${currentPayload.copias} copias`);
    const body = encodeURIComponent(buildRequestText(currentPayload));
    window.open(`mailto:?subject=${subject}&body=${body}`, "_self");
  };

  return (
    <section aria-label="Enviar material a copiar">
      <div className="section-head" style={{ marginBottom: 14 }}>
        <div>
          <h1>Enviar material a copiar</h1>
          <p>Prepara solicitudes de fotocopiado desde Mi planificación o con un enlace externo.</p>
        </div>
        {planMaterials.length === 0 && (
          <button type="button" className="btn btn-sm" onClick={onOpenPlanner}>
            Ir al Banco Docente
          </button>
        )}
      </div>

      <div className="panel panel-pad" style={{ marginBottom: 16 }}>
        <div className="step-label" style={{ marginBottom: 10 }}>
          Datos de la solicitud
        </div>

        {planMaterials.length > 0 && (
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600, marginBottom: 10 }}>
            Cargar desde Mi planificación (opcional)
            <select
              className="select"
              value={selectedPlanId}
              onChange={(e) => handlePickFromPlan(e.target.value)}
            >
              <option value="">— Escribir o pegar documento manualmente —</option>
              {planMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.curso} · {m.tipo} · {m.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 10,
          }}
        >
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Material / nombre del archivo
            <input
              type="text"
              className="input"
              placeholder="Ej.: Guía Unidad 1 Potencias.pdf"
              value={recurso}
              onChange={(e) => setRecurso(e.target.value)}
            />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Enlace Drive o archivo (opcional)
            <input
              type="url"
              className="input"
              placeholder="https://drive.google.com/..."
              value={enlace}
              onChange={(e) => setEnlace(e.target.value)}
            />
          </label>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
            gap: 10,
            marginTop: 10,
          }}
        >
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Curso
            <select className="select" value={curso} onChange={(e) => setCurso(e.target.value)}>
              {cursos.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Cantidad de copias
            <input
              type="number"
              min={1}
              max={500}
              className="input tabular"
              value={copias}
              onChange={(e) => setCopias(Number(e.target.value))}
            />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Fecha de entrega
            <input
              type="date"
              className="input"
              value={entrega}
              onChange={(e) => setEntrega(e.target.value)}
            />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Caras
            <select
              className="select"
              value={caras}
              onChange={(e) => setCaras(e.target.value as "Doble cara" | "Una cara")}
            >
              <option value="Doble cara">Doble cara</option>
              <option value="Una cara">Una cara</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Impresión
            <select
              className="select"
              value={color}
              onChange={(e) => setColor(e.target.value as "Blanco y negro" | "Color")}
            >
              <option value="Blanco y negro">Blanco y negro</option>
              <option value="Color">Color</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Terminación
            <select
              className="select"
              value={terminacion}
              onChange={(e) => setTerminacion(e.target.value as "Corcheteado" | "Suelto")}
            >
              <option value="Corcheteado">Corcheteado</option>
              <option value="Suelto">Suelto</option>
            </select>
          </label>
        </div>

        <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600, marginTop: 10 }}>
          Observaciones (opcional)
          <textarea
            rows={2}
            className="textarea"
            placeholder="Ej.: Imprimir solo páginas 1 a 4, dejar en casillero UTP..."
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
          />
        </label>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!currentPayload.recurso}
            onClick={handleCopy}
          >
            <Copy size={14} /> Copiar solicitud y guardar
          </button>
          <button
            type="button"
            className="btn"
            disabled={!currentPayload.recurso}
            onClick={handleMail}
          >
            <Mail size={14} /> Abrir borrador de correo
          </button>
        </div>
      </div>

      <div className="panel panel-pad">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            marginBottom: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--navy-900)" }}>
            <Printer size={16} />
            Historial local de solicitudes ({history.length})
          </div>
        </div>
        {history.length === 0 ? (
          <div style={{ textAlign: "center", padding: "26px 16px", color: "var(--ink-500)", fontSize: 13 }}>
            Las solicitudes que copies o envíes quedarán guardadas aquí en este navegador.
          </div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {history.map((h) => (
              <div
                key={h.id}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--border)",
                  background: "var(--surface-warm)",
                }}
              >
                <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{h.recurso}</div>
                  <div style={{ fontSize: 12, color: "var(--ink-500)" }}>
                    {h.curso} · {h.copias} copias · {h.caras} · {h.color} · {h.terminacion} · Entrega:{" "}
                    {h.entrega}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onCopyText(buildRequestText(h), "Solicitud copiada nuevamente")}
                  >
                    <Copy size={12} /> Copiar
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label="Eliminar del historial"
                    onClick={() => setHistory((prev) => prev.filter((x) => x.id !== h.id))}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
