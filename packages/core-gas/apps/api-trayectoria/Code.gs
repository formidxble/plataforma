/**
 * api-trayectoria/Code.gs — Despliegue #3: Trayectoria Escolar con Sharding por Año (Ley N° 21.719)
 *
 * Separa las colecciones en 3 planillas dentro de Drive / MCH-Plataforma/:
 * 1. Base_Maestra.gsheet (MAESTRA_SHEET_ID): 04_Funcionarios, 06_Cursos, 00_Estudiantes, 00_Permisos, 00_Variables
 * 2. Registros_2026.gsheet (TRAY_REGISTROS_SHEET_ID): interventions, nursings, observations, evidences, reports, bitacora
 * 3. Planes_2026.gsheet (TRAY_PLANES_SHEET_ID): coursePlans, studentPlans, traspasos, riesgos, dia, reuniones, knowledgeDocs
 *
 * Incluye:
 * - Caché de permisos y tokens en CacheService (sin escanear Sheets en cada petición).
 * - Lectura selectiva por estudiante (`getStudentDetail`) y sync incremental (`getChanges(since)`).
 * - Aislamiento estricto de registros confidenciales (protocolos/entrevistas privadas).
 */

var REGISTROS_COLS = ['interventions', 'nursings', 'observations', 'evidences', 'reports'];
var PLANES_COLS = ['coursePlans', 'studentPlans', 'traspasos', 'riesgos', 'dia', 'reuniones', 'knowledgeDocs'];

var _TRAY_SS = {};

function traySs_(propKey) {
  if (_TRAY_SS[propKey]) return _TRAY_SS[propKey];
  var id = PropertiesService.getScriptProperties().getProperty(propKey);
  if (!id) fail_('Falta configurar ' + propKey + ' en Propiedades del Script.', 'CONFIG');
  return (_TRAY_SS[propKey] = SpreadsheetApp.openById(id));
}

function shardParaColeccion_(col) {
  if (REGISTROS_COLS.indexOf(col) >= 0) return traySs_('TRAY_REGISTROS_SHEET_ID');
  if (PLANES_COLS.indexOf(col) >= 0) return traySs_('TRAY_PLANES_SHEET_ID');
  fail_('Colección no soportada en api-trayectoria: ' + col, 'INVALID_COL');
}

function leerJsonShard_(col, filtroFn) {
  var ss = shardParaColeccion_(col);
  var sh = ss.getSheetByName(col);
  if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getDataRange().getDisplayValues();
  var head = vals[0];
  var idxJson = head.indexOf('datos_json');
  var idxUpd = head.indexOf('updatedAt');
  var out = [];
  for (var r = 1; r < vals.length; r++) {
    var raw = idxJson >= 0 ? vals[r][idxJson] : '';
    if (!raw) continue;
    try {
      var doc = JSON.parse(raw);
      if (idxUpd >= 0 && vals[r][idxUpd] && !doc.updatedAt) doc.updatedAt = Number(vals[r][idxUpd]) || 0;
      if (!filtroFn || filtroFn(doc)) out.push(doc);
    } catch (e) { /* omitir fila dañada */ }
  }
  return out;
}

function guardarJsonShard_(col, doc) {
  var ss = shardParaColeccion_(col);
  var sh = ss.getSheetByName(col);
  if (!sh) fail_('Falta la pestaña ' + col + ' en el shard correspondiente.', 'MISSING_SHEET');
  var id = String(doc.id || Utilities.getUuid().slice(0, 12));
  doc.id = id;
  doc.updatedAt = Date.now();

  return conLock_(function () {
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
    var last = sh.getLastRow();
    var targetRow = 0;
    if (last >= 2) {
      var ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === id) { targetRow = i + 2; break; }
      }
    }
    var row = head.map(function (c) {
      if (c === 'id') return id;
      if (c === 'updatedAt') return String(doc.updatedAt);
      if (c === 'datos_json') return JSON.stringify(doc);
      return doc[c] !== undefined && doc[c] !== null ? String(doc[c]) : '';
    });
    if (targetRow > 0) sh.getRange(targetRow, 1, 1, row.length).setNumberFormat('@').setValues([row]);
    else sh.appendRow(row);
    return doc;
  });
}

function puedeVerConfidencial_(user, item) {
  var privado = item.isPrivate || item.type === 'Activación de Protocolo';
  if (!privado) return true;
  if (user.role === 'admin' || user.extraFunctions.indexOf('gestionar_protocolos') >= 0) return true;
  return String(item.professionalEmail || '').toLowerCase() === user.email ||
    (item.sharedWith || []).indexOf(user.email) >= 0;
}

function doGet() {
  return jsonOut_({ ok: true, service: 'mch-api-trayectoria', sharded: true, time: new Date().toISOString() });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var user = autenticar_(req, 'trayectoria');

    if (req.action === 'me') {
      return jsonOut_({ ok: true, data: { user: user } });
    }

    // Arranque liviano: nómina de 900 estudiantes + cursos desde Base_Maestra (sin cargar miles de registros históricos)
    if (req.action === 'getBoot') {
      var ssM = maestraSs_();
      var cursos = leerTablaObjetos_(ssM, MAESTRA_HOJAS.cursos).filter(function (c) { return !c._del; });
      var estudiantes = leerTablaObjetos_(ssM, MAESTRA_HOJAS.estudiantes).filter(function (s) { return !s._del; });
      if (user.role !== 'admin' && user.assignedCourses.length) {
        estudiantes = estudiantes.filter(function (s) { return user.assignedCourses.indexOf(s.curso) >= 0; });
      }
      return jsonOut_({ ok: true, data: { user: user, cursos: cursos, estudiantes: estudiantes, serverTime: Date.now() } });
    }

    // Carga bajo demanda de la ficha de 1 estudiante (rápido y liviano)
    if (req.action === 'getStudentDetail') {
      var sid = String(req.studentId || '');
      if (!sid) fail_('Falta studentId.', 'BAD_REQUEST');
      var porEst = function (x) { return String(x.studentId) === sid; };
      var interventions = leerJsonShard_('interventions', porEst).map(function (it) {
        return puedeVerConfidencial_(user, it) ? it : {
          id: it.id, studentId: it.studentId, date: it.date, type: it.type,
          professional: it.professional, isPrivate: true, restricted: true
        };
      });
      return jsonOut_({
        ok: true,
        data: {
          interventions: interventions,
          nursings: leerJsonShard_('nursings', porEst),
          observations: leerJsonShard_('observations', porEst),
          evidences: leerJsonShard_('evidences', porEst),
          reports: leerJsonShard_('reports', porEst),
          studentPlans: leerJsonShard_('studentPlans', porEst)
        }
      });
    }

    // Sincronización incremental por timestamp (reemplaza el polling de getAll cada 5 min)
    if (req.action === 'getChanges') {
      var since = Number(req.since) || 0;
      var reciente = function (x) { return (Number(x.updatedAt) || 0) > since; };
      var cambios = {};
      REGISTROS_COLS.concat(PLANES_COLS).forEach(function (col) {
        var rows = leerJsonShard_(col, reciente);
        if (col === 'interventions') {
          rows = rows.map(function (it) {
            return puedeVerConfidencial_(user, it) ? it : {
              id: it.id, studentId: it.studentId, date: it.date, type: it.type,
              professional: it.professional, isPrivate: true, restricted: true, updatedAt: it.updatedAt
            };
          });
        }
        if (rows.length) cambios[col] = rows;
      });
      return jsonOut_({ ok: true, data: { serverTime: Date.now(), changes: cambios } });
    }

    if (req.action === 'save') {
      if (user.role === 'lector') fail_('Su perfil es solo lectura en Trayectoria Escolar.', 'FORBIDDEN');
      var saved = guardarJsonShard_(req.col, req.data || {});
      return jsonOut_({ ok: true, data: saved });
    }

    fail_('Acción desconocida en api-trayectoria: ' + req.action, 'UNKNOWN_ACTION');
  } catch (err) {
    return jsonOut_({ ok: false, error: err.message, code: err.code || 'ERROR' });
  }
}
