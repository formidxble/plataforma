/**
 * api-gestion/ImportarGestionBD.gs — Trae la base 2026 de la Gestión anterior («Gestión-BD») a la plataforma.
 *
 * Ejecutar desde el editor de Apps Script del proyecto api-gestion:
 *   importarGestionSimular()  → solo informa (cifras, conflictos y avisos); no escribe nada.
 *   importarGestionEjecutar() → copia. Se puede repetir cada día mientras las dos plataformas conviven.
 *
 * Destino: nómina (04_Funcionarios) y cursos (06_Cursos) en Base_Maestra si MAESTRA_SHEET_ID está configurado
 * (así los ven Trayectoria y Material); el resto de las tablas y la pestaña «usuarios» en esta planilla (Gestion_2026).
 *
 * Reglas:
 * - Se compara fila por fila por «id». Nunca se borra una fila que exista solo en la plataforma nueva.
 * - Manda Gestión-BD (es la que se usa hoy), salvo que la fila se haya editado en la plataforma nueva después de la
 *   importación anterior: esa fila se conserva y aparece como conflicto en el informe.
 * - Lo marcado como eliminado en Gestión-BD se marca eliminado en la plataforma (con la misma regla).
 * - La planilla de origen solo se lee.
 */

var IMPORT_ORIGEN_POR_DEFECTO = '18G7XKc5rfJYTVpZD4AOObVcXYrkpp-P_UabbJlSv1AE'; // «Gestión-BD» (planilla de la Gestión anterior)
var IMPORT_MAX_MS = 300000;

function importarGestionSimular() { Logger.log(importarGestion_(true)); }
function importarGestionEjecutar() { Logger.log(importarGestion_(false)); }

/** Encabezado → índice; filas como objetos con su número de fila. */
function impLeer_(sh) {
  if (!sh || sh.getLastRow() < 1) return { head: [], col: {}, filas: [] };
  var vals = sh.getDataRange().getDisplayValues(), head = vals[0].map(function (h) { return String(h || '').trim(); }), col = {};
  head.forEach(function (h, i) { if (h && col[h] === undefined) col[h] = i; });
  return { head: head, col: col, vals: vals, filas: vals.slice(1) };
}

function impValor_(v) { v = v == null ? '' : String(v); return v.charAt(0) === "'" ? v.slice(1) : v; }

/** Fila de origen → objeto con las columnas de la tabla. Traduce columnas antiguas (nombre, profesor_jefe…). */
function impFilaOrigen_(t, o, f) {
  var r = {};
  TABLAS[t].forEach(function (c) { if (o.col[c] !== undefined) r[c] = impValor_(f[o.col[c]]).trim(); });
  if (t === 'funcionarios' && !r.nombres && o.col.nombre !== undefined) {
    var sp = splitNombreV2_(impValor_(f[o.col.nombre]), r.estamento, r.email);
    r.nombres = sp.nombres; r.apellidos = r.apellidos || sp.apellidos;
  }
  if (r.email) r.email = r.email.toLowerCase();
  return r;
}

function importarGestion_(simular) {
  var inicio = Date.now();
  var props = PropertiesService.getScriptProperties();
  var origenId = props.getProperty('GESTION_BD_ORIGEN_ID') || IMPORT_ORIGEN_POR_DEFECTO;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (origenId === ss.getId()) throw new Error('La planilla de origen es la misma de este proyecto: revise GESTION_BD_ORIGEN_ID.');
  var origen = SpreadsheetApp.openById(origenId);
  var hayMaestra = !!props.getProperty('MAESTRA_SHEET_ID');
  var revImport = Number(props.getProperty('IMPORT_REV')) || 0; // REV al terminar la importación anterior (0 = primera vez)
  var lineas = [], avisos = [], resumen = [];
  if (!hayMaestra) avisos.push('Falta MAESTRA_SHEET_ID en este proyecto: la nómina y los cursos quedarían solo en Gestion_2026 y Trayectoria no los vería. Agréguela antes de ejecutar.');

  var lock = LockService.getScriptLock();
  if (!simular) lock.waitLock(30000);
  try {
    var rev = (Number(props.getProperty('REV')) || 0) + 1, revPorTabla = {}, cambiosTotales = 0;
    Object.keys(TABLAS).forEach(function (t) {
      if (Date.now() - inicio > IMPORT_MAX_MS) { avisos.push('Se acabó el tiempo antes de ' + HOJAS[t] + ': vuelva a ejecutar para continuar.'); return; }
      var o = impLeer_(origen.getSheetByName(HOJAS[t]));
      if (!o.filas.length) { resumen.push(HOJAS[t] + ': sin datos en Gestión-BD'); return; }
      if (o.col.id === undefined) { avisos.push(HOJAS[t] + ': la pestaña de origen no tiene columna «id»; se omite.'); return; }
      var ssT = ssDeTabla_(ss, t);
      var shD = ssT.getSheetByName(HOJAS[t]);
      if (!simular) shD = hoja_(ssT, HOJAS[t], TABLAS[t].concat(META));
      var d = impLeer_(shD);
      var head = d.head.length ? d.head.slice() : TABLAS[t].concat(META), col = {};
      head.forEach(function (h, i) { if (col[h] === undefined) col[h] = i; });
      var vals = d.vals ? d.vals.map(function (f) { return f.slice(); }) : [head.slice()];
      var fila = {};
      for (var r = 1; r < vals.length; r++) if (vals[r][col.id]) fila[vals[r][col.id]] = r;
      var n = { nuevas: 0, actualizadas: 0, eliminadas: 0, conflictos: 0, iguales: 0 }, conflictos = [];
      var correosDestino = {};
      if (t === 'funcionarios') for (var q = 1; q < vals.length; q++) { var em = String(vals[q][col.email] || '').toLowerCase(); if (em && !vals[q][col._del]) correosDestino[em] = vals[q][col.id]; }

      o.filas.forEach(function (f) {
        var id = impValor_(f[o.col.id]).trim();
        if (!id) return;
        var borrada = o.col._del !== undefined && !!impValor_(f[o.col._del]);
        var src = impFilaOrigen_(t, o, f);
        var r = fila[id];
        if (r === undefined) {
          if (borrada) return;
          if (t === 'funcionarios' && src.email && correosDestino[src.email] && correosDestino[src.email] !== id) {
            avisos.push('Funcionario ' + id + ': su correo ya está en la plataforma con el código ' + correosDestino[src.email] + '. No se agregó; revise si es la misma persona.');
            return;
          }
          r = vals.length; fila[id] = r;
          vals.push(head.map(function () { return ''; }));
          vals[r][col.id] = id;
          TABLAS[t].forEach(function (c) { if (c !== 'id' && src[c] !== undefined) vals[r][col[c]] = src[c]; });
          vals[r][col._rev] = String(rev); vals[r][col._por] = 'importacion';
          n.nuevas++;
          return;
        }
        if (t === 'funcionarios' && src.email && vals[r][col.email] && String(vals[r][col.email]).toLowerCase() !== src.email) {
          // Mismo código, otra persona (p. ej. alguien agregado desde Trayectoria): nunca se pisa
          n.conflictos++; if (conflictos.length < 8) conflictos.push(id);
          avisos.push('Funcionario ' + id + ': en Gestión-BD y en la plataforma tiene correos distintos. Se conservó el de la plataforma; revíselo a mano.');
          return;
        }
        var editadaAqui = revImport > 0 && (Number(vals[r][col._rev]) || 0) > revImport && vals[r][col._por] !== 'importacion';
        var difiere = TABLAS[t].some(function (c) { return c !== 'id' && src[c] !== undefined && String(vals[r][col[c]] || '') !== src[c]; });
        var yaBorrada = !!vals[r][col._del];
        if (borrada === yaBorrada && !difiere) { n.iguales++; return; }
        if (editadaAqui) { n.conflictos++; if (conflictos.length < 8) conflictos.push(id); return; }
        if (borrada) { vals[r][col._del] = '1'; n.eliminadas++; }
        else {
          TABLAS[t].forEach(function (c) { if (c !== 'id' && src[c] !== undefined) vals[r][col[c]] = src[c]; });
          vals[r][col._del] = '';
          n.actualizadas++;
        }
        vals[r][col._rev] = String(rev); vals[r][col._por] = 'importacion';
      });

      var cambios = n.nuevas + n.actualizadas + n.eliminadas;
      resumen.push(HOJAS[t] + (MAESTRA_TABLAS_GESTION[t] && hayMaestra ? ' (Base_Maestra)' : '') + ': ' + n.nuevas + ' nuevas · ' + n.actualizadas + ' actualizadas · ' +
        n.eliminadas + ' eliminadas · ' + n.iguales + ' sin cambios' + (n.conflictos ? ' · ' + n.conflictos + ' editadas en la plataforma nueva (se conservan): ' + conflictos.join(', ') + (n.conflictos > conflictos.length ? '…' : '') : ''));
      if (!cambios || simular) return;
      if (shD.getMaxRows() < vals.length) shD.insertRowsAfter(shD.getMaxRows(), vals.length - shD.getMaxRows());
      for (var w = 1; w < vals.length; w++) for (var z = 0; z < head.length; z++) vals[w][z] = limpiar_(vals[w][z]);
      shD.getRange(1, 1, vals.length, head.length).setNumberFormat('@').setValues(vals);
      revPorTabla['REV_' + t] = String(rev);
      cambiosTotales += cambios;
    });

    // Cuentas y roles locales de Gestión (pestaña «usuarios»): se agregan las que falten y se actualiza el rol.
    var uo = impLeer_(origen.getSheetByName('usuarios'));
    if (uo.filas.length && uo.col.email !== undefined) {
      var shU = simular ? ss.getSheetByName('usuarios') : hoja_(ss, 'usuarios', ['email', 'rol', 'nombre', 'func_id']);
      var ud = impLeer_(shU), uh = ud.head.length ? ud.head : ['email', 'rol', 'nombre', 'func_id'], uc = {};
      uh.forEach(function (h, i) { uc[h] = i; });
      var uv = ud.vals ? ud.vals.map(function (f) { return f.slice(); }) : [uh.slice()], porEmail = {}, un = { nuevas: 0, actualizadas: 0 };
      for (var i = 1; i < uv.length; i++) if (uv[i][uc.email]) porEmail[String(uv[i][uc.email]).trim().toLowerCase()] = i;
      uo.filas.forEach(function (f) {
        var email = impValor_(f[uo.col.email]).trim().toLowerCase();
        if (!email) return;
        var datos = {};
        ['rol', 'nombre', 'func_id'].forEach(function (c) { if (uo.col[c] !== undefined && uc[c] !== undefined) datos[c] = impValor_(f[uo.col[c]]).trim(); });
        var k = porEmail[email];
        if (k === undefined) {
          k = uv.length; porEmail[email] = k; uv.push(uh.map(function () { return ''; })); uv[k][uc.email] = email; un.nuevas++;
          Object.keys(datos).forEach(function (c) { uv[k][uc[c]] = datos[c]; });
        } else if (Object.keys(datos).some(function (c) { return datos[c] && String(uv[k][uc[c]] || '') !== datos[c]; })) {
          Object.keys(datos).forEach(function (c) { if (datos[c]) uv[k][uc[c]] = datos[c]; });
          un.actualizadas++;
        }
      });
      resumen.push('usuarios (cuentas de Gestión): ' + un.nuevas + ' nuevas · ' + un.actualizadas + ' con rol actualizado');
      if (!simular && un.nuevas + un.actualizadas) {
        for (var w2 = 1; w2 < uv.length; w2++) for (var z2 = 0; z2 < uh.length; z2++) uv[w2][z2] = limpiar_(uv[w2][z2]);
        shU.getRange(1, 1, uv.length, uh.length).setNumberFormat('@').setValues(uv);
      }
    }

    if (!simular) {
      SpreadsheetApp.flush();
      var nuevas = Object.assign({ IMPORT_REV: String(rev), IMPORT_FECHA: new Date().toISOString() }, revPorTabla);
      if (cambiosTotales) Object.assign(nuevas, { REV: String(rev), ULTIMA: String(Date.now()), EXTERNO: String((Number(props.getProperty('EXTERNO')) || 0) + 1) });
      props.setProperties(nuevas);
      props.deleteProperty('HUELLA_MAESTRA'); // el cambio en Base_Maestra es propio: no es una edición externa
      try { CacheService.getScriptCache().removeAll(['huella_ok', 'mch_permisos_v2']); } catch (e) { /* sin caché */ }
    }
  } finally {
    if (!simular) lock.releaseLock();
  }

  lineas.push((simular ? 'SIMULACIÓN: no se escribió nada.' : 'Importación desde Gestión-BD terminada.') + ' (' + Math.round((Date.now() - inicio) / 1000) + ' s' + (revImport ? '' : ', primera importación') + ')');
  lineas = lineas.concat(resumen);
  if (avisos.length) lineas.push('Avisos:', '  - ' + avisos.join('\n  - '));
  return lineas.join('\n');
}

/** Mientras las dos Gestiones conviven: repite la importación todas las noches (entre 4 y 5 a. m.). */
function instalarImportacionDiaria() {
  quitarImportacionDiaria();
  ScriptApp.newTrigger('importarGestionEjecutar').timeBased().everyDays(1).atHour(4).create();
  Logger.log('Listo: la importación desde Gestión-BD correrá todas las noches. Para detenerla: quitarImportacionDiaria().');
}

function quitarImportacionDiaria() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'importarGestionEjecutar') ScriptApp.deleteTrigger(t);
  });
}
