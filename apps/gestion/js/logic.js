// Lógica de dominio pura (sin DOM): fechas, semanas lectivas, bloques, cobertura.
import { all, get } from './store.js';

export const DIAS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export const BLOQUES = [
  ['M1', '08:00', '08:45'], ['M2', '08:45', '09:30'], ['M3', '09:45', '10:30'], ['M4', '10:30', '11:15'],
  ['M5', '11:30', '12:15'], ['M6', '12:15', '13:00'], ['M7', '13:00', '13:45'], ['M8', '13:45', '14:30'],
  ['T1', '14:00', '14:45'], ['T2', '14:45', '15:30'], ['T3', '15:45', '16:30'], ['T4', '16:30', '17:15'],
  ['T5', '17:30', '18:15'], ['T6', '18:15', '19:00'], ['T7', '19:00', '19:45']
].map(([c, i, f]) => ({ c, i, f, j: c[0], a: tmin(i), b: tmin(f) }));

export const TIPOS = {
  CLASE: { n: 'Clase lectiva', k: 'blue' }, CODOC: { n: 'Co-docencia PIE', k: 'green' },
  NOLECT: { n: 'No lectivo / Preparación', k: 'lime' }, AULAREC: { n: 'Aula de recursos PIE', k: 'violet' },
  COLAB: { n: 'Trabajo colaborativo PIE', k: 'cyan' }, COLACION: { n: 'Colación', k: 'gray' },
  TURNO: { n: 'Turno / Recreo', k: 'pink' }, CONSEJO: { n: 'Consejo de profesores', k: 'pink' },
  LINEAL: { n: 'Reunión lineal', k: 'pink' }, DEPTO: { n: 'Reunión de departamento', k: 'pink' },
  COORD: { n: 'Coordinación / PIE', k: 'pink' }, GESTION: { n: 'Gestión', k: 'violet' },
  APOD: { n: 'Atención de apoderados', k: 'amber' }, ACLE: { n: 'Taller ACLE', k: 'amber' }
};
export const AUS_TIPOS = {
  ADMINISTRATIVO: 'Día administrativo', LICENCIA: 'Licencia médica', ADMIN_MEDIO: '½ día administrativo',
  SALIDA_CAMPEONATO: 'Salida pedagógica / Campeonato / Ensayo', CAPACITACION: 'Capacitación', PERMISO: 'Otro permiso'
};
export const AREAS = { UTP: 'blue', PIE: 'violet', Convivencia: 'green', Direccion: 'pink', ACLE: 'amber' };
export const CICLOS = ['E-Parvularia', 'Primer-Ciclo', 'Segundo-Ciclo', 'E-Media'];
export function normCiclo(s) {
  const k = norm(s); if (!k) return '';
  const exact = CICLOS.find(c => norm(c) === k); if (exact) return exact;
  if (/parvul|nt[12]|pre\s*k|kinder/.test(k)) return 'E-Parvularia';
  if (/^(1|primer)\b|1°\s*ciclo/.test(k)) return 'Primer-Ciclo';
  if (/^(2|segundo)\b|2°\s*ciclo/.test(k)) return 'Segundo-Ciclo';
  if (/media|\be[.\-\s]*m\b/.test(k)) return 'E-Media';
  return '';
}
export const ciclosLista = v => [...new Set(String(v || '').split(',').map(normCiclo).filter(Boolean))].sort((a, b) => CICLOS.indexOf(a) - CICLOS.indexOf(b));
export const cicloCurso = c => normCiclo(c && c.ciclo) || (c && c.ciclo) || '';
export function nombreCurso(c) {
  const s = String(c || '').trim(); if (!s) return '';
  const k = norm(s), pk = /^(pre\s*kinder|kinder)(?:\s+([a-d]))?$/.exec(k);
  if (pk) return (pk[1].startsWith('pre') ? 'Pre Kínder' : 'Kínder') + (pk[2] ? ' ' + pk[2].toUpperCase() : '');
  const mb = /^(\d)\s*°\s*(medio|basico)(?:\s+([a-d]))?$/.exec(k);
  if (mb) return `${mb[1]}º ${mb[2] === 'medio' ? 'Medio' : 'Básico'}${mb[3] ? ' ' + mb[3].toUpperCase() : ''}`;
  return s;
}
export function cursoCorto(c) {
  const k = norm(c), m = /^(\d)° ?(medio|basico)? ?([a-d])?$/.exec(k);
  if (m) return `${m[1]}º${m[2] === 'medio' ? 'M' : ''}${(m[3] || '').toUpperCase()}`;
  const p = /^(pre ?kinder|kinder) ?([a-d])?$/.exec(k);
  if (p) return (p[1].startsWith('pre') ? 'PK' : 'K') + (p[2] || '').toUpperCase();
  return String(c || '');
}
export const EDIFICIOS = {
  ED_MATRIZ: 'Edificio Matriz', ED_CICLO_MENOR: 'Edificio Ciclo Menor y Párvulo',
  ED_PIE: 'Aulas de Recursos PIE y Especialidades', ED_COMUNES: 'Espacios Deportivos, CRA y Gestión'
};
export const MATRIZ_CAT = { TALLER_ACLE: 'Talleres ACLE', REFORZAMIENTO: 'Reforzamientos', REUNION_FIJA: 'Reuniones fijas', USO_ESPACIO: 'Usos fijos de espacios' };
// USO_ESPACIO: uso semanal de una sala (aula de recursos, evaluaciones, clases en gimnasio…). Solo cuenta para la ocupación de espacios;
// no se muestra en Semana, Hoy, el mensual ni el PDF (la clase ya está en los horarios).
export const reservasDe = (fecha, espacio) => all('reservas').filter(r => r.fecha === fecha && (!espacio || r.espacio_id === espacio)).sort((a, b) => tmin(a.ini) - tmin(b.ini));
export const INSPECTORIA = 'Inspectoría + Guía pedagógica';
export const NO_REQUIERE = 'No requiere'; // el tramo no necesita reemplazo (p. ej., curso en salida): no aparece en el parte diario

// ---------- tiempo ----------
export function tmin(s) { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : NaN; }
export function hhmm(s) { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; }
const p2 = n => String(n).padStart(2, '0');
export function iso(d) { return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); }
export function pd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
export function hoy() { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
export function addDias(s, n) { const d = pd(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
export function dow(s) { return ((pd(s).getUTCDay() + 6) % 7) + 1; } // 1=Lunes … 7=Domingo
export function lunesDe(s) { return addDias(s, 1 - dow(s)); }
export function fechaLarga(s) { const d = pd(s); return `${DIAS[dow(s)]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()].toLowerCase()} de ${d.getUTCFullYear()}`; }
export function fechaCorta(s) { if (!/^\d{4}-\d{2}-\d{2}/.test(s || '')) return String(s || '—'); const d = pd(s); return `${p2(d.getUTCDate())} ${MESES[d.getUTCMonth()].slice(0, 3)}`; }
export function proximoHabil(s) { let d = s; while (dow(d) > 5) d = addDias(d, 1); return d; }

export function bloqueDe(ini, fin) { // código M1..T7 con mayor traslape
  const a = tmin(ini), b = tmin(fin); let best = null, bo = 0;
  for (const B of BLOQUES) { const o = Math.min(b, B.b) - Math.max(a, B.a); if (o > bo) { bo = o; best = B; } }
  return best ? best.c : '';
}
export function jornadaDe(ini) { return tmin(ini) < 14 * 60 ? 'MANANA' : 'TARDE'; }
export const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[º°ª]/g, '°').replace(/\s+/g, ' ').trim();

// ---------- semanas lectivas (RF-1.2) ----------
// La numeración se calcula: las semanas tipo RECESO no avanzan el contador.
export function semanas() {
  let n = 0;
  return all('semanas').slice().sort((a, b) => a.inicio < b.inicio ? -1 : 1)
    .map(w => ({ ...w, num: w.tipo === 'RECESO' ? 0 : ++n }));
}
export function semanaDe(fecha) {
  const l = lunesDe(fecha);
  return semanas().find(w => w.inicio === l) || null;
}
export function etiquetaSemana(w) { return !w ? 'Fuera del año lectivo' : w.num ? `Semana ${w.num} de clases` : (w.etiqueta || 'Receso'); }
export function generarSemanas(anio) { // año escolar base: 1er lunes de marzo, receso de invierno 22-jun a 03-jul
  let d = `${anio}-03-01`; while (dow(d) !== 1) d = addDias(d, 1);
  const out = []; let n = 0;
  while (n < 42) {
    const receso = d >= `${anio}-06-22` && d <= `${anio}-07-03`;
    if (!receso) n++;
    out.push({ id: 'W' + d, inicio: d, fin: addDias(d, 4), tipo: receso ? 'RECESO' : 'LECTIVA', semestre: d < `${anio}-06-22` ? 1 : 2,
      etiqueta: receso ? 'Receso de invierno' : '' });
    d = addDias(d, 7);
  }
  return out;
}

// ---------- ausencias y cobertura (Módulo 2) ----------
export function ausActiva(a, fecha) { return a.fecha <= fecha && fecha <= (a.hasta || a.fecha); }
export function ausenciasDe(fecha) { return all('ausencias').filter(a => ausActiva(a, fecha)); }
export function cob(a) { try { return a.cobertura ? JSON.parse(a.cobertura) : {}; } catch { return {}; } }
// Tramo de una ausencia: AMBAS | MANANA | TARDE (desde las 14:00) | "HH:MM-HH:MM" (por horas).
export const RE_HORAS = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/;
export function enJornada(j, ini, fin) {
  if (!j || j === 'AMBAS') return true;
  const m = RE_HORAS.exec(j); if (m) return tmin(ini) < tmin(m[2]) && tmin(fin || ini) > tmin(m[1]);
  return j === jornadaDe(ini);
}
export function textoTramo(j) { const m = RE_HORAS.exec(j || ''); return m ? `de ${m[1]} a ${m[2]}` : j === 'MANANA' ? 'solo mañana' : j === 'TARDE' ? 'solo tarde (desde 14:00)' : ''; }

/** Bloques lectivos que quedan sin docente por una ausencia en una fecha. */
export function afectados(a, fecha) {
  if (!a.func_id || dow(fecha) > 5) return [];
  const d = dow(fecha), c = cob(a);
  return all('bloques').filter(b => b.func_id === a.func_id && +b.dia === d && b.tipo === 'CLASE' && enJornada(a.jornada, b.ini, b.fin) && !cursoSinClases(b.curso_id, fecha, b.ini, b.fin))
    .sort((x, y) => tmin(x.ini) - tmin(y.ini))
    .map(b => ({ b, key: fecha + '|' + b.id, cod: bloqueDe(b.ini, b.fin), cubre: cubreDe(c, fecha + '|' + b.id, b) }));
}
// Reemplazos de un período (licencias, administrativos): reglas compactas en `cobertura`
//   "*|<curso>": quien reemplaza en ese curso todo el período · "*|*": quien reemplaza todo.
// Una asignación hecha para un bloque y día ("fecha|bloque") manda sobre la regla (vacía = sin cubrir ese día).
export const cursoClave = b => b.curso_id || b.detalle || '—';
export function cubreDe(c, key, b) { if (key in c) return c[key]; const k = '*|' + cursoClave(b); return (k in c ? c[k] : c['*|*']) || ''; }
/** Cursos que deja una ausencia en todo su período: [{ clave, curso, materia, horario: ['Lun 08:00–09:30', …], bloques, dias }]. */
export function cursosDelPeriodo(a) {
  if (!a.func_id) return [];
  const dias = new Set(); for (let f = a.fecha; f <= (a.hasta || a.fecha); f = addDias(f, 1)) { if (dow(f) <= 5) dias.add(dow(f)); if (dias.size === 5) break; }
  const m = new Map();
  for (const b of all('bloques').filter(b => b.func_id === a.func_id && b.tipo === 'CLASE' && dias.has(+b.dia) && enJornada(a.jornada, b.ini, b.fin)).sort((x, y) => x.dia - y.dia || tmin(x.ini) - tmin(y.ini))) {
    const k = cursoClave(b), r = m.get(k) || { clave: k, curso: b.curso_id || '', unidad: unidadBloque(b), detalle: b.detalle || '', bloques: [], tramos: [] };
    const t = r.tramos[r.tramos.length - 1];
    if (t && t.dia === +b.dia && t.fin === b.ini) t.fin = b.fin; else r.tramos.push({ dia: +b.dia, ini: b.ini, fin: b.fin });
    r.bloques.push(b); m.set(k, r);
  }
  return [...m.values()];
}
/** Tramos de clases que deja una persona en un período (para pedir el material de cada uno): [{ f, t, key }]. */
export function tramosPeriodo(func_id, fecha, hasta, jornada) {
  const out = []; if (!func_id || !fecha) return out;
  const fin = hasta && hasta >= fecha ? hasta : fecha;
  for (let f = fecha, n = 0; f <= fin && n < 62; f = addDias(f, 1), n++) if (dow(f) <= 5) for (const t of tramos({ func_id, fecha, hasta: fin, jornada: jornada || 'AMBAS' }, f)) out.push({ f, t, key: t.xs[0].key });
  return out;
}
// Solicitudes de permiso que hacen los docentes desde su vista (UTP las aprueba y se convierten en ausencias).
export const SOL_TIPOS = { ADMINISTRATIVO: 'Día administrativo', ADMIN_MEDIO: '½ día administrativo', PERMISO: 'Otro permiso' };
export const SOL_ESTADOS = { PENDIENTE: ['Pendiente', 'amber'], APROBADA: ['Aprobada', 'green'], RECHAZADA: ['Rechazada', 'pink'] };
export function materiales(s) { try { return s && s.materiales ? JSON.parse(s.materiales) : {}; } catch { return {}; } }
/** Texto de la nota de un bloque a partir del material entregado: indicaciones y enlaces. */
export const notaMaterial = m => m ? ['Material: ' + (String(m.t || '').trim() || 'ver archivo'), ...(m.a || []).map(x => `${x.n}: ${x.u}`), m.l ? m.l : ''].filter(Boolean).join(' · ') : '';
// ---------- cursos sin clases (salidas, cierre anticipado de año, etc.) ----------
/** ¿El curso no tiene clases ese día y a esa hora? (tabla suspensiones: fecha, hasta, cursos "4° MEDIO A,4° MEDIO B", jornada, motivo) */
export function suspensionesDe(fecha) { return all('suspensiones').filter(x => x.fecha <= fecha && fecha <= (x.hasta || x.fecha)); }
export function cursoSinClases(curso, fecha, ini, fin) {
  if (!curso) return null;
  return suspensionesDe(fecha).find(x => String(x.cursos || '').split(',').map(c => c.trim()).includes(curso) && enJornada(x.jornada, ini, fin || ini)) || null;
}
/** Los bloques afectados agrupados en tramos: horas seguidas con el mismo curso y asignatura (como en el horario). */
export function tramos(a, fecha) {
  const out = [];
  for (const x of afectados(a, fecha)) {
    const t = out[out.length - 1];
    if (t && t.fin === x.b.ini && (t.b.curso_id || '') === (x.b.curso_id || '') && t.b.detalle === x.b.detalle) { t.fin = x.b.fin; t.xs.push(x); t.cod2 = x.cod; continue; }
    out.push({ b: x.b, ini: x.b.ini, fin: x.b.fin, xs: [x], cod: x.cod, cod2: '' });
  }
  const cb = cob(a);
  for (const t of out) { t.nota = cb['n|' + t.xs[0].key] || ''; const cs = [...new Set(t.xs.map(x => x.cubre))]; t.keys = t.xs.map(x => x.key).join(','); t.cubre = cs.length === 1 ? cs[0] : ''; t.parcial = cs.length > 1; t.codigo = t.cod + (t.cod2 ? '–' + t.cod2 : ''); }
  return out;
}
// ---------- espacios: ocupación y reservas ----------
/** Espacios que los docentes pueden pedir (columna `reservable` = SI en 05_Espacios). */
export const espaciosReservables = () => all('espacios').filter(e => e.reservable === 'SI').sort(porOrdenEsp);
/** Orden de los espacios: el que define UTP (columna `orden`, p. ej. el recorrido por el edificio) y luego por nombre. */
export const porOrdenEsp = (a, b) => ((a.orden === '' || a.orden == null ? 1e4 : +a.orden) - (b.orden === '' || b.orden == null ? 1e4 : +b.orden)) || String(a.nombre).localeCompare(String(b.nombre), 'es', { numeric: true });
/** Sala real del bloque: la explícita o la sala base del curso para clases y co-docencia. */
export function salaDeBloque(b) {
  if (!b) return '';
  if (b.sala_id) return b.sala_id;
  if ((b.tipo === 'CLASE' || b.tipo === 'CODOC') && b.curso_id) return (get('cursos', b.curso_id) || {}).sala_id || '';
  return '';
}
export const encargadoDe = s => (s && (s.encargado_id || s.encargado)) || '';
export const respDe = x => (x && (x.responsable_id || x.responsable)) || '';

/** Lo que ocupa un espacio en una fecha: clases con ese espacio, actividades permanentes, reservas y eventos con hora. [{ a, b, txt, tipo }] */
export function ocupacionEspacio(espacio, fecha, opt = {}) {
  const out = [], d = dow(fecha); if (d > 5) return out;
  for (const b of all('bloques')) if (salaDeBloque(b) === espacio && +b.dia === d && b.tipo === 'CLASE' && !cursoSinClases(b.curso_id, fecha, b.ini, b.fin)) out.push({ a: tmin(b.ini), b: tmin(b.fin), txt: `Clase ${nombreCurso(b.curso_id) || ''}`.trim(), tipo: 'clase' });
  for (const m of rutinaDe(fecha)) if (m.sala_id === espacio) out.push({ a: tmin(m.ini), b: tmin(m.fin), txt: m.titulo, tipo: 'fijo' });
  for (const r of all('reservas')) if (r.fecha === fecha && r.espacio_id === espacio && r.id !== opt.excluir) out.push({ a: tmin(r.ini), b: tmin(r.fin), txt: `Reservado: ${r.curso_id || r.grupo || ''} ${r.actividad || r.asignatura || ''}`.replace(/\s+/g, ' ').trim(), tipo: 'reserva', mia: r.func_id && r.func_id === opt.yo, id: r.id });
  for (const e of eventosDe(fecha)) for (const u of usosEspacio(e)) if (u.id === espacio && u.t) out.push({ a: u.a, b: u.b, txt: e.titulo, tipo: 'evento' });
  return out.sort((x, y) => x.a - y.a);
}
/** Motivos por los que un espacio no está libre en el tramo (vacío si se puede reservar). */
export const choqueEspacio = (espacio, fecha, ini, fin, opt) => ocupacionEspacio(espacio, fecha, opt).filter(o => o.a < tmin(fin) && o.b > tmin(ini)).map(o => `${o.txt} (${hhmmM(o.a)}–${hhmmM(o.b)})`);

// ---------- ocupación de personas (alertas al asignar) ----------
const LIBRES = new Set(['NOLECT', 'AULAREC']); // horas en que una persona puede tomar otro curso
const DIA3 = d => DIAS[d].slice(0, 3);
/** Usos de una persona en una fecha y tramo distintos de su horario: reemplazos ya asignados, actividades permanentes,
 * reservas de espacios. Devuelve [{ id, txt }] (id = ficha de la persona o el texto). */
/** Junta motivos iguales con horas seguidas o superpuestas en un solo tramo: [{ k, a, b }] → ["k (08:00–09:30)"]. */
function juntarTramos(items) {
  const por = new Map(); for (const it of items) (por.get(it.k) || por.set(it.k, []).get(it.k)).push([it.a, it.b]);
  const out = []; for (const [k, l] of por) { l.sort((x, y) => x[0] - y[0]); let cur = l[0].slice();
    for (const t of l.slice(1)) { if (t[0] <= cur[1] + 15) cur[1] = Math.max(cur[1], t[1]); else { out.push(k + ` (${hhmmM(cur[0])}–${hhmmM(cur[1])})`); cur = t.slice(); } }
    out.push(k + ` (${hhmmM(cur[0])}–${hhmmM(cur[1])})`); }
  return out;
}
const hhmmM = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
export function usosDe(fecha, A, B, opt = {}) {
  const out = [], d = dow(fecha);
  for (const a of ausenciasDe(fecha)) { if (a.id === opt.excluirAus) continue;
    for (const x of afectados(a, fecha)) if (x.cubre && tmin(x.b.ini) < B && tmin(x.b.fin) > A) out.push({ id: idPersona(x.cubre), k: `Ya cubre a ${nombreCorto(a.func_id || a.nombre)} en ${unidadBloque(x.b) || 'otro curso'}`, a: tmin(x.b.ini), b: tmin(x.b.fin) }); }
  for (const m of rutinaDe(fecha)) if (m.participantes_ids && tmin(m.ini) < B && tmin(m.fin) > A) for (const pid of String(m.participantes_ids).split(',')) if (pid.trim()) out.push({ id: pid.trim(), k: m.titulo, a: tmin(m.ini), b: tmin(m.fin) });
  for (const r of all('reservas')) if (r.fecha === fecha && r.func_id && tmin(r.ini) < B && tmin(r.fin) > A) out.push({ id: r.func_id, k: `Reserva: ${r.actividad || r.asignatura || 'espacio'} ${r.curso_id || r.grupo || ''}`.replace(/\s+/g, ' ').trim(), a: tmin(r.ini), b: tmin(r.fin) });
  return out;
}
/** ¿Está ocupada la persona en ese tramo? Devuelve la lista de motivos (vacía si está libre).
 * opt.excluirAus: ausencia que se está editando (sus propios reemplazos no cuentan).
 * opt.unidad: curso (o electivo) que se va a cubrir: la co-docencia en ese mismo curso no cuenta como ocupación. */
export function conflictosPersona(valor, fecha, ini, fin, opt = {}) {
  const id = idPersona(valor); if (!esIdF(id) || dow(fecha) > 5) return [];
  const A = tmin(ini), B = tmin(fin), d = dow(fecha), out = [];
  for (const a of ausenciasDe(fecha)) if (a.func_id === id && a.id !== opt.excluirAus && enJornada(a.jornada, ini, fin)) out.push(`Está ausente (${AUS_TIPOS[a.tipo] || a.tipo})`);
  const items = [];
  for (const b of all('bloques')) if (b.func_id === id && +b.dia === d && tmin(b.ini) < B && tmin(b.fin) > A && !LIBRES.has(b.tipo)) {
    if (b.tipo === 'CLASE' && cursoSinClases(b.curso_id, fecha, b.ini, b.fin)) continue; // su curso no tiene clases: está libre
    if (opt.unidad && b.tipo === 'CODOC' && unidadBloque(b) === opt.unidad) continue; // PIE que ya está en ese mismo curso: no está ocupada
    items.push({ k: `${b.tipo === 'CLASE' ? 'Clase' : (TIPOS[b.tipo] || {}).n || b.tipo}${b.curso_id ? ' ' + b.curso_id : ''}${b.detalle ? ' · ' + String(b.detalle).split('·').pop().trim().slice(0, 40) : ''}`, a: tmin(b.ini), b: tmin(b.fin) });
  }
  for (const u of usosDe(fecha, A, B, opt)) if (u.id === id) items.push(u);
  return [...out, ...juntarTramos(items)];
}
/** Bloques de horario de la misma persona que se traslapan con este bloque (al crear o editar un bloque). */
export function choquesBloque(b) {
  if (!b.func_id || !b.ini || !b.fin || LIBRES.has(b.tipo)) return [];
  const A = tmin(b.ini), B = tmin(b.fin);
  return all('bloques').filter(o => o.id !== b.id && o.func_id === b.func_id && +o.dia === +b.dia && tmin(o.ini) < B && tmin(o.fin) > A && !LIBRES.has(o.tipo))
    .map(o => `${(TIPOS[o.tipo] || {}).n || o.tipo}${o.curso_id ? ' ' + o.curso_id : ''} (${DIA3(+o.dia)} ${o.ini}–${o.fin})`);
}
/** Conteo de reemplazos realizados por persona en el mes (equidad). */
export function conteoMes(fecha) {
  const mes = fecha.slice(0, 7), n = {};
  for (const a of all('ausencias')) { const c = cob(a); for (const k in c) if (k.slice(0, 7) === mes && c[k] && c[k] !== INSPECTORIA && c[k] !== NO_REQUIERE) { const q = idPersona(c[k]); n[q] = (n[q] || 0) + 1; } }
  return n;
}
// Prioridad para cubrir (colores en la app): 1 PIE que está en ese curso a esa hora (verde) · 2 PIE del curso que a esa
// hora está en aula de recursos (amarillo) · 3 convivencia · 4 docente cuyo curso no tiene clases o PIE del curso en horas
// no lectivas o con otro curso (rojo) · 5 otra PIE en aula de recursos (gris, solo en "Otros").
// Quien solo está en horas no lectivas (docente o profesional) no se sugiere: se puede asignar con «Otro nombre…».
export const GRUPOS = {
  PIE_CURSO: { n: 'PIE en el curso', d: 'Acompaña a este curso en ese horario', k: 'g-verde' },
  PIE_AR: { n: 'PIE en aula de recursos', d: 'PIE de este curso; a esa hora está en aula de recursos', k: 'g-amarillo' },
  CONV: { n: 'Equipo de convivencia', d: 'Disponible para tomar cursos de este ciclo', k: 'g-celeste' },
  DOC: { n: 'Curso sin clases o PIE del curso', d: 'Docente cuyo curso no tiene clases a esa hora, o PIE de este curso en horas no lectivas o con otro curso', k: 'g-rojo' },
  OTRO: { n: 'Otras PIE en aula de recursos', d: 'Equipo PIE en aula de recursos con otro curso', k: 'g-gris' }
};
export const ORDEN_G = { PIE_CURSO: 0, PIE_AR: 1, CONV: 2, DOC: 3, OTRO: 4 };
export const esPIE = f => /pie/i.test(f.estamento || '') || /pie/i.test(f.departamento || '') || /\bpie\b/i.test(f.cargo || '');
export const esProfPIE = f => !!(f && /educadora diferencial|profesor.*diferencial|docente.*pie/i.test(f.cargo || ''));
// Estamentos y ciclos de un funcionario: se guardan separados por coma («Docente,Gestión»); una persona puede tener varios.
export const ESTAMENTOS = ['Docente', 'Asistente', 'Gestión'];
export const CICLOS_FUNC = CICLOS;
const unEst = x => /docente/i.test(x) ? 'Docente' : /pie|asist/i.test(x) ? 'Asistente' : /gesti/i.test(x) ? 'Gestión' : '';
export const estamentos = f => [...new Set(String((f && f.estamento) || '').split(',').map(unEst).filter(Boolean))].sort((a, b) => ESTAMENTOS.indexOf(a) - ESTAMENTOS.indexOf(b));
export const tieneEst = (f, e) => estamentos(f).includes(e);
export const ciclosFunc = f => ciclosLista(f && f.ciclo);
export const cubreCiclos = f => ciclosLista(f && f.cubre_ciclos);
/** Licencia médica vigente en la fecha (o null). */
export const licenciaDe = (fid, fecha) => all('ausencias').find(a => a.func_id === fid && a.tipo === 'LICENCIA' && ausActiva(a, fecha)) || null;
export const profPieDe = c => (c && c.profesor_pie_id && get('funcionarios', c.profesor_pie_id)) ? c.profesor_pie_id : '';
export const cursosProfPieDe = fid => fid ? all('cursos').filter(c => c.profesor_pie_id === fid).sort((a, b) => a.orden - b.orden) : [];
/** Equipo PIE de un curso: profesor/a PIE titular, resto del equipo anotado en Cursos y quienes tienen bloques CODOC/AULAREC. */
export function equipoCurso(c) {
  const ids = [], add = x => { const q = idPersona(x); if (q && !ids.includes(q)) ids.push(q); };
  if (c && c.profesor_pie_id) add(c.profesor_pie_id);
  String((c && c.equipo_pie_ids) || '').split(',').forEach(x => x.trim() && add(x.trim()));
  if (c && c.id) for (const b of all('bloques')) if (b.curso_id === c.id && !electivoDe(b) && (b.tipo === 'CODOC' || b.tipo === 'AULAREC') && b.func_id) { const f = get('funcionarios', b.func_id); if (f && esPIE(f)) add(b.func_id); }
  return ids;
}
export const restoEquipoPie = c => equipoCurso(c).filter(id => id !== (c && c.profesor_pie_id));
/** Electivos de 3° y 4° medio: los cursos se desarman y el PIE acompaña al electivo completo, no a un curso.
 * El docente y el PIE de un electivo comparten la unidad «E<n>·<nombre>» (detalle «… Electivo 1 · Física»). */
export const electivoDe = b => { const m = /electivo\s*(\d)\s*·\s*(.+?)\s*$/i.exec(String(b.detalle || '')); return m ? 'E' + m[1] + '·' + m[2].trim() : ''; };
/** Unidad que se cubre: el curso o, en un electivo, el electivo. */
export const unidadBloque = b => b.curso_id || electivoDe(b);
/** Marcador de electivo en la grilla de un curso (sin docente: «Electivo 3»): el curso se desarma a esa hora. */
export const esMarcaElectivo = b => b.tipo === 'CLASE' && !b.func_id && /^\s*electivo\s*\d\s*$/i.test(String(b.detalle || ''));
/** Electivos que se dictan en ese tramo: [{ unidad, num, nombre, docentes: [func_id], pie: [func_id] }] */
export function electivosEn(dia, ini, fin) {
  const A = tmin(ini), B = tmin(fin), m = new Map();
  for (const b of all('bloques')) {
    if (+b.dia !== +dia || tmin(b.ini) >= B || tmin(b.fin) <= A || !b.func_id) continue;
    const u = electivoDe(b); if (!u) continue;
    const r = m.get(u) || { unidad: u, num: +u.slice(1, 2), nombre: u.split('·')[1], docentes: [], pie: [] };
    const l = b.tipo === 'CLASE' ? r.docentes : (b.tipo === 'CODOC' || b.tipo === 'AULAREC') ? r.pie : null;
    if (l && !l.includes(b.func_id)) l.push(b.func_id); m.set(u, r);
  }
  return [...m.values()].sort((x, y) => x.num - y.num || String(x.nombre).localeCompare(String(y.nombre), 'es'));
}
/** Qué tiene cada curso del ciclo en ese tramo: [{ curso, clases: [{ materia, docentes: [func_id], pie: [func_id], electivo }] }] */
export function cicloEn(ciclo, dia, ini, fin) {
  const A = tmin(ini), B = tmin(fin), cObj = normCiclo(ciclo) || ciclo;
  return all('cursos').filter(c => cicloCurso(c) === cObj).sort((a, b) => a.orden - b.orden).map(c => {
    const bs = all('bloques').filter(b => b.curso_id === c.id && +b.dia === +dia && tmin(b.ini) < B && tmin(b.fin) > A), clases = [];
    for (const b of bs.filter(b => b.tipo === 'CLASE')) {
      if (esMarcaElectivo(b)) { if (!clases.some(x => x.electivo)) clases.push({ materia: String(b.detalle).trim(), docentes: [], pie: [], electivo: 1 }); continue; }
      const ya = clases.find(x => x.b && x.b.detalle === b.detalle); if (ya) { if (b.func_id && !ya.docentes.includes(b.func_id)) ya.docentes.push(b.func_id); continue; }
      clases.push({ b, materia: b.detalle, docentes: b.func_id ? [b.func_id] : [], pie: [] });
    }
    const pie = []; for (const b of bs) if (b.tipo === 'CODOC' && b.func_id && !pie.includes(b.func_id)) pie.push(b.func_id);
    if (clases.length) clases[0].pie = pie; else if (pie.length) clases.push({ materia: '', docentes: [], pie });
    return { curso: c.id, clases };
  });
}
const esUnidadElectivo = u => /^E\d·/.test(u || '');
/** ¿Quién puede cubrir el tramo ini–fin del curso? Presentes, sin otra cobertura en ese tramo, clasificados por prioridad. */
export function candidatos(fecha, ini, fin, curso) {
  const d = dow(fecha), A = tmin(ini), B = tmin(fin), aus = ausenciasDe(fecha), cnt = conteoMes(fecha), dur = B - A;
  const fuera = new Set(aus.filter(a => enJornada(a.jornada, ini, fin)).map(a => a.func_id).filter(Boolean));
  // Reemplazo contratado (una persona todo el período): mientras dure, quien reemplaza toma el horario de la persona ausente,
  // así aparece disponible donde ella lo habría estado (y ocupada donde ella tenía clases).
  const sust = {}, titular = {};
  for (const a of aus) if (a.func_id && modoReemp(a) === 'contratado') { const r = idPersona(cob(a)['*|*']); if (r && r !== a.func_id && r !== NO_REQUIERE) { sust[a.func_id] = r; titular[r] = a.func_id; } }
  const quien = id => sust[id] || id;
  const ocupados = new Set(); // ya asignados a cubrir en un tramo que se traslapa
  // ocupados a esa hora: reemplazos ya asignados (en cualquier curso), actividades permanentes y reservas
  for (const u of usosDe(fecha, A, B)) ocupados.add(u.id);
  const por = {}, equipo = new Set(), ensena = new Set(), liberado = new Set();
  const esEl = esUnidadElectivo(curso), uni = b => esEl ? electivoDe(b) === curso : (b.curso_id === curso && !electivoDe(b));
  const c0 = curso && !esEl ? get('cursos', curso) : null, profPieId = c0 ? (c0.profesor_pie_id || '') : '';
  if (c0) for (const x of equipoCurso(c0)) equipo.add(quien(x)); // PIE del curso (o del electivo)
  for (const b0 of all('bloques')) {
    const b = sust[b0.func_id] ? { ...b0, func_id: sust[b0.func_id] } : b0; // el bloque de quien está con reemplazo contratado es de quien reemplaza
    if (curso && uni(b) && (b.tipo === 'CODOC' || b.tipo === 'AULAREC')) equipo.add(b.func_id);
    if (curso && b.tipo === 'CLASE' && (esEl ? electivoDe(b) === curso : b.curso_id === curso)) ensena.add(b.func_id); // le hace clases a ese curso (punto verde)
    if (+b.dia !== d || tmin(b.ini) >= B || tmin(b.fin) <= A) continue;
    if (b.tipo === 'CLASE' && cursoSinClases(b.curso_id, fecha, b.ini, b.fin)) { liberado.add(b.func_id); (por[b.func_id] = por[b.func_id] || []); continue; } // su curso no tiene clases: queda libre
    (por[b.func_id] = por[b.func_id] || []).push(b);
  }
  // Quién aparece (todas las personas deben estar libres de clases, reuniones y turnos en TODO el tramo):
  //  verde: PIE que acompaña a este curso a esa hora · amarillo: PIE del curso en aula de recursos
  //  rojo: docente cuyo curso no tiene clases, o PIE del curso en horas no lectivas o acompañando a otro curso
  //  gris: otra PIE en aula de recursos. Docentes y profesionales solo en horas no lectivas NO aparecen.
  const out = [];
  for (const id in por) {
    if (fuera.has(id)) continue;
    const tit = titular[id] ? get('funcionarios', titular[id]) : null; // quien reemplaza puede no estar en Funcionarios: se usa su nombre
    const bs = por[id], f = get('funcionarios', id) || (tit ? { id, nombre: id } : null); if (!f || ocupados.has(f.id)) continue;
    const solapa = b => Math.min(tmin(b.fin), B) - Math.max(tmin(b.ini), A), pie = esPIE(f) || (!!tit && esPIE(tit)), delEquipo = !!curso && equipo.has(id);
    const enEste = b => (b.tipo === 'CODOC' || b.tipo === 'AULAREC') && !!curso && uni(b);
    const otro = bs.filter(b => !LIBRES.has(b.tipo) && !enEste(b)); // lo que la ocupa fuera de este curso en el tramo
    let g = '', donde = '';
    if (pie && !otro.length && bs.some(b => b.tipo === 'CODOC' && enEste(b) && solapa(b) >= Math.min(20, dur))) g = 'PIE_CURSO';
    else if (pie && delEquipo && !otro.length && bs.some(b => b.tipo === 'AULAREC')) g = 'PIE_AR';
    else if (pie && delEquipo && otro.every(b => b.tipo === 'CODOC')) { g = 'DOC'; donde = otro.length ? 'con ' + [...new Set(otro.map(unidadBloque))].join(', ') : 'no lectivo'; }
    else if (!pie && liberado.has(id) && !otro.length) g = 'DOC';
    else if (pie && !otro.length && bs.some(b => b.tipo === 'AULAREC')) g = 'OTRO';
    if (!g) continue;
    out.push({ id, nombre: nombreCompleto(f), grupo: g, reemplaza: tit ? nombreCompleto(tit) : '', tipo: liberado.has(id) ? 'LIBERADO' : bs.some(b => b.tipo === 'NOLECT') ? 'NOLECT' : 'AULAREC', liberado: liberado.has(id) && !pie ? 1 : 0, pieCurso: g === 'DOC' && pie ? 1 : 0, esProfPie: (!!profPieId && id === profPieId) ? 1 : 0, donde, ensena: ensena.has(id), n: cnt[f.id] || 0 });
  }
  // equipo de convivencia / orientación: disponible para tomar cursos de los ciclos indicados (columna cubre_ciclos)
  const ciclo = esEl ? 'E-Media' : curso ? cicloCurso(get('cursos', curso)) : '';
  if (ciclo) for (const f of all('funcionarios')) {
    if (!f.cubre_ciclos || por[f.id] || fuera.has(f.id) || ocupados.has(f.id) || out.some(x => x.id === f.id)) continue;
    if (cubreCiclos(f).includes(ciclo)) out.push({ id: f.id, nombre: nombreCompleto(f), grupo: 'CONV', tipo: 'CONV', ensena: false, esProfPie: 0, n: cnt[f.id] || 0 });
  }
  return out.sort((x, y) => ORDEN_G[x.grupo] - ORDEN_G[y.grupo] || (y.esProfPie - x.esProfPie) || x.n - y.n || porApellido(x.id, y.id));
}
/** Modo de reemplazo de un período: '' (por curso o por día), 'contratado' (una persona todo el período) o 'sin-reemplazo'. */
export const modoReemp = a => cob(a)['*|modo'] || '';
/** Resumen del día. `aus` son las ausencias que requieren gestión en «Hoy»; `sinAccion`, las resueltas para todo el período
 * (reemplazo contratado o licencia que no requiere reemplazo); `todas`, ambas (para el parte diario). */
export function resumenDia(fecha) {
  const todas = ausenciasDe(fecha), aus = todas.filter(a => !modoReemp(a)), sinAccion = todas.filter(a => modoReemp(a)); let af = 0, cu = 0;
  for (const a of aus) for (const x of afectados(a, fecha)) { af++; if (x.cubre) cu++; }
  return { aus, sinAccion, todas, afectados: af, cubiertos: cu, eventos: eventosDe(fecha) };
}

// ---------- eventos ----------
/** Minuto de inicio del evento para ordenarlo por hora (`e.hora`, o la menor hora de `e.detalle`, o una hora al inicio del título); -1 si no tiene horario. */
export function horaInicio(e) {
  if (!e) return -1;
  const deTexto = s => {
    const m = /(\d{1,2})[:.](\d{2})/.exec(String(s || ''));
    if (!m) return NaN;
    const h = +m[1], mi = +m[2];
    return h <= 23 && mi <= 59 ? h * 60 + mi : NaN;
  };
  const h0 = deTexto(e.hora);
  if (!isNaN(h0)) return h0;
  if (e.detalle) {
    let min = Infinity;
    for (const i of parseDetalle(e.detalle)) {
      if (i.sub !== undefined || !i.hora) continue;
      const m = deTexto(i.hora);
      if (!isNaN(m) && m < min) min = m;
    }
    if (min < Infinity) return min;
  }
  const ht = /^(\d{1,2})[:.](\d{2})\b/.exec(String(e.titulo || '').trim());
  if (ht && +ht[1] <= 23 && +ht[2] <= 59) return +ht[1] * 60 + +ht[2];
  return -1;
}
export function eventosDe(fecha) {
  // primero las actividades sin horario, luego por hora de inicio (propia o del detalle)
  const o = { MANANA: 0, AMBAS: 1, TARDE: 2 };
  return all('eventos').filter(e => e.fecha === fecha).sort((a, b) => (horaInicio(a) - horaInicio(b)) || (o[jornadaEv(a)] - o[jornadaEv(b)]) || String(a.titulo).localeCompare(String(b.titulo)));
}
const RE_ROM = /\b(iv|iii|ii|i)(?=\s*°?\s*medio)/g;
const ROM_NUM = { i: 1, ii: 2, iii: 3, iv: 4 };
const CICLO_ALIAS = {
  'E-Parvularia': /\b(e[.\-\s]*parvularia|ed(?:ucacion)?\s*parvularia|parvulos?|pre\s*basica)\b/,
  'Primer-Ciclo': /\b(primer[-\s]*ciclo|1°\s*ciclo(?:\s*basico)?|1°\s*y\s*2°\s*ciclos?)\b/,
  'Segundo-Ciclo': /\b(segundo[-\s]*ciclo|2°\s*ciclo(?:\s*basico)?|1°\s*y\s*2°\s*ciclos?)\b/,
  'E-Media': /\b(e[.\-\s]*media|ed(?:ucacion)?\s*media|ensenanza\s*media)\b/
};
export function textoAfectaCurso(texto, curso) {
  if (!texto || !curso) return false;
  const t = norm(texto).replace(RE_ROM, m => ROM_NUM[m]);
  if (!t) return false;
  if (t === 'todos' || t === 'todas' || /\b(todos los cursos|todos los ciclos|todo el colegio|todos los niveles|todos los estudiantes)\b/.test(t)) return true;
  const cid = norm(curso.id), corto = norm(cursoCorto(curso.id));
  if (t.includes(cid)) return true;
  if (corto && new RegExp(`(?:^|[^a-z0-9°])${corto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9°])`).test(t)) return true;
  const mp = /^(pre\s*kinder|kinder)\s+([a-d])$/.exec(cid);
  if (mp) {
    if (mp[1].startsWith('pre')) { if (/\b(pre\s*kinder|pk|nt1)\b/.test(t) && !/\bpre\s*kinder\s+[a-d]\b/.test(t)) return true; }
    else if (/(?<!pre\s)(?<!pre)\bkinder\b|\bnt2\b/.test(t) && !/(?<!pre\s)\bkinder\s+[a-d]\b/.test(t)) return true;
  }
  const mb = /^(\d)\s*°\s*(basico|medio)\s+([a-d])$/.exec(cid);
  if (mb) {
    const [, n, niv] = mb;
    if (new RegExp(`\\b${n}\\s*°?\\s*${niv}s?(?!\\s+[a-d]\\b)\\b`).test(t)) return true;
    if (niv === 'medio' && new RegExp(`\\b${n}\\s*°\\s*(?:y|a)\\s*\\d\\s*°\\s*medios?\\b`).test(t)) return true;
    if (niv === 'basico' && new RegExp(`\\b${n}\\s*°\\s*(?:y|a)\\s*\\d\\s*°\\s*basicos?\\b`).test(t)) return true;
  }
  const cic = cicloCurso(curso);
  return !!(cic && CICLO_ALIAS[cic] && CICLO_ALIAS[cic].test(t));
}
export function eventoAfectaCurso(e, curso) {
  return cursosEvento(e).has(curso.id);
}
export function rangoHoras(e) { // "09:00-10:30" -> [min,min]; sin hora: la jornada indicada o el día completo
  const m = /(\d{1,2}:\d{2})\s*[-–a]\s*(\d{1,2}:\d{2})/.exec(e.hora || '');
  if (m) return [tmin(m[1]), tmin(m[2])];
  const u = /(\d{1,2}:\d{2})/.exec(e.hora || ''); if (u) return [tmin(u[1]), tmin(u[1]) + 60];
  return e.jornada === 'MANANA' ? [480, 825] : e.jornada === 'TARDE' ? [840, 1140] : [480, 1140];
}
// ---------- lugares y cursos de cada línea del detalle ----------
/** Id del espacio que nombra un texto (su nombre o su id), o '' si no es un espacio de la base. */
export function espacioDeTexto(t) { const k = norm(t); if (!k) return ''; const s = all('espacios').find(x => norm(x.nombre) === k || norm(x.id) === k); return s ? s.id : ''; }
const conHora = h => /\d{1,2}:\d{2}/.test(h || '');
/** Espacios que ocupa un evento: el de su ficha y el lugar de cada línea del detalle, con el horario
 * de la línea o, si no tiene, el del evento. [{ id, a, b, t: con horario explícito }] */
export function usosEspacio(e) {
  const out = [], add = (id, hora) => { if (!id) return; const [a, b] = rangoHoras({ hora: conHora(hora) ? hora : e.hora }); if (!out.some(u => u.id === id && u.a === a && u.b === b)) out.push({ id, a, b, t: conHora(hora) || conHora(e.hora) }); };
  for (const id of String(e.espacio_id || '').split(',').map(x => x.trim()).filter(Boolean)) add(id, '');
  if (e.detalle) for (const i of parseDetalle(e.detalle)) if (i.sub === undefined && i.lugar) add(espacioDeTexto(i.lugar), i.hora);
  return out;
}
/** Cursos que nombra un texto ("2° MEDIO A", "Primer-Ciclo", "Todos"). */
export const cursosDeTexto = t => norm(t) ? all('cursos').filter(c => textoAfectaCurso(t, c)) : [];
/** Cursos de un evento: los de su ficha, los de cada línea/subsección del detalle y (salvo externas) los que nombra el título. */
export function cursosEvento(e, sinTitulo) {
  const its = e.detalle ? parseDetalle(e.detalle) : [], sec = seccionDe(e);
  const ts = [
    e.cursos,
    !sinTitulo && sec !== 'EXTERNA' ? e.titulo : '',
    ...its.map(i => i.sub !== undefined ? i.sub : (i.curso || i.act))
  ].filter(Boolean);
  const ids = new Set(); for (const t of ts) for (const c of cursosDeTexto(t)) ids.add(c.id); return ids;
}
const RE_EVAL = /\b(evaluacion(es)?|pruebas?|control(es)?|ensayos?|simce|paes|examen(es)?|disertacion(es)?|interrogacion(es)?)\b/;
export const esEvaluacion = e => RE_EVAL.test(norm(e.titulo)) && !/evaluacion docente|calendario (de )?ev/.test(norm(e.titulo));
/** Jornada de un evento, calculada de su horario o del de sus líneas (no se guarda): MANANA, TARDE o AMBAS. */
export function jornadaEv(e) {
  const rs = [e.hora, ...(e.detalle ? parseDetalle(e.detalle).filter(i => i.sub === undefined).map(i => i.hora) : [])].filter(conHora).map(h => rangoHoras({ hora: String(h).replace('.', ':') }));
  return !rs.length ? 'AMBAS' : rs.every(([, b]) => b <= 840) ? 'MANANA' : rs.every(([a]) => a >= 840) ? 'TARDE' : 'AMBAS';
}
/** Columnas que los eventos ya no usan: la jornada sale de la hora; área y «nota especial» son la sección; el responsable se quitó. */
export const EV_SIN = ['jornada', 'responsable', 'area', 'especial'];
const sinCols = o => { const r = { ...o }; for (const k of EV_SIN) delete r[k]; return r; };
/** Al guardar un evento: los cursos y espacio_id salen de las líneas del detalle (manteniendo referencias por ID). */
export function completarEvento(o) {
  const it = parseDetalle(o.detalle).filter(i => i.sub === undefined);
  const cursos = [...new Set(it.map(i => String(i.curso || '').trim()).filter(Boolean))].join(', ');
  const espIds = [...new Set(it.map(i => espacioDeTexto(i.lugar)).filter(Boolean))].join(',');
  return { ...sinCols(o), cursos, espacio_id: espIds };
}
/** Choques de un evento con espacios ocupados (otros eventos, actividades fijas, clases y reservas) (RF-4.3). */
export function colisiones(e) {
  if (!e.fecha) return [];
  const us = usosEspacio(e); if (!us.length) return [];
  const d = dow(e.fecha), out = [], add = t => { if (!out.includes(t)) out.push(t); }, otros = all('eventos').filter(o => o.id !== e.id && o.fecha === e.fecha).map(o => [o, usosEspacio(o)]);
  for (const u of us) {
    const nom = nombreEspacio(u.id) || u.id;
    for (const [o, vs] of otros) for (const v of vs) if (v.id === u.id && v.a < u.b && v.b > u.a) add(`${nom}: ${o.titulo} (${o.hora || hhmmM(v.a) + '–' + hhmmM(v.b)})`);
    for (const m of all('matriz')) if (m.sala_id === u.id && +m.dia === d && vigente(m, e.fecha) && tmin(m.ini) < u.b && tmin(m.fin) > u.a) add(`${nom}: ${m.titulo} (actividad fija ${m.ini}–${m.fin})`);
    for (const b of all('bloques')) if (salaDeBloque(b) === u.id && +b.dia === d && b.tipo === 'CLASE' && tmin(b.ini) < u.b && tmin(b.fin) > u.a && !cursoSinClases(b.curso_id, e.fecha, b.ini, b.fin)) add(`${nom}: clase ${[nombreCurso(b.curso_id), b.detalle].filter(Boolean).join(' ')} (${b.ini}–${b.fin})`);
    for (const r of all('reservas')) if (r.fecha === e.fecha && r.espacio_id === u.id && tmin(r.ini) < u.b && tmin(r.fin) > u.a) add(`${nom}: reservado ${[r.curso_id || r.grupo, r.actividad || r.asignatura].filter(Boolean).join(' ')} (${r.ini}–${r.fin})`);
  }
  return out;
}
/** Cursos del evento que ese día tienen una evaluación (prueba, control, ensayo, SIMCE…) en otro evento. */
export function evaluacionesCruzadas(e) {
  if (!e.fecha) return [];
  const mios = cursosEvento(e, true); if (!mios.size) return [];
  const out = [];
  for (const o of all('eventos')) if (o.id !== e.id && o.fecha === e.fecha && esEvaluacion(o)) {
    const c = [...cursosEvento(o)].filter(x => mios.has(x)); if (!c.length) continue;
    out.push(`${c.length > 3 ? c.length + ' cursos' : c.map(nombreCurso).join(', ')} tiene${c.length > 1 ? 'n' : ''} ${o.titulo}${o.hora ? ' (' + o.hora + ')' : ''}`);
  }
  return out;
}
export function nombreEspacio(id) { const s = get('espacios', id); return s ? s.nombre : ''; }
// ---------- nombres de personas: columnas separadas nombres / apellidos (con compatibilidad para texto completo) ----------
export function nombreCompleto(f) {
  if (!f) return '';
  if (typeof f === 'string') return persona(f);
  const n = [f.nombres, f.apellidos].filter(Boolean).join(' ').trim();
  return n || String(f.nombre || '').trim();
}
let idxNom = null, idxRef = null, idxLen = -1, idxCorto = null, idxCortoRef = null;
function funcDeNombre(n) {
  const fs = all('funcionarios');
  if (fs !== idxRef || fs.length !== idxLen) {
    idxNom = new Map();
    for (const f of fs) {
      const c = nombreCompleto(f); if (c) idxNom.set(norm(c), f);
      if (f.nombre) idxNom.set(norm(f.nombre), f);
      if (f.apellidos && f.nombres) idxNom.set(norm(f.apellidos + ' ' + f.nombres), f);
    }
    idxRef = fs; idxLen = fs.length; idxCorto = null;
  }
  const k = norm(n); if (idxNom.has(k)) return idxNom.get(k);
  if (!idxCorto || idxRef !== idxCortoRef) { idxCorto = new Map(); idxCortoRef = idxRef; for (const f of fs) { const c = norm(nombreCorto(f)); if (c) idxCorto.set(c, idxCorto.has(c) ? null : f); } }
  return idxCorto.get(k) || undefined;
}
const RE_PERSONA = /^[\p{L}.'´ ]+$/u; // solo letras: no se tocan textos como "Inspectoría + Guía" o "Ana Pérez / Luis Soto"
// «San Martín», «Del Carmen», «De la Fuente»: la partícula va unida a la palabra siguiente (un solo apellido o nombre).
const PARTICULAS = new Set(['san', 'santa', 'de', 'del', 'la', 'las', 'los', 'van', 'von', 'mac', 'mc']);
function juntarParticulas(w) { const out = []; let pre = ''; for (const x of w) { if (PARTICULAS.has(norm(x))) { pre += x + ' '; continue; } out.push(pre + x); pre = ''; } if (pre) out.push(pre.trim()); return out; }
export function splitNombre(n, est) {
  const s0 = String(n || '').trim(); if (!s0) return { nombres: '', apellidos: '' };
  const s = s0 === s0.toUpperCase() && /\p{Lu}{3}/u.test(s0) ? tituloCaso(s0) : s0;
  const p = juntarParticulas(s.split(/\s+/).filter(Boolean));
  if (p.length < 2) return { nombres: s, apellidos: '' };
  const nAp = p.length >= 3 ? 2 : 1;
  if (/docente/i.test(est || '')) return { nombres: p.slice(nAp).join(' '), apellidos: p.slice(0, nAp).join(' ') };
  return { nombres: p.slice(0, p.length - nAp).join(' '), apellidos: p.slice(p.length - nAp).join(' ') };
}
export function partesNombre(n) {
  const s0 = String(n || '').trim(); if (!s0) return null;
  const s = s0 === s0.toUpperCase() && /\p{Lu}{3}/u.test(s0) ? tituloCaso(s0) : s0;
  if (!RE_PERSONA.test(s)) return null;
  const p = juntarParticulas(s.split(/\s+/)), f = funcDeNombre(s0); if (p.length < 2 || p.length > 7) return null;
  if (f && (f.nombres || f.apellidos) && norm(nombreCompleto(f)) === norm(s0)) {
    const n1 = juntarParticulas(String(f.nombres || '').trim().split(/\s+/).filter(Boolean))[0] || p[0];
    const a1 = juntarParticulas(String(f.apellidos || '').trim().split(/\s+/).filter(Boolean))[0] || p[1];
    return { nombre: n1, apellido: a1 };
  }
  if (f && tieneEst(f, 'Docente') && norm(f.nombre) === norm(s0)) return { nombre: p[p.length > 2 ? 2 : 1], apellido: p[0] };
  return { nombre: p[0], apellido: p.length >= 4 ? p[p.length - 2] : p[1] };
}
/** Valores que pueden ser un ID de funcionario ("F80") o un texto libre ("Reemplazante externo"). */
export const esIdF = v => /^F\d+$/.test(String(v || '').trim());
/** Ficha por correo institucional (las filas escritas a mano en la planilla pueden usar el correo en vez del código). */
export function fichaDeCorreo(v) { const s = String(v || '').trim().toLowerCase(); return s.includes('@') ? all('funcionarios').find(f => String(f.email || '').trim().toLowerCase() === s) || null : null; }
export function persona(v) { if (v && typeof v === 'object') return nombreCompleto(v); const s = String(v || '').trim(); if (esIdF(s)) { const f = get('funcionarios', s); return f ? nombreCompleto(f) : s; } const c = fichaDeCorreo(s); return c ? nombreCompleto(c) : s; }
/** ID de la persona si está en la nómina (por ID o por nombre exacto); si no, el mismo texto. */
export function idPersona(v) { const s = String(v || '').trim(); if (!s || esIdF(s)) return s; const c = fichaDeCorreo(s); if (c) return c.id; const f = funcDeNombre(s); return f ? f.id : s; }
export function nombreCorto(n) {
  if (n && typeof n === 'object') {
    if (n.nombres || n.apellidos) {
      const n1 = juntarParticulas(String(n.nombres || '').trim().split(/\s+/).filter(Boolean))[0] || '';
      const a1 = juntarParticulas(String(n.apellidos || '').trim().split(/\s+/).filter(Boolean))[0] || '';
      return [n1, a1].filter(Boolean).join(' ') || String(n.nombre || '');
    }
    n = n.nombre || n.id || '';
  }
  const s = String(n || '').trim();
  if (esIdF(s)) { const f = get('funcionarios', s); if (f && (f.nombres || f.apellidos)) return nombreCorto(f); }
  const c = s.includes('@') ? fichaDeCorreo(s) : null;
  if (c && (c.nombres || c.apellidos)) return nombreCorto(c);
  const txt = persona(s), f = funcDeNombre(txt);
  if (f && (f.nombres || f.apellidos) && (norm(nombreCompleto(f)) === norm(txt) || norm(f.nombre || '') === norm(txt))) return nombreCorto(f);
  const q = partesNombre(txt); return q ? `${q.nombre} ${q.apellido}` : String(txt || '');
}
/** Clave para ordenar por primer apellido (y luego primer nombre). */
export function claveApellido(n) {
  if (n && typeof n === 'object') {
    if (n.apellidos || n.nombres) return norm((n.apellidos || '') + ' ' + (n.nombres || ''));
    n = n.nombre || n.id || '';
  }
  const s = String(n || '').trim();
  if (esIdF(s)) { const f = get('funcionarios', s); if (f && (f.apellidos || f.nombres)) return claveApellido(f); }
  const c = s.includes('@') ? fichaDeCorreo(s) : null;
  if (c && (c.apellidos || c.nombres)) return claveApellido(c);
  const txt = persona(s), f = funcDeNombre(txt);
  if (f && (f.apellidos || f.nombres)) return claveApellido(f);
  const q = partesNombre(txt); return norm(q ? q.apellido + ' ' + q.nombre : txt);
}
export const porApellido = (a, b) => claveApellido(a).localeCompare(claveApellido(b), 'es');
export function tituloCaso(s) { return String(s || '').toLowerCase().replace(/(^|[\s.\-/(])([a-záéíóúñ])/g, (m, a, b) => a + b.toUpperCase()); }

// ---------- cumpleaños (en 04_Funcionarios.cumpleanos = MM-DD, con respaldo legacy de 09_Cumpleanos) ----------
export function parseCumple(s) {
  const t = String(s || '').trim(); if (!t) return null;
  let m = /^(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) { const mes = +m[1], dia = +m[2]; return mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 ? { mes, dia } : null; }
  m = /^(\d{1,2})\/(\d{1,2})$/.exec(t);
  if (m) { const dia = +m[1], mes = +m[2]; return mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 ? { mes, dia } : null; }
  return null;
}
export const fmtCumple = (mes, dia) => (+mes >= 1 && +mes <= 12 && +dia >= 1 && +dia <= 31) ? p2(+mes) + '-' + p2(+dia) : '';
export function nombreCumple(c) {
  if (c.func_id && get('funcionarios', c.func_id)) return nombreCorto(c.func_id);
  const n = String(c.nombre || '').trim(); return n && !esIdF(n) ? nombreCorto(n) : n || '';
}
/** Cumpleaños entre dos fechas (inclusive), con la fecha concreta en que caen. */
export function cumplesEntre(desde, hasta) {
  const fs = all('funcionarios'), conFunc = new Set(), porMD = new Map(), out = [];
  for (const f of fs) { const p = parseCumple(f.cumpleanos); if (!p) continue; conFunc.add(f.id); const k = p.mes + '-' + p.dia; (porMD.get(k) || porMD.set(k, []).get(k)).push({ id: f.id, func_id: f.id, nombre: nombreCompleto(f), dia: p.dia, mes: p.mes }); }
  for (const c of all('cumpleanos')) {
    const fid = c.func_id || (esIdF(idPersona(c.nombre)) ? idPersona(c.nombre) : '');
    if (fid && conFunc.has(fid)) continue;
    const p = parseCumple(c.mes + '-' + c.dia) || { mes: +c.mes, dia: +c.dia };
    if (!(p.mes >= 1 && p.mes <= 12 && p.dia >= 1 && p.dia <= 31)) continue;
    const k = p.mes + '-' + p.dia; (porMD.get(k) || porMD.set(k, []).get(k)).push({ ...c, mes: p.mes, dia: p.dia });
  }
  for (let f = desde; f <= hasta; f = addDias(f, 1)) {
    const m = +f.slice(5, 7), d = +f.slice(8), list = porMD.get(m + '-' + d) || [];
    for (const c of list) out.push({ ...c, fecha: f });
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || porApellido(a.func_id || a.nombre, b.func_id || b.nombre));
}
/** Posibles duplicados en un mismo día (p. ej. "SIMCE 2° MEDIO" / "SIMCE II° MEDIO"). Devuelve ids de los repetidos. */
export function duplicados(evs) {
  const clave = t => norm(t).replace(/\b(iv|iii|ii|i)(?=\s*°|\s*medio)/g, m => ({ i: 1, ii: 2, iii: 3, iv: 4 }[m])).replace(/[^a-z0-9]/g, ''), vistos = [], dup = new Set();
  for (const e of evs) { const k = clave(e.titulo); if (k.length >= 4 && vistos.some(v => v === k || (Math.min(v.length, k.length) >= 8 && (v.includes(k) || k.includes(v))))) dup.add(e.id); vistos.push(k); }
  return dup;
}

// ---------- hora visible ----------
/** Hora para mostrar: la del evento o, si no tiene, el rango de horas que aparece en su detalle. */
export function horaVisible(e) {
  if (e.hora) return { txt: String(e.hora).replace('-', '–'), varios: false };
  const t = [...String(e.detalle || '').matchAll(/\b(\d{1,2})[:.](\d{2})\b/g)].map(m => +m[1] * 60 + +m[2]).filter(x => x >= 420 && x <= 1260).sort((a, b) => a - b);
  if (!t.length) return null;
  const f = x => String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
  return { txt: t.length > 1 && t[t.length - 1] !== t[0] ? `${f(t[0])}–${f(t[t.length - 1])}` : f(t[0]), varios: t.length > 1 };
}

// ---------- rutina semanal (matriz fija) en el calendario ----------
const RE_SIN_CLASES = /\b(feriado|interferiado|vacaciones|receso|suspension de clases|sin clases)\b/;
/** Actividades fijas que ocurren en una fecha: solo en semanas lectivas y no en días marcados como feriado. */
export const sinFechas = m => String(m.sin || '').split(',').map(s => s.trim()).filter(Boolean);
/** Si una actividad fija se hace en esa fecha: dentro de su vigencia (desde/hasta) y no quitada solo esa semana (sin). */
export function vigente(m, fecha) { return (!m.desde || fecha >= m.desde) && (!m.hasta || fecha <= m.hasta) && !sinFechas(m).includes(fecha); }
/** Motivo por el que un día no tiene clases ('' si las tiene): fin de semana, fuera del año, receso o un evento «feriado», «sin clases»… */
export function diaSinClases(fecha) {
  if (dow(fecha) > 5) return 'Fin de semana';
  const w = semanaDe(fecha); if (!w) return 'Fuera del año lectivo'; if (!w.num) return w.etiqueta || 'Receso';
  const e = all('eventos').find(e => e.fecha === fecha && RE_SIN_CLASES.test(norm(e.titulo)) && !/^recuperacion\b/.test(norm(e.titulo)));
  return e ? e.titulo : '';
}
export function rutinaDe(fecha, cats) {
  const d = dow(fecha); if (d > 5) return [];
  const w = semanaDe(fecha); if (!w || !w.num) return [];
  if (all('eventos').some(e => e.fecha === fecha && RE_SIN_CLASES.test(norm(e.titulo)) && !/^recuperacion\b/.test(norm(e.titulo)))) return []; // «Recuperación interferiado …» es día con clases
  return all('matriz').filter(m => +m.dia === d && (!cats || cats[m.categoria]) && vigente(m, fecha)).sort((a, b) => tmin(a.ini) - tmin(b.ini));
}

// ---------- eventos: calendario mensual vs. detalle semanal ----------
// Un evento puede ser un hito del calendario MENSUAL (mensual = 'SI', p. ej. "SIMCE II° medio") y además llevar en
// `detalle` lo que ocurre hora a hora, que solo se despliega en la vista semanal, el PDF y el parte diario.
export const enMensual = e => e.mensual === 'SI';
/** Normaliza nombres antiguos de columnas (nota → detalle, tipo → origen) y completa `mensual`. Devuelve null si no cambia. */
export function migrarEvento(e) {
  if (e.nota === undefined && e.tipo === undefined && e.mensual && SECCIONES[e.seccion] && !e.especial && !e.area) return null;
  const o = { ...e };
  if (o.nota !== undefined) { if (!o.detalle) o.detalle = o.nota; delete o.nota; }
  if (o.tipo !== undefined) { if (!o.origen) o.origen = o.tipo; delete o.tipo; }
  if (!o.mensual) o.mensual = /anual/i.test(o.origen || '') ? 'SI' : 'NO';
  if (!SECCIONES[o.seccion] || o.especial || o.area) { o.seccion = seccionDe(o); o.especial = ''; o.area = ''; } // secciones nuevas: sin «nota especial» ni área
  return o;
}
const claveTitulo = t => norm(t).replace(/\b(iv|iii|ii)(?=\s*°|\s*medio)/g, m => ({ ii: 2, iii: 3, iv: 4 }[m])).replace(/[^a-z0-9]/g, '');
export function mismoTitulo(a, b) {
  const x = claveTitulo(a), y = claveTitulo(b), c = Math.min(x.length, y.length), l = Math.max(x.length, y.length);
  // un nombre contenido en el otro solo cuenta si no es un fragmento demasiado corto (evita unir "1° Ciclo" con "Autocuidado HPV1 - 1° Ciclo")
  return x.length >= 4 && (x === y || (c >= 6 && (x.includes(y) || y.includes(x)) && (c >= 10 || c / l >= 0.4)));
}
/** Pares [evento del mensual, actividad solo semanal] del mismo día con título equivalente: la misma cosa registrada dos veces. */
export function paresDuplicados() {
  const porDia = {}; for (const e of all('eventos')) (porDia[e.fecha] = porDia[e.fecha] || []).push(e);
  const pares = [];
  for (const f in porDia) {
    const an = porDia[f].filter(enMensual), se = porDia[f].filter(e => !enMensual(e)), usados = new Set();
    for (const a of an) { const b = se.find(x => !usados.has(x.id) && mismoTitulo(a.titulo, x.titulo)); if (b) { usados.add(b.id); pares.push([a, b]); } }
  }
  return pares.sort((x, y) => x[0].fecha.localeCompare(y[0].fecha));
}
/** Une un par: queda el hito del mensual (con su título) y recibe la hora, el detalle y los datos de la actividad semanal. */
export function fusionar(a, b) {
  const hora = a.hora || b.hora || '', lineas = [...new Set([a.detalle, b.detalle].filter(Boolean).flatMap(n => String(n).split('\n')))];
  return { ...sinCols(a), mensual: 'SI', hora, detalle: lineas.join('\n'),
    espacio_id: a.espacio_id || b.espacio_id || '', cursos: a.cursos || b.cursos || '',
    seccion: esEspecial(a) || esEspecial(b) ? 'INFO' : seccionDe(b), origen: 'Calendario anual + semanal' };
}

// ---------- secciones de las actividades (calendario mensual y Semana) ----------
// Una sola marca por actividad. Información (antes «Nota especial») va en rojo bajo la fecha, junto a cumpleaños y feriados;
// UTP, PIE, Colegio (convivencia, ACLE y dirección) y Externa son actividades con funcionarios, cada una con su color.
export const SECCIONES = { INFO: 'Información', ESTUDIANTES: 'Estudiantes', UTP: 'UTP', PIE: 'PIE', COLEGIO: 'Colegio', EXTERNA: 'Externa' };
export const ORDEN_SEC = Object.keys(SECCIONES);
/** Actividad con funcionarios (fila «Actividades funcionarios» de la Semana). */
export const esFunc = sec => sec === 'UTP' || sec === 'PIE' || sec === 'COLEGIO' || sec === 'EXTERNA';
/** Información (antes «Nota especial»): plazos, feriados, cambios de horario. */
export const esEspecial = e => seccionDe(e) === 'INFO';
/** Fila de la Semana donde va cada sección. */
export const barraDe = sec => sec === 'INFO' ? 'INFO' : sec === 'ESTUDIANTES' ? 'ESTUDIANTES' : 'FUNCIONARIOS';
const AREA_SEC = { PIE: 'PIE', Convivencia: 'COLEGIO', ACLE: 'COLEGIO', Direccion: 'COLEGIO', 'Dirección': 'COLEGIO' };
const RE_FERIADO = /\b(feriado|interferiado)\b/;
export const RE_NOTA = /\b(plazo|cambio de horario|horario de salida|horarios de salida|jornada reducida|salida anticipada|suspension de clases|sin clases|feriado|interferiado|ultimo dia de clases|termino de clases|receso)\b/;
const RE_EXT = /\b(red (de )?(directores|utp|pie|ingles|colegios|cra)|red utp|red directores|slep|seremi|mineduc|deprov|comision local|seminario|jornada (pme|usm)|microcentro)\b/;
const RE_FUNC = /\b(consejo|coordinador|acompanamiento|autocuidado|capacitacion|calendario (de )?ev|cierre (de )?(notas|actas)|plazo|revision (de )?libro|informes? de|calificacion|planificacion|equipo de gestion|eq\.? gestion|docentes?|profes\b|ingreso profesores|asistentes de la educacion|dia del profesor|evaluacion docente|hito entrega)/;
/** Sección de un evento. Las antiguas (estudiantes / funcionarios por área / externas + marca de nota especial) se traducen
 * a las nuevas; si no tiene ninguna, se deduce de su origen y su título. */
export function seccionDe(e) {
  if (SECCIONES[e.seccion] && !e.especial && !e.area) return e.seccion; // ya en el formato nuevo
  if (e.especial === 'SI' || e.seccion === 'NOTA') return 'INFO';
  if (SECCIONES[e.seccion] && e.seccion !== 'ESTUDIANTES') return e.seccion;
  const t = norm(e.titulo);
  if ((RE_FERIADO.test(t) || (!e.especial && RE_NOTA.test(t))) && !/^recuperacion\b/.test(t)) return 'INFO'; // como hacía la marca automática de «nota especial»
  let s = e.seccion;
  if (s !== 'ESTUDIANTES' && s !== 'FUNCIONARIOS' && s !== 'EXTERNAS') s = seccionAntigua(e, t);
  if (s === 'NOTA') return 'INFO';
  if (s === 'EXTERNAS') return 'EXTERNA';
  if (s === 'FUNCIONARIOS') return AREA_SEC[e.area] || (/\bpie\b/.test(t) ? 'PIE' : /\bconsejo\b/.test(t) && !/\b(tecnico|evaluacion|notas)\b/.test(t) ? 'COLEGIO' : 'UTP');
  return 'ESTUDIANTES';
}
function seccionAntigua(e, t) {
  const origen = e.origen || e.tipo || '';
  if (origen === 'Reunión externa' || RE_EXT.test(t)) return 'EXTERNAS';
  if (/^calendario (anual \+ )?semanal/i.test(origen)) return 'ESTUDIANTES'; // en la planilla semanal venían bajo "Actividades estudiantes"
  if (/reunion/.test(t) && !/apoderad/.test(t)) return 'FUNCIONARIOS';
  return RE_FUNC.test(t) && !/estudiantes?\b/.test(t.replace(/profes y estudiantes/, '')) ? 'FUNCIONARIOS' : 'ESTUDIANTES';
}
/** Orden dentro de un día (con sort estable, el resto queda por hora): información primero y las externas al final. */
export const ordenSec = e => { const s = seccionDe(e); return s === 'INFO' ? -1 : s === 'EXTERNA' ? 1 : 0; };

// ---------- detalle con subsecciones ----------
// Formato guardado en `detalle` (una línea por elemento, legible en Excel):
//   ## E. Media                         → subsección (separada con una línea sutil). "== E. Media" también se acepta, pero en
//                                          Google Sheets una celda que empieza con "=" se toma como fórmula.
//   08:10 | 2° Medios | Acto | Gimnasio  → hora | curso | actividad | lugar (cualquiera puede ir vacío)
//   08:00 Ingreso estudiantes            → forma simple: hora + actividad
const RE_CICLO = /^(e\.?\s*media|ense[nñ]anza media|(1|2|primer|segundo)\s*[°ºª]?\s*ciclo|primer ciclo|segundo ciclo|p[aá]rvulos?|ed\.?\s*parvularia|educaci[oó]n parvularia|todos los ciclos|b[aá]sica)\b[\s:.-]*/i;
const RE_HORA_INI = /^(\d{1,2}[:.]\d{2}(?:\s*(?:-|–|a)\s*\d{1,2}[:.]\d{2})?)\s*(?:hrs?\.?)?\s*[-–:]?\s*/i;
export function parseDetalle(texto) {
  const out = []; let ciclo = '';
  for (const raw of String(texto || '').split('\n')) {
    const l = raw.trim(); if (!l) continue;
    if (/^(==|##)/.test(l)) { out.push({ sub: l.replace(/^(==|##)\s*/, '') }); ciclo = ''; continue; }
    if (l.includes('|')) { const [hora = '', curso = '', act = '', lugar = ''] = l.split('|').map(x => x.trim()); out.push({ hora: hora.replace('.', ':'), curso, act, lugar }); continue; }
    const mh = RE_HORA_INI.exec(l), hora = mh ? mh[1].replace(/\./g, ':').replace(/\s*(-|–|a)\s*/, '-') : '', resto = mh ? l.slice(mh[0].length) : l;
    const mc = RE_CICLO.exec(resto);
    if (!hora && mc && resto.length - mc[0].length <= 2) { out.push({ sub: resto.replace(/[\s:.-]+$/, '') }); ciclo = ''; continue; } // línea que solo nombra un ciclo
    if (hora && mc && resto.length > mc[0].length) { // "08:00-08:15 E. Media 4° Medio": el ciclo pasa a ser subsección
      const c = mc[0].replace(/[\s:.-]+$/, ''); if (norm(c) !== norm(ciclo)) { out.push({ sub: c }); ciclo = c; }
      out.push({ hora, curso: '', act: resto.slice(mc[0].length).trim(), lugar: '' }); continue;
    }
    out.push({ hora, curso: '', act: resto, lugar: '' });
  }
  return out;
}
export function serializarDetalle(items) {
  return items.map(i => i.sub !== undefined ? (i.sub.trim() ? '## ' + i.sub.trim() : '') : (i.curso || i.lugar) ? [i.hora, i.curso, i.act, i.lugar].map(x => (x || '').trim()).join(' | ') : [i.hora, i.act].map(x => (x || '').trim()).filter(Boolean).join(' '))
    .filter(Boolean).join('\n');
}
/** Texto de un elemento: curso y actividad, con el lugar entre paréntesis después de lo último. */
export function textoItem(i) { const a = [i.curso, i.act].filter(Boolean).join(' · '); return i.lugar ? (a ? `${a} (${i.lugar})` : `(${i.lugar})`) : a; }

// ---------- reuniones fijas agrupadas y talleres ----------
/** Tipo de reunión: consejo de profesores, reunión lineal, trabajo colaborativo PIE, departamento u otra (GEN). */
export function tipoReunion(m) {
  const t = norm(m.titulo);
  return /colaborativo/.test(t) ? 'PIE' : /\b(departamento|depto)\b/.test(t) && !/\bcoordinador/.test(t) ? 'DEPTO' : /\bconsejo\b/.test(t) && !/escolar/.test(t) ? 'CONSEJO' : /\blineal(es)?\b/.test(t) ? 'LINEAL' : 'GEN';
}
/** Sección (estamento) de una reunión fija: trabajo colaborativo → PIE, consejo de profesores → COLEGIO (Dirección), resto → UTP. */
export function seccionFija(m) {
  const t = tipoReunion(m);
  return t === 'PIE' ? 'PIE' : t === 'CONSEJO' ? 'COLEGIO' : 'UTP';
}
// Reuniones de la semana. Un consejo o reunión lineal del calendario (o un evento creado con «Cambiar solo este día» sobre una
// reunión fija) es la reunión de ese día: la reunión fija que cambia deja de mostrarse ese día. Así no aparece duplicada.
export const ORDEN_REU = [['CONSEJO', 'Consejo de profesores'], ['LINEAL', 'Reuniones lineales'], ['GEN', 'Reuniones'], ['DEPTO', 'Reuniones de departamento'], ['PIE', 'Trabajo colaborativo PIE']];
const RE_FIJA = /^Reunión fija · (\S+)$/;
/** Evento creado para cambiar una reunión fija solo un día: guarda en `origen` el id de esa reunión. */
export const origenFija = m => 'Reunión fija · ' + m.id;
export const fijaDe = e => (RE_FIJA.exec(String(e.origen || '')) || [])[1] || '';
/** { otros: eventos de funcionarios que no son reuniones, reu: [{ e, tipo, fija }], fijas: reuniones fijas que siguen ese día } */
export function reunionesDia(fecha, evs) {
  const fijas = rutinaDe(fecha, { REUNION_FIJA: 1 }), quitadas = new Set(), otros = [], reu = [];
  for (const e of (evs || eventosDe(fecha)).filter(e => { const s = seccionDe(e); return s === 'UTP' || s === 'PIE' || s === 'COLEGIO'; })) {
    const m0 = fijas.find(m => m.id === fijaDe(e)), tipo = m0 ? tipoReunion(m0) : tipoReunion(e);
    if (!m0 && tipo !== 'CONSEJO' && tipo !== 'LINEAL') { otros.push(e); continue; }
    let cambia = m0 ? [m0] : fijas.filter(m => tipoReunion(m) === tipo);
    if (!m0 && cambia.length > 1 && /\d:\d\d/.test(e.hora || '')) { const [a, b] = rangoHoras(e), cruza = cambia.filter(m => tmin(m.ini) < b && tmin(m.fin) > a); if (cruza.length) cambia = cruza; }
    cambia.forEach(m => quitadas.add(m.id)); reu.push({ e, tipo, fija: cambia[0] || null });
  }
  return { otros, reu, fijas: fijas.filter(m => !quitadas.has(m.id)) };
}
const ORD_FUNC = { UTP: 0, PIE: 1, COLEGIO: 2 };
const SUB_REU = {
  CONSEJO: { sec: 'COLEGIO', nombre: 'Consejo de profesores', ord: 10 },
  LINEAL: { sec: 'UTP', nombre: 'Reuniones lineales', ord: 11 },
  DEPTO: { sec: 'UTP', nombre: 'Reuniones de departamento', ord: 12 },
  PIE: { sec: 'PIE', nombre: 'Trabajo colaborativo PIE', ord: 13 },
  GEN: { sec: 'UTP', nombre: 'Reuniones', ord: 14 }
};
/** Bloques de la franja «Actividades funcionarios» de un día, ordenados por su primera hora (sin horario primero).
 * Cada evento suelto (UTP, PIE, Dirección/Colegio o reunión cambiada solo un día) se muestra como tarjeta propia
 * con el color de su sección y su título arriba; solo las reuniones fijadas previamente se agrupan por tipo. */
export function bloquesFuncionarios(fecha, evs) {
  const R = reunionesDia(fecha, evs), grupos = new Map(), bloques = [];
  const tFija = m => { const v = tmin(m.ini); return isNaN(v) ? -1 : v; };
  for (const e of R.otros) {
    const sec = seccionDe(e);
    bloques.push({ kind: 'ev', sec, t: horaInicio(e), ord: ORD_FUNC[sec] ?? 9, e, fija: null });
  }
  for (const x of R.reu) {
    const sec = seccionDe(x.e), te = horaInicio(x.e), th = te >= 0 ? te : (x.fija ? tFija(x.fija) : -1);
    bloques.push({ kind: 'ev', sec, t: th, ord: ORD_FUNC[sec] ?? 9, e: x.e, fija: x.fija });
  }
  for (const m of R.fijas) {
    const tp = tipoReunion(m), sub = SUB_REU[tp] || SUB_REU.GEN;
    let g = grupos.get(tp);
    if (!g) { g = { kind: 'grupo', sec: sub.sec, subtipo: tp === 'GEN' ? '' : tp, nombre: sub.nombre, ord: sub.ord, items: [] }; grupos.set(tp, g); }
    g.items.push({ kind: 'fija', t: tFija(m), m });
  }
  for (const g of grupos.values()) {
    g.items.sort((a, b) => (a.t - b.t) || String(a.m.titulo).localeCompare(String(b.m.titulo), 'es'));
    g.t = g.items[0].t;
    bloques.push(g);
  }
  return bloques.sort((a, b) => (a.t - b.t) || (a.ord - b.ord));
}
/** Bloques del día en orden cronológico (sin INFO ni cumpleaños, que van fijos bajo la fecha):
 * estudiantes, eventos de funcionarios, reuniones fijas agrupadas, externas, reforzamiento y talleres. */
export function bloquesDia(fecha, evs) {
  const lista = evs || eventosDe(fecha), bloques = [];
  const tMin = ms => { const ts = ms.map(m => tmin(m.ini)); return ts.some(isNaN) ? -1 : Math.min(...ts); };
  for (const e of lista) if (seccionDe(e) === 'ESTUDIANTES') bloques.push({ kind: 'est', sec: 'ESTUDIANTES', t: horaInicio(e), ord: 0, e });
  for (const b of bloquesFuncionarios(fecha, lista)) bloques.push({ ...b, ord: 10 + (b.ord ?? 0) });
  for (const e of lista) if (seccionDe(e) === 'EXTERNA') bloques.push({ kind: 'ext', sec: 'EXTERNA', t: horaInicio(e), ord: 40, e });
  const ref = rutinaDe(fecha, { REFORZAMIENTO: 1 });
  if (ref.length) bloques.push({ kind: 'ref', sec: 'REF', t: tMin(ref), ord: 50, items: ref });
  const tal = rutinaDe(fecha, { TALLER_ACLE: 1 });
  if (tal.length) bloques.push({ kind: 'tal', sec: 'TAL', t: tMin(tal), ord: 51, items: tal });
  return bloques.sort((a, b) => (a.t - b.t) || (a.ord - b.ord));
}
/** Evento que cambia una reunión fija solo un día: si no trae horario propio, usa el de la reunión fija (y su sala si no tiene lugar ni detalle). */
export const conHoraFija = (e, fija) => !fija || String(e.hora || '').trim() ? e : { ...e, hora: `${fija.ini}-${fija.fin}`, ...(!e.espacio_id && !String(e.detalle || '').trim() && fija.sala_id ? { espacio_id: fija.sala_id } : {}) };
const QUITA_REU = { CONSEJO: /^consejo\s+de\s+profesores\s*[-–:]?\s*/i, LINEAL: /^reuni[oó]n\s+lineal\s*[-–:]?\s*/i, DEPTO: /^reuni[oó]n\s+(de\s+)?(departamento|depto\.?)\s+/i, PIE: /^trabajo colaborativo pie\s*[-–:]?\s*/i };
/** Título de una reunión fija dentro de su burbuja, sin repetir el nombre de la burbuja («Consejo de Profesores 2° Ciclo» → «2° Ciclo»). */
export function tituloFija(m) { const q = QUITA_REU[tipoReunion(m)], t = q ? String(m.titulo || '').replace(q, '').trim() : ''; return t || String(m.titulo || ''); }
/** Nombre de taller sin la palabra "Taller(es) (de)" al comienzo: "Taller Ajedrez - 2° ciclo" → "Ajedrez - 2° ciclo". */
export const sinTaller = t => String(t || '').replace(/^\s*taller(?:es)?\s+(de\s+)?/i, '').trim();

// ---------- espacios: una sala física por número ----------
// La base de origen separa "Sala 8 (Mañana)" y "Sala 8 (Tarde)", pero es la misma sala usada en dos jornadas.
const RE_JOR_SALA = /\s*\((mañana|manana|tarde)\)\s*$/i;
export const baseSala = n => String(n || '').replace(RE_JOR_SALA, '').trim();
/**
 * Une las salas que solo se diferencian por "(Mañana)"/"(Tarde)". Recibe las tablas y devuelve qué cambiar:
 * { espacios: filas nuevas o actualizadas, borrar: ids de espacio que sobran, mapa: id viejo → id nuevo,
 *   refs: { bloques|cursos|matriz|eventos: filas con la sala reemplazada } }. Sin duplicados devuelve null.
 */
export function unificarSalas(T) {
  const grupos = new Map();
  for (const e of T.espacios || []) { const k = norm(baseSala(e.nombre)); if (!k) continue; (grupos.get(k) || grupos.set(k, []).get(k)).push(e); }
  const ids = new Set((T.espacios || []).map(e => e.id)), mapa = new Map(), espacios = [], borrar = [];
  for (const g of grupos.values()) {
    const conJ = g.filter(e => RE_JOR_SALA.test(e.nombre)); if (!conJ.length) continue;
    const ref = conJ[0], base = baseSala(ref.nombre);
    let dest = g.find(e => !RE_JOR_SALA.test(e.nombre));
    if (dest) dest = { ...dest, nombre: base, edificio: ref.edificio || dest.edificio, tipo: ref.tipo || dest.tipo };
    else { let id = 'SALA-' + norm(base).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (ids.has(id)) id += 'U'; ids.add(id); dest = { ...ref, id, nombre: base }; }
    espacios.push(dest);
    for (const e of conJ) if (e.id !== dest.id) { mapa.set(e.id, dest.id); borrar.push(e.id); }
  }
  if (!mapa.size) return null;
  const refs = {};
  for (const [t, c] of [['bloques', 'sala_id'], ['cursos', 'sala_id'], ['matriz', 'sala_id'], ['eventos', 'espacio_id']])
    refs[t] = (T[t] || []).filter(r => mapa.has(r[c])).map(r => ({ ...r, [c]: mapa.get(r[c]) }));
  return { espacios, borrar, mapa, refs };
}

// ---------- revisión de datos (modo revisión) ----------
/** Busca datos inconsistentes o faltantes. Devuelve [{ k, g, sev: 'error'|'aviso'|'info', txt, det, t, id }]
 * k es una clave estable (para poder ignorar un aviso); t/id indican qué registro abrir para corregirlo. */
export function revisarDatos() {
  const out = [], add = (g, sev, k, txt, det, t, id) => out.push({ g, sev, k, txt, det: det || '', t: t || '', id: id || '' });
  const F = all('funcionarios'), fIds = new Set(F.map(f => f.id)), C = new Set(all('cursos').map(c => c.id)), E = new Set(all('espacios').map(e => e.id));
  const nomF = id => nombreCorto(id) || id, tieneBloques = new Set(all('bloques').map(b => b.func_id));
  // Funcionarios
  const porNom = new Map();
  for (const f of F) {
    const n = nombreCompleto(f), nm = nombreCorto(f) || n;
    if (!n) { add('Funcionarios', 'error', 'f-sin-nombre|' + f.id, 'Funcionario sin nombre', f.id, 'funcionarios', f.id); continue; }
    if ((f.nombres || f.apellidos) && (!String(f.nombres || '').trim() || !String(f.apellidos || '').trim()))
      add('Funcionarios', 'aviso', 'f-partes|' + f.id, `${nm}: falta nombre o apellido`, '', 'funcionarios', f.id);
    const k = norm(n); if (porNom.has(k)) add('Funcionarios', 'error', 'f-dup|' + f.id, `Nombre repetido: «${n}»`, `Fichas ${porNom.get(k)} y ${f.id}. Une los datos en una sola ficha.`, 'funcionarios', f.id); else porNom.set(k, f.id);
    if (/\s{2,}|^\s|\s$/.test(n)) add('Funcionarios', 'aviso', 'f-esp|' + f.id, `Espacios de más en el nombre: «${n}»`, '', 'funcionarios', f.id);
    if (n === n.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(n)) add('Funcionarios', 'aviso', 'f-mayus|' + f.id, `Nombre en mayúsculas: «${n}»`, 'Escríbelo como «Nombre Apellido».', 'funcionarios', f.id);
    else if (n === n.toLowerCase()) add('Funcionarios', 'aviso', 'f-minus|' + f.id, `Nombre en minúsculas: «${n}»`, '', 'funcionarios', f.id);
    if (n.trim().split(/\s+/).length < 2) add('Funcionarios', 'aviso', 'f-corto|' + f.id, `Nombre incompleto: «${n}»`, 'Falta el apellido.', 'funcionarios', f.id);
    if (f.cumpleanos && !parseCumple(f.cumpleanos)) add('Funcionarios', 'error', 'f-cum|' + f.id, `${nm}: cumpleaños no válido «${f.cumpleanos}»`, 'Usa MM-DD (ej.: 03-15).', 'funcionarios', f.id);
    if (!estamentos(f).length) add('Funcionarios', 'aviso', 'f-est|' + f.id, `${nm}: sin estamento`, 'Docente, asistente o gestión.', 'funcionarios', f.id);
    if (!f.cargo || /por completar/i.test(f.cargo)) add('Funcionarios', 'info', 'f-cargo|' + f.id, `${nm}: cargo por completar`, '', 'funcionarios', f.id);
    if ((tieneEst(f, 'Docente') || esPIE(f)) && !f.email) add('Funcionarios', 'info', 'f-mail|' + f.id, `${nm}: sin correo institucional`, 'Sin correo no puede entrar a su vista docente.', 'funcionarios', f.id);
    else if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) add('Funcionarios', 'error', 'f-mail-mal|' + f.id, `${nm}: correo no válido «${f.email}»`, '', 'funcionarios', f.id);
    if (tieneEst(f, 'Docente') && !tieneBloques.has(f.id)) add('Funcionarios', 'aviso', 'f-sinhor|' + f.id, `${nm}: docente sin horario`, 'No tiene bloques en el horario. Si ya no trabaja en el colegio, elimínalo de la nómina.', 'funcionarios', f.id);
    else if (estamentos(f).length && !tieneBloques.has(f.id)) add('Funcionarios', 'aviso', 'f-sinhor|' + f.id, `${nm}: ${estamentos(f).join(' y ').toLowerCase()} sin horario`, 'Falta cargar su horario de entrada y salida. Si ya no trabaja en el colegio, elimínalo de la nómina.', 'funcionarios', f.id);
  }
  const mails = new Map(); for (const f of F) if (f.email) { const m = f.email.trim().toLowerCase(); if (mails.has(m)) add('Funcionarios', 'error', 'f-mail-dup|' + f.id, `Correo repetido: ${m}`, `Lo tienen ${nomF(mails.get(m))} y ${nombreCorto(f)}.`, 'funcionarios', f.id); else mails.set(m, f.id); }
  // Horario (bloques)
  const vistos = new Set(), sinDoc = new Map(), comoClase = new Map(), erratas = new Map();
  const ERRATAS = { planifcacion: 'Planificación', planiicacion: 'Planificación', prepaacion: 'Preparación', coalacion: 'Colación', experimentacion__musical: '', futbol: 'Fútbol' };
  const sugerir = d => /taller|extraescolar|acle|folclore|ajedrez|debate|teatro|muralismo|cortometraje/i.test(d) ? 'ACLE' : /coord/i.test(d) ? 'COORD' : /c(jo)?\.? de profesores|consejo/i.test(d) ? 'CONSEJO' : /reu.*depart/i.test(d) ? 'DEPTO' : /colaci|coalaci/i.test(d) ? 'COLACION' : /planif|planii|prepa|lactancia/i.test(d) ? 'NOLECT' : /utp|sncae|icyt|rrss|traslado|pruebas atrasadas/i.test(d) ? 'GESTION' : '';
  for (const b of all('bloques')) {
    const quien = fIds.has(b.func_id) ? nomF(b.func_id) : (b.func_id || 'sin docente'), cuando = `${DIAS[+b.dia] || 'día ' + b.dia} ${b.ini}–${b.fin}`;
    if (!b.func_id) { if (String(b.id).startsWith('G-')) { if (!/electivo/i.test(b.detalle || '')) { const k = b.curso_id || '—'; (sinDoc.get(k) || sinDoc.set(k, []).get(k)).push(b); } }
      else add('Horario', 'error', 'b-func|' + b.id, `Bloque sin docente (${cuando})`, `${b.curso_id || ''} ${b.detalle || ''}`.trim(), 'bloques', b.id); }
    else if (!fIds.has(b.func_id)) add('Horario', 'error', 'b-func|' + b.id, `Bloque de una ficha que no existe «${b.func_id}» (${cuando})`, 'Asigna a alguien de la nómina o elimina el bloque.', 'bloques', b.id);
    if (!(+b.dia >= 1 && +b.dia <= 6) || !/^\d{1,2}:\d{2}$/.test(b.ini || '') || !/^\d{1,2}:\d{2}$/.test(b.fin || '') || tmin(b.fin) <= tmin(b.ini)) add('Horario', 'error', 'b-hora|' + b.id, `${quien}: horario inválido (${cuando})`, '', 'bloques', b.id);
    if (!TIPOS[b.tipo]) add('Horario', 'error', 'b-tipo|' + b.id, `${quien}: tipo de bloque desconocido «${b.tipo}»`, cuando, 'bloques', b.id);
    if (b.tipo === 'CLASE' && b.curso_id && !C.has(b.curso_id)) add('Horario', 'error', 'b-curso|' + b.id, `${quien}: clase con un curso que no existe «${b.curso_id}»`, `${cuando}. Si no es una clase, cambia el tipo de bloque.`, 'bloques', b.id);
    if (b.tipo === 'CLASE' && !b.curso_id && b.func_id && !electivoDe(b)) { const d = String(b.detalle || '').split('·')[0].replace(/\(.*?\)/g, '').trim() || '(sin detalle)', k = b.func_id + '|' + norm(d); (comoClase.get(k) || comoClase.set(k, { b, d, n: 0 }).get(k)).n++; }
    if (b.sala_id && !E.has(b.sala_id)) add('Horario', 'aviso', 'b-sala|' + b.id, `${quien}: sala que no existe «${b.sala_id}»`, cuando, 'bloques', b.id);
    for (const w of norm(b.detalle).split(/[^a-zñ]+/)) if (w in ERRATAS && ERRATAS[w]) { const k = w + '|' + b.func_id; if (!erratas.has(k)) erratas.set(k, { b, w }); }
  }
  for (const [c, l] of sinDoc) add('Horario', 'aviso', 'b-sindoc|' + c, `${nombreCurso(c)}: ${l.length} bloque${l.length > 1 ? 's' : ''} del horario sin docente`, l.slice(0, 4).map(b => `${DIAS[+b.dia].slice(0, 3)} ${b.ini} ${b.detalle || ''}`.trim()).join(' · ') + (l.length > 4 ? '…' : ''), 'bloques', l[0].id);
  for (const { b, d, n } of comoClase.values()) { const t = sugerir(d); add('Horario', 'aviso', 'b-sincurso|' + b.func_id + '|' + norm(d), `${nomF(b.func_id)}: «${d}» está como clase sin curso${n > 1 ? ` (${n} bloques)` : ''}`, t ? `Parece «${TIPOS[t].n}»: cambia el tipo de bloque para que no se cuente como clase que hay que reemplazar.` : 'Asígnale el curso o cambia el tipo de bloque.', 'bloques', b.id); }
  for (const { b, w } of erratas.values()) add('Horario', 'info', 'b-errata|' + b.id, `${nomF(b.func_id)}: posible error de tipeo «${String(b.detalle).trim()}»`, `¿Quisiste decir «${ERRATAS[w]}»?`, 'bloques', b.id);
  // dos bloques de la misma persona a la misma hora (sin contar horas libres), agrupado por persona
  const pd_ = new Map(), cruces = new Map(); for (const b of all('bloques')) if (b.func_id && !LIBRES.has(b.tipo)) { const k = b.func_id + '|' + b.dia; (pd_.get(k) || pd_.set(k, []).get(k)).push(b); }
  for (const l of pd_.values()) { l.sort((x, y) => tmin(x.ini) - tmin(y.ini)); for (let i = 1; i < l.length; i++) { const x = l[i - 1], b = l[i];
    if (tmin(b.ini) < tmin(x.fin) && !(x.tipo === b.tipo && x.curso_id === b.curso_id) && !vistos.has(b.func_id + '|' + b.dia + '|' + b.ini)) { vistos.add(b.func_id + '|' + b.dia + '|' + b.ini);
      const c = cruces.get(b.func_id) || cruces.set(b.func_id, []).get(b.func_id); c.push({ b, txt: `${DIAS[+b.dia].slice(0, 3)} ${b.ini}: ${(TIPOS[x.tipo] || {}).n || x.tipo}${x.curso_id ? ' ' + x.curso_id : ''} y ${(TIPOS[b.tipo] || {}).n || b.tipo}${b.curso_id ? ' ' + b.curso_id : ''}` }); } } }
  for (const [fid, l] of cruces) add('Horario', 'aviso', 'b-choque|' + fid + '|' + l.length, `${nomF(fid)}: ${l.length} cruce${l.length > 1 ? 's' : ''} de horario (dos bloques a la misma hora)`, l.slice(0, 3).map(x => x.txt).join(' · ') + (l.length > 3 ? ' …' : ''), 'bloques', l[0].b.id);
  // Cursos
  for (const c of all('cursos')) {
    const ncC = nombreCurso(c.id);
    if (!c.profesor_jefe_id) add('Cursos', 'aviso', 'c-pj|' + c.id, `${ncC}: sin profesor/a jefe`, '', 'cursos', c.id);
    else if (!fIds.has(c.profesor_jefe_id)) add('Cursos', 'error', 'c-pj-mal|' + c.id, `${ncC}: profesor/a jefe no está en la nómina`, `Ficha «${c.profesor_jefe_id}».`, 'cursos', c.id);
    if (!c.profesor_pie_id) add('Cursos', 'aviso', 'c-ppie|' + c.id, `${ncC}: sin profesor/a PIE`, '', 'cursos', c.id);
    else if (!fIds.has(c.profesor_pie_id)) add('Cursos', 'error', 'c-ppie-mal|' + c.id, `${ncC}: profesor/a PIE no está en la nómina`, `Ficha «${c.profesor_pie_id}».`, 'cursos', c.id);
    else if (!all('bloques').some(b => b.curso_id === c.id && b.func_id === c.profesor_pie_id && (b.tipo === 'CODOC' || b.tipo === 'AULAREC')))
      add('Cursos', 'info', 'c-ppie-blq|' + c.id, `${ncC}: profesor/a PIE sin bloques en el horario de este curso`, nomF(c.profesor_pie_id), 'cursos', c.id);
    for (const p of String(c.equipo_pie_ids || '').split(',').map(x => x.trim()).filter(Boolean)) if (!fIds.has(p)) add('Cursos', 'error', 'c-pie|' + c.id + '|' + p, `${ncC}: integrante PIE que no está en la nómina «${p}»`, '', 'cursos', c.id);
    if (!cicloCurso(c)) add('Cursos', 'aviso', 'c-ciclo|' + c.id, `${ncC}: sin ciclo`, '', 'cursos', c.id);
    if (c.sala_id && !E.has(c.sala_id)) add('Cursos', 'aviso', 'c-sala|' + c.id, `${ncC}: sala base que no existe`, '', 'cursos', c.id);
    if (!all('bloques').some(b => b.curso_id === c.id && b.tipo === 'CLASE')) add('Cursos', 'aviso', 'c-sinhor|' + c.id, `${ncC}: sin clases en el horario`, '', 'cursos', c.id);
  }
  // Espacios
  const espNom = new Map();
  for (const e of all('espacios')) {
    const k = norm(e.nombre), enc = encargadoDe(e);
    if (espNom.has(k)) add('Espacios', 'aviso', 'e-dup|' + e.id, `Espacio repetido: «${e.nombre}»`, `Fichas ${espNom.get(k)} y ${e.id}.`, 'espacios', e.id); else espNom.set(k, e.id);
    if (!e.edificio || !EDIFICIOS[e.edificio]) add('Espacios', 'aviso', 'e-edif|' + e.id, `${e.nombre}: sin edificio`, '', 'espacios', e.id);
    if (enc && esIdF(enc) && !fIds.has(enc)) add('Espacios', 'error', 'e-enc-mal|' + e.id, `${e.nombre}: encargado no está en la nómina`, `Ficha «${enc}».`, 'espacios', e.id);
    if (e.reservable === 'SI' && !enc) add('Espacios', 'info', 'e-enc|' + e.id, `${e.nombre}: se puede pedir pero no tiene encargado/a`, '', 'espacios', e.id);
    if (e.reservable === 'SI' && !e.capacidad) add('Espacios', 'info', 'e-cap|' + e.id, `${e.nombre}: se puede pedir pero no tiene capacidad`, '', 'espacios', e.id);
  }
  // Matriz fija
  for (const m of all('matriz')) {
    if (m.sala_id && !E.has(m.sala_id)) add('Matriz fija', 'aviso', 'm-sala|' + m.id, `${m.titulo}: sala que no existe «${m.sala_id}»`, '', 'matriz', m.id);
    for (const p of String(m.participantes_ids || '').split(',').map(x => x.trim()).filter(Boolean))
      if (!fIds.has(p)) add('Matriz fija', 'error', 'm-part|' + m.id + '|' + p, `${m.titulo}: participante que no está en la nómina «${p}»`, '', 'matriz', m.id);
  }
  // Ausencias
  for (const a of all('ausencias')) {
    const n = a.func_id ? nomF(a.func_id) : a.nombre, per = `${fechaCorta(a.fecha)}${a.hasta && a.hasta !== a.fecha ? ' al ' + fechaCorta(a.hasta) : ''}`;
    if ((!a.func_id || !fIds.has(a.func_id)) && !String(a.func_id || '').includes('@')) { const f = funcDeNombre(a.nombre); add('Ausencias', f ? 'aviso' : 'info', 'a-func|' + a.id, `Ausencia sin ficha: «${a.nombre || a.func_id || '—'}» (${per})`, f ? `Parece ser ${nombreCorto(f)}: ábrela y elígela de la lista para que se calculen sus bloques.` : 'No está en la nómina: no se calculan sus bloques.', 'ausencias', a.id); }
    if (String(a.func_id || '').includes('@')) add('Ausencias', 'error', 'a-correo|' + a.id, `Correo que no está en la nómina: «${a.func_id}» (${per})`, 'Revisa que el correo esté igual en la columna email de 04_Funcionarios, o elige a la persona en la ausencia.', 'ausencias', a.id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.fecha || '') || (a.hasta && !/^\d{4}-\d{2}-\d{2}$/.test(a.hasta))) add('Ausencias', 'error', 'a-ffmt|' + a.id, `${n}: fecha no válida «${a.fecha || '—'}${a.hasta ? ' → ' + a.hasta : ''}»`, 'Escríbela como 15/12/2026.', 'ausencias', a.id);
    if (a.hasta && a.hasta < a.fecha) add('Ausencias', 'error', 'a-fechas|' + a.id, `${n}: termina antes de empezar (${a.fecha} → ${a.hasta})`, '', 'ausencias', a.id);
    if (!AUS_TIPOS[a.tipo]) add('Ausencias', 'aviso', 'a-tipo|' + a.id, `${n}: motivo desconocido «${a.tipo || '—'}»`, per, 'ausencias', a.id);
    if (a.cobertura) { try { JSON.parse(a.cobertura); } catch { add('Ausencias', 'error', 'a-cob|' + a.id, `${n}: reemplazos dañados (${per})`, 'La columna cobertura no es válida.', 'ausencias', a.id); } }
  }
  const ausDup = new Map(); for (const a of all('ausencias')) { const k = (a.func_id || norm(a.nombre)) + '|' + a.fecha + '|' + (a.jornada || 'AMBAS'); if (ausDup.has(k)) add('Ausencias', 'aviso', 'a-dup|' + a.id, `Ausencia registrada dos veces: ${a.func_id ? nomF(a.func_id) : a.nombre} el ${fechaCorta(a.fecha)}`, 'Revisa y elimina una.', 'ausencias', a.id); else ausDup.set(k, a.id); }
  // Calendario
  const evDup = new Map();
  for (const e of all('eventos')) {
    const t = String(e.titulo || '').trim();
    if (!t || /^[\d\s:/.\-–()]+$/.test(t)) add('Calendario', 'aviso', 'ev-tit|' + e.id, `Actividad sin título (${fechaCorta(e.fecha)})`, t ? `Solo dice «${t}».` : '', 'eventos', e.id);
    if (!/^\d{4}-\d\d-\d\d$/.test(e.fecha || '')) add('Calendario', 'error', 'ev-fecha|' + e.id, `Actividad con fecha inválida: «${t}»`, String(e.fecha || '—'), 'eventos', e.id);
    for (const eid of String(e.espacio_id || '').split(',').map(x => x.trim()).filter(Boolean))
      if (!E.has(eid)) add('Calendario', 'info', 'ev-esp|' + e.id + '|' + eid, `«${t}»: espacio que no existe`, fechaCorta(e.fecha), 'eventos', e.id);
    const k = e.fecha + '|' + norm(t) + '|' + (e.hora || ''); if (t && evDup.has(k)) add('Calendario', 'aviso', 'ev-dup|' + e.id, `Actividad repetida: «${t}» (${fechaCorta(e.fecha)})`, '', 'eventos', e.id); else evDup.set(k, e.id);
  }
  // Cumpleaños (solo respaldo legacy si funcionarios aún no tiene columna cumpleanos)
  if (!F.some(f => parseCumple(f.cumpleanos))) for (const c of all('cumpleanos')) {
    if (!(+c.dia >= 1 && +c.dia <= 31 && +c.mes >= 1 && +c.mes <= 12)) add('Cumpleaños', 'error', 'cu-fecha|' + c.id, `${c.nombre}: fecha inválida`, `${c.dia}/${c.mes}`, 'cumpleanos', c.id);
    if (c.func_id && !get('funcionarios', c.func_id)) add('Cumpleaños', 'aviso', 'cu-ficha|' + c.id, `${c.nombre}: ficha ${c.func_id} que no existe en la nómina`, 'Vuelve a elegir el nombre en el cumpleaños para vincularlo.', 'cumpleanos', c.id);
    if (!c.func_id && !funcDeNombre(c.nombre)) add('Cumpleaños', 'info', 'cu-func|' + c.id, `${c.nombre}: no coincide con nadie de la nómina`, 'Revisa cómo está escrito el nombre.', 'cumpleanos', c.id);
  }
  // Semanas
  const S = all('semanas').slice().sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
  for (let i = 0; i < S.length; i++) { const w = S[i];
    if (w.inicio && dow(w.inicio) !== 1) add('Semanas', 'aviso', 'w-lunes|' + w.id, `Semana que no empieza en lunes (${w.inicio})`, '', 'semanas', w.id);
    if (i && S[i - 1].inicio === w.inicio) add('Semanas', 'error', 'w-dup|' + w.id, `Semana repetida (${w.inicio})`, '', 'semanas', w.id); }
  // Reservas
  for (const r of all('reservas')) if (r.espacio_id && !E.has(r.espacio_id)) add('Reservas', 'info', 'r-esp|' + r.id, `Reserva con espacio que no existe (${fechaCorta(r.fecha)})`, r.lugar_original || r.espacio_id, 'reservas', r.id);
  return out;
}
