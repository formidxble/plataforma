import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, CheckCircle2, ChevronRight, Circle, ClipboardPlus, FileText, Search, UserRound } from "lucide-react";
import type { CursoVista, Ficha } from "./types";
import { ROL_CURSO, claveCurso, fechaCorta, hoy } from "./types";
import { Cargando, Etiqueta, RegistroItem, Vacio, useTray } from "./ui";

const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Carga datos del servidor al montar y cuando cambia `clave`. */
/** Fichas y cursos ya abiertos en esta sesión: se muestran al instante mientras se actualizan por detrás. */
const VISTOS = new Map<string, unknown>();

function useCarga<T>(accion: string, datos: Record<string, unknown>, clave: string) {
  const { cliente, aviso, inicio } = useTray();
  const llave = `${inicio.yo.id}|${accion}|${clave}`;
  const [d, setD] = useState<T | null>(() => (VISTOS.get(llave) as T) ?? null);
  const [error, setError] = useState("");
  const cargar = useCallback(async () => {
    try {
      setError("");
      const r = await cliente.llamar<T>(accion, datos);
      VISTOS.set(llave, r);
      if (VISTOS.size > 60) VISTOS.delete(VISTOS.keys().next().value as string);
      setD(r);
    } catch (e) {
      setError((e as Error).message);
      aviso((e as Error).message, "err");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accion, clave]);
  useEffect(() => { setD((VISTOS.get(llave) as T) ?? null); cargar(); }, [cargar, llave]);
  return { d, error, cargar };
}

// =====================================================================
// INICIO: pendientes, mis registros y accesos rápidos
// =====================================================================
export function InicioVista() {
  const { inicio, cliente, aviso, ir, nuevo, recargar } = useTray();
  const { yo, pendientes, recientes, conteo30, tipos } = inicio;
  const total30 = Object.values(conteo30).reduce((a, b) => a + b, 0);
  const vencidos = pendientes.filter((p) => p.plazo && p.plazo < hoy()).length;
  const nombreEst = (id: string) => inicio.estudiantes.find((s) => s.id === id)?.nombre || "Estudiante";
  const rapidos = ["entrevista", "anotacion_pos", "anotacion_neg", "atraso", "observacion"].filter((t) => tipos[t]);

  const cerrar = async (registroId: string, indice: number) => {
    try {
      await cliente.llamar("v2.acuerdo", { id: registroId, indice, hecho: true });
      aviso("Acuerdo cumplido");
      await recargar();
    } catch (e) { aviso((e as Error).message, "err"); }
  };

  return (
    <>
      <header className="tv2-phead">
        <div>
          <h1>Hola, {yo.nombre.split(" ")[0]}</h1>
          <p className="tv2-mut">
            {yo.perfilNombre}
            {yo.cursos.length > 0 && " · " + yo.cursos.map((c) => `${c.curso} (${ROL_CURSO[c.rol] || c.rol})`).join(", ")}
            {yo.todos && " · todos los cursos"}
          </p>
        </div>
        <button type="button" className="tv2-btn is-primary" onClick={() => nuevo({})}><ClipboardPlus size={16} /> Nuevo registro</button>
      </header>

      <div className="tv2-kpis">
        <div className="tv2-card tv2-kpi"><span>Pendientes</span><strong>{pendientes.length}</strong>{vencidos > 0 && <small className="tv2-err">{vencidos} con plazo vencido</small>}</div>
        <div className="tv2-card tv2-kpi"><span>Registros (30 días{yo.todos ? "" : ", sus cursos"})</span><strong>{total30}</strong><small className="tv2-mut">{["atraso", "inasistencia", "anotacion_neg"].map((t) => `${conteo30[t] || 0} ${tipos[t]?.nombre.toLowerCase()}`).join(" · ")}</small></div>
        <div className="tv2-card tv2-kpi"><span>Registro rápido</span>
          <div className="tv2-row">{rapidos.map((t) => <button key={t} type="button" className="tv2-btn is-sm" onClick={() => nuevo({ tipo: t })}>{tipos[t].nombre}</button>)}</div>
        </div>
      </div>

      <div className="tv2-grid2">
        <section className="tv2-card">
          <div className="tv2-ch"><h2><CalendarClock size={18} /> Pendientes</h2></div>
          {pendientes.length === 0 ? <Vacio>No tiene acuerdos pendientes.</Vacio> : (
            <ul className="tv2-pend">
              {pendientes.map((p) => (
                <li key={p.registroId + p.indice} className={p.plazo && p.plazo < hoy() ? "is-vencido" : ""}>
                  <button type="button" className="tv2-check" onClick={() => cerrar(p.registroId, p.indice)} aria-label="Marcar como cumplido"><Circle size={18} /></button>
                  <div>
                    <p>{p.texto}</p>
                    <small className="tv2-mut">
                      <button type="button" className="tv2-link" onClick={() => ir(`estudiante/${p.estudianteId}`)}>{nombreEst(p.estudianteId)}</button>
                      {" · "}{tipos[p.tipo]?.nombre} del {fechaCorta(p.fecha)}{p.plazo ? ` · plazo ${fechaCorta(p.plazo)}` : ""}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="tv2-card">
          <div className="tv2-ch"><h2><CheckCircle2 size={18} /> Sus últimos registros</h2></div>
          {recientes.length === 0 ? <Vacio>Aún no ha registrado nada en la versión 2.</Vacio> : (
            <div className="tv2-lista">{recientes.map((r) => <RegistroItem key={r.id} r={r} conEstudiante onCambio={recargar} />)}</div>
          )}
        </section>
      </div>
    </>
  );
}

// =====================================================================
// ESTUDIANTES: buscador
// =====================================================================
export function EstudiantesVista() {
  const { inicio, ir } = useTray();
  const [q, setQ] = useState("");
  const [curso, setCurso] = useState("");
  const [n, setN] = useState(60);
  const mios = useMemo(() => new Set(inicio.yo.cursos.map((c) => claveCurso(c.curso))), [inicio.yo.cursos]);
  const lista = useMemo(() => {
    const t = normal(q.trim()), dig = q.replace(/\D/g, "");
    return inicio.estudiantes
      .filter((s) => (!curso || (curso === "_mios" ? mios.has(claveCurso(s.curso)) : claveCurso(s.curso) === claveCurso(curso))))
      .filter((s) => !t || normal(s.nombre).includes(t) || (dig.length >= 3 && s.rut.replace(/\D/g, "").includes(dig)))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [inicio.estudiantes, q, curso, mios]);

  return (
    <>
      <header className="tv2-phead">
        <div><h1>Estudiantes</h1><p className="tv2-mut">{inicio.estudiantes.length} en la matrícula</p></div>
      </header>
      <div className="tv2-card">
        <div className="tv2-row tv2-filtros">
          <label className="tv2-search"><Search size={16} /><input className="tv2-input" placeholder="Nombre o RUN" value={q} onChange={(e) => { setQ(e.target.value); setN(60); }} autoFocus /></label>
          <select className="tv2-input" value={curso} onChange={(e) => { setCurso(e.target.value); setN(60); }} aria-label="Curso">
            <option value="">Todos los cursos</option>
            {mios.size > 0 && <option value="_mios">Mis cursos</option>}
            {inicio.cursos.map((c) => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
          </select>
          <span className="tv2-mut tv2-small">{lista.length} resultado{lista.length === 1 ? "" : "s"}</span>
        </div>
        {lista.length === 0 ? <Vacio>No hay estudiantes con ese criterio.</Vacio> : (
          <ul className="tv2-tabla">
            {lista.slice(0, n).map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => ir(`estudiante/${s.id}`)}>
                  <UserRound size={18} className="tv2-mut" />
                  <span className="tv2-grow">{s.nombre}{s.estado !== "active" && <small className="tv2-tag is-mut">{s.estado}</small>}</span>
                  <span className="tv2-mut tv2-small tv2-hide-sm">{s.rut}</span>
                  <span className="tv2-curso">{s.curso}</span>
                  <ChevronRight size={16} className="tv2-mut" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {lista.length > n && <button type="button" className="tv2-btn tv2-mt" onClick={() => setN(n + 120)}>Mostrar más</button>}
      </div>
    </>
  );
}

// =====================================================================
// FICHA DEL ESTUDIANTE: 4 pestañas
// =====================================================================
type Pestana = "resumen" | "registros" | "apoyos" | "documentos";

function Valor({ v }: { v: unknown }) {
  if (v === null || v === undefined || v === "") return <span className="tv2-mut">—</span>;
  if (typeof v !== "object") return <>{String(v)}</>;
  if (Array.isArray(v)) return <>{v.map((x, i) => <div key={i}><Valor v={x} /></div>)}</>;
  return (
    <dl className="tv2-dl">
      {Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== "" && x !== null && x !== undefined).map(([k, x]) => (
        <React.Fragment key={k}><dt>{k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ")}</dt><dd><Valor v={x} /></dd></React.Fragment>
      ))}
    </dl>
  );
}

export function FichaVista({ id, onVersionAnterior }: { id: string; onVersionAnterior: () => void }) {
  const { inicio, nuevo } = useTray();
  const { d, error, cargar } = useCarga<Ficha>("v2.ficha", { id }, id);
  const [tab, setTab] = useState<Pestana>("resumen");
  const [grupo, setGrupo] = useState("");
  const [verAnulados, setVerAnulados] = useState(false);

  useEffect(() => {
    const f = () => cargar();
    window.addEventListener("tv2:cambio", f);
    return () => window.removeEventListener("tv2:cambio", f);
  }, [cargar]);

  if (error && !d) return <Vacio>{error}</Vacio>;
  if (!d) return <Cargando texto="Cargando ficha…" />;
  const { estudiante: s, registros } = d;
  const vigentes = registros.filter((r) => r.estado !== "anulado");
  const conteo: Record<string, number> = {};
  vigentes.forEach((r) => { conteo[r.tipo] = (conteo[r.tipo] || 0) + 1; });
  const abiertos = vigentes.flatMap((r) => r.acuerdos.filter((a) => !a.hecho).map((a) => ({ a, r })));
  const grupos = Array.from(new Set(registros.map((r) => inicio.tipos[r.tipo]?.grupo).filter(Boolean))) as string[];
  const linea = registros.filter((r) => (verAnulados || r.estado !== "anulado") && (!grupo || inicio.tipos[r.tipo]?.grupo === grupo));
  const apoyosPie = vigentes.filter((r) => r.tipo === "pie");

  return (
    <>
      <header className="tv2-phead">
        <div>
          <h1>{s.nombre}</h1>
          <p className="tv2-mut">{s.curso} · RUN {s.rut || "—"}{s.estado !== "active" ? ` · ${s.estado}` : ""}</p>
        </div>
        {d.puedeCrear.length > 0 && <button type="button" className="tv2-btn is-primary" onClick={() => nuevo({ estudianteIds: [s.id] })}><ClipboardPlus size={16} /> Nuevo registro</button>}
      </header>

      <div className="tv2-seg" role="tablist">
        {(["resumen", "registros", "apoyos", "documentos"] as Pestana[]).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={tab === p} className={tab === p ? "is-on" : ""} onClick={() => setTab(p)}>
            {{ resumen: "Resumen", registros: `Registros (${vigentes.length})`, apoyos: "Apoyos", documentos: "Documentos" }[p]}
          </button>
        ))}
      </div>

      {tab === "resumen" && (
        <div className="tv2-grid2">
          <section className="tv2-card">
            <h2>Contacto del apoderado</h2>
            <dl className="tv2-dl">
              <dt>Correo</dt><dd>{s.correoApoderado ? <a href={`mailto:${s.correoApoderado}`}>{s.correoApoderado}</a> : <span className="tv2-mut">—</span>}</dd>
              <dt>Teléfono</dt><dd>{s.telefonoApoderado ? <a href={`tel:${s.telefonoApoderado.replace(/\s/g, "")}`}>{s.telefonoApoderado}</a> : <span className="tv2-mut">—</span>}</dd>
            </dl>
            <h2 className="tv2-mt">Registros del año</h2>
            {vigentes.length === 0 ? <p className="tv2-mut">Sin registros.</p> : (
              <div className="tv2-conteo">
                {Object.entries(conteo).sort((a, b) => b[1] - a[1]).map(([t, n]) => <span key={t}><Etiqueta tipo={t} /> <strong>{n}</strong></span>)}
              </div>
            )}
          </section>
          <section className="tv2-card">
            <h2>Acuerdos abiertos ({abiertos.length})</h2>
            {abiertos.length === 0 ? <p className="tv2-mut">No hay acuerdos abiertos.</p> : (
              <ul className="tv2-pend">
                {abiertos.map(({ a, r }, i) => (
                  <li key={r.id + i} className={a.plazo && a.plazo < hoy() ? "is-vencido" : ""}>
                    <Circle size={16} className="tv2-mut" />
                    <div><p>{a.texto}</p><small className="tv2-mut">{inicio.tipos[r.tipo]?.nombre} del {fechaCorta(r.fecha)}{a.plazo ? ` · plazo ${fechaCorta(a.plazo)}` : ""}</small></div>
                  </li>
                ))}
              </ul>
            )}
            <h2 className="tv2-mt">Último registro</h2>
            {vigentes[0] ? <RegistroItem r={vigentes[0]} onCambio={cargar} /> : <p className="tv2-mut">—</p>}
          </section>
        </div>
      )}

      {tab === "registros" && (
        <section className="tv2-card">
          <div className="tv2-row tv2-filtros">
            <div className="tv2-seg is-sm">
              <button type="button" className={!grupo ? "is-on" : ""} onClick={() => setGrupo("")}>Todos</button>
              {grupos.map((g) => <button key={g} type="button" className={grupo === g ? "is-on" : ""} onClick={() => setGrupo(g)}>{g}</button>)}
            </div>
            <label className="tv2-checkrow tv2-small"><input type="checkbox" checked={verAnulados} onChange={(e) => setVerAnulados(e.target.checked)} /> Ver anulados</label>
          </div>
          {linea.length === 0 ? <Vacio>Sin registros con este filtro.</Vacio> : (
            <div className="tv2-linea">{linea.map((r) => <RegistroItem key={r.id} r={r} onCambio={cargar} />)}</div>
          )}
        </section>
      )}

      {tab === "apoyos" && (
        d.apoyos === null ? (
          <Vacio>La información de apoyos (PIE y salud) es sensible: la ven quienes trabajan en el curso de {s.nombre.split(" ")[0]}, Convivencia y Gestión.</Vacio>
        ) : (
          <div className="tv2-grid2">
            <section className="tv2-card">
              <h2>Programa de Integración (PIE)</h2>
              {d.apoyos.pie || d.apoyos.nee ? <Valor v={d.apoyos.pie || d.apoyos.nee} /> : <p className="tv2-mut">Sin información PIE en la ficha.</p>}
              <h2 className="tv2-mt">Salud</h2>
              {d.apoyos.salud ? <Valor v={d.apoyos.salud} /> : <p className="tv2-mut">Sin información de salud en la ficha.</p>}
            </section>
            <section className="tv2-card">
              <h2>Intervenciones PIE ({apoyosPie.length})</h2>
              {apoyosPie.length === 0 ? <p className="tv2-mut">Sin intervenciones registradas.</p> : <div className="tv2-linea">{apoyosPie.map((r) => <RegistroItem key={r.id} r={r} onCambio={cargar} />)}</div>}
            </section>
          </div>
        )
      )}

      {tab === "documentos" && (
        <section className="tv2-card tv2-vacio">
          <FileText size={28} className="tv2-mut" />
          <p>Los documentos con plantillas de Google Docs (planes, cartas, derivaciones) llegan en la etapa 3 de la versión 2.</p>
          <p className="tv2-mut tv2-small">Mientras tanto, los respaldos y certificados siguen en la versión anterior.</p>
          <button type="button" className="tv2-btn" onClick={onVersionAnterior}>Abrir la versión anterior</button>
        </section>
      )}
    </>
  );
}

// =====================================================================
// CURSOS: lista y vista de un curso (con asistencia por curso)
// =====================================================================
export function CursosVista() {
  const { inicio, ir } = useTray();
  const mios = new Map(inicio.yo.cursos.map((c) => [claveCurso(c.curso), c.rol]));
  const porCurso = useMemo(() => {
    const m = new Map<string, number>();
    inicio.estudiantes.forEach((s) => m.set(claveCurso(s.curso), (m.get(claveCurso(s.curso)) || 0) + 1));
    return m;
  }, [inicio.estudiantes]);
  const orden = [...inicio.cursos].sort((a, b) => Number(mios.has(claveCurso(b.nombre))) - Number(mios.has(claveCurso(a.nombre))) || a.orden - b.orden);
  return (
    <>
      <header className="tv2-phead"><div><h1>Cursos</h1><p className="tv2-mut">{inicio.cursos.length} cursos{mios.size ? ` · ${mios.size} suyos primero` : ""}</p></div></header>
      <div className="tv2-cursos">
        {orden.map((c) => {
          const rol = mios.get(claveCurso(c.nombre));
          return (
            <button key={c.id} type="button" className={`tv2-card tv2-cursocard${rol ? " is-mio" : ""}`} onClick={() => ir(`curso/${encodeURIComponent(c.nombre)}`)}>
              <strong>{c.nombre}</strong>
              <span className="tv2-mut tv2-small">{porCurso.get(claveCurso(c.nombre)) || 0} estudiantes{c.jefe ? ` · ${c.jefe}` : ""}</span>
              {rol && <span className="tv2-tag is-info">{ROL_CURSO[rol] || rol}</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}

export function CursoVistaDetalle({ curso }: { curso: string }) {
  const { inicio, cliente, aviso, ir, nuevo } = useTray();
  const { d, error, cargar } = useCarga<CursoVista>("v2.curso", { curso }, curso);
  const [modo, setModo] = useState<"" | "atraso" | "inasistencia">("");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [fecha, setFecha] = useState(hoy());
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const f = () => cargar();
    window.addEventListener("tv2:cambio", f);
    return () => window.removeEventListener("tv2:cambio", f);
  }, [cargar]);

  if (error && !d) return <Vacio>{error}</Vacio>;
  if (!d) return <Cargando texto="Cargando curso…" />;
  const puedeAsistencia = d.puedeCrear.includes("inasistencia");

  const guardarAsistencia = async () => {
    if (!modo || !marcados.length) return;
    setOcupado(true);
    try {
      await cliente.llamar("v2.registrar", { tipo: modo, estudianteIds: marcados, fecha, datos: {} });
      aviso(`${marcados.length} ${modo === "atraso" ? "atraso(s)" : "inasistencia(s)"} registrados`);
      setModo(""); setMarcados([]);
      cargar();
    } catch (e) { aviso((e as Error).message, "err"); } finally { setOcupado(false); }
  };

  return (
    <>
      <header className="tv2-phead">
        <div>
          <h1>{d.curso}</h1>
          <p className="tv2-mut">{d.estudiantes.length} estudiantes{d.rol ? ` · su rol: ${ROL_CURSO[d.rol] || inicio.yo.perfilNombre}` : ""}</p>
        </div>
        <div className="tv2-row">
          {puedeAsistencia && !modo && (
            <>
              <button type="button" className="tv2-btn" onClick={() => setModo("inasistencia")}>Pasar inasistencias</button>
              <button type="button" className="tv2-btn" onClick={() => setModo("atraso")}>Registrar atrasos</button>
            </>
          )}
          {d.puedeCrear.length > 0 && <button type="button" className="tv2-btn is-primary" onClick={() => nuevo({ curso: d.curso })}><ClipboardPlus size={16} /> Nuevo registro</button>}
        </div>
      </header>

      {modo && (
        <div className="tv2-card tv2-masivo">
          <strong>{modo === "atraso" ? "Atrasos" : "Inasistencias"}: marque a los estudiantes</strong>
          <input type="date" className="tv2-input" value={fecha} max={hoy()} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha" />
          <span className="tv2-grow" />
          <button type="button" className="tv2-btn" onClick={() => { setModo(""); setMarcados([]); }}>Cancelar</button>
          <button type="button" className="tv2-btn is-primary" disabled={ocupado || !marcados.length} onClick={guardarAsistencia}>{ocupado ? "Guardando…" : `Guardar (${marcados.length})`}</button>
        </div>
      )}

      <div className="tv2-grid2w">
        <section className="tv2-card is-nopad">
          <table className="tv2-t">
            <thead>
              <tr>
                {modo && <th aria-label="Marcar" />}
                <th>Estudiante</th>
                <th title="Anotaciones positivas">A+</th><th title="Anotaciones negativas">A−</th><th title="Atrasos">Atr.</th><th title="Inasistencias">Ina.</th><th title="Entrevistas" className="tv2-hide-sm">Ent.</th>
              </tr>
            </thead>
            <tbody>
              {d.estudiantes.map((s) => (
                <tr key={s.id} className={marcados.includes(s.id) ? "is-marcado" : ""} onClick={() => modo ? setMarcados((l) => l.includes(s.id) ? l.filter((x) => x !== s.id) : [...l, s.id]) : ir(`estudiante/${s.id}`)}>
                  {modo && <td><input type="checkbox" checked={marcados.includes(s.id)} readOnly aria-label={s.nombre} /></td>}
                  <td className="tv2-tnom">{s.nombre}</td>
                  <td>{s.conteo.anotacion_pos || ""}</td><td>{s.conteo.anotacion_neg || ""}</td><td>{s.conteo.atraso || ""}</td><td>{s.conteo.inasistencia || ""}</td><td className="tv2-hide-sm">{s.conteo.entrevista || ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.estudiantes.length === 0 && <Vacio>No hay estudiantes en este curso en Base_Maestra.</Vacio>}
        </section>
        <section className="tv2-card">
          <h2>Últimos registros del curso</h2>
          {d.recientes.length === 0 ? <p className="tv2-mut">Sin registros.</p> : <div className="tv2-lista">{d.recientes.map((r) => <RegistroItem key={r.id} r={r} conEstudiante onCambio={cargar} />)}</div>}
        </section>
      </div>
    </>
  );
}
