/**
 * api-material/Code.gs — Despliegue #1 (Piloto): Banco de Material y Planificación Docente
 *
 * Propiedades del Script requeridas:
 * - MAESTRA_SHEET_ID: ID de Base_Maestra.gsheet (carpeta 00_Maestra/)
 * - MATERIAL_SHEET_ID: ID de Planificaciones_2026.gsheet (carpeta 01_Material/)
 * - GOOGLE_CLIENT_ID: ID de cliente OAuth del colegio
 * - DOMINIO: andaliensur.cl
 */

var MATERIAL_HOJAS = {
  planificaciones: '01_Planificaciones',
  reubicaciones: '02_Reubicaciones'
};

var MATERIAL_TABLAS = {
  planificaciones: ['id', 'email', 'titulo', 'curso', 'asignatura', 'unidad', 'fechas', 'notas', 'items_json', '_rev', '_del', '_por'],
  reubicaciones: ['id', 'material_id', 'drive_file_id', 'destino_curso', 'destino_asig', 'destino_unidad', 'motivo', 'estado', '_rev', '_del', '_por']
};

function materialSs_() {
  var id = PropertiesService.getScriptProperties().getProperty('MATERIAL_SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function buscarPorId_(ss, hoja, id) {
  return leerTablaObjetos_(ss, hoja).filter(function (x) { return x.id === String(id); })[0] || null;
}

function instalarMaterial() {
  var ss = materialSs_();
  Object.keys(MATERIAL_TABLAS).forEach(function (k) {
    asegurarHoja_(ss, MATERIAL_HOJAS[k], MATERIAL_TABLAS[k]);
  });
  Logger.log('Planificaciones listo en: ' + ss.getUrl());
}

function doGet() {
  return jsonOut_({ ok: true, service: 'mch-api-material', time: new Date().toISOString() });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var user = autenticar_(req, 'material');
    var ss = materialSs_();

    if (req.action === 'me') {
      return jsonOut_({ ok: true, data: { user: user } });
    }

    if (req.action === 'sync') {
      var sinceRev = Number(req.sinceRev) || 0;
      var revActual = Number(PropertiesService.getScriptProperties().getProperty('REV')) || 1;
      var planes = leerCambiosTabla_(ss, MATERIAL_HOJAS.planificaciones, sinceRev);
      // Los docentes ven sus propias planificaciones; admin/editor ve todas
      if (user.role !== 'admin' && user.role !== 'editor') {
        planes = planes.filter(function (p) { return String(p.email || '').toLowerCase() === user.email; });
      }
      var reub = leerCambiosTabla_(ss, MATERIAL_HOJAS.reubicaciones, sinceRev);
      return jsonOut_({
        ok: true,
        data: { rev: revActual, full: sinceRev === 0, tables: { planificaciones: planes, reubicaciones: reub } }
      });
    }

    if (req.action === 'savePlan') {
      if (user.role === 'lector') fail_('Su cuenta es de solo lectura.', 'FORBIDDEN');
      var p = req.plan || {};
      var previo = p.id ? buscarPorId_(ss, MATERIAL_HOJAS.planificaciones, p.id) : null;
      var gestor = user.role === 'admin' || user.role === 'editor';
      if (previo && !gestor && String(previo.email || '').toLowerCase() !== user.email) {
        fail_('Solo puede modificar sus propias planificaciones.', 'FORBIDDEN');
      }
      p.email = previo ? previo.email : user.email; // la planificación conserva a su autor
      var res = upsertFilas_(ss, MATERIAL_HOJAS.planificaciones, MATERIAL_TABLAS.planificaciones, [p], user.email);
      return jsonOut_({ ok: true, data: res });
    }

    if (req.action === 'saveReubicacion') {
      if (user.role === 'lector') fail_('Su cuenta es de solo lectura.', 'FORBIDDEN');
      var r = req.reubicacion || {};
      var revisa = user.role === 'admin' || user.role === 'editor';
      var rPrev = r.id ? buscarPorId_(ss, MATERIAL_HOJAS.reubicaciones, r.id) : null;
      if (rPrev && !revisa && String(rPrev._por || '').toLowerCase() !== user.email) {
        fail_('Solo puede modificar sus propias propuestas.', 'FORBIDDEN');
      }
      r.estado = revisa ? (r.estado || (rPrev && rPrev.estado) || 'pendiente') : 'pendiente'; // aprobar es de admin/editor
      var out = upsertFilas_(ss, MATERIAL_HOJAS.reubicaciones, MATERIAL_TABLAS.reubicaciones, [r], user.email);
      return jsonOut_({ ok: true, data: out });
    }

    fail_('Acción desconocida en api-material: ' + req.action, 'UNKNOWN_ACTION');
  } catch (err) {
    return jsonOut_({ ok: false, error: err.message, code: err.code || 'ERROR' });
  }
}
