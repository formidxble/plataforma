/**
 * Planificación UTP (dotación, PIE, horarios y entrega de carga) · Plataforma del Colegio Marina de Chile.
 *
 * Archivo del proyecto api-gestion. Guarda los datos en la misma hoja de Gestión, en pestañas ocultas por año:
 * plan2027_docentes, plan2027_asignaciones, … con columnas id | actualizado | datos (JSON). Si el JSON es largo,
 * sigue en las columnas siguientes (trozos de PLAN_TROZO caracteres).
 *
 * Acceso: además de tener cuenta en Gestión, el correo debe estar en la propiedad del script PLANIFICACION_CORREOS
 * (separados por coma). Solo quien administra el proyecto de Apps Script puede cambiarla.
 *
 * Acciones (doPost, después de autenticar_): planAnios, planGetAll, planBatch, planReplaceAll.
 * Respuesta: { ok: true, data } o { ok: false, code: 'PLAN', error }.
 */

var PLAN_COLS = ['config', 'docentes', 'cursos', 'asignaturas', 'asignaciones', 'espacios', 'jornadas', 'sesiones', 'eventos', 'pie', 'restricciones'];
var PLAN_TROZO = 45000;
var PLAN_MAX_OPS = 500;

function esAccionPlan_(action) {
  return action === 'planAnios' || action === 'planGetAll' || action === 'planBatch' || action === 'planReplaceAll';
}

function planError_(msg) { var e = new Error(msg); e.planError = true; return e; }

function planPermitido_(email) {
  var lista = String(PropertiesService.getScriptProperties().getProperty('PLANIFICACION_CORREOS') || '')
    .toLowerCase().split(/[\s,;]+/).filter(String);
  return !!email && lista.indexOf(String(email).toLowerCase().trim()) >= 0;
}

/** Punto de entrada desde doPost. u = resultado de autenticar_ (ok, email, role). */
function planificacion_(req, u) {
  try {
    if (!planPermitido_(u.email)) throw planError_('Su cuenta no tiene acceso a Planificación. Lo autoriza quien administra el Apps Script de Gestión.');
    var data;
    if (req.action === 'planAnios') data = planAnios_(u);
    else if (req.action === 'planGetAll') data = planGetAll_(planAnio_(req.anio));
    else if (req.action === 'planBatch') data = planConCandado_(function () { return planBatch_(planAnio_(req.anio), req.ops); });
    else data = planConCandado_(function () { return planReplaceAll_(planAnio_(req.anio), req.col, req.docs); });
    return { ok: true, data: data };
  } catch (err) {
    if (err && err.planError) return { ok: false, code: 'PLAN', error: err.message };
    throw err;
  }
}

function planConCandado_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function planAnio_(v) {
  var a = Number(v);
  if (!(a >= 2020 && a <= 2100) || Math.floor(a) !== a) throw planError_('Año de planificación no válido.');
  return a;
}

function planColValida_(col) {
  if (PLAN_COLS.indexOf(col) < 0) throw planError_('Colección de planificación no válida: ' + col);
  return col;
}

function planHoja_(anio, col, crear) {
  var nombre = 'plan' + anio + '_' + planColValida_(col);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(nombre);
  if (!sh && crear) {
    sh = ss.insertSheet(nombre);
    sh.getRange(1, 1, 1, 3).setValues([['id', 'actualizado', 'datos (JSON)']]);
    sh.setFrozenRows(1);
    try { sh.hideSheet(); } catch (e) { /* queda visible */ }
  }
  return sh;
}

function planLeer_(anio, col) {
  var sh = planHoja_(anio, col, false);
  if (!sh || sh.getLastRow() < 2) return [];
  var filas = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(3, sh.getLastColumn())).getValues();
  var docs = [];
  for (var i = 0; i < filas.length; i++) {
    var texto = filas[i].slice(2).join('');
    if (!texto) continue;
    try { docs.push(JSON.parse(texto)); } catch (e) { /* fila dañada: se omite */ }
  }
  return docs;
}

/** Crea o reemplaza registros por id. */
function planEscribir_(anio, col, docs) {
  var unicos = {}, orden = [];
  docs.forEach(function (d) { var id = String(d.id); if (!(id in unicos)) orden.push(id); unicos[id] = d; });
  if (!orden.length) return;
  var sh = planHoja_(anio, col, true);
  var filaDe = {};
  if (sh.getLastRow() >= 2) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (v, i) { filaDe[String(v[0])] = i + 2; });
  }
  var textos = {}, ancho = Math.max(3, sh.getLastColumn());
  orden.forEach(function (id) { textos[id] = JSON.stringify(unicos[id]); ancho = Math.max(ancho, 2 + Math.ceil(textos[id].length / PLAN_TROZO)); });
  if (sh.getMaxColumns() < ancho) sh.insertColumnsAfter(sh.getMaxColumns(), ancho - sh.getMaxColumns());
  var ahora = new Date(), nuevas = [];
  orden.forEach(function (id) {
    var fila = ["'" + id, ahora], t = textos[id];
    for (var i = 0; i < t.length; i += PLAN_TROZO) fila.push("'" + t.slice(i, i + PLAN_TROZO));
    while (fila.length < ancho) fila.push('');
    if (filaDe[id]) sh.getRange(filaDe[id], 1, 1, ancho).setValues([fila]);
    else nuevas.push(fila);
  });
  if (nuevas.length) sh.getRange(sh.getLastRow() + 1, 1, nuevas.length, ancho).setValues(nuevas);
}

function planBorrar_(anio, col, ids) {
  if (!ids.length) return;
  var sh = planHoja_(anio, col, false);
  if (!sh || sh.getLastRow() < 2) return;
  var quitar = {};
  ids.forEach(function (id) { quitar[String(id)] = true; });
  var filas = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (v, i) { if (quitar[String(v[0])]) filas.push(i + 2); });
  for (var i = filas.length - 1; i >= 0; i--) sh.deleteRow(filas[i]);
}

function planAnios_(u) {
  var anios = {};
  SpreadsheetApp.getActiveSpreadsheet().getSheets().forEach(function (sh) {
    var m = /^plan(\d{4})_/.exec(sh.getName());
    if (m) anios[m[1]] = true;
  });
  return { anios: Object.keys(anios).map(Number).sort(), nombre: u.email };
}

function planGetAll_(anio) {
  var out = {};
  PLAN_COLS.forEach(function (c) { out[c] = planLeer_(anio, c); });
  return out;
}

/** ops = [{ col, id, data } | { col, id, del: true }] */
function planBatch_(anio, ops) {
  ops = Array.isArray(ops) ? ops : [];
  if (ops.length > PLAN_MAX_OPS) throw planError_('Demasiados cambios en una sola solicitud.');
  var porCol = {};
  ops.forEach(function (o) {
    planColValida_(o && o.col);
    if (o.id === undefined || o.id === null || o.id === '') throw planError_('Cambio sin id.');
    var g = porCol[o.col] || (porCol[o.col] = { poner: [], borrar: [] });
    if (o.del) g.borrar.push(String(o.id));
    else g.poner.push(Object.assign({}, o.data || {}, { id: String(o.id) }));
  });
  Object.keys(porCol).forEach(function (col) {
    planEscribir_(anio, col, porCol[col].poner);
    planBorrar_(anio, col, porCol[col].borrar);
  });
  return { n: ops.length };
}

/** Reemplaza una colección completa del año (subir todo, copiar a otro año). */
function planReplaceAll_(anio, col, docs) {
  docs = Array.isArray(docs) ? docs : [];
  var sh = planHoja_(anio, col, true);
  if (sh.getLastRow() >= 2) sh.deleteRows(2, sh.getLastRow() - 1);
  planEscribir_(anio, col, docs.filter(function (d) { return d && d.id !== undefined && d.id !== null && d.id !== ''; }));
  return { n: docs.length };
}
