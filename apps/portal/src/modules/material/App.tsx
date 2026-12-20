import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRightLeft,
  Award,
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  FolderOpen,
  GitBranch,
  GraduationCap,
  Layers,
  Menu,
  Printer,
  Search,
  ShieldAlert,
  Table2,
  Users,
} from "lucide-react";
import {
  CICLO_ORDER,
  normText,
  sortCursos,
  unpackDataset,
  type BancoDataset,
  type LessonMoment,
  type LessonPlanState,
  type MaterialItem,
  type RelocationRequest,
  type StandardsDataset,
  type TeacherAuditDataset,
} from "./types";
import PlannerBoard from "./components/PlannerBoard";
import VisualSearch from "./components/VisualSearch";
import LessonBasket from "./components/LessonBasket";
import EvalCalendarView from "./components/EvalCalendarView";
import PrintCopyView from "./components/PrintCopyView";
import DiaPlaceholderView from "./components/DiaPlaceholderView";
import CoveragePrepView from "./components/CoveragePrepView";
import RelocationsView from "./components/RelocationsView";
import StandardsView from "./components/StandardsView";
import TrayectoriasView from "./components/trayectorias/TrayectoriasView";
import { type TrajectoriesDataset } from "./components/trayectorias/types";
import TeacherAuditView from "./components/TeacherAuditView";
import PreviewModal from "./components/PreviewModal";
import RelocateModal from "./components/RelocateModal";

type ActiveTab =
  | "basket"
  | "eval_calendar"
  | "print_request"
  | "planner"
  | "search"
  | "standards"
  | "trajectories"
  | "dia"
  | "coverage"
  | "audit"
  | "relocations";

const SIDE_COLLAPSED_KEY = "mch_side_collapsed";

const PLAN_STORAGE_KEY = "cmc_banco_docente_plan_v1";
const REL_STORAGE_KEY = "cmc_banco_docente_relocations_v1";
const APPS_SCRIPT_KEY = "cmc_banco_docente_apps_script_url_v1";

const DEFAULT_PLAN: LessonPlanState = {
  title: "",
  teacher: "",
  courseLabel: "",
  dateRange: "",
  methodNotes: "",
  items: [],
};

function inferDefaultMoment(tipo: string): LessonMoment {
  const low = tipo.toLowerCase();
  if (low.includes("diagn") || low.includes("present") || low.includes("lectura")) return "inicio";
  if (low.includes("evalua") || low.includes("rúbrica") || low.includes("rubrica")) return "evaluacion";
  return "desarrollo";
}

export default function App() {
  const [baseDataset, setBaseDataset] = useState<BancoDataset | null>(null);
  const [standards, setStandards] = useState<StandardsDataset | null>(null);
  const [trajectories, setTrajectories] = useState<TrajectoriesDataset | null>(null);
  const [trajectoriesError, setTrajectoriesError] = useState("");
  const [teacherAudit, setTeacherAudit] = useState<TeacherAuditDataset | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<ActiveTab>("basket");
  const [sideCollapsed, setSideCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDE_COLLAPSED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const toggleSideCollapsed = () => {
    setSideCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDE_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const [selectedCiclo, setSelectedCiclo] = useState("");
  const [selectedCurso, setSelectedCurso] = useState("1° Medio");
  const [selectedAsig, setSelectedAsig] = useState("Matemática");
  const [selectedUnit, setSelectedUnit] = useState("Unidad 1");
  const [stdJumpTarget, setStdJumpTarget] = useState<{ curso: string; asig: string; unidad: string } | null>(null);

  const [previewMaterial, setPreviewMaterial] = useState<MaterialItem | null>(null);
  const [relocateTarget, setRelocateTarget] = useState<MaterialItem | null>(null);
  const [toast, setToast] = useState("");

  const [plan, setPlan] = useState<LessonPlanState>(() => {
    try {
      const saved = localStorage.getItem(PLAN_STORAGE_KEY);
      if (saved) return { ...DEFAULT_PLAN, ...JSON.parse(saved) };
    } catch {
      // ignore storage errors
    }
    return DEFAULT_PLAN;
  });

  const [relocations, setRelocations] = useState<RelocationRequest[]>(() => {
    try {
      const saved = localStorage.getItem(REL_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as RelocationRequest[];
    } catch {
      // ignore
    }
    return [];
  });

  const [appsScriptUrl, setAppsScriptUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(APPS_SCRIPT_KEY) || "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(plan));
    } catch {
      // ignore
    }
  }, [plan]);

  useEffect(() => {
    try {
      localStorage.setItem(REL_STORAGE_KEY, JSON.stringify(relocations));
    } catch {
      // ignore
    }
  }, [relocations]);

  const handleSaveAppsScriptUrl = useCallback((url: string) => {
    setAppsScriptUrl(url);
    try {
      localStorage.setItem(APPS_SCRIPT_KEY, url);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetch("./data/banco-docente.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((raw) => setBaseDataset(unpackDataset(raw)))
      .catch((err) => setLoadError(String(err)));

    fetch("./data/estandares-oa.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StandardsDataset | null) => {
        if (data) setStandards(data);
      })
      .catch(() => {
        // optional enrichment
      });

    fetch("./data/trayectorias-simce.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: TrajectoriesDataset) => setTrajectories(data))
      .catch((err) => setTrajectoriesError(String(err)));

    fetch("./data/auditoria-docentes.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TeacherAuditDataset | null) => {
        if (data) setTeacherAudit(data);
      })
      .catch(() => {
        // optional enrichment
      });
  }, []);

  // Aplicar visualmente las reubicaciones pendientes en tiempo real
  const relocationByMatId = useMemo(() => {
    const map = new Map<string, RelocationRequest>();
    for (const r of relocations) map.set(r.materialId, r);
    return map;
  }, [relocations]);

  const relocatedIds = useMemo(
    () => new Set(relocations.filter((r) => r.action === "reubicar").map((r) => r.materialId)),
    [relocations],
  );

  const dataset = useMemo<BancoDataset | null>(() => {
    if (!baseDataset) return null;
    if (relocations.length === 0) return baseDataset;

    const effectiveMaterials: MaterialItem[] = [];
    for (const m of baseDataset.materials) {
      const req = relocationByMatId.get(m.id);
      if (!req) {
        effectiveMaterials.push(m);
        continue;
      }
      if (req.action === "eliminar" || req.action === "pii") {
        // Ocultar visualmente del banco hasta deshacer o aplicar
        continue;
      }
      if (req.action === "reubicar" && req.to) {
        const nextCurso = req.to.curso;
        const nextAsig = req.to.asignatura;
        const nextUnit = req.to.unidad;
        const nextOas = req.to.oas.length > 0 ? req.to.oas : m.oas;
        effectiveMaterials.push({
          ...m,
          ciclo: req.to.ciclo,
          curso: nextCurso,
          asignatura: nextAsig,
          esElectivo: nextCurso === "Electivos",
          unidad: nextUnit,
          folderId: req.to.targetFolderId || m.folderId,
          oas: nextOas,
          searchText: normText(
            `${m.name} ${nextCurso} ${nextAsig} ${nextUnit} ${m.tipo} ${nextOas.join(" ")} ${m.extracto} ${m.id}`,
          ),
        });
      }
    }

    return {
      ...baseDataset,
      meta: {
        ...baseDataset.meta,
        totals: {
          ...baseDataset.meta.totals,
          materiales: effectiveMaterials.length,
        },
      },
      materials: effectiveMaterials,
    };
  }, [baseDataset, relocations, relocationByMatId]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? "" : cur));
    }, 3000);
  }, []);

  const handleCopyText = useCallback(
    (text: string, label: string) => {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(text).then(() => showToast(label));
      } else {
        showToast(label);
      }
    },
    [showToast],
  );

  const plannedIds = useMemo(() => new Set(plan.items.map((x) => x.materialId)), [plan.items]);

  const handleTogglePlan = useCallback(
    (m: MaterialItem) => {
      setPlan((prev) => {
        const exists = prev.items.some((x) => x.materialId === m.id);
        if (exists) {
          showToast("Quitado de Mi Planificación");
          return { ...prev, items: prev.items.filter((x) => x.materialId !== m.id) };
        }
        showToast(`Agregado a Mi Planificación (${m.tipo})`);
        return {
          ...prev,
          courseLabel: prev.courseLabel || `${m.curso} · ${m.asignatura}`,
          items: [
            ...prev.items,
            { materialId: m.id, moment: inferDefaultMoment(m.tipo), note: "" },
          ],
        };
      });
    },
    [showToast],
  );

  const handleSaveRelocation = useCallback(
    (req: RelocationRequest) => {
      setRelocations((prev) => {
        const filtered = prev.filter((x) => x.materialId !== req.materialId);
        return [req, ...filtered];
      });
      if (req.action === "reubicar" && req.to) {
        showToast(`Reubicado visualmente a ${req.to.curso} · ${req.to.asignatura} (${req.to.unidad})`);
      } else if (req.action === "pii") {
        showToast("Marcado para cuarentena PII y ocultado de tu vista");
      } else {
        showToast("Marcado como 'No corresponde' (revisa la pestaña Reubicaciones)");
      }
    },
    [showToast],
  );

  const handleSelectCiclo = useCallback(
    (ciclo: string) => {
      setSelectedCiclo(ciclo);
      if (!dataset) return;
      if (!ciclo) return;
      const cursos = sortCursos(
        Array.from(new Set(dataset.materials.filter((m) => m.ciclo === ciclo).map((m) => m.curso))),
      );
      const nextCurso = cursos[0] || "";
      setSelectedCurso(nextCurso);
      const asigs = Array.from(
        new Set(
          dataset.materials
            .filter((m) => m.ciclo === ciclo && m.curso === nextCurso)
            .map((m) => m.asignatura),
        ),
      ).sort((a, b) => a.localeCompare(b, "es"));
      setSelectedAsig(asigs[0] || "");
      setSelectedUnit(nextCurso === "Transversal" ? "Transversal" : nextCurso === "Profesores" ? "Todas" : "Unidad 1");
    },
    [dataset],
  );

  const handleSelectCurso = useCallback(
    (curso: string) => {
      setSelectedCurso(curso);
      if (!dataset) return;
      const counts = new Map<string, number>();
      for (const m of dataset.materials) {
        if ((!selectedCiclo || m.ciclo === selectedCiclo) && m.curso === curso) {
          counts.set(m.asignatura, (counts.get(m.asignatura) || 0) + 1);
        }
      }
      const bestAsig = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
      setSelectedAsig(bestAsig);
      setSelectedUnit(curso === "Transversal" ? "Transversal" : "Todas");
    },
    [dataset, selectedCiclo],
  );

  const handleOpenUnitInPlanner = useCallback(
    (ciclo: string, curso: string, asig: string, unidad: string) => {
      setSelectedCiclo(ciclo);
      setSelectedCurso(curso);
      setSelectedAsig(asig);
      setSelectedUnit(unidad);
      setTab("planner");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [],
  );

  const handleOpenUnitInStandards = useCallback(
    (curso: string, asig: string, unidad: string) => {
      setStdJumpTarget({ curso, asig, unidad });
      setTab("standards");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [],
  );

  const cicloCounts = useMemo(() => {
    const map = new Map<string, number>();
    if (!dataset) return map;
    for (const m of dataset.materials) {
      map.set(m.ciclo, (map.get(m.ciclo) || 0) + 1);
    }
    return map;
  }, [dataset]);

  const goTab = (next: ActiveTab) => {
    setTab(next);
    setMobileNavOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (loadError) {
    return (
      <div className="shell">
        <div className="panel panel-pad">
          <h2>No se pudo cargar Clases y Material</h2>
          <p>{loadError}</p>
        </div>
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="shell" style={{ textAlign: "center", paddingTop: 90 }}>
        <div style={{ fontWeight: 700, fontSize: 16, color: "var(--navy-900)" }}>
          Cargando Clases y Material — Colegio Marina de Chile...
        </div>
        <p style={{ color: "var(--ink-500)", fontSize: 13 }}>
          Preparando recursos unificados y Objetivos de Aprendizaje MINEDUC
        </p>
      </div>
    );
  }

  return (
    <div className={`mch-app-shell ${sideCollapsed ? "is-collapsed" : ""} ${mobileNavOpen ? "is-mobile-open" : ""}`}>
      <aside className="mch-side" aria-label="Menú de Clases y Material">
        <div className="mch-side__top">
          <div className="mch-side__brand">
            <span className="mch-side__mark">
              <BookOpen size={18} />
            </span>
            <span className="mch-side__txt">
              <span className="mch-side__name">Clases y Material</span>
              <span className="mch-side__sub">Planificación · Banco · SIMCE</span>
            </span>
          </div>
          <button
            type="button"
            className="mch-side__collapse"
            onClick={toggleSideCollapsed}
            title={sideCollapsed ? "Expandir menú lateral" : "Contraer menú a íconos"}
            aria-label={sideCollapsed ? "Expandir menú lateral" : "Contraer menú a íconos"}
          >
            {sideCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
          <button
            type="button"
            className="mch-side__toggle"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label="Abrir o cerrar menú"
          >
            <Menu size={18} />
          </button>
        </div>

        <div className="mch-side__body">
          <nav className="mch-nav" aria-label="Secciones de Clases y Material">
            <div className="mch-nav__group">Planificación de clases</div>
            <button
              type="button"
              className={`mch-nav__item ${plan.items.length > 0 ? "has-badge" : ""}`}
              aria-current={tab === "basket" ? "page" : undefined}
              title="Mi planificación"
              onClick={() => goTab("basket")}
            >
              <ClipboardList size={16} />
              <span className="mch-nav__label">Mi planificación</span>
              {plan.items.length > 0 && (
                <span className="mch-nav__badge mch-nav__badge--ok">{plan.items.length}</span>
              )}
            </button>
            <button
              type="button"
              className="mch-nav__item"
              aria-current={tab === "eval_calendar" ? "page" : undefined}
              title="Calendario Evaluaciones"
              onClick={() => goTab("eval_calendar")}
            >
              <CalendarDays size={16} />
              <span className="mch-nav__label">Calendario Evaluaciones</span>
            </button>
            <button
              type="button"
              className="mch-nav__item"
              aria-current={tab === "print_request" ? "page" : undefined}
              title="Enviar material a copiar"
              onClick={() => goTab("print_request")}
            >
              <Printer size={16} />
              <span className="mch-nav__label">Enviar material a copiar</span>
            </button>

            <div className="mch-nav__group">Banco Docente</div>
            <button
              type="button"
              className="mch-nav__item"
              aria-current={tab === "planner" && selectedCiclo === "" ? "page" : undefined}
              title="Todos los ciclos"
              onClick={() => {
                handleSelectCiclo("");
                goTab("planner");
              }}
            >
              <Layers size={16} />
              <span className="mch-nav__label">Todos los ciclos</span>
              <span className="mch-nav__badge">
                {dataset.meta.totals.materiales.toLocaleString("es-CL")}
              </span>
            </button>
            {CICLO_ORDER.map((ciclo) => {
              const count = cicloCounts.get(ciclo) || 0;
              if (count === 0) return null;
              const isAct = tab === "planner" && selectedCiclo === ciclo;
              const Icon = ciclo === "Profesores" ? Users : ciclo === "Enseñanza Media" ? GraduationCap : BookOpen;
              return (
                <button
                  key={ciclo}
                  type="button"
                  className="mch-nav__item"
                  aria-current={isAct ? "page" : undefined}
                  title={ciclo}
                  onClick={() => {
                    handleSelectCiclo(ciclo);
                    goTab("planner");
                  }}
                >
                  <Icon size={16} />
                  <span className="mch-nav__label">{ciclo}</span>
                  <span className="mch-nav__badge">{count.toLocaleString("es-CL")}</span>
                </button>
              );
            })}
            <button
              type="button"
              className="mch-nav__item"
              aria-current={tab === "search" ? "page" : undefined}
              title="Buscador global"
              onClick={() => goTab("search")}
            >
              <Search size={16} />
              <span className="mch-nav__label">Buscador global</span>
              <span className="mch-nav__badge">
                {dataset.meta.totals.materiales.toLocaleString("es-CL")}
              </span>
            </button>

            <div className="mch-nav__group">Currículo y SIMCE</div>
            {standards && (
              <button
                type="button"
                className="mch-nav__item"
                aria-current={tab === "standards" ? "page" : undefined}
                title="Estándares SIMCE"
                onClick={() => {
                  setStdJumpTarget(null);
                  goTab("standards");
                }}
              >
                <Award size={16} />
                <span className="mch-nav__label">Estándares SIMCE</span>
              </button>
            )}
            <button
              type="button"
              className="mch-nav__item"
              aria-current={tab === "trajectories" ? "page" : undefined}
              title="Trayectorias SIMCE"
              onClick={() => goTab("trajectories")}
            >
              <GitBranch size={16} />
              <span className="mch-nav__label">Trayectorias SIMCE</span>
            </button>
            <button
              type="button"
              className="mch-nav__item has-badge"
              aria-current={tab === "dia" ? "page" : undefined}
              title="Resultados DIA (por desarrollar)"
              onClick={() => goTab("dia")}
            >
              <BarChart3 size={16} />
              <span className="mch-nav__label">Resultados DIA</span>
              <span className="mch-nav__badge mch-nav__badge--soon">Pronto</span>
            </button>
            <button
              type="button"
              className="mch-nav__item"
              aria-current={tab === "coverage" ? "page" : undefined}
              title="Cobertura OA y privacidad"
              onClick={() => goTab("coverage")}
            >
              <ShieldAlert size={16} />
              <span className="mch-nav__label">Cobertura OA y privacidad</span>
            </button>

            <div className="mch-nav__group">Gestión UTP</div>
            {teacherAudit && (
              <button
                type="button"
                className="mch-nav__item has-badge"
                aria-current={tab === "audit" ? "page" : undefined}
                title="Revisión docente"
                onClick={() => goTab("audit")}
              >
                <ShieldAlert size={16} />
                <span className="mch-nav__label">Revisión docente</span>
                <span className="mch-nav__badge mch-nav__badge--err">
                  {teacherAudit.meta.total_con_errores}
                </span>
              </button>
            )}
            <button
              type="button"
              className={`mch-nav__item ${relocations.length > 0 ? "has-badge" : ""}`}
              aria-current={tab === "relocations" ? "page" : undefined}
              title="Reubicaciones"
              onClick={() => goTab("relocations")}
            >
              <ArrowRightLeft size={16} />
              <span className="mch-nav__label">Reubicaciones</span>
              {relocations.length > 0 && (
                <span className="mch-nav__badge mch-nav__badge--warn">{relocations.length}</span>
              )}
            </button>
          </nav>

          <div className="mch-side__user">
            <p className="mch-side__status" title="Banco sanitizado · 0 PII/NEE">
              <span className="mch-side__dot" />
              <span className="mch-side__detail">
                {dataset.meta.totals.materiales.toLocaleString("es-CL")} recursos · 0 PII
              </span>
            </p>
            <div className="mch-side__detail mch-side__ext-links" style={{ display: "grid", gap: 2 }}>
              <a
                href="https://drive.google.com/drive/folders/1xw20x9I5jbkHiRSrDEIB1PMBI3KTL_tu"
                target="_blank"
                rel="noopener noreferrer"
                className="mch-side__ext-link"
              >
                <span className="mch-side__ext-left">
                  <FolderOpen size={13} />
                  <span>Google Drive (archivos/)</span>
                </span>
                <ExternalLink size={12} />
              </a>
              <a
                href={dataset.meta.sheet_bd_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mch-side__ext-link"
              >
                <span className="mch-side__ext-left">
                  <Table2 size={13} />
                  <span>Base de Datos (Sheets)</span>
                </span>
                <ExternalLink size={12} />
              </a>
              <a href="./trayectorias/" className="mch-side__ext-link">
                <span className="mch-side__ext-left">
                  <GitBranch size={13} />
                  <span>Atlas Trayectorias (aparte)</span>
                </span>
                <ExternalLink size={12} />
              </a>
            </div>
          </div>
        </div>
      </aside>

      <main className="mch-app-main">
        <div className="shell">
          {tab === "basket" && (
            <LessonBasket
              dataset={dataset}
              plan={plan}
              onUpdatePlan={setPlan}
              onPreview={setPreviewMaterial}
              onRemoveItem={(id) =>
                setPlan((p) => ({ ...p, items: p.items.filter((x) => x.materialId !== id) }))
              }
              onClearAll={() => {
                setPlan(DEFAULT_PLAN);
                showToast("Planificación vaciada");
              }}
              onCopyText={handleCopyText}
              onExploreBank={() => {
                handleSelectCiclo("");
                goTab("planner");
              }}
            />
          )}

          {tab === "eval_calendar" && (
            <EvalCalendarView dataset={dataset} onCopyText={handleCopyText} />
          )}

          {tab === "print_request" && (
            <PrintCopyView
              dataset={dataset}
              plan={plan}
              onCopyText={handleCopyText}
              onOpenPlanner={() => {
                handleSelectCiclo("");
                goTab("planner");
              }}
            />
          )}

          {tab === "planner" && (
            <PlannerBoard
              dataset={dataset}
              standards={standards}
              plannedIds={plannedIds}
              relocatedIds={relocatedIds}
              selectedCiclo={selectedCiclo}
              selectedCurso={selectedCurso}
              selectedAsig={selectedAsig}
              selectedUnit={selectedUnit}
              onSelectCiclo={handleSelectCiclo}
              onSelectCurso={handleSelectCurso}
              onSelectAsig={setSelectedAsig}
              onSelectUnit={setSelectedUnit}
              onPreview={setPreviewMaterial}
              onTogglePlan={handleTogglePlan}
              onRelocate={setRelocateTarget}
              onCopyText={handleCopyText}
              onOpenStandards={handleOpenUnitInStandards}
            />
          )}

          {tab === "standards" && standards && (
            <StandardsView
              key={stdJumpTarget ? `${stdJumpTarget.curso}|${stdJumpTarget.asig}|${stdJumpTarget.unidad}` : "default"}
              dataset={dataset}
              standards={standards}
              initialCurso={stdJumpTarget?.curso}
              initialAsig={stdJumpTarget?.asig}
              initialUnit={stdJumpTarget?.unidad}
              onOpenUnitInPlanner={handleOpenUnitInPlanner}
              onOpenTrajectories={() => {
                goTab("trajectories");
              }}
              onCopyText={handleCopyText}
            />
          )}

          {tab === "trajectories" && (
            <TrayectoriasView
              dataset={trajectories}
              loadError={trajectoriesError}
              onCopyText={handleCopyText}
              onOpenUnitInPlanner={handleOpenUnitInPlanner}
            />
          )}

          {tab === "dia" && <DiaPlaceholderView />}

          {tab === "search" && (
            <VisualSearch
              dataset={dataset}
              plannedIds={plannedIds}
              relocatedIds={relocatedIds}
              onPreview={setPreviewMaterial}
              onTogglePlan={handleTogglePlan}
              onRelocate={setRelocateTarget}
            />
          )}

          {tab === "relocations" && (
            <RelocationsView
              requests={relocations}
              appsScriptUrl={appsScriptUrl}
              onSaveAppsScriptUrl={(url) => {
                handleSaveAppsScriptUrl(url);
                showToast("URL de Apps Script guardada");
              }}
              onRemoveRequest={(id) => {
                setRelocations((prev) => prev.filter((r) => r.id !== id));
                showToast("Cambio deshecho");
              }}
              onClearAll={() => {
                setRelocations([]);
                showToast("Se deshicieron todas las reubicaciones pendientes");
              }}
              onCopyText={handleCopyText}
            />
          )}

          {tab === "coverage" && (
            <CoveragePrepView
              dataset={dataset}
              onOpenUnitInPlanner={handleOpenUnitInPlanner}
              onCopyText={handleCopyText}
            />
          )}

          {tab === "audit" && teacherAudit && (
            <TeacherAuditView
              audit={teacherAudit}
              dataset={dataset}
              onPreview={setPreviewMaterial}
              onCopyText={handleCopyText}
            />
          )}
        </div>
      </main>

      <PreviewModal
        material={previewMaterial}
        versions={
          previewMaterial && previewMaterial.versionGroup && previewMaterial.siblingIds.length > 1
            ? previewMaterial.siblingIds
                .map((sid) => dataset.materials.find((x) => x.id === sid))
                .filter((x): x is MaterialItem => Boolean(x))
            : undefined
        }
        oaCatalog={dataset.oaCatalog}
        isPlanned={previewMaterial ? plannedIds.has(previewMaterial.id) : false}
        onClose={() => setPreviewMaterial(null)}
        onSelectVersion={setPreviewMaterial}
        onTogglePlan={handleTogglePlan}
        onRelocate={setRelocateTarget}
        onCopyText={handleCopyText}
      />

      <RelocateModal
        material={relocateTarget}
        dataset={dataset}
        existingRequest={relocateTarget ? relocationByMatId.get(relocateTarget.id) : null}
        defaultReporter={plan.teacher}
        onClose={() => setRelocateTarget(null)}
        onSave={handleSaveRelocation}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
