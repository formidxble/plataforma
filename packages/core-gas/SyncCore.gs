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

function conLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/**
 * Inserta o actualiza múltiples filas en una pestaña con una sola lectura del índice de IDs.
 */
function upsertFilas_(ss, nombreHoja, cols, registros, autorEmail) {
  if (!registros || !registros.length) return { rev: Number(PropertiesService.getScriptProperties().getProperty('REV')) || 1, count: 0 };
  return conLock_(function () {
    var sh = asegurarHoja_(ss, nombreHoja, cols);
    var rev = siguienteRev_();
    var last = sh.getLastRow();
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
    var idIndex = {};
    if (last >= 2) {
      sh.getRange(2, 1, last - 1, 1).getDisplayValues().forEach(function (v, i) {
        if (v[0]) idIndex[String(v[0])] = i + 2;
      });
    }

    var appends = [];
    registros.forEach(function (rec) {
      var id = String(rec.id || Utilities.getUuid().slice(0, 12));
      var fila = head.map(function (col) {
        if (col === 'id') return id;
        if (col === '_rev') return String(rev);
        if (col === '_por') return autorEmail;
        if (col === '_del') return rec._del ? 'SI' : '';
        return rec[col] !== undefined && rec[col] !== null ? String(rec[col]) : '';
      });
      if (idIndex[id]) {
        sh.getRange(idIndex[id], 1, 1, fila.length).setNumberFormat('@').setValues([fila]);
      } else {
        appends.push(fila);
        idIndex[id] = -1;
      }
    });

    if (appends.length) {
      sh.getRange(sh.getLastRow() + 1, 1, appends.length, head.length).setNumberFormat('@').setValues(appends);
    }
    return { rev: rev, count: registros.length };
  });
}
