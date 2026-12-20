import React, { useMemo, useState } from "react";
import { Lock, Plus, Trash2, Users, X } from "lucide-react";
import type { Acuerdo, Registro } from "./types";
import { claveCurso, hoy, puedeCrear } from "./types";
import { Modal, useTray } from "./ui";

interface Props {
  registro?: Registro; // editar
  estudianteIds?: string[];
  tipo?: string;
  curso?: string;
  onListo: () => void;
  onCerrar: () => void;
}

const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function RegistroForm({ registro, estudianteIds, tipo: tipoInicial, curso, onListo, onCerrar }: Props) {
  const { inicio, cliente, aviso } = useTray();
  const { tipos, yo, estudiantes, directorio, cursos } = inicio;
  const editando = !!registro;

  // Tipos que la persona puede crear en al menos uno de sus cursos (o en todos, si su perfil lo permite)
  const disponibles = useMemo(() => {
    const cursosYo = yo.todos ? cursos.map((c) => c.nombre) : yo.cursos.map((c) => c.curso);
    return Object.keys(tipos).filter((t) => cursosYo.some((c) => puedeCrear(yo, tipos, t, c)));
  }, [tipos, yo, cursos]);
  const grupos = useMemo(() => {
    const g: Record<string, string[]> = {};
    disponibles.forEach((t) => { (g[tipos[t].grupo] = g[tipos[t].grupo] || []).push(t); });
    return g;
  }, [disponibles, tipos]);

  const [tipo, setTipo] = useState(registro?.tipo || (tipoInicial && disponibles.includes(tipoInicial) ? tipoInicial : disponibles[0] || ""));
  const [ids, setIds] = useState<string[]>(registro ? [registro.estudianteId] : estudianteIds || []);
  const [fecha, setFecha] = useState(registro?.fecha || hoy());
  const [datos, setDatos] = useState<Record<string, string>>(registro?.datos || {});
  const [acuerdos, setAcuerdos] = useState<Acuerdo[]>(registro?.acuerdos || []);
  const [sensible, setSensible] = useState<boolean | null>(registro ? registro.sensible : null);
  const [compartido, setCompartido] = useState<string[]>(registro?.compartidoCon || []);
  const [busca, setBusca] = useState("");
  const [cursoMasivo, setCursoMasivo] = useState(curso || "");
  const [ocupado, setOcupado] = useState(false);

  const t = tipos[tipo];
  const esSensible = t ? (t.sensible === "siempre" ? true : sensible === null ? t.sensible === "si" : sensible) : false;
  const porId = useMemo(() => new Map(estudiantes.map((s) => [s.id, s])), [estudiantes]);
  const elegidos = ids.map((id) => porId.get(id)).filter(Boolean) as typeof estudiantes;
  const noPermitidos = elegidos.filter((s) => !puedeCrear(yo, tipos, tipo, s.curso));
  const maximo = t?.masivo ? 60 : 8;

  const resultados = useMemo(() => {
    const q = normal(busca.trim());
    if (q.length < 2) return [];
    return estudiantes.filter((s) => !ids.includes(s.id) && (normal(s.nombre).includes(q) || s.rut.replace(/\D/g, "").startsWith(q.replace(/\D/g, "") || "x")) && puedeCrear(yo, tipos, tipo, s.curso)).slice(0, 8);
  }, [busca, estudiantes, ids, yo, tipos, tipo]);

  const cursosMasivo = useMemo(() => cursos.filter((c) => puedeCrear(yo, tipos, tipo, c.nombre)), [cursos, yo, tipos, tipo]);
  const agregarCurso = () => {
    const k = claveCurso(cursoMasivo);
    const delCurso = estudiantes.filter((s) => claveCurso(s.curso) === k && !ids.includes(s.id)).map((s) => s.id);
    setIds((l) => [...l, ...delCurso].slice(0, maximo));
  };

  const guardar = async () => {
    if (!t) return;
    if (!ids.length) { aviso("Elija al menos un estudiante.", "err"); return; }
    if (noPermitidos.length) { aviso("Hay estudiantes de cursos donde su perfil no puede crear este registro.", "err"); return; }
    setOcupado(true);
    try {
      const comun = { fecha, datos, acuerdos: t.acuerdos ? acuerdos.filter((a) => a.texto.trim()) : [], sensible: t.sensible === "siempre" ? undefined : esSensible, compartidoCon: esSensible ? compartido : [] };
      if (editando) await cliente.llamar("v2.editar", { id: registro!.id, ...comun });
      else await cliente.llamar("v2.registrar", { tipo, estudianteIds: ids, ...comun });
      aviso(editando ? "Registro actualizado" : ids.length > 1 ? `${ids.length} registros guardados` : "Registro guardado");
      onListo();
    } catch (e) {
      aviso((e as Error).message, "err");
    } finally {
      setOcupado(false);
    }
  };

  if (!disponibles.length && !editando) {
    return (
      <Modal titulo="Nuevo registro" onCerrar={onCerrar}>
        <p>Su perfil ({yo.perfilNombre}) no tiene tipos de registro habilitados. Si debería tenerlos, pida a Gestión que revise su perfil o sus cursos.</p>
      </Modal>
    );
  }

  return (
    <Modal
      titulo={editando ? `Editar: ${t?.nombre || ""}` : "Nuevo registro"}
      onCerrar={onCerrar}
      ancho={720}
      pie={
        <>
          <button type="button" className="tv2-btn" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="tv2-btn is-primary" disabled={ocupado || !ids.length} onClick={guardar}>
            {ocupado ? "Guardando…" : editando ? "Guardar cambios" : ids.length > 1 ? `Guardar ${ids.length} registros` : "Guardar"}
          </button>
        </>
      }
    >
      <div className="tv2-form">
        <label className="tv2-fld is-half">
          <span>Tipo</span>
          <select className="tv2-input" value={tipo} disabled={editando} onChange={(e) => { setTipo(e.target.value); setDatos({}); setSensible(null); }}>
            {Object.entries(grupos).map(([g, l]) => (
              <optgroup key={g} label={g}>{l.map((x) => <option key={x} value={x}>{tipos[x].nombre}</option>)}</optgroup>
            ))}
            {editando && !disponibles.includes(tipo) && <option value={tipo}>{t?.nombre}</option>}
          </select>
        </label>
        <label className="tv2-fld is-half">
          <span>Fecha</span>
          <input type="date" className="tv2-input" value={fecha} max={hoy()} onChange={(e) => setFecha(e.target.value)} />
        </label>

        <div className="tv2-fld">
          <span>{editando ? "Estudiante" : `Estudiantes (hasta ${maximo})`}</span>
          <div className="tv2-chips">
            {elegidos.map((s) => (
              <span key={s.id} className={`tv2-chip${noPermitidos.includes(s) ? " is-err" : ""}`}>
                {s.nombre} <small>{s.curso}</small>
                {!editando && <button type="button" onClick={() => setIds((l) => l.filter((x) => x !== s.id))} aria-label={`Quitar a ${s.nombre}`}><X size={13} /></button>}
              </span>
            ))}
            {!elegidos.length && <span className="tv2-mut tv2-small">Busque por nombre o RUN.</span>}
          </div>
          {!editando && ids.length < maximo && (
            <div className="tv2-busca">
              <input className="tv2-input" placeholder="Buscar estudiante…" value={busca} onChange={(e) => setBusca(e.target.value)} />
              {resultados.length > 0 && (
                <ul className="tv2-sug">
                  {resultados.map((s) => (
                    <li key={s.id}><button type="button" onClick={() => { setIds((l) => [...l, s.id]); setBusca(""); }}>{s.nombre} <small>{s.curso}</small></button></li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {!editando && t?.masivo && (
            <div className="tv2-row tv2-mt">
              <select className="tv2-input" value={cursoMasivo} onChange={(e) => setCursoMasivo(e.target.value)} aria-label="Curso completo">
                <option value="">Curso completo…</option>
                {cursosMasivo.map((c) => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
              </select>
              <button type="button" className="tv2-btn is-sm" disabled={!cursoMasivo} onClick={agregarCurso}><Users size={14} /> Agregar curso</button>
            </div>
          )}
          {noPermitidos.length > 0 && <p className="tv2-small tv2-err">Su perfil no puede crear «{t?.nombre}» para: {noPermitidos.map((s) => s.nombre).join(", ")}.</p>}
        </div>

        {(t?.campos || []).map((c) => (
          <label key={c.k} className={`tv2-fld${c.t === "parrafo" ? "" : " is-half"}`}>
            <span>{c.l}</span>
            {c.t === "parrafo" ? (
              <textarea className="tv2-input" rows={5} value={datos[c.k] || ""} onChange={(e) => setDatos({ ...datos, [c.k]: e.target.value })} />
            ) : c.t === "opciones" ? (
              <select className="tv2-input" value={datos[c.k] || ""} onChange={(e) => setDatos({ ...datos, [c.k]: e.target.value })}>
                <option value="">—</option>
                {(c.o || []).map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : (
              <input className="tv2-input" type={c.t === "fecha" ? "date" : c.t === "hora" ? "time" : "text"} value={datos[c.k] || ""} onChange={(e) => setDatos({ ...datos, [c.k]: e.target.value })} />
            )}
          </label>
        ))}

        {t?.acuerdos && (
          <div className="tv2-fld">
            <span>Acuerdos <small className="tv2-mut">(con responsable, aparecen en su bandeja de Pendientes)</small></span>
            {acuerdos.map((a, i) => (
              <div key={i} className="tv2-acuerdo-ed">
                <input className="tv2-input" placeholder="Acuerdo" value={a.texto} onChange={(e) => setAcuerdos(acuerdos.map((x, j) => j === i ? { ...x, texto: e.target.value } : x))} />
                <select className="tv2-input" value={a.responsableId} onChange={(e) => setAcuerdos(acuerdos.map((x, j) => j === i ? { ...x, responsableId: e.target.value } : x))} aria-label="Responsable">
                  <option value="">Responsable (apoderado u otro)</option>
                  {directorio.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
                <input className="tv2-input" type="date" value={a.plazo} onChange={(e) => setAcuerdos(acuerdos.map((x, j) => j === i ? { ...x, plazo: e.target.value } : x))} aria-label="Plazo" />
                <button type="button" className="tv2-ibtn" onClick={() => setAcuerdos(acuerdos.filter((_, j) => j !== i))} aria-label="Quitar acuerdo"><Trash2 size={16} /></button>
              </div>
            ))}
            <button type="button" className="tv2-btn is-sm tv2-self" onClick={() => setAcuerdos([...acuerdos, { texto: "", responsableId: "", plazo: "", hecho: false }])}><Plus size={14} /> Agregar acuerdo</button>
          </div>
        )}

        {t && (
          <div className="tv2-fld">
            <label className="tv2-checkrow">
              <input type="checkbox" checked={esSensible} disabled={t.sensible === "siempre"} onChange={(e) => setSensible(e.target.checked)} />
              <span><Lock size={14} /> Registro sensible</span>
            </label>
            <small className="tv2-mut">
              {t.sensible === "siempre" ? "Este tipo siempre es sensible: solo lo ven Gestión, Convivencia, quien lo registra y las personas con quienes se comparta." : "El detalle solo lo ven quienes trabajan en el curso, Convivencia y Gestión. El resto ve que se realizó."}
            </small>
            {esSensible && (
              <div className="tv2-row tv2-mt">
                <select className="tv2-input" value="" onChange={(e) => e.target.value && setCompartido([...compartido, e.target.value])} aria-label="Compartir con">
                  <option value="">Compartir con…</option>
                  {directorio.filter((p) => !compartido.includes(p.id) && p.id !== yo.id).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
                {compartido.map((id) => (
                  <span key={id} className="tv2-chip">{directorio.find((p) => p.id === id)?.nombre || id}
                    <button type="button" onClick={() => setCompartido(compartido.filter((x) => x !== id))} aria-label="Dejar de compartir"><X size={13} /></button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
