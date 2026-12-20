/**
 * Gestión (antes SIG-UTP) · Backend en Google Apps Script sobre una Google Sheet.
 * Seguridad: cada petición trae un ID token de Google; se verifica firma/audiencia con Google
 * y el correo debe estar en la hoja `usuarios` (rol admin | editor | lector).
 * La base de datos es la misma Hoja de Google "Gestión-BD" (pestañas 01_… a 09_…), así que se puede editar
 * desde la app, a mano en la hoja o con otras herramientas: los cambios hechos fuera de la app se detectan por la
 * fecha de modificación del archivo y las apps descargan todo de nuevo.
 * Instalación: ver README. Ejecuta `instalar()` una vez desde el editor.
 */
// Pestaña de la Hoja para cada tabla (mismos nombres que la base unificada .xlsx).
var HOJAS = { semanas: '01_Semanas_Clases', eventos: '02_Eventos_Calendario', ausencias: '03_Ausencias_Reemplazos', funcionarios: '04_Funcionarios',
  espacios: '05_Espacios_Edificios', cursos: '06_Cursos', matriz: '07_Matriz_Fija_Semanal', bloques: '08_Bloques_Docentes',
  proyectos: '10_Proyectos', tareas: '11_Tareas', reservas: '12_Reservas', suspensiones: '13_Cursos_Sin_Clases',
  solicitudes: '14_Solicitudes' };
var MARGEN_EXTERNO = 10000; // ms: diferencia mínima para considerar que alguien editó la hoja fuera de la app
var TABLAS = {
  semanas: ['id', 'inicio', 'fin', 'tipo', 'semestre', 'etiqueta'],
  eventos: ['id', 'fecha', 'titulo', 'hora', 'mensual', 'seccion', 'detalle', 'cursos', 'espacio_id', 'origen', 'web'], // web: SI = se publica en la página web del colegio (otro script lo lee) // sin jornada (sale de la hora), responsable, área ni nota especial
  ausencias: ['id', 'fecha', 'hasta', 'func_id', 'nombre', 'tipo', 'jornada', 'nota', 'cobertura'],
  funcionarios: ['id', 'nombres', 'apellidos', 'estamento', 'departamento', 'cargo', 'horas_contrato', 'horas_lectivas', 'horas_no_lectivas', 'cumpleanos', 'email', 'cubre_ciclos', 'ciclo'],
  cursos: ['id', 'orden', 'ciclo', 'jornada', 'sala_id', 'profesor_jefe_id', 'profesor_pie_id', 'equipo_pie_ids'],
  espacios: ['id', 'nombre', 'edificio', 'tipo', 'capacidad', 'encargado_id', 'reservable', 'orden', 'ubicacion'],
  bloques: ['id', 'func_id', 'dia', 'ini', 'fin', 'tipo', 'curso_id', 'detalle', 'sala_id'],
  matriz: ['id', 'categoria', 'dia', 'ini', 'fin', 'titulo', 'grupo', 'sala_id', 'participantes_ids', 'desde', 'hasta', 'sin'], // desde/hasta: vigencia; sin: fechas quitadas solo esa semana
  proyectos: ['id', 'area', 'nombre', 'responsable_id', 'estado', 'doc_url', 'orden'],
  tareas: ['id', 'proyecto_id', 'titulo', 'responsable_id', 'inicio', 'fin', 'hito', 'estado', 'duracion_min', 'agendada', 'evento_id', 'nota'],
  reservas: ['id', 'fecha', 'ini', 'fin', 'espacio_id', 'curso_id', 'grupo', 'func_id', 'responsable', 'asignatura', 'actividad', 'recursos', 'lugar_original', 'origen'],
  suspensiones: ['id', 'fecha', 'hasta', 'cursos', 'jornada', 'motivo'],
  // Solicitudes de permiso de los docentes (administrativos) con el material para cada bloque que se debe cubrir.
  solicitudes: ['id', 'func_id', 'nombre', 'tipo', 'fecha', 'hasta', 'jornada', 'motivo', 'materiales', 'estado', 'respuesta', 'aus_id', 'creado', 'resuelto']
};
var META = ['_rev', '_del', '_por'];
var SOLO_ADMIN = { funcionarios: 1, cursos: 1, espacios: 1, bloques: 1, matriz: 1, semanas: 1 };
var MAX_OPS = 1500, MAX_CELDA = 30000; // celdas de hasta 30 000 caracteres (Sheets admite 50 000): coberturas y materiales en JSON
// Datos que reciben los docentes: sin planeación interna, sin correos ni horas de contrato, y de las ausencias solo el reemplazo que les toca (sin motivo).
var DOCENTE_NO = { proyectos: 1, tareas: 1 };
var DOCENTE_COLS = { funcionarios: ['id', 'nombres', 'apellidos', 'estamento', 'departamento', 'cargo', 'cumpleanos'], ausencias: ['id', 'fecha', 'hasta', 'func_id', 'jornada', 'cobertura'] };

/** Ejecutar UNA vez: prepara las pestañas (agrega columnas de control) y te registra como administrador. */
function instalar() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), p = PropertiesService.getScriptProperties(), rev = Math.max(1, Number(p.getProperty('REV')) || 0);
  Object.keys(TABLAS).forEach(function (t) {
    var sh = hoja_(ss, HOJAS[t], TABLAS[t].concat(META)), vals = sh.getDataRange().getDisplayValues(), cr = vals[0].indexOf('_rev');
    var marcas = [], hay = false; // filas que vienen de la base unificada: quedan como ya sincronizadas
    for (var r = 1; r < vals.length; r++) { var v = vals[r][cr]; if (!v && vals[r][0]) hay = true; marcas.push([v || (vals[r][0] ? String(rev) : '')]); }
    if (hay) sh.getRange(2, cr + 1, marcas.length, 1).setNumberFormat('@').setValues(marcas);
  });
  hoja_(ss, 'accesos', ACCESOS_COLS);
  var u = hoja_(ss, 'usuarios', ['email', 'rol', 'nombre', 'func_id']); // func_id: ficha de la nómina (rol docente)
  if (u.getLastRow() < 2) u.appendRow([Session.getEffectiveUser().getEmail().toLowerCase(), 'admin', 'Administrador/a']);
  p.setProperty('REV', String(rev));
  if (!p.getProperty('EXTERNO')) p.setProperty('EXTERNO', '1');
  if (!p.getProperty('GOOGLE_CLIENT_ID')) p.setProperty('GOOGLE_CLIENT_ID', 'PEGA_AQUI_TU_CLIENT_ID');
  SpreadsheetApp.flush(); p.setProperty('ULTIMA', String(Date.now()));
}
/** Pestaña con encabezados: si existe, agrega al final las columnas que falten (no toca las que ya están). */
function hoja_(ss, nombre, cols) {
  var sh = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
  if (sh.getLastRow() === 0) { sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold'); sh.setFrozenRows(1); }
  else {
    var head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0], faltan = cols.filter(function (c) { return head.indexOf(c) < 0; });
    if (faltan.length) { if (sh.getMaxColumns() < head.length + faltan.length) sh.insertColumnsAfter(sh.getMaxColumns(), head.length + faltan.length - sh.getMaxColumns()); sh.getRange(1, head.length + 1, 1, faltan.length).setValues([faltan]).setFontWeight('bold'); }
  }
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).setNumberFormat('@'); // todo como texto: evita fórmulas inyectadas
  return sh;
}
// ---------- filas escritas a mano en la planilla ----------
// Donde va una persona se puede escribir su correo institucional: se traduce al código de su ficha (F01…).
// Una ausencia escrita a mano necesita solo: fecha (desde), hasta (vacío = un día), func_id (correo o código), jornada y tipo;
// el servidor completa id, nombre y formatos la próxima vez que alguien abre la plataforma.
var REF_PERSONA = { ausencias: ['func_id'], bloques: ['func_id'], cursos: ['profesor_jefe_id', 'profesor_pie_id', 'equipo_pie_ids'], espacios: ['encargado_id'], matriz: ['participantes_ids'], proyectos: ['responsable_id'], tareas: ['responsable_id'] };
function sinTildes_(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
/** Correo (en minúsculas) → código de ficha, solo fichas vigentes. */
function correos_(ss) {
  var sh = ss.getSheetByName(HOJAS.funcionarios), out = { porCorreo: {}, nombre: {} }; if (!sh) return out;
  var v = sh.getDataRange().getDisplayValues(), h = v[0], ie = h.indexOf('email'), ii = h.indexOf('id'), id = h.indexOf('_del'),
    inoms = h.indexOf('nombres'), iapes = h.indexOf('apellidos'), inom = h.indexOf('nombre');
  for (var r = 1; r < v.length; r++) {
    if (!v[r][ii] || (id >= 0 && v[r][id])) continue;
    var nom = [inoms >= 0 ? v[r][inoms] : '', iapes >= 0 ? v[r][iapes] : ''].filter(Boolean).join(' ').trim();
    out.nombre[v[r][ii]] = nom || (inom >= 0 ? v[r][inom] : '');
    if (ie >= 0 && v[r][ie]) out.porCorreo[String(v[r][ie]).trim().toLowerCase()] = v[r][ii];
  }
  return out;
}
function persona_(s, F) { s = String(s || '').trim(); return s.indexOf('@') > 0 ? (F.porCorreo[s.toLowerCase()] || s) : s; }
/** 15/12/2026, 15-12-26 o 2026-12-15 → 2026-12-15; si no se entiende, se deja como está (lo marca el modo revisión). */
function fechaIso_(s) {
  s = String(s || '').trim(); if (!s || /^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  var m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/); if (!m) return s;
  var y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}
function jornada_(s) {
  var t = sinTildes_(s); if (!t || /ambas|completa|todo|dia/.test(t)) return 'AMBAS';
  if (/^(m|am)$|manana/.test(t)) return 'MANANA'; if (/^(t|pm)$|tarde/.test(t)) return 'TARDE';
  return String(s).trim(); // p. ej. un rango 11:00-14:00
}
function tipoAus_(s) {
  var t = sinTildes_(s), k = String(s || '').trim().toUpperCase(); if (!t) return '';
  if (['LICENCIA', 'ADMINISTRATIVO', 'ADMIN_MEDIO', 'SALIDA_CAMPEONATO', 'CAPACITACION'].indexOf(k) >= 0) return k;
  if (/^lic/.test(t)) return 'LICENCIA'; if (/medio|1\/2/.test(t)) return 'ADMIN_MEDIO'; if (/^adm/.test(t)) return 'ADMINISTRATIVO';
  return k;
}
function completarManuales_(ss, rev) {
  var F = correos_(ss);
  Object.keys(REF_PERSONA).forEach(function (t) {
    var sh = ss.getSheetByName(HOJAS[t]); if (!sh || sh.getLastRow() < 2) return;
    var vals = sh.getDataRange().getDisplayValues(), h = vals[0], c = {}, cambio = false; h.forEach(function (x, i) { c[x] = i; });
    for (var r = 1; r < vals.length; r++) {
      var f = vals[r], ant = f.join('\u0001');
      REF_PERSONA[t].forEach(function (k) { if (c[k] == null || !f[c[k]]) return;
        f[c[k]] = String(f[c[k]]).split(',').map(function (x) { return persona_(x, F); }).join(k === 'participantes_ids' || k === 'equipo_pie_ids' ? ',' : ''); });
      if (t === 'ausencias' && c._rev != null && !f[c._rev] && (f[c.fecha] || f[c.func_id])) { // fila escrita a mano
        if (!f[c.id]) f[c.id] = 'AU-' + Date.now().toString(36) + Utilities.getUuid().replace(/-/g, '').slice(0, 6);
        f[c.fecha] = fechaIso_(f[c.fecha]); if (c.hasta != null) f[c.hasta] = fechaIso_(f[c.hasta]);
        if (c.hasta != null && f[c.hasta] === f[c.fecha]) f[c.hasta] = '';
        if (c.jornada != null) f[c.jornada] = jornada_(f[c.jornada]);
        if (c.tipo != null) f[c.tipo] = tipoAus_(f[c.tipo]);
        if (c.nombre != null && !f[c.nombre] && F.nombre[f[c.func_id]]) f[c.nombre] = F.nombre[f[c.func_id]];
        f[c._rev] = String(rev); if (c._por != null) f[c._por] = 'planilla';
      }
      if (f.join('\u0001') !== ant) cambio = true;
    }
    if (!cambio) return;
    for (var w = 1; w < vals.length; w++) for (var z = 0; z < h.length; z++) vals[w][z] = limpiar_(vals[w][z]);
    sh.getRange(1, 1, vals.length, h.length).setNumberFormat('@').setValues(vals);
  });
  SpreadsheetApp.flush();
}

/** ¿Alguien modificó la Hoja fuera de la app (a mano o con otra herramienta) desde la última escritura del backend? */
function cambioExterno_(ss, props) {
  try { return DriveApp.getFileById(ss.getId()).getLastUpdated().getTime() > (Number(props.getProperty('ULTIMA')) || 0) + MARGEN_EXTERNO; }
  catch (e) { return false; }
}

/**
 * La app ahora vive en la plataforma (GitHub Pages) y usa este proyecto solo como API (doPost).
 * Quien abra la URL antigua /exec, o un Google Sites que la incrustaba, llega a la plataforma.
 */
var URL_PLATAFORMA = 'https://plataforma.colegiomarinadechile.cl/';
function doGet() {
  return HtmlService.createHtmlOutput('<p style="font-family:sans-serif">Gestión ahora está en la plataforma del colegio: ' +
      '<a href="' + URL_PLATAFORMA + '" target="_top">' + URL_PLATAFORMA + '</a></p>')
    .setTitle('Gestión · Colegio Marina de Chile')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function urlApp_() { try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; } }

/** Llamado por la app con google.script.run: la identidad la da la sesión de Google (cuentas del dominio). */
function api(cuerpo) {
  try {
    var email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
    if (!email) return JSON.stringify({ ok: false, code: 401, loginUrl: urlApp_(), error: 'No se pudo identificar tu cuenta. Entra con tu cuenta del colegio.' });
    var us = usuarioDe_(email), role = us.role;
    if (!role) return JSON.stringify({ ok: false, code: 403, loginUrl: urlApp_(), error: 'La cuenta ' + email + ' no está autorizada. Pide acceso a la Jefatura de UTP.' });
    var req = JSON.parse(cuerpo || '{}');
    if (!(req.ops || []).length) { try { respaldar_(false); } catch (e) { console.error('respaldo', e); } } // al abrir la app: copia si corresponde
    var u = { ok: true, email: email, role: role, func_id: us.func_id };
    var res = procesar_(req, u);
    registrarAcceso_(u, 'Apps Script');
    return JSON.stringify(conAccesos_(res, req, u));
  } catch (err) { console.error(err); return JSON.stringify({ ok: false, code: 500, error: 'Error interno del servidor.' }); }
}

// ---------- registro de accesos ----------
// Cada vez que alguien entra a la plataforma (primera petición tras 30 minutos sin actividad) se agrega una fila a la pestaña `accesos`:
// fecha y hora, cuenta, rol, ficha y por dónde entró. Solo la administración puede verlo desde Configuración. Nunca interrumpe la app.
var ACCESO_VENTANA_S = 1800, ACCESOS_MAX = 5000, ACCESOS_COLS = ['fecha_hora', 'email', 'rol', 'func_id', 'via'];
function registrarAcceso_(u, via) {
  try {
    var cache = CacheService.getScriptCache(), k = 'acc_' + u.email;
    if (cache.get(k)) return; // sigue en la misma visita
    cache.put(k, '1', ACCESO_VENTANA_S);
    var sh = hoja_(SpreadsheetApp.getActiveSpreadsheet(), 'accesos', ACCESOS_COLS);
    sh.appendRow([Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'), u.email, u.role, u.func_id || '', via]);
    if (sh.getLastRow() > ACCESOS_MAX + 500) sh.deleteRows(2, sh.getLastRow() - ACCESOS_MAX - 1); // conserva los últimos ACCESOS_MAX
    SpreadsheetApp.flush();
    PropertiesService.getScriptProperties().setProperty('ULTIMA', String(Date.now()));
  } catch (e) { console.error('acceso', e); }
}
/** Si un administrador lo pide (`accesos: true`), agrega a la respuesta los últimos 300 ingresos (más recientes primero). */
function conAccesos_(res, req, u) {
  if (!req.accesos || u.role !== 'admin' || !res || !res.ok) return res;
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('accesos'), n = sh ? sh.getLastRow() - 1 : 0, out = [];
    if (n > 0) { var v = sh.getRange(Math.max(2, sh.getLastRow() - 299), 1, Math.min(n, 300), ACCESOS_COLS.length).getDisplayValues(); for (var i = v.length - 1; i >= 0; i--) out.push(v[i]); }
    res.accesos = out;
  } catch (e) { res.accesos = []; }
  return res;
}

// ---------- respaldo automático ----------
// Cada 2 días se guarda una copia completa de la Hoja en la carpeta "SIG-UTP Respaldos" (junto a la base) y se conservan
// las últimas 15. Se hace al abrir la app y, si se ejecutó instalarRespaldo(), también con una tarea diaria de Apps Script.
var RESPALDO_CADA_MS = 2 * 24 * 3600 * 1000, RESPALDOS_MAX = 15, CARPETA_RESPALDOS = 'SIG-UTP Respaldos';
function crearCopiaRespaldo_(ss, prefijo) {
  var f = DriveApp.getFileById(ss.getId()), ps = f.getParents(), padre = ps.hasNext() ? ps.next() : DriveApp.getRootFolder();
  var it = padre.getFoldersByName(CARPETA_RESPALDOS), dir = it.hasNext() ? it.next() : padre.createFolder(CARPETA_RESPALDOS);
  var nombre = ss.getName() + ' · ' + (prefijo || 'respaldo') + ' ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH.mm');
  return f.makeCopy(nombre, dir);
}
function respaldar_(forzar) {
  var p = PropertiesService.getScriptProperties(), vence = function () { return Date.now() - (Number(p.getProperty('RESPALDO')) || 0) >= RESPALDO_CADA_MS - 3600000; };
  if (!forzar && !vence()) return false;
  var lock = LockService.getScriptLock(); if (!lock.tryLock(2000)) return false;
  try {
    if (!forzar && !vence()) return false; // otra ejecución ya lo hizo
    var ss = SpreadsheetApp.getActiveSpreadsheet(), f = DriveApp.getFileById(ss.getId()), ps = f.getParents(), padre = ps.hasNext() ? ps.next() : DriveApp.getRootFolder();
    var it = padre.getFoldersByName(CARPETA_RESPALDOS), dir = it.hasNext() ? it.next() : padre.createFolder(CARPETA_RESPALDOS);
    crearCopiaRespaldo_(ss, 'respaldo');
    p.setProperty('RESPALDO', String(Date.now()));
    var copias = [], fs = dir.getFiles(); while (fs.hasNext()) copias.push(fs.next());
    copias.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
    copias.slice(RESPALDOS_MAX).forEach(function (x) { x.setTrashed(true); }); // a la papelera: se puede recuperar 30 días
    return true;
  } finally { lock.releaseLock(); }
}
/** Ejecutar UNA vez desde el editor: crea la tarea diaria (copia cada 2 días aunque nadie abra la app) y hace la primera copia. */
function instalarRespaldo() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'respaldoAutomatico') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('respaldoAutomatico').timeBased().everyDays(1).atHour(3).create();
  respaldar_(true);
}
function respaldoAutomatico() { respaldar_(false); }
/** Copia inmediata (por ejemplo, antes de un cambio grande). */
function respaldarAhora() { respaldar_(true); }

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents || '{}');
    var u = autenticar_(req.token);
    if (!u.ok) return json_(u);
    if (esAccionPlan_(req.action)) return json_(planificacion_(req, u)); // Planificacion.gs
    var res = procesar_(req, u);
    registrarAcceso_(u, 'GitHub Pages');
    return json_(conAccesos_(res, req, u));
  } catch (err) {
    console.error(err);
    return json_({ ok: false, code: 500, error: 'Error interno del servidor.' });
  }
}

/** Valida permisos y aplica los cambios (común a doPost con token y a api() con sesión de Google). */
function procesar_(req, u) {
  var ops = req.ops || [];
  if (ops.length > MAX_OPS) return { ok: false, code: 413, error: 'Demasiados cambios en una sola petición.' };
  if (ops.length && u.role === 'lector') return { ok: false, code: 403, error: 'Tu cuenta es de solo lectura.' };
  if (ops.length && u.role === 'docente') { // docentes: solo sus propias reservas de espacios
    if (!u.func_id) return { ok: false, code: 403, error: 'Tu cuenta aún no está vinculada a la nómina. Pide a UTP que agregue tu correo.' };
    if (ops.length > 10) return { ok: false, code: 413, error: 'Demasiados cambios en una sola petición.' };
    for (var d = 0; d < ops.length; d++) if (ops[d].t !== 'reservas' && ops[d].t !== 'solicitudes') return { ok: false, code: 403, error: 'Tu cuenta solo puede pedir espacios y solicitar permisos.' };
  }
  if (req.subir) return subirArchivo_(req.subir, u);
  for (var i = 0; i < ops.length; i++) {
    if (!TABLAS[ops[i].t] || typeof ops[i].id !== 'string' || !ops[i].id) return { ok: false, code: 400, error: 'Operación inválida.' };
    if (SOLO_ADMIN[ops[i].t] && u.role !== 'admin' && !(ops[i].t === 'semanas' && !ops[i].del))
      return { ok: false, code: 403, error: 'Solo un administrador puede modificar la configuración (' + ops[i].t + ').' };
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var bad = validarReservas_(ops, u) || validarSolicitudes_(ops, u); if (bad) return bad;
    return sincronizar_(ops, Number(req.since) || 0, u);
  }
  finally { lock.releaseLock(); }
}

/** Reservas: un docente solo crea o borra las suyas (func_id forzado a su ficha) y nunca se acepta una que se traslape con otra del mismo espacio.
 * La validación de traslape corre solo en cambios pequeños (el administrador puede cargar un historial completo de una vez). */
function validarReservas_(ops, u) {
  var rs = ops.filter(function (o) { return o.t === 'reservas'; }); if (!rs.length) return null;
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJAS.reservas); if (!sh) return null;
  var vals = sh.getDataRange().getDisplayValues(), h = vals[0], col = {}; h.forEach(function (x, i) { col[x] = i; });
  var ex = {}, lista = [];
  for (var r = 1; r < vals.length; r++) { var f = vals[r]; if (!f[col.id] || (col._del != null && f[col._del])) continue; var it = { id: f[col.id], fecha: f[col.fecha], ini: f[col.ini], fin: f[col.fin], esp: f[col.espacio_id], fid: f[col.func_id], quien: f[col.responsable] }; ex[it.id] = it; lista.push(it); }
  var mins = function (t) { var m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
  var nuevas = [];
  for (var i = 0; i < rs.length; i++) {
    var o = rs[i], viejo = ex[o.id];
    if (u.role === 'docente') {
      if (viejo && viejo.fid !== u.func_id) return { ok: false, code: 403, error: 'Solo puedes modificar tus propias reservas.' };
      if (!o.del) { var row = o.row || {}; row.func_id = u.func_id; row.origen = 'SIG-UTP'; o.row = row; }
    }
    if (o.del || ops.length > 20) continue;
    var w = o.row || {}, a = mins(w.ini), b = mins(w.fin);
    if (!/^\d{4}-\d\d-\d\d$/.test(String(w.fecha || '')) || !(a >= 0) || !(b > a) || !w.espacio_id) return { ok: false, code: 400, error: 'La reserva necesita fecha, espacio y un horario válido.' };
    if (u.role === 'docente' && w.fecha < Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd')) return { ok: false, code: 400, error: 'No se pueden pedir espacios en fechas pasadas.' };
    nuevas.push({ id: o.id, fecha: w.fecha, a: a, b: b, esp: w.espacio_id });
  }
  for (var n = 0; n < nuevas.length; n++) {
    var x = nuevas[n], todas = lista.map(function (e) { return { id: e.id, fecha: e.fecha, a: mins(e.ini), b: mins(e.fin), esp: e.esp, quien: e.quien }; }).concat(nuevas.slice(0, n));
    for (var k = 0; k < todas.length; k++) { var y = todas[k]; if (y.id !== x.id && y.fecha === x.fecha && y.esp === x.esp && y.a < x.b && y.b > x.a)
      return { ok: false, code: 409, error: 'Ese espacio ya está reservado de ' + Math.floor(y.a / 60) + ':' + ('0' + y.a % 60).slice(-2) + ' a ' + Math.floor(y.b / 60) + ':' + ('0' + y.b % 60).slice(-2) + (y.quien ? ' (' + y.quien + ')' : '') + '. Elige otro horario.' }; }
  }
  return null;
}

/** Solicitudes: el docente solo crea, edita o retira las suyas mientras estén pendientes; nunca puede aprobarlas. */
function validarSolicitudes_(ops, u) {
  if (u.role !== 'docente') return null;
  var ss = ops.filter(function (o) { return o.t === 'solicitudes'; }); if (!ss.length) return null;
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJAS.solicitudes), ex = {};
  if (sh && sh.getLastRow() > 1) { var vals = sh.getDataRange().getDisplayValues(), col = {}; vals[0].forEach(function (x, i) { col[x] = i; });
    for (var r = 1; r < vals.length; r++) if (vals[r][col.id]) ex[vals[r][col.id]] = { fid: vals[r][col.func_id], estado: vals[r][col.estado] }; }
  for (var i = 0; i < ss.length; i++) {
    var o = ss[i], viejo = ex[o.id];
    if (viejo && viejo.fid !== u.func_id) return { ok: false, code: 403, error: 'Solo puedes modificar tus propias solicitudes.' };
    if (viejo && viejo.estado && viejo.estado !== 'PENDIENTE') return { ok: false, code: 409, error: 'Esa solicitud ya fue revisada por UTP: no se puede cambiar.' };
    if (!o.del) { var w = o.row || {}; w.func_id = u.func_id; w.estado = 'PENDIENTE'; w.respuesta = ''; w.aus_id = ''; w.resuelto = ''; o.row = w;
      if (!/^\d{4}-\d\d-\d\d$/.test(String(w.fecha || ''))) return { ok: false, code: 400, error: 'La solicitud necesita una fecha válida.' }; }
  }
  return null;
}

/** Material para los reemplazos: guarda el archivo en la carpeta «SIG-UTP Materiales» (junto a la Hoja) y devuelve su enlace. */
var MAX_ARCHIVO = 10 * 1024 * 1024, CARPETA_MATERIALES = 'SIG-UTP Materiales';
function subirArchivo_(a, u) {
  if (u.role === 'lector' || (u.role === 'docente' && !u.func_id)) return { ok: false, code: 403, error: 'Tu cuenta no puede subir archivos.' };
  var nombre = String(a.nombre || 'material').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120), datos = String(a.datos || '');
  if (!datos || datos.length > MAX_ARCHIVO * 1.4) return { ok: false, code: 413, error: 'El archivo supera los 10 MB.' };
  var ss = SpreadsheetApp.getActiveSpreadsheet(), ps = DriveApp.getFileById(ss.getId()).getParents(), padre = ps.hasNext() ? ps.next() : DriveApp.getRootFolder();
  var it = padre.getFoldersByName(CARPETA_MATERIALES), dir = it.hasNext() ? it.next() : padre.createFolder(CARPETA_MATERIALES);
  var blob = Utilities.newBlob(Utilities.base64Decode(datos), String(a.tipo || 'application/octet-stream'), (u.func_id ? u.func_id + ' · ' : '') + nombre);
  var f = dir.createFile(blob);
  try { f.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e2) { } }
  return { ok: true, archivo: { nombre: nombre, url: f.getUrl() } };
}

var MAESTRA_TABLAS_GESTION = { funcionarios: 1, cursos: 1 };
var _MAESTRA_SS_CACHE = null;
/**
 * Sharding opcional con Base_Maestra.gsheet:
 * Si MAESTRA_SHEET_ID está configurado en Propiedades del Script, 04_Funcionarios y 06_Cursos
 * se leen/escriben en Base_Maestra (fuente única compartida con Material y Trayectoria).
 * Si no está configurado, opera 100% sobre la planilla local Gestión-BD.
 */
function ssDeTabla_(ssLocal, t) {
  if (!MAESTRA_TABLAS_GESTION[t]) return ssLocal;
  var mid = PropertiesService.getScriptProperties().getProperty('MAESTRA_SHEET_ID');
  if (!mid) return ssLocal;
  if (!_MAESTRA_SS_CACHE) _MAESTRA_SS_CACHE = SpreadsheetApp.openById(mid);
  return _MAESTRA_SS_CACHE;
}

/**
 * ¿Cambió la nómina o los cursos en Base_Maestra (a mano o desde otra app)? Se revisa como máximo cada 2 minutos,
 * comparando solo esas dos pestañas: los cambios de estudiantes no obligan a recargar Gestión.
 */
function cambioMaestra_(props) {
  var mid = props.getProperty('MAESTRA_SHEET_ID'), cache = CacheService.getScriptCache();
  if (!mid || cache.get('huella_ok')) return false;
  try {
    var mss = _MAESTRA_SS_CACHE || (_MAESTRA_SS_CACHE = SpreadsheetApp.openById(mid));
    var txt = Object.keys(MAESTRA_TABLAS_GESTION).map(function (t) { var sh = mss.getSheetByName(HOJAS[t]); return sh ? JSON.stringify(sh.getDataRange().getDisplayValues()) : ''; }).join('|');
    var huella = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, txt, Utilities.Charset.UTF_8)), previa = props.getProperty('HUELLA_MAESTRA');
    cache.put('huella_ok', '1', 120);
    if (huella !== previa) props.setProperty('HUELLA_MAESTRA', huella);
    return !!previa && huella !== previa;
  } catch (e) { console.error('cambioMaestra_', e); return false; }
}

var LEGACY_READ = { funcionarios: ['nombre', 'jefatura'], espacios: ['encargado'], cursos: ['profesor_jefe', 'equipo_pie'], matriz: ['participantes'], proyectos: ['responsable'], tareas: ['responsable'] };
function sincronizar_(ops, since, u) {
  var props = PropertiesService.getScriptProperties();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (cambioExterno_(ss, props)) { // edición fuera de la app: se avisa a todas las apps con un nuevo número EXTERNO
    try { completarManuales_(ss, Number(props.getProperty('REV')) || 0); } catch (e) { console.error('completarManuales_: ' + e); }
    props.setProperties({ EXTERNO: String((Number(props.getProperty('EXTERNO')) || 0) + 1), ULTIMA: String(Date.now()) });
  }
  if (cambioMaestra_(props)) props.setProperty('EXTERNO', String((Number(props.getProperty('EXTERNO')) || 0) + 1));
  var all = props.getProperties();
  var rev = Number(all.REV) || 0, desde = since > 0 ? since : -1; // descarga completa: incluye filas escritas a mano (sin _rev)
  var porTabla = {};
  ops.forEach(function (o) { (porTabla[o.t] = porTabla[o.t] || []).push(o); });
  var nuevas = {}, verif = {};
  if (ops.length) rev++;
  var changes = {};
  Object.keys(TABLAS).forEach(function (t) {
    if (u.role === 'docente' && DOCENTE_NO[t]) return; // los docentes no reciben planeación interna
    var tocada = porTabla[t], trev = Number(all['REV_' + t]) || 0;
    if (!tocada && trev <= since && since > 0) return; // sin novedades: no se lee la hoja
    var ssT = ssDeTabla_(ss, t);
    var sh = ssT.getSheetByName(HOJAS[t]);
    if (tocada) { // tabla o columnas nuevas: se crean antes de escribir para no perder datos
      var h0 = sh && sh.getLastRow() ? sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0] : [];
      if (!sh || TABLAS[t].concat(META).some(function (c) { return h0.indexOf(c) < 0; })) sh = hoja_(ssT, HOJAS[t], TABLAS[t].concat(META));
    }
    if (!sh) return;
    var vals = sh.getDataRange().getDisplayValues();
    var head = vals[0], col = {};
    head.forEach(function (h, i) { col[h] = i; });
    if (tocada) {
      var fila = {}, vt = verif[t] = { sh: sh, head: head, col: col, byId: {}, absent: [] };
      for (var r = 1; r < vals.length; r++) if (vals[r][col.id]) fila[vals[r][col.id]] = r;
      tocada.forEach(function (o) {
        var r = fila[o.id];
        if (r == null) {
          if (o.del) { vt.absent.push({ opId: o.opId || '', t: t, id: o.id, rev: rev }); return; }
          r = vals.length; fila[o.id] = r; vals.push(head.map(function () { return ''; })); vals[r][col.id] = o.id;
        }
        var ent = vt.byId[o.id];
        if (!ent) ent = vt.byId[o.id] = { id: o.id, opIds: [], rowIdx: r + 1, del: false, expected: {} };
        if (o.opId && ent.opIds.indexOf(o.opId) < 0) ent.opIds.push(o.opId);
        ent.rowIdx = r + 1;
        ent.del = !!o.del;
        if (o.del) {
          vals[r][col._del] = '1';
          ent.expected = null;
        } else {
          if (!ent.expected) ent.expected = {};
          TABLAS[t].forEach(function (c) {
            if (c !== 'id' && o.row && o.row[c] !== undefined) {
              var valLim = limpiar_(o.row[c]);
              vals[r][col[c]] = valLim;
              ent.expected[col[c]] = normVerif_(valLim);
            }
          });
          vals[r][col._del] = '';
        }
        vals[r][col._rev] = String(rev); vals[r][col._por] = u.email;
      });
      if (sh.getMaxRows() < vals.length) sh.insertRowsAfter(sh.getMaxRows(), vals.length - sh.getMaxRows());
      // getDisplayValues oculta el apóstrofo protector: se vuelve a sanear todo antes de escribir.
      for (var w = 1; w < vals.length; w++) for (var z = 0; z < head.length; z++) vals[w][z] = limpiar_(vals[w][z]);
      sh.getRange(1, 1, vals.length, head.length).setNumberFormat('@').setValues(vals);
      nuevas['REV_' + t] = String(rev);
    }
    var out = [], leg = u.role !== 'docente' ? LEGACY_READ[t] : (t === 'funcionarios' ? ['nombre'] : null);
    for (var k = 1; k < vals.length; k++) {
      var rr = Number(vals[k][col._rev]) || 0;
      if (rr <= desde || !vals[k][col.id]) continue;
      var obj = {}, cols = u.role === 'docente' && DOCENTE_COLS[t] ? DOCENTE_COLS[t] : TABLAS[t];
      cols.forEach(function (c) { if (col[c] == null) return; var v = vals[k][col[c]]; if (v !== '' && v != null) obj[c] = v.charAt(0) === "'" ? v.slice(1) : v; });
      if (leg) leg.forEach(function (lc) { if (col[lc] != null && !obj[lc]) { var lv = vals[k][col[lc]]; if (lv !== '' && lv != null) obj[lc] = lv.charAt(0) === "'" ? lv.slice(1) : lv; } });
      if (u.role === 'docente' && t === 'solicitudes' && vals[k][col.func_id] !== u.func_id) continue; // solo las propias
      if (u.role === 'docente' && t === 'ausencias' && String(vals[k][col.cobertura] || '').indexOf(':"' + u.func_id + '"') < 0) { // solo los reemplazos que le tocan a esta persona
        if (since > 0) out.push({ id: obj.id, _del: 1 }); continue; }
      if (vals[k][col._del]) { if (since === 0) continue; obj._del = 1; }
      out.push(obj);
    }
    if (out.length) changes[t] = out;
  });
  // Compatibilidad temporal pre-migrarV2(): si todavía existe 09_Cumpleanos en la Hoja, leerla.
  var shCum = ss.getSheetByName('09_Cumpleanos');
  if (shCum && shCum.getLastRow() > 1 && u.role !== 'docente') {
    var cv = shCum.getDataRange().getDisplayValues(), ch = cv[0], cc = {}, cout = []; ch.forEach(function (x, i) { cc[x] = i; });
    for (var cr = 1; cr < cv.length; cr++) {
      var crr = cc._rev != null ? (Number(cv[cr][cc._rev]) || 0) : 1;
      if (crr <= desde || !cv[cr][cc.id]) continue;
      if (cc._del != null && cv[cr][cc._del]) { if (since === 0) continue; cout.push({ id: cv[cr][cc.id], _del: 1 }); continue; }
      var cobj = {}; ['id', 'nombre', 'dia', 'mes', 'func_id'].forEach(function (k) { if (cc[k] != null && cv[cr][cc[k]] !== '') cobj[k] = cv[cr][cc[k]]; });
      cout.push(cobj);
    }
    if (cout.length) changes.cumpleanos = cout;
  }
  var ack = [], fallidas = [];
  if (ops.length) {
    SpreadsheetApp.flush();
    Object.keys(verif).forEach(function (t) {
      var v = verif[t];
      v.absent.forEach(function (a) { ack.push(a); });
      var ids = Object.keys(v.byId);
      if (!ids.length) return;
      var minR = Infinity, maxR = 0;
      ids.forEach(function (id) { var rIdx = v.byId[id].rowIdx; if (rIdx < minR) minR = rIdx; if (rIdx > maxR) maxR = rIdx; });
      var leidas = null;
      if (!(ids.length <= 15 && (maxR - minR) > 60)) leidas = v.sh.getRange(minR, 1, maxR - minR + 1, v.head.length).getDisplayValues();
      ids.forEach(function (id) {
        var it = v.byId[id];
        var actual = leidas ? leidas[it.rowIdx - minR] : v.sh.getRange(it.rowIdx, 1, 1, v.head.length).getDisplayValues()[0];
        var okFila = !!(actual && normVerif_(actual[v.col.id]) === it.id &&
          String(actual[v.col._rev] || '') === String(rev) &&
          Boolean(actual[v.col._del]) === Boolean(it.del));
        if (okFila && !it.del && it.expected) {
          Object.keys(it.expected).forEach(function (cIdx) {
            if (normVerif_(actual[cIdx]) !== it.expected[cIdx]) okFila = false;
          });
        }
        if (okFila) {
          if (it.opIds.length) it.opIds.forEach(function (oid) { ack.push({ opId: oid, t: t, id: it.id, rev: rev }); });
          else ack.push({ opId: '', t: t, id: it.id, rev: rev });
        } else {
          fallidas.push({ t: t, id: it.id });
        }
      });
    });
    if (fallidas.length) {
      console.error('verificacion fallida', JSON.stringify(fallidas));
      return { ok: false, code: 500, verified: false, error: 'La Hoja de Google no confirmó el guardado de ' + fallidas.length + ' cambio(s). Se reintentará automáticamente.' };
    }
    nuevas.REV = String(rev); nuevas.ULTIMA = String(Date.now()); props.setProperties(nuevas);
    if (porTabla.funcionarios || porTabla.cursos) { props.deleteProperty('HUELLA_MAESTRA'); CacheService.getScriptCache().remove('huella_ok'); } // cambio propio: no es una edición externa
  }
  return { ok: true, rev: rev, verified: true, ack: ops.length ? ack : [], externo: Number(all.EXTERNO) || 0, respaldo: Number(all.RESPALDO) || 0, role: u.role, email: u.email, yo: u.func_id || '', changes: changes };
}

/** Texto plano acotado; neutraliza valores que Sheets interpretaría como fórmula. */
function limpiar_(v) {
  if (v == null) return '';
  var s = String(v).slice(0, MAX_CELDA);
  return /^[=+@]/.test(s) ? "'" + s : s;
}
function normVerif_(v) {
  var s = String(v == null ? '' : v);
  return s.charAt(0) === "'" ? s.slice(1) : s;
}

function autenticar_(token) {
  if (!token || typeof token !== 'string' || token.length > 4096) return { ok: false, code: 401, error: 'Inicia sesión con tu cuenta Google.' };
  var cache = CacheService.getScriptCache();
  var key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  var email = cache.get(key);
  if (!email) {
    var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return { ok: false, code: 401, error: 'Sesión expirada. Vuelve a iniciar sesión.' };
    var c = JSON.parse(res.getContentText());
    var cid = PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID');
    if (c.aud !== cid || (c.iss !== 'accounts.google.com' && c.iss !== 'https://accounts.google.com') ||
      String(c.email_verified) !== 'true' || Number(c.exp) * 1000 < Date.now())
      return { ok: false, code: 401, error: 'Credencial no válida para esta aplicación.' };
    email = String(c.email).toLowerCase();
    cache.put(key, email, Math.max(1, Math.min(600, Number(c.exp) - Math.floor(Date.now() / 1000))));
  }
  var us = usuarioDe_(email);
  if (!us.role) return { ok: false, code: 403, error: 'La cuenta ' + email + ' no está autorizada. Pide acceso a la Jefatura de UTP.' };
  return { ok: true, email: email, role: us.role, func_id: us.func_id };
}
/** Rol y ficha de una cuenta. Roles: admin, editor, lector (hoja `usuarios`) y docente. Un correo que no está en `usuarios` pero sí en
 * la nómina (columna email de 04_Funcionarios) entra como docente: ve su semana/día y pide espacios. Los cambios de permisos tardan 2 minutos. */
function usuarioDe_(email) {
  var cache = CacheService.getScriptCache(), k = 'usr_' + email, c = cache.get(k);
  if (c != null) return JSON.parse(c);
  var ss = SpreadsheetApp.getActiveSpreadsheet(), r = '', fid = '', fidMaestra = '', bloqueado = false;
  // 1) Si existe Base_Maestra con 00_Permisos, priorizar el rol de Gestión definido ahí
  var mid = PropertiesService.getScriptProperties().getProperty('MAESTRA_SHEET_ID');
  if (mid) {
    try {
      var mss = _MAESTRA_SS_CACHE || (_MAESTRA_SS_CACHE = SpreadsheetApp.openById(mid));
      var sp = mss.getSheetByName('00_Permisos');
      if (sp && sp.getLastRow() > 1) {
        var pv = sp.getDataRange().getDisplayValues(), ph = pv[0], iep = ph.indexOf('email'), irg = ph.indexOf('rol_gestion'), ifp = ph.indexOf('func_id'), iap = ph.indexOf('activo');
        for (var pi = 1; pi < pv.length; pi++) {
          if (iep >= 0 && String(pv[pi][iep]).trim().toLowerCase() === email) {
            r = irg >= 0 ? String(pv[pi][irg]).trim().toLowerCase() : '';
            fidMaestra = ifp >= 0 ? String(pv[pi][ifp]).trim() : '';
            if ((iap >= 0 && String(pv[pi][iap]).trim().toUpperCase() === 'NO') || r === 'sin_acceso') bloqueado = true;
            break;
          }
        }
      }
    } catch (e) { /* fallback a usuarios local */ }
  }
  if (bloqueado) { var no = { role: '', func_id: '' }; cache.put(k, JSON.stringify(no), 120); return no; } // acceso retirado explícitamente
  var shU = ss.getSheetByName('usuarios');
  if (!r && shU) {
    var vals = shU.getDataRange().getDisplayValues(), h = vals[0], ic = h.indexOf('func_id');
    for (var i = 1; i < vals.length; i++) if (String(vals[i][0]).trim().toLowerCase() === email) { r = String(vals[i][1]).trim().toLowerCase(); fid = ic >= 0 ? String(vals[i][ic]).trim() : ''; break; }
  }
  if (['admin', 'editor', 'lector', 'docente'].indexOf(r) < 0) r = '';
  if (fid.indexOf('@') > 0) fid = persona_(fid, correos_(ssDeTabla_(ss, 'funcionarios'))); // en `usuarios` la ficha puede escribirse con el correo
  var sf = ssDeTabla_(ss, 'funcionarios').getSheetByName(HOJAS.funcionarios);
  if (sf && (!r || !fid)) { // nómina: correo → ficha (para docentes y también admin/editor/lector sin func_id manual)
    var fv = sf.getDataRange().getDisplayValues(), fh = fv[0], ie = fh.indexOf('email'), ii = fh.indexOf('id'), id = fh.indexOf('_del');
    if (ie >= 0) for (var n = 1; n < fv.length; n++) if (!(id >= 0 && fv[n][id]) && String(fv[n][ie]).trim().toLowerCase() === email) { fid = fv[n][ii]; if (!r) r = 'docente'; break; }
  }
  // La ficha se vincula por el correo de la nómina; el func_id escrito en 00_Permisos solo se usa si el correo no está en ella.
  var o = { role: r, func_id: fid || fidMaestra };
  cache.put(k, JSON.stringify(o), 120);
  return o;
}
function rol_(email) { return usuarioDe_(email).role; }

/** Mantenimiento opcional: elimina físicamente las filas borradas (ejecutar a fin de semestre). */
function purgarEliminados() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABLAS).forEach(function (t) {
    var sh = ss.getSheetByName(HOJAS[t]), vals = sh.getDataRange().getDisplayValues(), d = vals[0].indexOf('_del');
    for (var r = vals.length - 1; r >= 1; r--) if (vals[r][d]) sh.deleteRow(r + 1);
  });
}

// ---------- Migración v2 de la estructura de Gestión-BD (idempotente, sin PII, con respaldo obligatorio previo) ----------
var CICLOS_V2 = ['E-Parvularia', 'Primer-Ciclo', 'Segundo-Ciclo', 'E-Media'];
var EST_V2 = ['Docente', 'Asistente', 'Gestión'];
var PARTICULAS_V2 = { san: 1, santa: 1, de: 1, del: 1, la: 1, las: 1, los: 1, van: 1, von: 1, mac: 1, mc: 1 };
var SALA_ALIAS_V2 = {
  'SALA-SALACOORDINACINDEP': 'SALA-SALACOORDINACIN',
  'SALA-GIMNASIOSALADEPTO': 'SALA-GIMNASIOSALA',
  'SALA-BIBLIOTECASALADEPT': 'SALA-BIBLIOTECAMATRIZ',
  'SALA-BIBLIOTECASALACONS': 'SALA-BIBLIOTECAMATRIZ',
  'SALA-SALADEPTOHISTORIA': 'SALA-SALADEPARTAMENTO',
  'SALA-SALADEPTOINGLS': 'SALA-SALADEPARTAMENTO',
  'SALA-SALAARTESMSICA': 'SALA-SALADEPARTAMENTO',
  'SALA-SALAPIEMATRIZ': 'SALA-SALAPIE',
  'SALA-SALAPIESALANT': 'SALA-SALAPIE',
  'SALA-SALACICLOMENORPIE': 'SALA-AULARECURSOSCICLOM'
};
function normV2_(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[º°ª]/g, '°').replace(/\s+/g, ' ').trim();
}
function tituloV2_(s) {
  return String(s || '').toLowerCase().replace(/(^|[\s.\-\/(])([a-záéíóúñ])/g, function (m, a, b) { return a + b.toUpperCase(); });
}
function normCicloV2_(s) {
  var k = normV2_(s); if (!k) return '';
  for (var i = 0; i < CICLOS_V2.length; i++) if (normV2_(CICLOS_V2[i]) === k) return CICLOS_V2[i];
  if (/parvul|nt[12]|pre\s*k|kinder/.test(k)) return 'E-Parvularia';
  if (/^(1|primer)\b|1°\s*ciclo/.test(k)) return 'Primer-Ciclo';
  if (/^(2|segundo)\b|2°\s*ciclo/.test(k)) return 'Segundo-Ciclo';
  if (/media|\be[.\-\s]*m\b/.test(k)) return 'E-Media';
  return '';
}
function ciclosListaV2_(v) {
  var out = [];
  String(v || '').split(',').forEach(function (p) { var c = normCicloV2_(p); if (c && out.indexOf(c) < 0) out.push(c); });
  return out.sort(function (a, b) { return CICLOS_V2.indexOf(a) - CICLOS_V2.indexOf(b); }).join(',');
}
function estamentosV2_(v) {
  var out = [];
  String(v || '').split(',').forEach(function (x) {
    var k = /docente/i.test(x) ? 'Docente' : /pie|asist/i.test(x) ? 'Asistente' : /gesti/i.test(x) ? 'Gestión' : '';
    if (k && out.indexOf(k) < 0) out.push(k);
  });
  return out.sort(function (a, b) { return EST_V2.indexOf(a) - EST_V2.indexOf(b); }).join(',');
}
function juntarPartV2_(w) {
  var out = [], pre = '';
  for (var i = 0; i < w.length; i++) {
    if (PARTICULAS_V2[normV2_(w[i])]) { pre += w[i] + ' '; continue; }
    out.push(pre + w[i]); pre = '';
  }
  if (pre) out.push(pre.trim());
  return out;
}
function splitNombreV2_(rawNombre, estamento, email, cumNombre) {
  var s0 = String(rawNombre || '').trim();
  if (!s0) return { nombres: '', apellidos: '' };
  var s = s0 === s0.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(s0) ? tituloV2_(s0) : s0.replace(/\s+/g, ' ');
  var p = juntarPartV2_(s.split(/\s+/).filter(Boolean));
  if (p.length < 2) return { nombres: s, apellidos: '' };
  var norms = p.map(function (t) { return normV2_(t).split(' ').pop(); });
  var inv = null;
  var em = String(email || '').trim().toLowerCase();
  if (em.indexOf('@') > 0) {
    var loc = normV2_(em.split('@')[0]), parts = loc.split(/[._-]+/).filter(Boolean);
    if (parts.length >= 2) {
      var eNom = parts[0], hitF = norms[0].indexOf(eNom.slice(0, 4)) >= 0 || eNom.indexOf(norms[0].slice(0, 4)) >= 0;
      var hitB = norms.slice(Math.floor(p.length / 2)).some(function (x) { return x.indexOf(eNom.slice(0, 4)) >= 0 || eNom.indexOf(x.slice(0, 4)) >= 0; });
      if (hitB && !hitF) inv = true;
      else if (hitF && !hitB) inv = false;
    }
  }
  if (inv === null && cumNombre) {
    var cFirst = normV2_(String(cumNombre).trim().split(/\s+/)[0]);
    if (cFirst && cFirst.length >= 2) {
      var cF = norms[0] === cFirst || norms[0].indexOf(cFirst) === 0;
      var cB = norms.slice(1).some(function (x) { return x === cFirst || x.indexOf(cFirst) === 0; });
      if (cB && !cF) inv = true;
      else if (cF && !cB) inv = false;
    }
  }
  if (inv === null) inv = /docente/i.test(estamento || '');
  var nAp = p.length >= 3 ? 2 : 1;
  return inv
    ? { nombres: p.slice(nAp).join(' '), apellidos: p.slice(0, nAp).join(' ') }
    : { nombres: p.slice(0, p.length - nAp).join(' '), apellidos: p.slice(p.length - nAp).join(' ') };
}
function minsV2_(s) { var m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; }
function leerHojaObjsV2_(sh) {
  if (!sh || sh.getLastRow() < 1) return [];
  var vals = sh.getDataRange().getDisplayValues(), h = vals[0], out = [];
  for (var r = 1; r < vals.length; r++) {
    var o = {}; var hay = false;
    for (var c = 0; c < h.length; c++) {
      var k = String(h[c] || '').trim(); if (!k) continue;
      var v = vals[r][c] == null ? '' : String(vals[r][c]);
      if (v !== '') hay = true;
      o[k] = v.charAt(0) === "'" ? v.slice(1) : v;
    }
    if (hay) out.push(o);
  }
  return out;
}
function escribirHojaV2_(ss, nombreHoja, cols, rows) {
  var sh = ss.getSheetByName(nombreHoja) || ss.insertSheet(nombreHoja);
  var aoa = [cols].concat(rows.map(function (r) { return cols.map(function (c) { return limpiar_(r[c] == null ? '' : r[c]); }); }));
  if (sh.getLastRow() > 0 || sh.getLastColumn() > 0) sh.clearContents();
  if (sh.getMaxRows() < aoa.length) sh.insertRowsAfter(sh.getMaxRows(), aoa.length - sh.getMaxRows());
  if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
  sh.getRange(1, 1, aoa.length, cols.length).setNumberFormat('@').setValues(aoa);
  sh.getRange(1, 1, 1, cols.length).setFontWeight('bold');
  sh.setFrozenRows(1);
}
function escribirSiCambioV2_(ss, nombreHoja, cols, rows, rev) {
  var sh = ss.getSheetByName(nombreHoja);
  if (sh && sh.getLastRow() >= 1) {
    var oldRows = leerHojaObjsV2_(sh);
    var oldH = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0];
    var sameH = oldH.length === cols.length && cols.every(function (c, i) { return String(oldH[i] || '').trim() === c; });
    var normCell = function (v) { return String(limpiar_(v == null ? '' : v)).replace(/^'/, ''); };
    if (sameH && oldRows.length === rows.length) {
      var diffIdx = [];
      for (var i = 0; i < rows.length; i++) {
        var changed = false;
        for (var j = 0; j < cols.length; j++) {
          var c = cols[j];
          if (c === '_rev') continue;
          var a = String(oldRows[i][c] == null ? '' : oldRows[i][c]).replace(/^'/, '');
          var b = normCell(rows[i][c]);
          if (a !== b) { changed = true; break; }
        }
        if (changed) diffIdx.push(i);
      }
      if (!diffIdx.length) return false;
      for (var k = 0; k < rows.length; k++) {
        if (rows[k]._rev == null || rows[k]._rev === '') rows[k]._rev = oldRows[k]._rev || '';
      }
      diffIdx.forEach(function (i) { rows[i]._rev = String(rev); });
      escribirHojaV2_(ss, nombreHoja, cols, rows);
      return true;
    }
  }
  rows.forEach(function (r) { r._rev = String(rev); });
  escribirHojaV2_(ss, nombreHoja, cols, rows);
  return true;
}
function stripCursoPrefixV2_(detalle, cursoId) {
  var d = String(detalle || '').trim(), cid = normV2_(cursoId);
  if (!d || !cid) return d;
  var sep = /\s*[·\-–:|]\s*/.exec(d);
  if (sep && normV2_(d.slice(0, sep.index)) === cid) {
    var r1 = d.slice(sep.index + sep[0].length).trim();
    if (r1) return r1;
  }
  var toks = cid.split(' '), dt = d.split(/\s+/);
  if (dt.length > toks.length && normV2_(dt.slice(0, toks.length).join(' ')) === cid) {
    var r2 = dt.slice(toks.length).join(' ').replace(/^[·\-–:|]+\s*/, '').trim();
    if (r2) return r2;
  }
  return d;
}
/**
 * Migración única de Gestión-BD al esquema v2:
 * - Respaldo previo obligatorio en «SIG-UTP Respaldos» (si falla, aborta sin modificar).
 * - Conserva TODAS las filas con _del = 1 intactas.
 * - Absorbe 09_Cumpleanos → 04_Funcionarios.cumpleanos y separa nombres/apellidos.
 * - Agrega profesor_pie_id en 06_Cursos, encargado_id en 05_Espacios, responsable_id en Proyectos/Tareas.
 * - Repara sala_id y participantes_ids de 07_Matriz_Fija_Semanal y salas/prefijos de 08_Bloques_Docentes (sin reclasificar bloques CLASE sin curso_id).
 * - Completa espacio_id y cursos desde líneas con "|" de 02_Eventos_Calendario.
 * - Vincula usuarios sin func_id vía correo de 04_Funcionarios y elimina 09_Cumpleanos y hojas VISTA_*.
 */
function migrarV2() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), props = PropertiesService.getScriptProperties();
    var rev = Math.max(1, Number(props.getProperty('REV')) || 0) + 1;
    // 1) Respaldo obligatorio antes de cualquier edición
    crearCopiaRespaldo_(ss, 'pre-migrarV2');
    var rep = { func: 0, cum: 0, esp: 0, cur: 0, curPieInf: 0, mat: 0, matSala: 0, matPart: 0, blqSala: 0, blqPref: 0, evEsp: 0, pry: 0, tar: 0, usr: 0, hojasDel: [] };
    var changedTabs = {};

    // 2) Leer 09_Cumpleanos (si existe) para incorporarlo en 04_Funcionarios
    var shCum = ss.getSheetByName('09_Cumpleanos'), cumPorId = {}, cumPorNom = {};
    if (shCum) {
      leerHojaObjsV2_(shCum).forEach(function (c) {
        if (c._del) return;
        var d = Number(c.dia), m = Number(c.mes);
        if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return;
        var md = ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
        var rec = { md: md, nombre: String(c.nombre || '').trim() };
        if (c.func_id) cumPorId[c.func_id] = rec;
        if (c.nombre) cumPorNom[normV2_(c.nombre)] = rec;
      });
    }

    // 3) Migrar 04_Funcionarios (conservando filas _del)
    var shFunc = ss.getSheetByName(HOJAS.funcionarios), funcRows = leerHojaObjsV2_(shFunc);
    var oldNomPorId = {}, fIdx = {}, mailToId = {}, depPorNorm = {};
    funcRows.forEach(function (f) {
      if (f.nombre) oldNomPorId[f.id] = f.nombre;
      var cRec = cumPorId[f.id] || (f.nombre ? cumPorNom[normV2_(f.nombre)] : null);
      if (!f._del) {
        if (!f.cumpleanos && cRec) { f.cumpleanos = cRec.md; rep.cum++; }
        if (!f.nombres && !f.apellidos && f.nombre) {
          var sp = splitNombreV2_(f.nombre, f.estamento, f.email, cRec ? cRec.nombre : '');
          f.nombres = sp.nombres; f.apellidos = sp.apellidos;
        }
        if (f.estamento) f.estamento = estamentosV2_(f.estamento);
        if (f.ciclo) f.ciclo = ciclosListaV2_(f.ciclo);
        if (f.cubre_ciclos) f.cubre_ciclos = ciclosListaV2_(f.cubre_ciclos);
        rep.func++;
        var full = [f.nombres, f.apellidos].filter(Boolean).join(' ').trim();
        if (full) fIdx[normV2_(full)] = f.id;
        if (f.nombre) fIdx[normV2_(f.nombre)] = f.id;
        if (f.apellidos && f.nombres) fIdx[normV2_(f.apellidos + ' ' + f.nombres)] = f.id;
        if (f.email) mailToId[String(f.email).trim().toLowerCase()] = f.id;
        var dep = normV2_(f.departamento);
        if (dep) (depPorNorm[dep] = depPorNorm[dep] || []).push(f.id);
      } else {
        if (!f.nombres && !f.apellidos && f.nombre) {
          var spd = splitNombreV2_(f.nombre, f.estamento, f.email, '');
          f.nombres = spd.nombres; f.apellidos = spd.apellidos;
        }
      }
    });
    if (shFunc && escribirSiCambioV2_(ss, HOJAS.funcionarios, TABLAS.funcionarios.concat(META), funcRows, rev)) changedTabs.funcionarios = true;

    var shortAmb = {};
    funcRows.forEach(function (f) {
      if (f._del) return;
      var n1 = juntarPartV2_(String(f.nombres || '').trim().split(/\s+/).filter(Boolean))[0] || '';
      var a1 = juntarPartV2_(String(f.apellidos || '').trim().split(/\s+/).filter(Boolean))[0] || '';
      var k = normV2_(n1 + ' ' + a1);
      if (k) shortAmb[k] = shortAmb.hasOwnProperty(k) ? null : f.id;
    });
    var resolveFunc = function (val) {
      var s = String(val || '').trim(); if (!s) return '';
      if (/^F\d+$/.test(s)) return s;
      var k = normV2_(s);
      if (s.indexOf('@') > 0 && mailToId[s.toLowerCase()]) return mailToId[s.toLowerCase()];
      return fIdx[k] || shortAmb[k] || '';
    };
    var fPorId = {}; funcRows.forEach(function (f) { if (!f._del) fPorId[f.id] = f; });
    var esProfPieF = function (f) { return !!(f && /educadora diferencial|profesor.*diferencial|docente.*pie/i.test(f.cargo || '')); };

    // 4) Migrar 05_Espacios_Edificios
    var shEsp = ss.getSheetByName(HOJAS.espacios), espRows = leerHojaObjsV2_(shEsp);
    var espActivos = {}, espPorNom = {};
    espRows.forEach(function (s) {
      if (!s._del) {
        if (!s.encargado_id && s.encargado) s.encargado_id = resolveFunc(s.encargado);
        espActivos[s.id] = s;
        if (s.nombre) espPorNom[normV2_(s.nombre)] = s.id;
        rep.esp++;
      }
    });
    if (shEsp && escribirSiCambioV2_(ss, HOJAS.espacios, TABLAS.espacios.concat(META), espRows, rev)) changedTabs.espacios = true;

    // 5) Leer 08_Bloques_Docentes (para cálculo CODOC y luego limpieza)
    var shBlq = ss.getSheetByName(HOJAS.bloques), blqRows = leerHojaObjsV2_(shBlq);
    var codocMin = {};
    blqRows.forEach(function (b) {
      if (b._del || b.tipo !== 'CODOC' || !b.curso_id || !b.func_id) return;
      var a = minsV2_(b.ini), c = minsV2_(b.fin); if (!(c > a)) return;
      codocMin[b.curso_id] = codocMin[b.curso_id] || {};
      codocMin[b.curso_id][b.func_id] = (codocMin[b.curso_id][b.func_id] || 0) + (c - a);
    });

    // 6) Migrar 06_Cursos (profesor_pie_id + normalizar ciclos + limpiar columnas texto)
    var shCur = ss.getSheetByName(HOJAS.cursos), curRows = leerHojaObjsV2_(shCur);
    curRows.forEach(function (c) {
      if (!c._del) {
        c.ciclo = normCicloV2_(c.ciclo) || c.ciclo;
        if (!c.profesor_jefe_id && c.profesor_jefe) c.profesor_jefe_id = resolveFunc(c.profesor_jefe);
        if (!c.equipo_pie_ids && c.equipo_pie) {
          c.equipo_pie_ids = String(c.equipo_pie).split(',').map(resolveFunc).filter(Boolean).join(',');
        }
        var eq = String(c.equipo_pie_ids || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
        if (!c.profesor_pie_id) {
          var hrs = codocMin[c.id] || {};
          var enEq = eq.filter(function (fid) { return esProfPieF(fPorId[fid]); });
          var cand = enEq.length ? enEq : Object.keys(hrs).filter(function (fid) { return esProfPieF(fPorId[fid]); });
          if (cand.length) {
            cand.sort(function (a, b) { return (hrs[b] || 0) - (hrs[a] || 0) || a.localeCompare(b); });
            c.profesor_pie_id = cand[0];
            rep.curPieInf++;
          }
        }
        if (c.profesor_pie_id) {
          c.equipo_pie_ids = eq.filter(function (fid) { return fid !== c.profesor_pie_id; }).join(',');
        }
        rep.cur++;
      }
    });
    if (shCur && escribirSiCambioV2_(ss, HOJAS.cursos, TABLAS.cursos.concat(META), curRows, rev)) changedTabs.cursos = true;

    // 7) Migrar 07_Matriz_Fija_Semanal (salas + participantes_ids)
    var shMat = ss.getSheetByName(HOJAS.matriz), matRows = leerHojaObjsV2_(shMat);
    matRows.forEach(function (m) {
      if (!m._del) {
        if (m.sala_id && !espActivos[m.sala_id]) {
          var ns = SALA_ALIAS_V2[m.sala_id] && espActivos[SALA_ALIAS_V2[m.sala_id]] ? SALA_ALIAS_V2[m.sala_id] : '';
          if (ns) { m.sala_id = ns; rep.matSala++; }
        }
        if (!m.participantes_ids) {
          var ids = [];
          if (m.participantes) {
            ids = String(m.participantes).split(/[,;]/).map(resolveFunc).filter(Boolean);
          }
          if (!ids.length && m.categoria === 'REUNION_FIJA') {
            var gNorm = normV2_(m.grupo), tNorm = normV2_(m.titulo);
            Object.keys(depPorNorm).forEach(function (dk) {
              if (dk.length >= 4 && (gNorm === dk || tNorm.indexOf(dk) >= 0)) {
                depPorNorm[dk].forEach(function (fid) { if (ids.indexOf(fid) < 0) ids.push(fid); });
              }
            });
          }
          if (ids.length) { m.participantes_ids = ids.join(','); rep.matPart++; }
        }
        rep.mat++;
      }
    });
    if (shMat && escribirSiCambioV2_(ss, HOJAS.matriz, TABLAS.matriz.concat(META), matRows, rev)) changedTabs.matriz = true;

    // 8) Migrar 08_Bloques_Docentes (reparar sala_id y quitar prefijo curso_id; NO tocar bloques CLASE sin curso_id)
    var comedorId = '';
    Object.keys(espActivos).forEach(function (id) { if (!comedorId && /comedor|casino/i.test(espActivos[id].nombre)) comedorId = id; });
    blqRows.forEach(function (b) {
      if (!b._del) {
        if (b.sala_id && !espActivos[b.sala_id]) {
          var al = SALA_ALIAS_V2[b.sala_id];
          b.sala_id = (al && espActivos[al]) ? al : (/comedor|casino/i.test(b.sala_id) ? comedorId : '');
          rep.blqSala++;
        }
        if (b.curso_id && b.detalle) {
          var limpio = stripCursoPrefixV2_(b.detalle, b.curso_id);
          if (limpio !== b.detalle) { b.detalle = limpio; rep.blqPref++; }
        }
      }
    });
    if (shBlq && escribirSiCambioV2_(ss, HOJAS.bloques, TABLAS.bloques.concat(META), blqRows, rev)) changedTabs.bloques = true;

    // 9) Migrar 02_Eventos_Calendario (extraer espacio_id y cursos de detalle con "|")
    var shEv = ss.getSheetByName(HOJAS.eventos), evRows = leerHojaObjsV2_(shEv);
    evRows.forEach(function (e) {
      if (!e._del && e.detalle) {
        var esps = String(e.espacio_id || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return espActivos[x]; });
        var curs = [];
        String(e.detalle).split(/\r?\n/).forEach(function (lin) {
          var ps = lin.split('|'); if (ps.length < 3) return;
          var cur = String(ps[1] || '').trim(), lug = String(ps[3] || '').trim();
          if (cur && curs.indexOf(cur) < 0) curs.push(cur);
          if (lug) {
            var eid = espPorNom[normV2_(lug)] || (espActivos[lug] ? lug : '');
            if (eid && esps.indexOf(eid) < 0) esps.push(eid);
          }
        });
        var ne = esps.join(',');
        if (ne && ne !== (e.espacio_id || '')) { e.espacio_id = ne; rep.evEsp++; }
        if (!e.cursos && curs.length) e.cursos = curs.join(', ');
      }
    });
    if (shEv && escribirSiCambioV2_(ss, HOJAS.eventos, TABLAS.eventos.concat(META), evRows, rev)) changedTabs.eventos = true;

    // 10) Migrar 10_Proyectos y 11_Tareas (responsable → responsable_id)
    [['proyectos', 'pry'], ['tareas', 'tar']].forEach(function (par) {
      var t = par[0], k = par[1], sh = ss.getSheetByName(HOJAS[t]); if (!sh) return;
      var rows = leerHojaObjsV2_(sh);
      rows.forEach(function (r) {
        if (!r._del) { if (!r.responsable_id && r.responsable) r.responsable_id = resolveFunc(r.responsable); rep[k]++; }
      });
      if (escribirSiCambioV2_(ss, HOJAS[t], TABLAS[t].concat(META), rows, rev)) changedTabs[t] = true;
    });

    // 11) Vincular usuarios.func_id desde 04_Funcionarios.email
    var shUsr = ss.getSheetByName('usuarios');
    if (shUsr && shUsr.getLastRow() > 1) {
      var uVals = shUsr.getDataRange().getDisplayValues(), uh = uVals[0];
      var iuE = uh.indexOf('email'), iuF = uh.indexOf('func_id'), uCam = false;
      if (iuE >= 0 && iuF >= 0) {
        for (var ur = 1; ur < uVals.length; ur++) {
          var em = String(uVals[ur][iuE] || '').trim().toLowerCase();
          if (em && !uVals[ur][iuF] && mailToId[em]) { uVals[ur][iuF] = mailToId[em]; rep.usr++; uCam = true; }
        }
        if (uCam) shUsr.getRange(1, 1, uVals.length, uh.length).setNumberFormat('@').setValues(uVals);
      }
    }

    // 12) Actualizar LEEME y eliminar hojas 09_Cumpleanos y VISTA_*
    var shLee = ss.getSheetByName('LEEME');
    if (shLee) {
      var leeAoa = [
        ['GESTIÓN · BASE DE DATOS UNIFICADA (v2)', ''], ['', ''],
        ['01_Semanas_Clases', 'Semanas lectivas (LECTIVA / RECESO).'],
        ['02_Eventos_Calendario', 'Eventos y detalle horario. espacio_id referencia a 05_Espacios_Edificios.'],
        ['03_Ausencias_Reemplazos', 'Ausencias y reemplazos (cobertura en JSON).'],
        ['04_Funcionarios', 'Nómina: nombres, apellidos, estamento, cumpleanos (MM-DD), ciclos (E-Parvularia, Primer-Ciclo, Segundo-Ciclo, E-Media).'],
        ['05_Espacios_Edificios', 'Espacios con encargado_id (ficha de 04_Funcionarios).'],
        ['06_Cursos', 'Cursos con profesor_jefe_id, profesor_pie_id y equipo_pie_ids.'],
        ['07_Matriz_Fija_Semanal', 'Actividades permanentes con participantes_ids separados por coma.'],
        ['08_Bloques_Docentes', 'Bloques horarios. Heredan sala_id del curso salvo excepción.'],
        ['10_Proyectos', 'Proyectos PME con responsable_id.'],
        ['11_Tareas', 'Tareas PME con responsable_id.'],
        ['12_Reservas', 'Reservas de espacios docentes.'],
        ['13_Cursos_Sin_Clases', 'Días o tramos sin clases.'],
        ['14_Solicitudes', 'Solicitudes de permiso docentes.']
      ];
      var leeSame = shLee.getLastRow() === leeAoa.length && shLee.getLastColumn() >= 2 &&
        JSON.stringify(shLee.getRange(1, 1, leeAoa.length, 2).getDisplayValues()) === JSON.stringify(leeAoa);
      if (!leeSame) {
        shLee.clearContents();
        if (shLee.getMaxRows() < leeAoa.length) shLee.insertRowsAfter(shLee.getMaxRows(), leeAoa.length - shLee.getMaxRows());
        if (shLee.getMaxColumns() < 2) shLee.insertColumnsAfter(shLee.getMaxColumns(), 2 - shLee.getMaxColumns());
        shLee.getRange(1, 1, leeAoa.length, 2).setNumberFormat('@').setValues(leeAoa);
        changedTabs._leeme = true;
      }
    }
    ss.getSheets().slice().forEach(function (s) {
      var n = s.getName();
      if (n === '09_Cumpleanos' || /^VISTA_/i.test(n)) { rep.hojasDel.push(n); ss.deleteSheet(s); }
    });

    // 13) Sincronizar metadatos y avisar a clientes conectados
    var huboCambios = Object.keys(changedTabs).length > 0;
    if (huboCambios || rep.usr > 0 || rep.hojasDel.length > 0) {
      props.setProperty('REV', String(rev));
      instalar();
      var pFin = { REV: String(rev), EXTERNO: String((Number(props.getProperty('EXTERNO')) || 0) + 1), ULTIMA: String(Date.now()) };
      Object.keys(TABLAS).forEach(function (t) { pFin['REV_' + t] = String(rev); });
      props.setProperties(pFin);
    }
    SpreadsheetApp.flush();
    Logger.log('migrarV2 completada: ' + JSON.stringify(rep));
    return rep;
  } finally { lock.releaseLock(); }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
