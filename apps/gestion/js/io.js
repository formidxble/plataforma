// Importación / exportación .XLSX (RF-5.1). SheetJS se carga solo cuando se necesita.
import { all, bulk, uid, del } from './store.js';
import { unificarSalas, BLOQUES, hhmm, tmin, tituloCaso, norm, MESES, DIAS, pd, iso, addDias, dow, lunesDe, jornadaDe, generarSemanas, semanas, seccionDe, enMensual, mismoTitulo, fusionar, migrarEvento, sinTaller, esEspecial, nombreEspacio, EDIFICIOS, nombreCompleto, splitNombre, normCiclo, ciclosLista, estamentos, fmtCumple, parseCumple, idPersona, esIdF } from './logic.js';

let cargando;
export function sheetjs() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return cargando = cargando || new Promise((ok, no) => { const s = document.createElement('script'); s.src = ((window.SIG_CONFIG || {}).BASE || '') + 'vendor/xlsx.min.js'; s.onload = () => ok(window.XLSX); s.onerror = () => no(new Error('No se pudo cargar el lector de Excel')); document.head.appendChild(s); });
}
const leer = async file => (await sheetjs()).read(await file.arrayBuffer());
const filas = (X, wb, n) => wb.Sheets[n] ? X.utils.sheet_to_json(wb.Sheets[n], { raw: false, defval: '' }) : [];
const v = x => { const s = String(x == null ? '' : x).trim(); return s === '-' || s === 'None' ? '' : s; };

const TIPO_MAP = [['clase lectiva', 'CLASE'], ['apoyo en aula', 'CODOC'], ['preparaci', 'NOLECT'], ['colaci', 'COLACION'], ['aula de recursos', 'AULAREC'],
['colaborativo', 'COLAB'], ['turno', 'TURNO'], ['consejo', 'CONSEJO'], ['lineal', 'LINEAL'], ['departamento', 'DEPTO'], ['coordinaci', 'COORD'], ['gesti', 'GESTION'], ['apoderados', 'APOD'], ['acle', 'ACLE']];
const tipoDe = t => { const n = norm(t); const m = TIPO_MAP.find(([k]) => n.includes(k)); return m ? m[1] : 'GESTION'; };
function edificioDe(nombre, sede, tipo) {
  const n = norm(nombre + ' ' + tipo);
  if (/pie|recursos|fono|terapia/.test(n)) return 'ED_PIE';
  if (/sala de clases/.test(norm(tipo))) return /ciclo menor/.test(norm(sede)) ? 'ED_CICLO_MENOR' : 'ED_MATRIZ';
  if (/ciclo menor|parvulo|sala nt/.test(n)) return /gimnasio/.test(n) ? 'ED_COMUNES' : 'ED_CICLO_MENOR';
  return 'ED_COMUNES';
}

/** Detecta qué tipo de libro es y lo importa. Devuelve un resumen legible. */
export async function importarArchivo(file) {
  if (/\.csv$/i.test(file.name)) return importarCumpleanos(file);
  const X = await sheetjs(), wb = await leer(file), names = wb.SheetNames;
  if (names.includes('actividades') && names.includes('recursos_catalogo')) return importarReservas(X, wb);
  if (names.includes('04_Bloques_Horario')) return importarBD(X, wb);
  if (names.some(n => HOJA_DE[n])) return importarUnificada(X, wb);
  if (names.filter(n => /^\d{1,2}$/.test(n.trim())).length >= 3) return importarSemanal(X, wb);
  if (names.some(n => mesDe(n) >= 0)) return importarCalendario(X, wb);
  throw new Error('No reconozco el formato. Se esperaba la BD de horarios, las reservas de la app anterior, el Calendario Anual (hojas por mes), el Calendario Semanal (hojas 01, 02…) la base unificada de Gestión o el listado de docentes/asistentes (.csv).');
}
// ---- Cumpleaños desde los listados de docentes / asistentes (CSV del Mineduc, separado por ";") ----
// Minimización de datos: del listado solo se guarda MM-DD directamente en 04_Funcionarios.cumpleanos. El RUN y el año de nacimiento se descartan.
async function importarCumpleanos(file) {
  const buf = await file.arrayBuffer(); let txt;
  try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { txt = new TextDecoder('windows-1252').decode(buf); }
  const filasCsv = txt.split(/\r?\n/).filter(l => l.trim()), cab = (filasCsv.shift() || '').split(';').map(x => x.trim().toUpperCase());
  const col = re => cab.findIndex(h => re.test(h)), iN = col(/_NOMBRE$/), iP = col(/_PATERNO$/), iM = col(/_MATERNO$/), iF = col(/(FEC_NAC|FECHA_NACIMIENTO)$/);
  if (iN < 0 || iP < 0 || iF < 0) throw new Error('El CSV no parece un listado de docentes o asistentes (faltan columnas de nombre o fecha de nacimiento).');
  const fs = all('funcionarios'), porComp = new Map(), porCorto = new Map();
  for (const f of fs) {
    const nc = norm(nombreCompleto(f)); if (nc) porComp.set(nc, f);
    if (f.nombre) porComp.set(norm(f.nombre), f);
    const tokN = norm(f.nombres || '').split(' ')[0], tokA = norm(f.apellidos || '').split(' ')[0];
    if (tokN && tokA) { const ck = tokN + ' ' + tokA; porCorto.set(ck, porCorto.has(ck) ? null : f); }
  }
  const updates = new Map(); let leidos = 0, sinFecha = 0, sinFicha = 0;
  for (const l of filasCsv) {
    const c = l.split(';'), m = /^(\d{1,2})[/-](\d{1,2})[/-]\d{2,4}$/.exec((c[iF] || '').trim()); leidos++;
    if (!m) { sinFecha++; continue; }
    const md = fmtCumple(+m[2], +m[1]); if (!md) { sinFecha++; continue; }
    const full = norm([(c[iN] || ''), c[iP], iM >= 0 ? c[iM] : ''].map(x => (x || '').trim()).filter(Boolean).join(' '));
    const n1a1 = norm([(c[iN] || '').trim().split(/\s+/)[0], (c[iP] || '').trim()].filter(Boolean).join(' '));
    const fu = porComp.get(full) || porComp.get(norm([(c[iN] || '').trim().split(/\s+/)[0], c[iP], iM >= 0 ? c[iM] : ''].filter(Boolean).join(' '))) || porCorto.get(n1a1);
    if (!fu) { sinFicha++; continue; }
    if (fu.cumpleanos !== md) updates.set(fu.id, { ...fu, cumpleanos: md });
  }
  const lista = [...updates.values()];
  if (!lista.length && !sinFicha) throw new Error('No se encontraron fechas de nacimiento válidas en el archivo.');
  if (lista.length) bulk('funcionarios', lista);
  return `Cumpleaños actualizados en Funcionarios: ${lista.length} fichas (de ${leidos} filas${sinFecha ? `, ${sinFecha} sin fecha válida` : ''}${sinFicha ? `, ${sinFicha} no coinciden con la nómina` : ''}).`;
}
// "NOV", "SEPT", "MARZO" o "NOVIEMBRE 2026" -> índice de mes
function mesDe(nombre) { const n = norm(nombre).replace(/[^a-z]/g, ''); return n.length < 3 ? -1 : MESES.findIndex(m => { const k = norm(m); return k.startsWith(n) || n.startsWith(k); }); }
const esSerial = c => (typeof c === 'number' && c > 40000 && c < 60000) || (typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.trim())); // fecha de Excel o texto AAAA-MM-DD
const serialISO = c => typeof c === 'string' ? c.trim() : iso(new Date(Math.round((c - 25569) * 86400000)));
const util = t => /[a-z0-9áéíóúñ]/i.test(t);

// ---- Base de horarios (BD_AppSheet_Horarios) ----
function importarBD(X, wb) {
  // Minimización de datos: el RUT y los enlaces a Drive del archivo de origen NO se importan.
  const func = filas(X, wb, '01_Funcionarios').filter(r => v(r.ID_Funcionario)).map(r => {
    const est = /docente/i.test(r.Estamento_Rol) ? 'Docente' : 'Asistente', sp = splitNombre(tituloCaso(v(r.Funcionario)), est);
    return {
      id: v(r.ID_Funcionario), nombres: sp.nombres, apellidos: sp.apellidos, estamento: est,
      cargo: v(r.Estamento_Rol), departamento: tituloCaso(v(r.Departamento)),
      horas_contrato: v(r.Horas_Contrato_Total), horas_lectivas: v(r.Horas_Clases_Cron), horas_no_lectivas: v(r.Horas_Preparacion), cumpleanos: '', email: ''
    };
  });
  const nomToId = new Map();
  for (const f of func) nomToId.set(norm(nombreCompleto(f)), f.id);
  for (const r of filas(X, wb, '01_Funcionarios')) if (v(r.ID_Funcionario) && v(r.Funcionario)) nomToId.set(norm(r.Funcionario), v(r.ID_Funcionario));
  const cursos = filas(X, wb, '02_Cursos').filter(r => v(r.ID_Curso)).map(r => ({
    id: v(r.ID_Curso), orden: +r.Orden_Nivel || 0, ciclo: normCiclo(v(r.Ciclo)) || v(r.Ciclo), jornada: /tarde/i.test(r.Jornada) ? 'TARDE' : 'MANANA',
    sala_id: v(r.ID_Sala_Base), profesor_jefe_id: nomToId.get(norm(v(r.Profesor_Jefe))) || '', profesor_pie_id: '',
    equipo_pie_ids: v(r.Equipo_PIE_Asignado).split(',').map(x => nomToId.get(norm(x)) || '').filter(Boolean).join(',')
  }));
  const esp = new Map();
  for (const r of filas(X, wb, '03_Salas')) if (v(r.ID_Sala)) esp.set(v(r.ID_Sala), { id: v(r.ID_Sala), nombre: v(r.Nombre_Sala), edificio: edificioDe(r.Nombre_Sala, r.Sede_Sector, r.Tipo_Espacio), tipo: v(r.Tipo_Espacio), capacidad: '', encargado_id: '' });
  const ensure = (id, nombre) => { if (id && !esp.has(id)) esp.set(id, { id, nombre: v(nombre) || id, edificio: edificioDe(nombre, '', ''), tipo: 'Dependencia', capacidad: '', encargado_id: '' }); };
  const bloques = [], vistos = new Set(); let omit = 0;
  for (const r of filas(X, wb, '04_Bloques_Horario')) {
    let ini = hhmm(r.Hora_Inicio), fin = hhmm(r.Hora_Fin); const id = v(r.ID_Bloque), lab = v(r.Bloque), num = /^(\d+)°$/.exec(lab);
    // Filas "Entre 2°", "Recreo", etc. son artefactos de celdas combinadas con horas de relleno: se omiten.
    if (!id || vistos.has(id) || !(num || lab === 'R')) { omit++; continue; }
    if (!(tmin(fin) > tmin(ini))) { // hora de término corrupta: se usa el bloque estándar de esa fila
      const std = BLOQUES.find(b => b.c === (/tarde/i.test(r.Jornada) ? 'T' : 'M') + (num ? num[1] : ''));
      if (!std || std.i !== ini) { omit++; continue; } fin = std.f;
    }
    vistos.add(id); ensure(v(r.ID_Sala), r.Sala_Dependencia);
    bloques.push({ id, func_id: v(r.ID_Funcionario), dia: +r.Orden_Dia, ini, fin, tipo: tipoDe(r.Tipo_Actividad), curso_id: v(r.ID_Curso), detalle: v(r.Asignatura_o_Detalle).slice(0, 200), sala_id: v(r.ID_Sala) });
  }
  // Complemento: clases que figuran en la grilla del curso pero no en el horario de ningún funcionario
  // (p. ej. "Por Asignar / Electivo"). Se agregan sin docente para que el horario del curso quede completo.
  const porNombre = new Map(filas(X, wb, '01_Funcionarios').map(r => [norm(r.Funcionario), v(r.ID_Funcionario)]));
  const salaCurso = new Map(cursos.map(c => [c.id, c.sala_id])), DCOL = ['Lunes', 'Martes', 'Miercoles', 'Jueves', 'Viernes']; let comp = 0;
  const cubierto = {}; for (const b of bloques) if (b.tipo === 'CLASE' && b.curso_id) (cubierto[b.curso_id + '|' + b.dia] = cubierto[b.curso_id + '|' + b.dia] || []).push([tmin(b.ini), tmin(b.fin)]);
  for (const r of filas(X, wb, '07_Grilla_Visual_Cursos_Salas')) {
    if (!/^1/.test(r.Tipo_Grilla) || !salaCurso.has(v(r.ID_Curso))) continue;
    const [ini, fin] = String(r.Horario_Desde_Hasta).split(/\s+-\s+/).map(hhmm); if (!(tmin(fin) > tmin(ini))) continue;
    DCOL.forEach((dc, i) => {
      const t = v(r[dc]), cur = v(r.ID_Curso); if (!t) return;
      if ((cubierto[cur + '|' + (i + 1)] || []).some(([a, b]) => a < tmin(fin) && b > tmin(ini))) return;
      const m = /^(.*?)\s*\((.*?)\)\s*(\[PIE:.*)?$/.exec(t), doc = m ? m[2].split(',').map(x => porNombre.get(norm(x))).find(Boolean) : '';
      bloques.push({ id: `G-${cur}-${i + 1}-${ini}`.replace(/\s+/g, ''), func_id: doc || '', dia: i + 1, ini, fin, tipo: 'CLASE', curso_id: cur, detalle: (m ? m[1] : t).slice(0, 200), sala_id: salaCurso.get(cur) || '' }); comp++;
    });
  }
  const matriz = filas(X, wb, '05_Actividades_Recurrentes').filter(r => v(r.ID_Actividad_Semanal)).map(r => {
    ensure(v(r.ID_Sala), r.Sala_Dependencia);
    const pids = v(r.Participantes_Convocados).split(/[,;]/).map(x => nomToId.get(norm(x)) || '').filter(Boolean).join(',');
    return { id: v(r.ID_Actividad_Semanal), categoria: /acle/i.test(r.Categoria_Actividad) ? 'TALLER_ACLE' : /reforz/i.test(r.Nombre_Actividad) && !/acle/i.test(r.Categoria_Actividad) ? 'REFORZAMIENTO' : 'REUNION_FIJA',
      dia: +r.Orden_Dia, ini: hhmm(r.Hora_Inicio), fin: hhmm(r.Hora_Fin), titulo: /acle/i.test(r.Categoria_Actividad) ? sinTaller(v(r.Nombre_Actividad)) : v(r.Nombre_Actividad), grupo: v(r.Ciclo_o_Departamento), sala_id: v(r.ID_Sala), participantes_ids: pids };
  });
  { // una sala física por número: "Sala 8 (Mañana)" y "Sala 8 (Tarde)" pasan a ser "Sala 8"
    const u = unificarSalas({ espacios: [...esp.values()], bloques, cursos, matriz });
    if (u) { for (const id of u.borrar) esp.delete(id); for (const e of u.espacios) esp.set(e.id, e);
      for (const [lista, c] of [[bloques, 'sala_id'], [cursos, 'sala_id'], [matriz, 'sala_id']]) for (const r of lista) if (u.mapa.has(r[c])) r[c] = u.mapa.get(r[c]); }
  }
  bulk('funcionarios', func, true); bulk('cursos', cursos, true); bulk('espacios', [...esp.values()], true); bulk('bloques', bloques, true); bulk('matriz', matriz, true);
  if (!all('semanas').length) bulk('semanas', generarSemanas((window.SIG_CONFIG || {}).ANIO || new Date().getFullYear()));
  return `Base de horarios importada: ${func.length} funcionarios, ${cursos.length} cursos, ${esp.size} espacios, ${bloques.length} bloques (${omit} filas de relleno omitidas, ${comp} clases sin docente asignado tomadas de la grilla de cursos) y ${matriz.length} actividades fijas.`;
}

// ---- Calendario Anual (grilla mensual humana) ----
const AREA_KW = [['PIE', /\bpie\b|diferencial|fonoaudi|psicopedag/], ['ACLE', /acle|taller|campeonato|extraescolar|deport/], ['Convivencia', /convivencia|apoderad|orientaci|efem|d[ií]a del|aniversario|acto/], ['Direccion', /direcci|slep|consejo escolar|cuenta p|sostenedor/]];
export function clasificar(t) {
  const n = norm(t), area = (AREA_KW.find(([, re]) => re.test(n)) || ['UTP'])[0];
  const h = /(\d{1,2})[:.](\d{2})\s*(?:[-–a]\s*(\d{1,2})[:.](\d{2}))?/.exec(t);
  const hora = h ? `${h[1].padStart(2, '0')}:${h[2]}` + (h[3] ? `-${h[3].padStart(2, '0')}:${h[4]}` : '') : '';
  return { area, hora };
}
function importarCalendario(X, wb) {
  // Formato real: cada día ocupa 1–2 columnas; una fila de fechas y debajo una línea por evento.
  // La columna contigua a la fecha lleva efemérides; a veces la fecha fue sobrescrita con texto (se infiere por sus vecinas).
  const nuevos = [], existentes = new Set();
  const agregar = (f, texto) => { for (const linea of String(texto).split(/\r?\n/)) {
    const t = linea.replace(/\.{4,}/g, ' ').replace(/^[\s•·\-*]+/, '').replace(/\s+/g, ' ').trim(); if (t.length < 3 || !util(t) || /^notes?:?$/i.test(t)) continue;
    const key = f + '|' + norm(t); if (existentes.has(key)) continue; existentes.add(key);
    nuevos.push({ id: uid('EV'), fecha: f, titulo: t.slice(0, 200), origen: 'Calendario anual', mensual: 'SI', cursos: '', espacio_id: '', detalle: '', ...clasificar(t) }); } };
  for (const name of wb.SheetNames) {
    const mi = mesDe(name); if (mi < 0) continue;
    const g = X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
    const filasFecha = []; g.forEach((row, r) => { if ((row || []).some(esSerial)) filasFecha.push(r); });
    filasFecha.forEach((r, n) => {
      const row = g[r], cols = []; row.forEach((c, i) => { if (esSerial(c)) cols.push(i); });
      const paso = cols.length > 1 ? Math.min(...cols.slice(1).map((c, i) => c - cols[i])) : 2, dias = new Map(cols.map(c => [c, serialISO(row[c])]));
      if (cols.length >= 3) for (let k = -6; k <= 6; k++) { // fechas faltantes dentro de la misma semana y mes
        const c = cols[0] + k * paso, f = addDias(dias.get(cols[0]), k);
        if (c < 0 || dias.has(c) || lunesDe(f) !== lunesDe(dias.get(cols[0])) || pd(f).getUTCMonth() !== mi) continue;
        dias.set(c, f); if (typeof row[c] === 'string') agregar(f, row[c]);
      }
      const fin = Math.min(n + 1 < filasFecha.length ? filasFecha[n + 1] : g.length, r + 16);
      for (const [c, f] of dias) for (let k = r; k < fin; k++) for (let j = c; j < c + paso; j++) {
        if (k === r && j === c) continue; const cel = (g[k] || [])[j]; if (typeof cel === 'string' && !esSerial(cel)) agregar(f, cel);
      }
    });
  }
  if (!nuevos.length) throw new Error('No se encontraron eventos en el calendario anual.');
  return sincronizarAnual(nuevos);
}
// El calendario anual es la fuente del calendario MENSUAL: al cargarlo, la app queda igual a él sin perder
// el detalle semanal ni lo editado en los eventos que siguen existiendo.
function sincronizarAnual(archivo) {
  const prev = all('eventos').filter(e => enMensual(e) && /anual/i.test(e.origen || '')), usados = new Set(), cambios = [], borrar = [];
  let iguales = 0, renombrados = 0, nuevos = 0, quitados = 0, degradados = 0, unidos = 0;
  for (const n of archivo) {
    const x = prev.find(e => !usados.has(e.id) && e.fecha === n.fecha && norm(e.titulo) === norm(n.titulo)) || prev.find(e => !usados.has(e.id) && e.fecha === n.fecha && mismoTitulo(e.titulo, n.titulo));
    if (x) { usados.add(x.id); if (x.titulo !== n.titulo) { cambios.push({ ...x, titulo: n.titulo }); renombrados++; } else iguales++; continue; }
    const sem = all('eventos').find(e => !enMensual(e) && !usados.has(e.id) && e.fecha === n.fecha && mismoTitulo(e.titulo, n.titulo)); // la misma actividad ya estaba en el semanal
    n.seccion = seccionDe(n); delete n.area;
    if (sem) { usados.add(sem.id); cambios.push(fusionar(n, sem)); borrar.push(sem.id); unidos++; } else { cambios.push(n); nuevos++; }
  }
  for (const e of prev) if (!usados.has(e.id)) {
    if (e.origen === 'Calendario anual') { borrar.push(e.id); quitados++; }
    else { cambios.push({ ...e, mensual: 'NO', origen: 'Calendario semanal' }); degradados++; } // traía detalle semanal: se conserva en la semana
  }
  if (cambios.length) bulk('eventos', cambios);
  for (const id of borrar) del('eventos', id);
  return `Calendario anual cargado: ${archivo.length} eventos en el mensual · ${nuevos} nuevos, ${unidos} unidos con su detalle semanal, ${renombrados} con nombre actualizado, ${quitados} quitados${degradados ? `, ${degradados} pasan solo a la semana` : ''}, ${iguales} sin cambios.`;
}

// ---- Calendario Semanal (hojas 01…NN; dos diseños: celda única por día, o pares hora|texto por secciones) ----
const RE_H = /^(\d{1,2})[:.](\d{2})\s*(?:hrs?\.?)?\s*(?:(?:-|–|a|:)\s*(\d{1,2})[:.](\d{2}))?\s*(?:hrs?\.?)?\s*[:\-–]?\s*(.*)$/i;
const p2 = n => String(n).padStart(2, '0');
function horaDe(v) { // serial de Excel o texto -> ["HH:MM" | "HH:MM-HH:MM", resto]
  if (typeof v === 'number' && v >= 0 && v < 1) { const m = Math.round(v * 1440); return [p2(Math.floor(m / 60)) + ':' + p2(m % 60), '']; }
  const m = RE_H.exec(String(v == null ? '' : v).trim()); if (!m || +m[1] > 23) return null;
  return [p2(m[1]) + ':' + m[2] + (m[3] ? '-' + p2(m[3]) + ':' + m[4] : ''), m[5].trim()];
}
const RE_SUB = /^(e\.? ?media|ensenanza media|[12][°a]? ?ciclo|parvulo|ed\.? parvularia|todos los ciclos|basica)\s*:?$/;
const RE_SEC = [[/^actividades estudiantes/, 'ev'], [/^reuniones externas/, 'ext'], [/^reforzamientos?$/, 'REFORZAMIENTO'], [/^talleres extraescolares/, 'TALLER_ACLE'],
  [/^(trabajo colaborativo|actividades funcionarios|reuniones$|consideraciones|feliz cumple|cumpleanos)/, 'omitir']];
function importarSemanal(X, wb) {
  const sem = semanas(); if (!sem.length) throw new Error('Primero genera las semanas lectivas (Ajustes → Datos y conexión).');
  const porNum = new Map(sem.filter(w => w.num).map(w => [w.num, w])), espacios = new Map(all('espacios').map(e => [norm(e.nombre), e.id]));
  const existentes = new Set(all('eventos').map(e => e.fecha + '|' + norm(e.titulo))), nuevos = [], fijos = []; let hojas = 0;
  const ultima = Math.max(...wb.SheetNames.filter(n => /^\d{1,2}$/.test(n.trim())).map(Number));
  for (const name of wb.SheetNames) {
    if (!/^\d{1,2}$/.test(name.trim())) continue; const w = porNum.get(+name); if (!w) continue; hojas++;
    const g = X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
    const hr = g.findIndex(r => (r || []).filter(c => typeof c === 'string' && /^\s*(lunes|martes|mi[eé]rcoles|jueves|viernes)\b/i.test(c)).length >= 3); if (hr < 0) continue;
    const dcols = []; g[hr].forEach((c, i) => { const m = typeof c === 'string' && /^\s*(lunes|martes|mi[eé]rcoles|jueves|viernes)\b/i.exec(c); if (m) dcols.push([i, ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'].indexOf(norm(m[1]))]); });
    const moderno = g.slice(hr + 1, hr + 3).some(r => (r || []).some(c => typeof c === 'string' && /actividades estudiantes/i.test(c)));
    for (const [c, d] of dcols) {
      const fecha = addDias(w.inicio, d), toks = []; // secuencia de {h: hora, x: texto} del día; null = separador
      if (moderno) for (let k = hr + 1; k < g.length; k++) { const a = (g[k] || [])[c], b = (g[k] || [])[c + 1], ha = a == null || a === '' ? null : horaDe(a), xb = typeof b === 'string' ? b.replace(/\s+/g, ' ').trim() : '';
        if ((a == null || String(a).trim() === '') && !xb) toks.push(null); else if (ha && (xb || ha[1])) toks.push({ h: ha[0], x: xb || ha[1] }); else if (ha) continue; else toks.push({ h: '', x: (String(a || '').replace(/\s+/g, ' ').trim() || xb), soloB: !String(a || '').trim() }); }
      else { toks.push({ h: '', x: 'Actividades Estudiantes' }); for (const linea of String((g[hr + 1] || [])[c] || '').split(/\r?\n/)) { const t = linea.replace(/\s+/g, ' ').trim(); if (!t) { toks.push(null); continue; } const h = horaDe(t); toks.push(h && h[1] ? { h: h[0], x: h[1] } : { h: '', x: t }); } }
      let modo = 'omitir', cur = null; const evs = [];
      for (const t of toks) {
        if (!t) { cur = null; continue; }
        const n = norm(t.x), sec = !t.h && RE_SEC.find(([re]) => re.test(n));
        if (sec) { modo = sec[1]; cur = null; continue; }
        if (modo === 'omitir') continue;
        if (modo === 'REFORZAMIENTO' || modo === 'TALLER_ACLE') { if (+name === ultima && t.h && /-/.test(t.h)) fijos.push({ categoria: modo, dia: d + 1, ini: t.h.slice(0, 5), fin: t.h.slice(6), titulo: modo === 'REFORZAMIENTO' ? 'Reforzamiento ' + t.x : sinTaller(t.x) }); continue; }
        const nota = !t.h && (RE_SUB.test(n) || /^[-•*]/.test(t.x) || (cur && /:$/.test(t.x)));
        if (cur && (nota || (t.h && cur.grupo))) { cur.nota.push((t.h ? t.h + ' ' : '') + t.x.replace(/^[-•*]\s*/, '')); continue; }
        if (!util(t.x)) continue;
        cur = { titulo: t.x.replace(/^[-•*]\s*/, ''), hora: t.h, nota: [], grupo: !t.h, ext: modo === 'ext' }; evs.push(cur);
      }
      for (const e of evs) {
        if (!e.hora && e.nota.length === 1) { const h = horaDe(e.nota[0]); if (h) { e.hora = h[0]; e.nota = h[1] ? [h[1]] : []; } }
        let espacio_id = ''; if (e.nota.length === 1 && espacios.has(norm(e.nota[0]))) { espacio_id = espacios.get(norm(e.nota[0])); e.nota = []; }
        const key = fecha + '|' + norm(e.titulo); if (existentes.has(key)) continue; existentes.add(key);
        nuevos.push({ id: uid('EV'), fecha, titulo: e.titulo.slice(0, 200), hora: e.hora, origen: e.ext ? 'Reunión externa' : 'Calendario semanal', mensual: 'NO', seccion: e.ext ? 'EXTERNA' : 'ESTUDIANTES', cursos: '', espacio_id, responsable: '', detalle: e.nota.join('\n').slice(0, 1500) });
      }
    }
  }
  if (!hojas) throw new Error('Las hojas del calendario semanal no calzan con las semanas lectivas configuradas.');
  let msg = `Calendario semanal importado: ${nuevos.length} actividades nuevas desde ${hojas} semanas.`;
  if (nuevos.length) bulk('eventos', nuevos);
  if (fijos.length >= 5) { // la matriz de talleres y reforzamientos se toma de la semana más reciente
    const vistos = new Set(), filas = fijos.filter(f => { const k = [f.categoria, f.dia, f.ini, norm(f.titulo)].join('|'); return vistos.has(k) ? false : vistos.add(k); }).map((f, i) => ({ id: `SEM-${f.categoria === 'TALLER_ACLE' ? 'T' : 'R'}${p2(i + 1)}`, grupo: '', sala_id: '', participantes_ids: '', ...f }));
    bulk('matriz', all('matriz').filter(m => m.categoria !== 'TALLER_ACLE' && m.categoria !== 'REFORZAMIENTO').concat(filas), true);
    msg += ` Matriz permanente actualizada desde la semana ${ultima}: ${filas.filter(f => f.categoria === 'TALLER_ACLE').length} talleres y ${filas.filter(f => f.categoria === 'REFORZAMIENTO').length} reforzamientos.`;
  }
  return msg;
}

// ---- Respaldo / exportación completa ----
// ================= BASE DE DATOS UNIFICADA (un solo libro .xlsx) =================
// Una hoja por tabla, con las mismas columnas que la planilla de Google. Es el único archivo que hay que conservar.
const ESQUEMA = {
  semanas: ['01_Semanas_Clases', ['id', 'inicio', 'fin', 'tipo', 'semestre', 'etiqueta']],
  eventos: ['02_Eventos_Calendario', ['id', 'fecha', 'titulo', 'hora', 'mensual', 'seccion', 'detalle', 'cursos', 'espacio_id', 'origen', 'web']],
  ausencias: ['03_Ausencias_Reemplazos', ['id', 'fecha', 'hasta', 'func_id', 'nombre', 'tipo', 'jornada', 'nota', 'cobertura']],
  funcionarios: ['04_Funcionarios', ['id', 'nombres', 'apellidos', 'estamento', 'departamento', 'cargo', 'horas_contrato', 'horas_lectivas', 'horas_no_lectivas', 'cumpleanos', 'email', 'cubre_ciclos', 'ciclo']],
  espacios: ['05_Espacios_Edificios', ['id', 'nombre', 'edificio', 'tipo', 'capacidad', 'encargado_id', 'reservable', 'orden', 'ubicacion']],
  cursos: ['06_Cursos', ['id', 'orden', 'ciclo', 'jornada', 'sala_id', 'profesor_jefe_id', 'profesor_pie_id', 'equipo_pie_ids']],
  matriz: ['07_Matriz_Fija_Semanal', ['id', 'categoria', 'dia', 'ini', 'fin', 'titulo', 'grupo', 'sala_id', 'participantes_ids', 'desde', 'hasta', 'sin']],
  bloques: ['08_Bloques_Docentes', ['id', 'func_id', 'dia', 'ini', 'fin', 'tipo', 'curso_id', 'detalle', 'sala_id']],
  proyectos: ['10_Proyectos', ['id', 'area', 'nombre', 'responsable_id', 'estado', 'doc_url', 'orden']],
  tareas: ['11_Tareas', ['id', 'proyecto_id', 'titulo', 'responsable_id', 'inicio', 'fin', 'hito', 'estado', 'duracion_min', 'agendada', 'evento_id', 'nota']],
  reservas: ['12_Reservas', ['id', 'fecha', 'ini', 'fin', 'espacio_id', 'curso_id', 'grupo', 'func_id', 'responsable', 'asignatura', 'actividad', 'recursos', 'lugar_original', 'origen']],
  suspensiones: ['13_Cursos_Sin_Clases', ['id', 'fecha', 'hasta', 'cursos', 'jornada', 'motivo']],
  solicitudes: ['14_Solicitudes', ['id', 'func_id', 'nombre', 'tipo', 'fecha', 'hasta', 'jornada', 'motivo', 'materiales', 'estado', 'respuesta', 'aus_id', 'creado', 'resuelto']],
};
const HOJA_DE = {}; for (const t in ESQUEMA) { HOJA_DE[ESQUEMA[t][0]] = t; HOJA_DE['SIG_' + t] = t; }
const LEEME = [
  ['GESTIÓN · BASE DE DATOS UNIFICADA'], [''],
  ['Este libro es la base de datos completa de la plataforma. Es el ÚNICO archivo que necesitas conservar.'],
  ['Para cargarlo: Ajustes → Base de datos → Actualizar / agregar a la base. Agrega las filas nuevas y actualiza las que tienen el mismo id; NO borra lo que ya está en la app.'],
  ['Para actualizarlo: Ajustes → Descargar base unificada (hazlo como respaldo cada cierto tiempo).'], [''],
  ['HOJAS DE DATOS (se pueden editar en Excel respetando los encabezados):'],
  ['01_Semanas_Clases', 'Semanas lectivas. tipo = LECTIVA o RECESO (los recesos no cuentan en la numeración).'],
  ['02_Eventos_Calendario', 'Todos los eventos. mensual = SI si aparece en el calendario MENSUAL (los hitos del calendario anual) o NO si es solo de la semana. detalle = lo que ocurre hora a hora (una línea por horario, ej. "08:30 Ingreso a sala"), visible solo en la semana, el PDF y el parte diario. seccion = INFO (información: plazos, feriados, cambios de horario; en rojo bajo la fecha), ESTUDIANTES, UTP, PIE, COLEGIO (convivencia, ACLE y dirección) o EXTERNA (siempre al final del día). La jornada no se guarda: sale de la hora. En detalle, una línea "## E-Media" es una subsección (separada con una línea sutil) y una línea "08:10 | 2° Medio A | Acto | Gimnasio" es hora | curso | actividad | lugar. origen = de dónde vino.'],
  ['03_Ausencias_Reemplazos', 'Ausencias y quién cubre cada bloque (columna cobertura: la administra la app). Para agregar a mano basta con fecha (desde), hasta (vacío = un día), func_id (correo institucional o código F), jornada (mañana, tarde o ambas) y tipo (licencia, administrativo o medio administrativo): el resto se completa al abrir la plataforma.'],
  ['04_Funcionarios', 'Nómina de funcionarios: nombres, apellidos, estamento (Docente, Asistente, Gestión), cumpleanos (MM-DD), ciclos (E-Parvularia, Primer-Ciclo, Segundo-Ciclo, E-Media), correo y horas. No incluye RUT.'],
  ['05_Espacios_Edificios', 'Dependencias. edificio = ED_MATRIZ, ED_CICLO_MENOR, ED_PIE o ED_COMUNES. encargado_id = ficha de 04_Funcionarios.'],
  ['06_Cursos', 'El id es el nombre del curso. ciclo = E-Parvularia, Primer-Ciclo, Segundo-Ciclo o E-Media. jornada = MANANA o TARDE. profesor_jefe_id, profesor_pie_id (titular) y equipo_pie_ids (resto del equipo PIE).'],
  ['07_Matriz_Fija_Semanal', 'categoria = TALLER_ACLE, REFORZAMIENTO, REUNION_FIJA o USO_ESPACIO. dia = 1 (lunes) a 5 (viernes). participantes_ids = fichas F separadas por coma.'],
  ['08_Bloques_Docentes', 'Horario de cada funcionario por bloque. De aquí salen los horarios de cursos, la sábana y la cobertura. tipo = CLASE, CODOC, NOLECT, AULAREC, COLAB, COLACION, TURNO, CONSEJO, LINEAL, DEPTO, COORD, GESTION, APOD, ACLE.'],
  ['10_Proyectos', 'Proyectos de la Planeación UTP (carta Gantt). area = GP, LID, CONV o REC. responsable_id = ficha de 04_Funcionarios. estado = EN_CURSO, BORRADOR o CERRADO.'],
  ['11_Tareas', 'Tareas de cada proyecto: una barra en la Gantt desde inicio hasta fin (AAAA-MM-DD). responsable_id = ficha de 04_Funcionarios. hito = SI si es un solo día clave (rombo). estado = PENDIENTE, EN_CURSO o HECHA.'],
  ['12_Reservas', 'Reservas puntuales de espacios realizadas por docentes.'],
  ['13_Cursos_Sin_Clases', 'Días o tramos sin clases por salida pedagógica o cierre anticipado.'],
  ['14_Solicitudes', 'Solicitudes de permiso de docentes con material adjunto para sus reemplazos.'], [''],
  ['REGLAS AL EDITAR A MANO:'],
  ['• No cambies la columna id ni los nombres de las hojas o encabezados. Para agregar una fila, inventa un id nuevo que no se repita.'],
  ['• Fechas como texto AAAA-MM-DD (ej.: 2026-11-12), cumpleaños como MM-DD (ej.: 03-15) y horas como texto HH:MM (ej.: 08:45).'],
  ['• Contiene datos personales del colegio: no lo subas a GitHub ni lo compartas fuera del equipo directivo.']
];
function importarUnificada(X, wb) {
  const tablas = {}, res = [], legCurso = [], legEsp = [], legPlan = [];
  for (const n of wb.SheetNames) { const t = HOJA_DE[n]; if (!t) continue;
    const cols = ESQUEMA[t][1], vistos = new Set(), rows = [];
    for (const r of X.utils.sheet_to_json(wb.Sheets[n], { raw: false, defval: '', dateNF: 'yyyy-mm-dd' })) {
      const id = String(r.id == null ? '' : r.id).trim(); if (!id || vistos.has(id)) continue; vistos.add(id);
      const o = { id }; for (const k of cols) { if (k === 'id') continue; let x = String(r[k] == null ? '' : r[k]).trim(); if (x === '') continue;
        if ((k === 'ini' || k === 'fin') && t !== 'tareas') x = hhmm(x) || x; else if (k === 'dia' || k === 'orden') x = +x || 0; o[k] = x; }
      if (t === 'funcionarios') {
        if (!o.nombres && !o.apellidos && r.nombre) { const sp = splitNombre(String(r.nombre).trim(), r.estamento || ''); o.nombres = sp.nombres; o.apellidos = sp.apellidos; }
        if (o.estamento) { const e = estamentos(o).join(','); if (e) o.estamento = e; }
        if (o.ciclo) { const c = ciclosLista(o.ciclo).join(','); if (c) o.ciclo = c; }
        if (o.cubre_ciclos) { const cc = ciclosLista(o.cubre_ciclos).join(','); if (cc) o.cubre_ciclos = cc; }
        if (o.cumpleanos) { const p = parseCumple(o.cumpleanos); if (p) o.cumpleanos = fmtCumple(p.mes, p.dia); }
      }
      if (t === 'cursos') {
        if (o.ciclo) o.ciclo = normCiclo(o.ciclo) || o.ciclo;
        if ((!o.profesor_jefe_id && r.profesor_jefe) || (!o.equipo_pie_ids && r.equipo_pie)) legCurso.push({ o, pj: String(r.profesor_jefe || '').trim(), pie: String(r.equipo_pie || '').trim() });
      }
      if (t === 'espacios' && !o.encargado_id && r.encargado) legEsp.push({ o, enc: String(r.encargado).trim() });
      if ((t === 'proyectos' || t === 'tareas') && !o.responsable_id && r.responsable) legPlan.push({ o, resp: String(r.responsable).trim() });
      if (t === 'matriz' && o.categoria === 'TALLER_ACLE' && o.titulo) o.titulo = sinTaller(o.titulo); // los talleres se nombran sin "Taller"
      if (t === 'eventos') { if (!o.detalle && r.nota) o.detalle = String(r.nota).trim(); if (!o.origen && r.tipo) o.origen = String(r.tipo).trim(); Object.assign(o, migrarEvento(o) || {}); if (o.mensual) o.mensual = /^s/i.test(o.mensual) ? 'SI' : 'NO'; if (o.especial) o.especial = /^s/i.test(o.especial) ? 'SI' : 'NO'; } // bases anteriores (nota, tipo)
      rows.push(o);
    }
    tablas[t] = rows;
  }
  // Resolver referencias por nombre desde libros antiguos (usando funcionarios importados o actuales)
  const fPool = [...(tablas.funcionarios || []), ...all('funcionarios')], fIdx = new Map();
  for (const f of fPool) { const nc = nombreCompleto(f); if (nc && !fIdx.has(norm(nc))) fIdx.set(norm(nc), f.id); }
  const resId = v => { const s = String(v || '').trim(); return !s ? '' : esIdF(s) ? s : (fIdx.get(norm(s)) || idPersona(s)); };
  for (const { o, pj, pie } of legCurso) {
    if (!o.profesor_jefe_id && pj) { const id = resId(pj); if (esIdF(id)) o.profesor_jefe_id = id; }
    if (!o.equipo_pie_ids && pie) o.equipo_pie_ids = pie.split(',').map(resId).filter(esIdF).join(',');
  }
  for (const { o, enc } of legEsp) { const id = resId(enc); if (id) o.encargado_id = id; }
  for (const { o, resp } of legPlan) { const id = resId(resp); if (id) o.responsable_id = id; }
  // Hoja legacy 09_Cumpleanos en libros antiguos → fusionar en 04_Funcionarios.cumpleanos
  const shCum = wb.Sheets['09_Cumpleanos'] || wb.Sheets['SIG_cumpleanos'];
  if (shCum) {
    const legCums = X.utils.sheet_to_json(shCum, { raw: false, defval: '' });
    if (!tablas.funcionarios) tablas.funcionarios = all('funcionarios').map(f => ({ ...f }));
    const fMap = new Map(tablas.funcionarios.map(f => [f.id, f]));
    const fNom = new Map(tablas.funcionarios.map(f => [norm(nombreCompleto(f)), f]));
    for (const c of legCums) {
      const md = fmtCumple(+c.mes, +c.dia); if (!md) continue;
      const f = (c.func_id && fMap.get(String(c.func_id).trim())) || fNom.get(norm(c.nombre || ''));
      if (f && !f.cumpleanos) f.cumpleanos = md;
    }
  }
  // Validación mínima antes de reemplazar: evita vaciar la app con un libro dañado.
  for (const e of tablas.eventos || []) if (!/^\d{4}-\d{2}-\d{2}$/.test(e.fecha || '')) throw new Error(`Fecha inválida en 02_Eventos_Calendario (id ${e.id}): "${e.fecha || ''}". Usa texto AAAA-MM-DD.`);
  for (const b of tablas.bloques || []) if (!(tmin(b.fin) > tmin(b.ini)) || !(b.dia >= 1 && b.dia <= 5)) throw new Error(`Bloque inválido en 08_Bloques_Docentes (id ${b.id}): revisa dia, ini y fin.`);
  for (const t of tablas.tareas || []) for (const k of ['inicio', 'fin']) if (t[k] && !/^\d{4}-\d{2}-\d{2}$/.test(t[k])) throw new Error(`Fecha inválida en 11_Tareas (id ${t.id}, ${k}): "${t[k]}". Usa texto AAAA-MM-DD.`);
  for (const t of tablas.tareas || []) if (!t.inicio) throw new Error(`Falta la fecha de inicio en 11_Tareas (id ${t.id}).`);
  for (const w of tablas.semanas || []) if (!/^\d{4}-\d{2}-\d{2}$/.test(w.inicio || '')) throw new Error(`Fecha inválida en 01_Semanas_Clases (id ${w.id}).`);
  // FUSIONAR, nunca reemplazar: lo que ya está en la app y no viene en el archivo se conserva; las filas con el mismo id se actualizan; las nuevas se agregan.
  // Las hojas vacías o ausentes no tocan nada. (Para reemplazar todo, se carga el archivo directo en la Hoja de Google.)
  for (const t in ESQUEMA) if (tablas[t] && tablas[t].length) {
    const ya = new Map(all(t).map(r => [r.id, JSON.stringify(r)])); let nuevas = 0, cambiadas = 0; const aEscribir = [];
    for (const r of tablas[t]) { const prev = ya.get(r.id); if (prev === undefined) { nuevas++; aEscribir.push(r); } else if (prev !== JSON.stringify(r)) { cambiadas++; aEscribir.push(r); } }
    if (aEscribir.length) bulk(t, aEscribir);
    if (nuevas || cambiadas) res.push(`${{ matriz: 'actividades fijas' }[t] || t}: ${nuevas} nuevas, ${cambiadas} actualizadas`);
  }
  return `Base unificada cargada (fusionada, no se borró nada): ${res.length ? res.join('; ') : 'sin diferencias con lo que ya había'}.`;
}
export async function exportarLibro() {
  const X = await sheetjs();
  XLSX_escribir(X);
}
function XLSX_escribir(X) {
  const wb = X.utils.book_new(), lee = X.utils.aoa_to_sheet(LEEME); lee['!cols'] = [{ wch: 28 }, { wch: 120 }]; X.utils.book_append_sheet(wb, lee, 'LEEME');
  const ANCHO = { titulo: 46, mensual: 9, nombres: 24, apellidos: 24, nombre: 34, detalle: 34, nota: 40, cobertura: 30, participantes_ids: 28, equipo_pie_ids: 20, profesor_jefe_id: 14, profesor_pie_id: 14, encargado_id: 14, responsable_id: 16, cumpleanos: 12, cargo: 34, id: 20, foco: 30 };
  const val = (t, r, k) => {
    if (t === 'eventos') { if (k === 'seccion') return seccionDe(r); if (k === 'mensual') return r.mensual || 'NO'; }
    if (t === 'funcionarios') {
      if ((k === 'nombres' || k === 'apellidos') && !r.nombres && !r.apellidos && r.nombre) return splitNombre(r.nombre, r.estamento)[k];
      if (k === 'estamento') return estamentos(r).join(',');
      if (k === 'ciclo') return ciclosLista(r.ciclo).join(',');
      if (k === 'cubre_ciclos') return ciclosLista(r.cubre_ciclos).join(',');
    }
    if (t === 'cursos' && k === 'ciclo') return normCiclo(r.ciclo) || r.ciclo || '';
    if (t === 'espacios' && k === 'encargado_id') return r.encargado_id || r.encargado || '';
    if ((t === 'proyectos' || t === 'tareas') && k === 'responsable_id') return r.responsable_id || r.responsable || '';
    return r[k] == null ? '' : String(r[k]);
  };
  for (const t in ESQUEMA) { const [hoja, cols] = ESQUEMA[t];
    const orden = t === 'tareas' ? (a, b) => String(a.inicio).localeCompare(String(b.inicio)) || String(a.proyecto_id).localeCompare(String(b.proyecto_id)) : t === 'proyectos' ? (a, b) => String(a.area).localeCompare(String(b.area)) || (+a.orden || 99) - (+b.orden || 99) : t === 'eventos' || t === 'ausencias' ? (a, b) => String(a.fecha).localeCompare(String(b.fecha)) : t === 'semanas' ? (a, b) => String(a.inicio).localeCompare(String(b.inicio)) : t === 'cursos' ? (a, b) => a.orden - b.orden : t === 'bloques' ? (a, b) => String(a.func_id).localeCompare(String(b.func_id), 'es', { numeric: true }) || a.dia - b.dia || tmin(a.ini) - tmin(b.ini) : (a, b) => String(a.id).localeCompare(String(b.id), 'es', { numeric: true });
    const aoa = [cols].concat(all(t).slice().sort(orden).map(r => cols.map(k => val(t, r, k))));
    const ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = cols.map(k => ({ wch: ANCHO[k] || 14 })); ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(aoa.length - 1, 0), c: cols.length - 1 } }) };
    X.utils.book_append_sheet(wb, ws, hoja); }
  X.writeFile(wb, `Gestion-BD_${new Date().toISOString().slice(0, 10)}.xlsx`, { compression: true });
}
export { EDIFICIOS };

// ---- Reservas de espacios exportadas desde la app anterior (hoja "actividades") ----
// Los usos que se repiten 12 semanas o más ya están como actividades permanentes (matriz / horarios): no se importan.
// Se descartan duplicados, se juntan los bloques seguidos y todas quedan activas. Se ignoran las hojas de usuarios (claves).
const RS_M = [['08:00', '08:45'], ['08:45', '09:30'], ['09:45', '10:30'], ['10:30', '11:15'], ['11:30', '12:15'], ['12:15', '13:00'], ['13:00', '13:45'], ['13:45', '14:30'], ['14:30', '15:15']];
const RS_T = [['14:00', '14:45'], ['14:45', '15:30'], ['15:45', '16:30'], ['16:30', '17:15'], ['17:30', '18:15'], ['18:15', '19:00'], ['19:00', '19:45']];
const RS_LUGAR = { 'sala de computacion': 'SALA-COMPUTACION', 'sala de computacion cm': 'SALA-COMPUTACIONCM', 'gimnasio cm': 'SALA-GIMNASIOCICLOMENOR', 'gimnasio': 'SALA-GIMNASIOMATRIZ',
  'biblioteca cm': 'SALA-BIBLIOTECA', 'biblioteca': 'SALA-BIBLIOTECAMATRIZ', 'hall cm': 'SALA-HALLCM', 'patio cm': 'SALA-PATIOCM', 'laboratorio de ciencias': 'SALA-LABCIENCIAS', 'sala de profesores': 'SALA-SALAPROFESORESPIE' };
function rsCurso(c) {
  const t = String(c || '').trim(), m = /^(\d)\s*M\s*([A-D])$/i.exec(t), b = /^(\d)\s*°\s*([A-D])$/i.exec(t);
  const id = m ? `${m[1]}° MEDIO ${m[2].toUpperCase()}` : b ? `${b[1]}° BÁSICO ${b[2].toUpperCase()}` : '';
  return id && all('cursos').some(x => x.id === id) ? id : '';
}
function rsLugar(l, curso) {
  const k = norm(l); if (RS_LUGAR[k]) return RS_LUGAR[k];
  let m = /^sala (\d{1,2})$/.exec(k); if (m && all('espacios').some(e => e.id === 'SALA-SALA' + m[1])) return 'SALA-SALA' + m[1];
  m = /^sala (\d)° ?([ab])$/.exec(k); if (m) return 'SALA-SALACICLOMENOR' + m[1] + m[2].toUpperCase();
  if (k === 'sala de clases' && curso) return (all('cursos').find(c => c.id === curso) || {}).sala_id || '';
  return '';
}
function rsPersona(n) { // "Valentina Medina" / "ISABEL CONTRERAS CHANDIA" → ID de la nómina si hay una sola coincidencia (nombre + apellido)
  const t = new Set(norm(n).split(' ').filter(w => w.length > 2)); if (t.size < 2) return '';
  const c = all('funcionarios').filter(f => { const w = new Set(norm(nombreCompleto(f)).split(' ')); let k = 0; for (const x of t) if (w.has(x)) k++; return k >= 2; });
  return c.length === 1 ? c[0].id : '';
}
async function importarReservas(X, wb) {
  const filas = X.utils.sheet_to_json(wb.Sheets.actividades, { defval: '', raw: false });
  const semana = f => { const d = pd(f), j = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return Math.floor((d - j) / 6048e5); };
  const horas = r => { const b = +r.bloque, j = String(r.jornada);
    if (j === 'manana' && RS_M[b]) return RS_M[b]; if (j === 'tarde' && RS_T[b]) return RS_T[b];
    if (r.horaInicio && r.horaFin) return [hhmm(r.horaInicio), hhmm(r.horaFin)]; return RS_M[b] || null; };
  const base = filas.filter(r => /^\d{4}-\d\d-\d\d$/.test(String(r.fecha).trim())).map(r => { const h = horas(r); return h && { r, fecha: String(r.fecha).trim(), ini: h[0], fin: h[1], dow: dow(String(r.fecha).trim()) }; }).filter(Boolean);
  const patron = x => [x.r.lugar, x.r.curso, norm(x.r.nombre), x.r.asignatura, x.dow, x.ini].join('|'), sems = new Map();
  for (const x of base) (sems.get(patron(x)) || sems.set(patron(x), new Set()).get(patron(x))).add(semana(x.fecha));
  const puntuales = base.filter(x => sems.get(patron(x)).size < 12), fijas = base.length - puntuales.length;
  // una reserva por (fecha, lugar, curso, actividad, docente) y tramo continuo
  const clave = x => [x.fecha, x.r.lugar, x.r.curso, norm(x.r.nombre), norm(x.r.docente)].join('|'), grupos = new Map();
  for (const x of puntuales) (grupos.get(clave(x)) || grupos.set(clave(x), []).get(clave(x))).push(x);
  const out = []; let dup = 0;
  for (const l of grupos.values()) {
    l.sort((a, b) => tmin(a.ini) - tmin(b.ini));
    let cur = null;
    for (const x of l) {
      if (cur && tmin(x.ini) <= tmin(cur.fin) + 15) { if (tmin(x.fin) <= tmin(cur.fin)) { dup++; continue; } cur.fin = x.fin; continue; } // seguido o repetido
      const r = x.r, curso = rsCurso(r.curso), esp = rsLugar(r.lugar, curso);
      let rec = ''; try { const a = JSON.parse(r.recursos || '[]'); rec = a.map(z => `${z.nombre}${z.cantidad ? ' x' + z.cantidad : ''}`).join(', '); } catch { }
      cur = { fecha: x.fecha, ini: x.ini, fin: x.fin, espacio_id: esp, curso_id: curso, grupo: curso ? '' : String(r.curso || '').trim(), func_id: rsPersona(r.docente), responsable: String(r.docente || '').trim(),
        asignatura: String(r.asignatura || '').trim(), actividad: String(r.nombre || '').trim().slice(0, 200), recursos: rec, lugar_original: String(r.lugar || '').trim(), origen: 'App anterior' };
      out.push(cur);
    }
  }
  for (const r of out) r.id = 'RS-' + [r.fecha, r.ini, r.espacio_id || norm(r.lugar_original), norm(r.curso_id || r.grupo), norm(r.actividad).slice(0, 20)].join('|').replace(/[^a-z0-9|:-]/gi, '').slice(0, 90);
  const ids = new Set(); const filasOk = out.filter(r => ids.has(r.id) ? (dup++, false) : ids.add(r.id));
  bulk('reservas', filasOk, false);
  const sinEsp = filasOk.filter(r => !r.espacio_id).length, sinDoc = filasOk.filter(r => !r.func_id).length;
  return `Reservas importadas: ${filasOk.length} (de ${filas.length} filas; ${fijas} eran usos fijos semanales y se omitieron; ${dup} duplicadas). ${sinEsp} sin espacio reconocido y ${sinDoc} con docente sin ficha en la nómina (quedan con el nombre escrito).`;
}
