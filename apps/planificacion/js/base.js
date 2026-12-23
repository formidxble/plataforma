/*!
 * Planificación UTP · módulo de la Plataforma del Colegio Marina de Chile.
 * Página aparte: se abre desde Gestión (solo administradores) y el servidor decide el acceso.
 */
'use strict';
// =====================================================================
// BASE: constantes, estado, almacenamiento y utilidades de interfaz
// Los datos siguen el mismo modelo de la plataforma: colecciones de registros JSON con "id".
// Se guardan en este navegador (automático), en un archivo de respaldo (JSON) y, con la sesión de la plataforma
// de un usuario autorizado, en la misma base de la plataforma (apps-script/Planificacion.gs, pestañas por año).
// Ningún dato del colegio se guarda en el repositorio.
// =====================================================================
const P = window.P = {};

const COLS = ['config', 'sedes', 'docentes', 'cursos', 'asignaturas', 'asignaciones', 'espacios', 'jornadas', 'sesiones', 'bloquesDoc', 'eventos', 'pie', 'restricciones'];
const COL_LABEL = { config: 'Configuración', sedes: 'Sedes', docentes: 'Docentes', cursos: 'Cursos', asignaturas: 'Asignaturas', asignaciones: 'Asignaciones (SR)', espacios: 'Espacios', jornadas: 'Jornadas y bloques', sesiones: 'Bloques de horario', bloquesDoc: 'Bloques no lectivos docentes', eventos: 'Actividades institucionales', pie: 'PIE por curso', restricciones: 'Parámetros de horario' };
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
const DIAS_C = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi'];
const LS_VIEJO = 'plan2027:datos:v1';            // versión anterior (solo 2027)
const lsKey = anio => 'plan:datos:v2:' + anio;     // datos de cada año en este navegador
const LS_ANIO = 'plan:anio';
const LS_CFG = 'plan:nube:v2';

// Tabla 65/35 (hoja "6535" de DOTACIÓN): horas de contrato → máximo de horas pedagógicas de aula
const TABLA_6535 = { 44: 38, 43: 37, 42: 36, 41: 35, 40: 35, 39: 34, 38: 33, 37: 32, 36: 31, 35: 30, 34: 30, 33: 29, 32: 28, 31: 27, 30: 26, 29: 25, 28: 24, 27: 23, 26: 23, 25: 22, 24: 21, 23: 20, 22: 19, 21: 18, 20: 17, 19: 16, 18: 16, 17: 15, 16: 14, 15: 13, 14: 12, 13: 11, 12: 10, 11: 10, 10: 9, 9: 8, 8: 7, 7: 6, 6: 5, 5: 4, 4: 3, 3: 3, 2: 2, 1: 1 };
// La tabla se puede editar en Configuración (se guarda en config.tabla6535); si no, se usa la de la hoja "6535".
const tabla6535 = () => { const t = (typeof S !== 'undefined' && S.config) ? S.config.find(c => c.id === 'main')?.tabla6535 : null; return t && Object.keys(t).length ? t : TABLA_6535; };
const maxAula = contrato => { const c = Math.round(Number(contrato) || 0); if (c <= 0) return 0; const t = tabla6535(); const tope = Math.max(...Object.keys(t).map(Number)); if (c >= tope) return t[tope]; return t[c] ?? Math.round(c * 0.65 * 60 / 45); };
/** Inverso (como el XLOOKUP de "PIE 2027"): menor contrato cuyo máximo de aula es esa cantidad de horas. null si no está en la tabla. */
const contratoDeAula = aula => { const a = Math.round(Number(aula) || 0); if (a <= 0) return 0; const t = tabla6535(); const cs = Object.keys(t).map(Number).filter(c => t[c] === a); if (cs.length) return Math.min(...cs); const mayores = Object.keys(t).map(Number).filter(c => t[c] > a); return mayores.length ? Math.min(...mayores) : null; };
// Hoja "Carga 2027": Crono = ((Aula × 45) / 0,65) / 60  → horas de contrato que requiere esa cantidad de horas de aula
const cronoDeAula = aula => ((Number(aula) || 0) * 45 / 0.65) / 60;

const TIPOS_SALA = [['aula', 'Sala de clases'], ['gimnasio', 'Gimnasio / multicancha'], ['laboratorio', 'Laboratorio de ciencias'], ['computacion', 'Sala de computación'], ['musica', 'Sala de música'], ['artes', 'Sala de artes'], ['cra', 'CRA / biblioteca'], ['otro', 'Otro recinto']];
const TIPOS_HORA = ['SR', 'SEP', 'PIE'];
const TIPOS_EVENTO = [['consejo', 'Consejo de profesores'], ['reunion', 'Reunión (departamento, ciclo, lineal)'], ['colaboracion', 'Trabajo colaborativo / PIE'], ['preparacion', 'Preparación de la enseñanza'], ['colacion', 'Colación'], ['atencion', 'Atención de apoderados'], ['otro', 'Otra actividad']];
const TIPOS_BLOQUE_DOC = [
  ['NOLECT', 'Preparación'], ['COLAB', 'Colaboración'], ['COLACION', 'Colación'],
  ['CODOC', 'Co-docencia PIE'], ['AULAREC', 'Aula de recursos PIE'],
  ['APOD', 'Atención de apoderados'], ['GESTION', 'Gestión / Coordinación'], ['TURNO', 'Turno / Recreo']
];
const SEDE_MATRIZ_ID = 'SEDE-MATRIZ';
const DEF_SEDES = [{ id: SEDE_MATRIZ_ID, nombre: 'Sede Matriz', direccion: '', trasladoMin: 15, edificioGestion: 'ED_MATRIZ', orden: 1 }];

const DEF_JORNADAS = [
  { id: 'jec', nombre: 'JEC 1° a 4° básico (8:00 a 15:00)', orden: 1, periodos: [['08:00', '08:45'], ['08:45', '09:30'], ['09:45', '10:30'], ['10:30', '11:15'], ['11:30', '12:15'], ['12:15', '13:00'], ['13:30', '14:15'], ['14:15', '15:00']] },
  { id: 'manana', nombre: 'Jornada mañana (8:00 a 14:30)', orden: 2, periodos: [['08:00', '08:45'], ['08:45', '09:30'], ['09:45', '10:30'], ['10:30', '11:15'], ['11:30', '12:15'], ['12:15', '13:00'], ['13:00', '13:45'], ['13:45', '14:30']] },
  { id: 'tarde', nombre: 'Jornada tarde (14:00 a 19:45)', orden: 3, periodos: [['14:00', '14:45'], ['14:45', '15:30'], ['15:45', '16:30'], ['16:30', '17:15'], ['17:30', '18:15'], ['18:15', '19:00'], ['19:00', '19:45']] },
  { id: 'parv', nombre: 'Educación parvularia (8:00 a 12:30)', orden: 4, periodos: [['08:00', '08:40'], ['09:00', '09:40'], ['10:00', '10:40'], ['10:40', '11:20'], ['12:00', '12:30']] }
];

// id, nombre, corto, tipo de sala, largo de bloque preferido (0 = no se ubica en la grilla: jornada completa)
const DEF_ASIGNATURAS = [
  ['ori', 'Orientación', 'Orientación', 'aula', 1], ['len', 'Lenguaje y Comunicación', 'Lenguaje', 'aula', 2], ['ing', 'Inglés', 'Inglés', 'aula', 2],
  ['mat', 'Matemática', 'Matemática', 'aula', 2], ['geo', 'Geometría', 'Geometría', 'aula', 2], ['cie', 'Ciencias Naturales', 'Cs. Naturales', 'aula', 2],
  ['his', 'Historia, Geografía y Cs. Sociales', 'Historia', 'aula', 2], ['tec', 'Tecnología', 'Tecnología', 'aula', 2], ['rel', 'Religión', 'Religión', 'aula', 2],
  ['art', 'Artes Visuales', 'A. Visuales', 'artes', 2], ['mus', 'Música', 'Música', 'musica', 2], ['efi', 'Educación Física y Salud', 'Ed. Física', 'gimnasio', 2],
  ['ta1', 'Taller 1', 'Taller 1', 'aula', 2], ['ta2', 'Taller 2', 'Taller 2', 'aula', 2], ['ta3', 'Taller 3', 'Taller 3', 'aula', 2],
  ['fil', 'Filosofía', 'Filosofía', 'aula', 2], ['bio', 'Biología', 'Biología', 'laboratorio', 2], ['fis', 'Física', 'Física', 'laboratorio', 2],
  ['qui', 'Química', 'Química', 'laboratorio', 2], ['eci', 'Educación Ciudadana', 'E. Ciudadana', 'aula', 2], ['cci', 'Ciencias para la Ciudadanía', 'Cs. Ciudadanía', 'aula', 2],
  ['ele', 'Electivo', 'Electivo', 'aula', 2], ['dif', 'Formación diferenciada', 'Dif.', 'aula', 2], ['nt', 'Educadora de párvulos (jornada completa)', 'Educadora', 'aula', 0],
  ['pie', 'Apoyo PIE en aula (co-docencia)', 'Apoyo PIE', 'aula', 0]
];
const TONOS_ASIG = { ori: 'conv', len: 'obs', ing: 'pie', mat: 'proto', geo: 'proto', cie: 'conv', his: 'warn', tec: 'neutral', rel: 'plan', art: 'enf', mus: 'enf', efi: 'conv', ta1: 'neutral', ta2: 'neutral', ta3: 'neutral', fil: 'warn', bio: 'conv', fis: 'obs', qui: 'pie', eci: 'warn', cci: 'conv', ele: 'plan', dif: 'plan', nt: 'neutral', pie: 'pie' };

// Cursos con los mismos nombres de la plataforma. Jornada 2027 por defecto: 1° a 4° con JEC, 5° a 8° en la tarde, media en la mañana.
function cursosPorDefecto() {
  const out = [{ id: 'PK', nombre: 'Pre-Kínder', ciclo: 'Parvularia', nivel: 'NT1', orden: 1, jornada: 'parv', horasPlan: 22 }, { id: 'K', nombre: 'Kínder', ciclo: 'Parvularia', nivel: 'NT2', orden: 2, jornada: 'parv', horasPlan: 22 }];
  let o = 3;
  for (let n = 1; n <= 8; n++) for (const l of ['A', 'B']) out.push({ id: `${n}B${l}`, nombre: `${n}° Básico ${l}`, ciclo: n <= 4 ? 'Primer ciclo' : 'Segundo ciclo', nivel: `${n}B`, orden: o++, jornada: n <= 4 ? 'jec' : 'tarde', horasPlan: 38 });
  for (let n = 1; n <= 4; n++) for (const l of ['A', 'B', 'C']) out.push({ id: `${n}M${l}`, nombre: `${n}° Medio ${l}`, ciclo: 'Media', nivel: `${n}M`, orden: o++, jornada: 'manana', horasPlan: n <= 2 ? 36 : 40 });
  return out;
}

function espaciosPorDefecto() {
  const out = [];
  for (let i = 1; i <= 15; i++) out.push({ id: `S${i}`, nombre: `Sala ${i}`, sede: SEDE_MATRIZ_ID, tipo: 'aula', capacidad: 1, ubicacion: '', reservable: false, orden: i });
  out.push({ id: 'GIM', nombre: 'Gimnasio', sede: SEDE_MATRIZ_ID, tipo: 'gimnasio', capacidad: 2, ubicacion: '', reservable: true, orden: 20 }, { id: 'LAB', nombre: 'Laboratorio de ciencias', sede: SEDE_MATRIZ_ID, tipo: 'laboratorio', capacidad: 1, ubicacion: '', reservable: true, orden: 21 },
    { id: 'MUS', nombre: 'Sala de música', sede: SEDE_MATRIZ_ID, tipo: 'musica', capacidad: 1, ubicacion: '', reservable: true, orden: 22 }, { id: 'CRA', nombre: 'CRA / biblioteca', sede: SEDE_MATRIZ_ID, tipo: 'cra', capacidad: 1, ubicacion: '', reservable: true, orden: 23 }, { id: 'COMP', nombre: 'Sala de computación', sede: SEDE_MATRIZ_ID, tipo: 'computacion', capacidad: 1, ubicacion: '', reservable: true, orden: 24 });
  return out;
}

const DEF_CONFIG = { id: 'main', anio: 2027, colegio: 'Colegio Marina de Chile', comuna: 'Concepción', rbd: '4531', baseNoLectivas: 'SR', recreoMin: 4.737, prepPct: 40, firmaUtp: 'Jefe/a de UTP', firmaDir: 'Director/a', maxBloquesDia: 1, pieBaseJec: 10, pieBaseSinJec: 7, piePorNeep: 3, pieNeetJec: 8, pieNeetSinJec: 6, textoEntrega: 'Se informa la distribución de su carga horaria para el año escolar {anio}, conforme a la dotación docente aprobada. Ante cualquier observación, comuníquese con la Unidad Técnico Pedagógica dentro de los 5 días hábiles siguientes a esta entrega.' };

// =====================================================================
// ESTADO
// =====================================================================
const anioGuardado = () => { try { const a = Number(localStorage.getItem(LS_ANIO)); return a >= 2020 && a <= 2100 ? a : 2027; } catch (e) { return 2027; } };
const S = P.S = { anio: anioGuardado(), vista: 'inicio', sel: { curso: '', docente: '', espacio: '' }, filtro: {}, dirty: new Set(), borrados: [], nube: { conectado: false, estado: 'local', ultima: '', usuario: '', anios: [] } };
COLS.forEach(c => { S[c] = []; });

// =====================================================================
// UTILIDADES
// =====================================================================
const el = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jsq = v => esc(JSON.stringify(String(v ?? '')));
const ico = (n, cls = '') => `<i data-lucide="${n}" class="ico ${cls}" aria-hidden="true"></i>`;
const icons = () => { if (window.lucide) lucide.createIcons(); };
const newId = (p = '') => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const same = (a, b) => String(a) === String(b);
const num = v => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const r1 = n => Math.round(n * 10) / 10;
const fmtN = (n, d = 1) => { const x = Number(n) || 0; return (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('es-CL', { maximumFractionDigits: d }); };
const toMin = t => { const m = String(t || '').match(/(\d{1,2}):(\d{2})/); return m ? (+m[1]) * 60 + (+m[2]) : 0; };
const fmtMin = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
const fmtHM = mins => { const m = Math.round(mins); const s = m < 0 ? '-' : ''; const a = Math.abs(m); return `${s}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`; };
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const options = (list, sel) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${same(v, sel) ? 'selected' : ''}>${esc(l)}</option>`; }).join('');
const chip = (t, tone = 'neutral', i = '') => `<span class="chip" data-tone="${tone}">${i ? ico(i) : ''}${esc(t)}</span>`;
const empty = (i, t) => `<div class="empty">${ico(i)}<p>${esc(t)}</p></div>`;
const field = (label, control, cls = '') => `<label class="field ${cls}"><span class="field__label">${esc(label)}</span>${control}</label>`;
const hoy = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const fmtFecha = s => { const p = String(s || '').split('-'); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s; };
const byOrden = (a, b) => (a.orden ?? 999) - (b.orden ?? 999) || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');

function toast(msg, tipo = 'ok') {
  const box = el('toast-container'); if (!box) return;
  const t = document.createElement('div');
  t.className = `toast ${tipo === 'error' ? 'toast--error' : ''}`;
  t.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  t.textContent = msg;
  box.appendChild(t);
  while (box.children.length > 4) box.firstElementChild.remove();
  setTimeout(() => t.remove(), tipo === 'error' ? 9000 : 4500);
}

const ui = {
  modal({ title, body, okText = 'Guardar', onOk, size = 'md', hideOk = false, extra = '' }) {
    const m = el('p-modal');
    m.innerHTML = `<div class="modal__panel" data-size="${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header class="modal__head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" aria-label="Cerrar" onclick="ui.close()">${ico('x')}</button></header>
      <div class="modal__body" id="p-modal-body">${body}</div>
      <footer class="modal__foot">${extra}<span class="pl-sp"></span><button type="button" class="btn" onclick="ui.close()">Cancelar</button>${hideOk ? '' : `<button type="button" class="btn btn--primary" id="p-modal-ok">${esc(okText)}</button>`}</footer></div>`;
    m.hidden = false; document.body.classList.add('has-modal');
    const ok = el('p-modal-ok');
    if (ok) ok.onclick = async () => { ok.disabled = true; try { const r = await onOk?.(el('p-modal-body')); if (r !== false) ui.close(); } catch (e) { toast(e.message, 'error'); } finally { ok.disabled = false; } };
    icons();
    setTimeout(() => m.querySelector('input, select, textarea')?.focus(), 30);
  },
  close() { const m = el('p-modal'); m.hidden = true; m.innerHTML = ''; document.body.classList.remove('has-modal'); },
  confirm(msg, onYes, okText = 'Confirmar') { this.modal({ title: 'Confirmar', body: `<p>${esc(msg)}</p>`, okText, onOk: onYes }); }
};
window.ui = ui;

// =====================================================================
// ALMACENAMIENTO: navegador + nube (Apps Script propio)
// =====================================================================
const DB = P.DB = {
  cfg() { return S.config.find(c => c.id === 'main') || DEF_CONFIG; },
  get(col, id) { return S[col].find(x => same(x.id, id)); },
  /** Guarda (crea o reemplaza) un registro. merge = true actualiza solo los campos enviados. */
  put(col, doc, merge = false) {
    if (doc.id === undefined || doc.id === null || doc.id === '') doc.id = newId();
    const arr = S[col]; const i = arr.findIndex(x => same(x.id, doc.id));
    const nuevo = { ...(merge && i > -1 ? arr[i] : {}), ...doc, _upd: Date.now() };
    if (i > -1) arr[i] = nuevo; else arr.push(nuevo);
    S.dirty.add(`${col}|${nuevo.id}`);
    this.persist();
    return nuevo;
  },
  putMany(col, docs) { docs.forEach(d => { if (!d.id) d.id = newId(); const i = S[col].findIndex(x => same(x.id, d.id)); const n = { ...d, _upd: Date.now() }; if (i > -1) S[col][i] = n; else S[col].push(n); S.dirty.add(`${col}|${n.id}`); }); this.persist(); },
  remove(col, id) { S[col] = S[col].filter(x => !same(x.id, id)); S.dirty.delete(`${col}|${id}`); S.borrados.push({ col, id: String(id) }); this.persist(); },
  removeWhere(col, fn) { const fuera = S[col].filter(fn); fuera.forEach(x => S.borrados.push({ col, id: String(x.id) })); S[col] = S[col].filter(x => !fn(x)); this.persist(); return fuera.length; },
  replaceCol(col, docs) { S[col].forEach(x => S.borrados.push({ col, id: String(x.id) })); S[col] = []; this.putMany(col, docs); },
  snapshot() { const o = { _formato: 'planificacion-2027', _version: 2, _anio: S.anio, _exportado: new Date().toISOString() }; COLS.forEach(c => { o[c] = S[c]; }); return o; },
  guardarLocal() { try { localStorage.setItem(lsKey(S.anio), JSON.stringify({ ...this.snapshot(), _dirty: [...S.dirty], _borrados: S.borrados })); return true; } catch (e) { console.warn('No se pudo guardar en el navegador', e); return false; } },
  persist() {
    try { localStorage.setItem(lsKey(S.anio), JSON.stringify({ ...this.snapshot(), _dirty: [...S.dirty], _borrados: S.borrados })); }
    catch (e) { console.warn('No se pudo guardar en el navegador', e); }
    clearTimeout(this._t); this._t = setTimeout(() => Nube.push(), 2500);
    P.marcarEstado?.();
  },
  /** Carga el año de trabajo desde este navegador (S.anio). */
  load(anio = S.anio) {
    S.anio = anio; try { localStorage.setItem(LS_ANIO, String(anio)); } catch (e) { /* bloqueado */ }
    let d = null;
    try { d = JSON.parse(localStorage.getItem(lsKey(anio)) || 'null'); } catch (e) { d = null; }
    if (!d && anio === 2027) { try { d = JSON.parse(localStorage.getItem(LS_VIEJO) || 'null'); } catch (e) { d = null; } } // datos de la primera versión
    COLS.forEach(c => { S[c] = d && Array.isArray(d[c]) ? d[c] : []; });
    S.dirty = new Set(d?._dirty || []); S.borrados = d?._borrados || [];
    this.asegurarBase();
    try { Object.assign(S.nube, { ultima: JSON.parse(localStorage.getItem(LS_CFG) || '{}')['u' + anio] || '' }); } catch (e) { /* sin configuración */ }
  },
  /** Años con datos en este navegador. */
  aniosLocales() { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const m = String(localStorage.key(i)).match(/^plan:datos:v2:(\d{4})$/); if (m) out.push(+m[1]); } if (localStorage.getItem(LS_VIEJO)) out.push(2027); } catch (e) { /* bloqueado */ } return [...new Set(out)].sort(); },
  /** Crea lo mínimo para trabajar: configuración, sedes, jornadas, asignaturas, cursos y espacios por defecto. */
  asegurarBase() {
    if (!S.config.find(c => c.id === 'main')) S.config.push({ ...DEF_CONFIG, anio: S.anio });
    else S.config = S.config.map(c => c.id === 'main' ? { ...DEF_CONFIG, ...c, anio: S.anio } : c);
    if (!S.sedes.length) S.sedes = DEF_SEDES.map(s => ({ ...s }));
    else if (!S.sedes.some(s => same(s.id, SEDE_MATRIZ_ID))) S.sedes.unshift({ ...DEF_SEDES[0] });
    if (!S.jornadas.length) S.jornadas = DEF_JORNADAS.map(j => ({ ...j }));
    // asignaturas: las que falten de la lista base (por ejemplo, "Apoyo PIE" en datos antiguos)
    DEF_ASIGNATURAS.forEach(([id, nombre, corto, sala, bloque], i) => { if (!S.asignaturas.some(a => a.id === id)) S.asignaturas.push({ id, nombre, corto, sala, bloque, orden: i + 1 }); });
    if (!S.cursos.length) S.cursos = cursosPorDefecto();
    if (!S.espacios.length) S.espacios = espaciosPorDefecto();
    // Todos los espacios sin sede (o con sede eliminada) quedan en Sede Matriz por defecto
    const sedesOk = new Set(S.sedes.map(s => String(s.id)));
    S.espacios.forEach(e => { if (!e.sede || !sedesOk.has(String(e.sede))) e.sede = SEDE_MATRIZ_ID; });
  },
  importarSnapshot(d, modo = 'reemplazar') {
    if (!d || d._formato !== 'planificacion-2027') throw new Error('El archivo no es un respaldo de la utilidad de planificación.');
    COLS.forEach(c => {
      const docs = Array.isArray(d[c]) ? d[c] : [];
      if (modo === 'reemplazar') { S[c].forEach(x => S.borrados.push({ col: c, id: String(x.id) })); S[c] = docs.map(x => ({ ...x })); }
      else docs.forEach(x => { const i = S[c].findIndex(y => same(y.id, x.id)); if (i > -1) S[c][i] = x; else S[c].push(x); });
      S[c].forEach(x => S.dirty.add(`${c}|${x.id}`));
    });
    this.asegurarBase(); this.persist();
  },
  borrarTodo() { COLS.forEach(c => { S[c].forEach(x => S.borrados.push({ col: c, id: String(x.id) })); S[c] = []; }); S.dirty = new Set(); this.asegurarBase(); this.persist(); }
};

/**
 * Plataforma: los datos se guardan en la base de Gestión (api-gestion, pestañas ocultas plan<año>_<colección>,
 * formato id | actualizado | JSON). Usa la sesión de Google iniciada en la plataforma (misma pestaña) y el servidor
 * solo responde a los correos autorizados en la propiedad PLANIFICACION_CORREOS de ese Apps Script.
 */
const API_GESTION = 'https://script.google.com/macros/s/AKfycbxuo1Bf2W3kJU2t0jy6gva9avgCwy2oXXP0rnxvE93JTf03S1p_nW6ZkpYWhH2YgVI/exec';
const Nube = P.Nube = {
  url() { let o = ''; try { o = (localStorage.getItem('mch_plataforma_api_gestion') || '').trim(); } catch (e) { /* bloqueado */ } return o || API_GESTION; },
  token() {
    let t = '';
    try { t = sessionStorage.getItem('sigutp:tok') || (JSON.parse(sessionStorage.getItem('mch_plataforma_session_v1') || '{}').idToken || ''); } catch (e) { t = ''; }
    if (!t) return '';
    try { const c = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); if (Number(c.exp) * 1000 < Date.now() + 30000) return ''; } catch (e) { /* formato desconocido: el servidor decide */ }
    return t;
  },
  activa() { return !!(S.nube.conectado && this.url() && this.token()); },
  guardarCfg() { try { const o = JSON.parse(localStorage.getItem(LS_CFG) || '{}'); o['u' + S.anio] = S.nube.ultima; localStorage.setItem(LS_CFG, JSON.stringify(o)); } catch (e) { /* bloqueado */ } },
  async call(action, payload = {}) {
    const url = this.url();
    const token = this.token(); if (!token) { S.nube.conectado = false; S.nube.estado = 'sin sesión'; P.marcarEstado?.(); throw new Error('Su sesión de la plataforma no está activa o venció. Vuelva a la plataforma, ingrese y abra Planificación desde Gestión (misma pestaña).'); }
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), /getAll|replaceAll/i.test(action) ? 180000 : 60000);
    let res;
    try { res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token, anio: S.anio, ...payload }), signal: ctrl.signal }); }
    catch (e) { throw new Error(e.name === 'AbortError' ? 'El servidor tardó demasiado en responder.' : 'Sin conexión con el servidor de la plataforma.'); }
    finally { clearTimeout(t); }
    let out; try { out = await res.json(); } catch (e) { throw new Error('El servidor no respondió correctamente.'); }
    if (!out.ok) {
      if (out.code === 401 || out.code === 403) out.code = 'AUTH';
      if (out.code === 'AUTH' || out.code === 'PLAN') { S.nube.conectado = false; S.nube.estado = out.code === 'PLAN' ? 'sin permiso' : 'sin sesión'; P.marcarEstado?.(); }
      if (/Acción desconocida/.test(out.error || '')) throw new Error('El servidor de la plataforma todavía no tiene el módulo de planificación (falta publicar Planificacion.gs).');
      throw new Error(out.error || 'Error del servidor');
    }
    return out.data;
  },
  /** Comprueba la sesión y el permiso. */
  async conectar() {
    if (!this.url() || !this.token()) { S.nube.conectado = false; S.nube.estado = 'local'; P.marcarEstado?.(); return false; }
    try {
      const r = await this.call('planAnios');
      if (!r || !Array.isArray(r.anios)) throw new Error('El servidor de la plataforma todavía no tiene el módulo de planificación (falta publicar la nueva versión de api-gestion).');
      Object.assign(S.nube, {
        conectado: true, estado: 'conectado', usuario: r.nombre || '', anios: r.anios || [],
        tieneMaestra: !!r.tieneMaestra, tieneDotacionPropia: !!r.tieneDotacionPropia
      });
      return true;
    } catch (e) { S.nube.conectado = false; if (!/sin permiso|sin sesión/.test(S.nube.estado)) S.nube.estado = 'error: ' + e.message; return false; }
    finally { P.marcarEstado?.(); }
  },
  /** Al abrir: la base de la plataforma es la copia oficial. Devuelve 'local' | 'bajado' | 'subido' | 'servidor-vacio'. */
  async sincronizarInicio() {
    if (!(await this.conectar())) return 'local';
    const enServidor = (S.nube.anios || []).includes(S.anio);
    const pendientes = S.dirty.size + S.borrados.length;
    if (enServidor && !pendientes) { await this.bajarTodo(); return 'bajado'; }
    if (enServidor) { await this.push(); return 'subido'; }
    return S.docentes.length || S.asignaciones.length ? 'servidor-vacio' : 'local';
  },
  /** Envía los cambios pendientes (registros modificados y borrados). */
  async push() {
    if (!this.activa() || this._enviando) return;
    if (!S.dirty.size && !S.borrados.length) return;
    this._enviando = true; S.nube.estado = 'guardando'; P.marcarEstado?.();
    const dirty = [...S.dirty]; const borr = [...S.borrados];
    try {
      const ops = [];
      dirty.forEach(k => { const [col, ...r] = k.split('|'); const id = r.join('|'); const doc = DB.get(col, id); if (doc) ops.push({ col, id: String(id), data: doc }); });
      borr.forEach(b => { if (!DB.get(b.col, b.id)) ops.push({ col: b.col, id: b.id, del: true }); });
      for (let i = 0; i < ops.length; i += 200) await this.call('planBatch', { ops: ops.slice(i, i + 200) });
      dirty.forEach(k => S.dirty.delete(k)); S.borrados = S.borrados.slice(borr.length);
      if (!S.nube.anios.includes(S.anio)) S.nube.anios.push(S.anio);
      S.nube.estado = 'guardado'; S.nube.ultima = new Date().toISOString(); this.guardarCfg(); DB.guardarLocal();
    } catch (e) { if (S.nube.conectado) S.nube.estado = 'error: ' + e.message; }
    finally { this._enviando = false; P.marcarEstado?.(); if (S.nube.conectado && (S.dirty.size || S.borrados.length)) { clearTimeout(this._r); this._r = setTimeout(() => this.push(), 15000); } }
  },
  /** Sube todo el año (reemplaza lo que hay en la base para ese año). */
  async subirTodo() {
    for (const c of COLS) await this.call('planReplaceAll', { col: c, docs: S[c] });
    S.dirty = new Set(); S.borrados = []; S.nube.ultima = new Date().toISOString(); S.nube.estado = 'guardado';
    if (!S.nube.anios.includes(S.anio)) S.nube.anios.push(S.anio);
    this.guardarCfg(); DB.guardarLocal(); P.marcarEstado?.();
  },
  /** Trae el año desde la base (reemplaza lo de este navegador). */
  async bajarTodo() {
    const d = await this.call('planGetAll');
    COLS.forEach(c => { S[c] = Array.isArray(d[c]) ? d[c] : []; });
    S.dirty = new Set(); S.borrados = []; DB.asegurarBase(); DB.guardarLocal();
    S.nube.ultima = new Date().toISOString(); S.nube.estado = 'guardado'; this.guardarCfg(); P.marcarEstado?.();
  },
  /** Lee el estado actual de Base_Maestra y Gestión para vincular IDs canónicos o inicializar. */
  async leerPlataforma(destinoGestionId = '') {
    return await this.call('planLeerPlataforma', destinoGestionId ? { destinoGestionId } : {});
  },
  /** Simula (simular=true) o publica (simular=false) los datos de Planificación hacia Base_Maestra y Gestión. */
  async publicarPlataforma({ simular = true, alcance = {}, reemplazarHorarios = false, destinoGestionId = '', datos = {} }) {
    return await this.call('planPublicar', { simular, alcance, reemplazarHorarios, destinoGestionId, datos });
  }
};

// =====================================================================
// ACCESO RÁPIDO A LOS DATOS
// =====================================================================
const Q = P.Q = {
  sede: id => S.sedes.find(s => same(s.id, id)) || S.sedes.find(s => same(s.id, SEDE_MATRIZ_ID)) || S.sedes[0],
  sedes: () => [...S.sedes].sort(byOrden),
  nombreSede: id => Q.sede(id)?.nombre || 'Sede Matriz',
  curso: id => S.cursos.find(c => same(c.id, id)),
  docente: id => S.docentes.find(d => same(d.id, id)),
  asig: id => S.asignaturas.find(a => same(a.id, id)),
  espacio: id => S.espacios.find(e => same(e.id, id)),
  espaciosDeSede: sid => Q.espacios().filter(e => same(e.sede || SEDE_MATRIZ_ID, sid)),
  jornada: id => S.jornadas.find(j => same(j.id, id)) || S.jornadas[0],
  cursos: () => [...S.cursos].sort(byOrden),
  docentes: () => [...S.docentes].sort((a, b) => String(a.nombre || a.codigo).localeCompare(String(b.nombre || b.codigo), 'es')),
  asignaturas: () => [...S.asignaturas].sort(byOrden),
  espacios: () => [...S.espacios].sort(byOrden),
  nombreDoc: id => { const d = Q.docente(id); return d ? (d.nombre || d.codigo) : (id ? '¿' + id + '?' : 'Sin docente'); },
  /** Descompone el nombre en { nombre, apellido, corto } (primer nombre y primer apellido). */
  partesNombre: docOrId => {
    const d = typeof docOrId === 'object' ? docOrId : Q.docente(docOrId);
    if (!d) return { nombre: '', apellido: '', corto: '' };
    const raw = String(d.nombre || d.codigo || '').trim().replace(/\s+/g, ' ');
    if (!raw) return { nombre: '', apellido: '', corto: '' };
    if (d.vacante || /^(profe|educad|docente|vacante)\b/i.test(raw)) return { nombre: raw, apellido: raw, corto: raw };
    const words = raw.split(' ');
    const tokens = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i], lw = norm(w);
      if ((lw === 'de' || lw === 'del' || lw === 'la' || lw === 'las' || lw === 'los' || lw === 'san') && i + 1 < words.length) {
        if (lw === 'de' && norm(words[i + 1]) === 'la' && i + 2 < words.length) { tokens.push(`${w} ${words[i + 1]} ${words[i + 2]}`); i += 2; }
        else { tokens.push(`${w} ${words[i + 1]}`); i += 1; }
      } else tokens.push(w);
    }
    const tc = s => s.toLowerCase().replace(/(^|\s|-)([a-záéíóúñü])/g, (m, a, b) => a + b.toUpperCase());
    if (tokens.length <= 1) { const c = tc(raw); return { nombre: c, apellido: c, corto: c }; }
    const esMayus = raw === raw.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(raw);
    const codAp = norm(String(d.codigo || '').split('-')[0]).replace(/[^a-z]/g, '');
    const matchAp = codAp && codAp.length >= 3 ? tokens.findIndex(t => norm(t).replace(/[^a-z]/g, '').includes(codAp)) : -1;
    let nombre = '', apellido = '';
    if (matchAp === 0) {
      apellido = tokens[0];
      nombre = tokens.length >= 3 ? tokens[2] : tokens[1];
    } else if (matchAp > 0) {
      nombre = tokens[0];
      apellido = tokens[matchAp];
    } else if (esMayus) {
      apellido = tokens[0];
      nombre = tokens.length >= 3 ? tokens[2] : tokens[1];
    } else {
      nombre = tokens[0];
      apellido = tokens.length >= 4 ? tokens[2] : tokens[1];
    }
    const n = tc(nombre), a = tc(apellido);
    return { nombre: n, apellido: a, corto: `${n} ${a}`.trim() };
  },
  nombreCorto: docOrId => Q.partesNombre(docOrId).corto,
  apellidoDoc: docOrId => Q.partesNombre(docOrId).apellido,
  codDoc: id => { const d = Q.docente(id); return d ? (d.codigo || d.nombre) : ''; },
  nombreCurso: id => Q.curso(id)?.nombre || id,
  cortoAsig: id => Q.asig(id)?.corto || Q.asig(id)?.nombre || id,
  contrato: d => ['srTit', 'sepTit', 'pieTit', 'srCta', 'sepCta', 'pieCta'].reduce((s, k) => s + num(d?.horas?.[k]), 0),
  contratoTipo: (d, t) => { const k = t.toLowerCase(); return num(d?.horas?.[k + 'Tit']) + num(d?.horas?.[k + 'Cta']); },
  /** Profesor/a jefe del curso: se toma de quien hace Orientación en ese curso (o el campo manual si no tiene Orientación). */
  jefeCurso: cursoOrId => {
    const c = typeof cursoOrId === 'object' ? cursoOrId : Q.curso(cursoOrId);
    if (!c) return '';
    const cid = String(c.id);
    const ori = S.asignaciones.find(a => a.asignatura === 'ori' && a.docente && (Array.isArray(a.cursos) ? a.cursos.map(String).includes(cid) : same(a.curso, cid)));
    return ori ? String(ori.docente) : (c.jefe ? String(c.jefe) : '');
  },
  /** Curso(s) del que es profesor/a jefe/a (según Orientación). */
  jefatura: id => Q.cursos().filter(c => same(Q.jefeCurso(c), id)).map(c => c.nombre).join(', ')
};
