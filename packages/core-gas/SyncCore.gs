/**
 * SyncCore.gs — Motor relacional en Google Sheets con control de revisiones (_rev, _del, _por).
 * - Columnas nativas (no JSON opaco gigante por fila).
 * - Lectura incremental: sync(sinceRev) solo devuelve filas con _rev > sinceRev.
 * - Locks cortos y escritura por lote.
 */

function leerTablaObjetos_(ss, nombreHoja) {
  var sh = ss.getSheetByName(nombreHoja);
  if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getDataRange().getDisplayValues();
  var head = vals[0];
  var out = [];
  for (var r = 1; r < vals.length; r++) {
    var row = vals[r];
    if (!row[0]) continue;
    var obj = {};
    for (var c = 0; c < head.length; c++) {
      if (head[c]) obj[head[c]] = row[c];
    }
    out.push(obj);
  }
  return out;
}

function leerCambiosTabla_(ss, nombreHoja, sinceRev) {
  var rows = leerTablaObjetos_(ss, nombreHoja);
  if (!sinceRev || sinceRev <= 0) {
    return rows.filter(function (r) { return !r._del; });
  }
  return rows.filter(function (r) {
    return (Number(r._rev) || 0) > sinceRev;
  });
}

function siguienteRev_() {
  var props = PropertiesService.getScriptProperties();
  var next = (Number(props.getProperty('REV')) || 0) + 1;
  props.setProperty('REV', String(next));
  return next;
}

var _LOCK_DEPTH = 0;
/** Lock del script; si la misma ejecución ya lo tiene, no lo vuelve a pedir ni lo suelta antes de tiempo. */
function conLock_(fn) {
  if (_LOCK_DEPTH > 0) return fn();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  _LOCK_DEPTH++;
  try {
    var res = fn();
    SpreadsheetApp.flush(); // los cambios quedan escritos antes de soltar el lock
    return res;
  } finally {
    _LOCK_DEPTH--;
    lock.releaseLock();
  }
}

/** Texto de celda: evita que Sheets interprete un valor del usuario como fórmula. */
function celda_(v) {
  var s = v === undefined || v === null ? '' : String(v);
  return /^[=+@]/.test(s) ? "'" + s : s;
}

/** Abre una pestaña completa en memoria, indexada por `clave`. Usar siempre dentro de conLock_ si se va a escribir. */
function abrirTabla_(ss, nombreHoja, cols, clave) {
  var sh = asegurarHoja_(ss, nombreHoja, cols);
  var vals = sh.getDataRange().getDisplayValues();
  var t = { sh: sh, nombre: nombreHoja, head: vals[0].slice(), filas: vals.slice(1), idx: {}, clave: clave, cambiadas: {}, base: vals.length - 1 };
  var ic = t.head.indexOf(clave);
  t.filas.forEach(function (f, i) { if (f[ic]) t.idx[normClave_(f[ic], clave)] = i; });
  return t;
}

function normClave_(v, clave) {
  var s = String(v).trim();
  return clave === 'email' ? s.toLowerCase() : s;
}

function filaObjeto_(t, valorClave) {
  var i = t.idx[normClave_(valorClave, t.clave)];
  if (i === undefined) return null;
  var o = {};
  t.head.forEach(function (h, c) { if (h) o[h] = t.filas[i][c] || ''; });
  return o;
}

/** Cambia solo las columnas presentes en `cambios`; las demás celdas de la fila se conservan. */
function ponerFila_(t, valorClave, cambios) {
  var k = normClave_(valorClave, t.clave);
  var i = t.idx[k];
  if (i === undefined) {
    i = t.filas.length;
    t.idx[k] = i;
    t.filas.push(t.head.map(function () { return ''; }));
    t.filas[i][t.head.indexOf(t.clave)] = String(valorClave);
  }
  Object.keys(cambios).forEach(function (c) {
    if (cambios[c] === undefined) return;
    var ic = t.head.indexOf(c);
    if (ic < 0) {
      ic = t.head.length;
      t.head.push(c);
      t.headNueva = true;
    }
    t.filas[i][ic] = cambios[c] === null ? '' : String(cambios[c]);
  });
  t.cambiadas[i] = true;
}

function guardarTabla_(t) {
  var idxs = Object.keys(t.cambiadas).map(Number).sort(function (a, b) { return a - b; });
  if (!idxs.length) return 0;
  var n = t.head.length;
  if (t.sh.getMaxColumns() < n) t.sh.insertColumnsAfter(t.sh.getMaxColumns(), n - t.sh.getMaxColumns());
  if (t.sh.getMaxRows() < t.filas.length + 1) t.sh.insertRowsAfter(t.sh.getMaxRows(), t.filas.length + 1 - t.sh.getMaxRows());
  if (t.headNueva) t.sh.getRange(1, 1, 1, n).setValues([t.head]).setFontWeight('bold');
  // Las filas contiguas se escriben juntas
  for (var a = 0; a < idxs.length;) {
    var b = a;
    while (b + 1 < idxs.length && idxs[b + 1] === idxs[b] + 1) b++;
    var bloque = idxs.slice(a, b + 1).map(function (i) {
      return t.head.map(function (_, c) { return celda_(t.filas[i][c]); });
    });
    t.sh.getRange(idxs[a] + 2, 1, bloque.length, n).setNumberFormat('@').setValues(bloque);
    a = b + 1;
  }
  t.cambiadas = {};
  t.headNueva = false;
  avisarEscritura_(t.nombre);
  return idxs.length;
}

/** Avisa que una pestaña cambió, para que la app que guarda lecturas en caché (Trayectoria) deje de usarlas. */
function avisarEscritura_(nombreHoja) {
  if (typeof alGuardarHoja_ === 'function') alGuardarHoja_(nombreHoja);
}

/**
 * Un JSON puede superar el máximo de una celda (50.000 caracteres): se reparte en base, base_2, base_3…
 * Las continuaciones parten con "~" para que nunca se lean como fórmula.
 */
var JSON_CELDA = 45000;
function partirJson_(base, doc, headActual) {
  var txt = JSON.stringify(doc), out = {}, n = 0;
  for (var i = 0; i < txt.length; i += JSON_CELDA) {
    n++;
    out[n === 1 ? base : base + '_' + n] = (n === 1 ? '' : '~') + txt.slice(i, i + JSON_CELDA);
  }
  // Limpia continuaciones de una versión anterior más larga
  headActual.forEach(function (h) {
    if (h.indexOf(base + '_') === 0 && out[h] === undefined) out[h] = '';
  });
  return out;
}
function unirJson_(base, obj) {
  var txt = obj[base] || '';
  if (!txt) return null;
  for (var n = 2; obj[base + '_' + n]; n++) txt += String(obj[base + '_' + n]).slice(1);
  try { return JSON.parse(txt); } catch (e) { return null; }
}

/** Inserta o actualiza filas por id. Solo toca las columnas que trae cada registro. */
function upsertFilas_(ss, nombreHoja, cols, registros, autorEmail) {
  if (!registros || !registros.length) return { rev: Number(PropertiesService.getScriptProperties().getProperty('REV')) || 1, count: 0 };
  return conLock_(function () {
    var t = abrirTabla_(ss, nombreHoja, cols, 'id');
    var rev = siguienteRev_();
    registros.forEach(function (rec) {
      var id = String(rec.id || Utilities.getUuid().slice(0, 12));
      var cambios = { _rev: rev, _por: autorEmail, _del: rec._del ? 'SI' : '' };
      cols.forEach(function (c) { if (c !== 'id' && c.charAt(0) !== '_' && rec[c] !== undefined) cambios[c] = rec[c]; });
      ponerFila_(t, id, cambios);
    });
    guardarTabla_(t);
    return { rev: rev, count: registros.length };
  });
}
