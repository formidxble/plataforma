import React from "react";
import { BarChart3, BookOpen, Calculator, HeartHandshake, Info } from "lucide-react";

export default function DiaPlaceholderView() {
  return (
    <section aria-label="Resultados DIA">
      <div className="section-head" style={{ marginBottom: 14 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1 style={{ margin: 0 }}>Resultados DIA</h1>
            <span className="badge badge-warn">Por desarrollar</span>
          </div>
          <p>
            Diagnóstico Integral de Aprendizajes — Agencia de Calidad de la Educación.
          </p>
        </div>
      </div>

      <div
        className="panel"
        style={{
          display: "flex",
          gap: 10,
          alignItems: "flex-start",
          padding: "12px 14px",
          marginBottom: 16,
          background: "var(--mch-info-bg, #eff6ff)",
          borderColor: "var(--mch-info-bd, #bfdbfe)",
          color: "#1e3a8a",
          fontSize: 13,
        }}
      >
        <Info size={16} style={{ flex: "none", marginTop: 2 }} />
        <span>
          Esta sección está reservada para consolidar los resultados DIA (Diagnóstico, Monitoreo
          Intermedio y Cierre). Según la Agencia de Calidad, estos datos orientan la planificación
          pedagógica y no deben usarse para calificar estudiantes ni comparar cursos.
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 12,
        }}
      >
        <div className="panel panel-pad">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--navy-900)", marginBottom: 6 }}>
            <BookOpen size={17} /> Lectura
          </div>
          <p style={{ margin: 0, fontSize: 13, color: "var(--ink-500)" }}>
            Ejes de localizar, interpretar y relacionar, y reflexionar por nivel y etapa de evaluación.
          </p>
        </div>
        <div className="panel panel-pad">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--navy-900)", marginBottom: 6 }}>
            <Calculator size={17} /> Matemática
          </div>
          <p style={{ margin: 0, fontSize: 13, color: "var(--ink-500)" }}>
            Desempeño por ejes temáticos y OA priorizados vinculados directamente al Banco Docente.
          </p>
        </div>
        <div className="panel panel-pad">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--navy-900)", marginBottom: 6 }}>
            <HeartHandshake size={17} /> Socioemocional
          </div>
          <p style={{ margin: 0, fontSize: 13, color: "var(--ink-500)" }}>
            Resultados agregados de aprendizaje socioemocional y bienestar escolar (0 PII).
          </p>
        </div>
        <div className="panel panel-pad">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "var(--navy-900)", marginBottom: 6 }}>
            <BarChart3 size={17} /> Diagnóstico → Cierre
          </div>
          <p style={{ margin: 0, fontSize: 13, color: "var(--ink-500)" }}>
            Comparación longitudinal entre las tres aplicaciones anuales para apoyar decisiones UTP.
          </p>
        </div>
      </div>
    </section>
  );
}
