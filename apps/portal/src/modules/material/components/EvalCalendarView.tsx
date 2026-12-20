import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, Copy, Info, Plus, Trash2 } from "lucide-react";
import { sortCursos, type BancoDataset } from "../types";

interface EvalEntry {
  id: string;
  fecha: string;
  curso: string;
  asignatura: string;
  tipo: string;
  titulo: string;
  notas: string;
}

interface EvalCalendarViewProps {
  dataset: BancoDataset;
  onCopyText: (text: string, label: string) => void;
}

const STORAGE_KEY = "mch_eval_calendar_v1";
const TIPOS = [
  "Prueba escrita",
  "Trabajo / Proyecto",
  "Disertación",
  "Control / Guía evaluada",
  "Evaluación formativa",
];

function hoyIso(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function fmtFecha(iso: string): string {
  const p = iso.split("-");
  if (p.length !== 3) return iso;
  return `${p[2]}/${p[1]}/${p[0]}`;
}

export default function EvalCalendarView({ dataset, onCopyText }: EvalCalendarViewProps) {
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

  const asignaturasPorCurso = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const m of dataset.materials) {
      if (!m.curso || !m.asignatura) continue;
      if (!map.has(m.curso)) map.set(m.curso, []);
      const arr = map.get(m.curso)!;
      if (!arr.includes(m.asignatura)) arr.push(m.asignatura);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.localeCompare(b, "es"));
    return map;
  }, [dataset.materials]);

  const [entries, setEntries] = useState<EvalEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved) as EvalEntry[];
    } catch {
      // ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // ignore storage errors
    }
  }, [entries]);

  const [filtroCurso, setFiltroCurso] = useState("");
  const [filtroMes, setFiltroMes] = useState("");
  const [fecha, setFecha] = useState(hoyIso);
  const [curso, setCurso] = useState(() => cursos[0] || "1° Medio");
  const [asignatura, setAsignatura] = useState("Matemática");
  const [tipo, setTipo] = useState(TIPOS[0]);
  const [titulo, setTitulo] = useState("");
  const [notas, setNotas] = useState("");

  const asigsDisponibles = useMemo(
    () => asignaturasPorCurso.get(curso) || ["Lenguaje", "Matemática", "Historia", "Ciencias", "Inglés"],
    [asignaturasPorCurso, curso],
  );

  useEffect(() => {
    if (asigsDisponibles.length > 0 && !asigsDisponibles.includes(asignatura)) {
      setAsignatura(asigsDisponibles[0]);
    }
  }, [asigsDisponibles, asignatura]);

  const filtered = useMemo(
    () =>
      entries
        .filter((e) => !filtroCurso || e.curso === filtroCurso)
        .filter((e) => !filtroMes || e.fecha.startsWith(filtroMes))
        .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.curso.localeCompare(b.curso, "es")),
    [entries, filtroCurso, filtroMes],
  );

  const mesesDisponibles = useMemo(
    () => Array.from(new Set(entries.map((e) => e.fecha.slice(0, 7)))).sort(),
    [entries],
  );

  const handleAdd = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!fecha || !titulo.trim()) return;
    const item: EvalEntry = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      fecha,
      curso,
      asignatura,
      tipo,
      titulo: titulo.trim(),
      notas: notas.trim(),
    };
    setEntries((prev) => [...prev, item]);
    setTitulo("");
    setNotas("");
  };

  const handleCopyCalendar = () => {
    const lines = [
      "CALENDARIO DE EVALUACIONES — COLEGIO MARINA DE CHILE",
      filtroCurso ? `Curso: ${filtroCurso}` : "Todos los cursos",
      "",
      ...filtered.map(
        (e) =>
          `- ${fmtFecha(e.fecha)} | ${e.curso} | ${e.asignatura} | ${e.tipo}: ${e.titulo}${e.notas ? ` (${e.notas})` : ""}`,
      ),
    ];
    onCopyText(lines.join("\n"), "Calendario copiado al portapapeles");
  };

  return (
    <section aria-label="Calendario de Evaluaciones">
      <div className="section-head" style={{ marginBottom: 14 }}>
        <div>
          <h1>Calendario Evaluaciones</h1>
          <p>Agenda fechas de pruebas, trabajos y controles por curso y asignatura.</p>
        </div>
        {filtered.length > 0 && (
          <button type="button" className="btn btn-sm" onClick={handleCopyCalendar}>
            <Copy size={14} /> Copiar calendario
          </button>
        )}
      </div>

      <div
        className="panel"
        style={{
          display: "flex",
          gap: 10,
          alignItems: "flex-start",
          padding: "11px 14px",
          marginBottom: 14,
          background: "var(--mch-info-bg, #eff6ff)",
          borderColor: "var(--mch-info-bd, #bfdbfe)",
          color: "#1e3a8a",
          fontSize: 13,
        }}
      >
        <Info size={16} style={{ flex: "none", marginTop: 2 }} />
        <span>
          Almacenado en este navegador. Cuando UTP entregue la planilla oficial del calendario de
          evaluaciones, se conectará aquí automáticamente.
        </span>
      </div>

      <form className="panel panel-pad" onSubmit={handleAdd} style={{ marginBottom: 16 }}>
        <div className="step-label" style={{ marginBottom: 10 }}>
          Agendar nueva evaluación
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 10,
          }}
        >
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Fecha
            <input
              type="date"
              className="input"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              required
            />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Curso
            <select
              className="select"
              value={curso}
              onChange={(e) => setCurso(e.target.value)}
            >
              {cursos.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Asignatura
            <select
              className="select"
              value={asignatura}
              onChange={(e) => setAsignatura(e.target.value)}
            >
              {asigsDisponibles.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Tipo
            <select className="select" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {TIPOS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(220px, 1.4fr) minmax(180px, 1fr) auto",
            gap: 10,
            marginTop: 10,
            alignItems: "end",
          }}
        >
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Título / OA evaluado
            <input
              type="text"
              className="input"
              placeholder="Ej.: Prueba Unidad 1 — Potencias (OA 02)"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              required
            />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 12.5, fontWeight: 600 }}>
            Observaciones (opcional)
            <input
              type="text"
              className="input"
              placeholder="Ej.: Traer calculadora / rúbrica impresa"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
            />
          </label>
          <button type="submit" className="btn btn-primary" style={{ height: 38 }}>
            <Plus size={15} /> Agendar
          </button>
        </div>
      </form>

      <div className="panel panel-pad">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--navy-900)" }}>
            <CalendarDays size={16} />
            Evaluaciones agendadas ({filtered.length})
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select
              className="select"
              style={{ width: 170 }}
              aria-label="Filtrar por curso"
              value={filtroCurso}
              onChange={(e) => setFiltroCurso(e.target.value)}
            >
              <option value="">Todos los cursos</option>
              {cursos.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              className="select"
              style={{ width: 150 }}
              aria-label="Filtrar por mes"
              value={filtroMes}
              onChange={(e) => setFiltroMes(e.target.value)}
            >
              <option value="">Todos los meses</option>
              {mesesDisponibles.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "30px 16px", color: "var(--ink-500)", fontSize: 13 }}>
            Aún no hay evaluaciones registradas para este filtro. Usa el formulario superior para agregar la primera.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="data-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", padding: "8px 10px" }}>Fecha</th>
                  <th style={{ textAlign: "left", padding: "8px 10px" }}>Curso</th>
                  <th style={{ textAlign: "left", padding: "8px 10px" }}>Asignatura</th>
                  <th style={{ textAlign: "left", padding: "8px 10px" }}>Tipo</th>
                  <th style={{ textAlign: "left", padding: "8px 10px" }}>Evaluación / OA</th>
                  <th style={{ width: 48 }} />
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td className="tabular" style={{ padding: "8px 10px", fontWeight: 600, whiteSpace: "nowrap" }}>
                      {fmtFecha(e.fecha)}
                    </td>
                    <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>{e.curso}</td>
                    <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>{e.asignatura}</td>
                    <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                      <span className="badge">{e.tipo}</span>
                    </td>
                    <td style={{ padding: "8px 10px" }}>
                      <strong>{e.titulo}</strong>
                      {e.notas && (
                        <div style={{ fontSize: 12, color: "var(--ink-500)", marginTop: 2 }}>{e.notas}</div>
                      )}
                    </td>
                    <td style={{ padding: "8px 6px", textAlign: "right" }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Eliminar evaluación"
                        aria-label="Eliminar evaluación"
                        onClick={() => setEntries((prev) => prev.filter((x) => x.id !== e.id))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
