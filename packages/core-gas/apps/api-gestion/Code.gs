/**
 * api-gestion/Code.gs — Despliegue #2 (Fase 2): Gestión Institucional
 *
 * Conecta el motor existente de mch-gestion (Gestión-BD) con Base_Maestra.gsheet.
 * Mantiene su propio despliegue de Apps Script (30 ejecuciones simultáneas dedicadas).
 */

function doGet() {
  return jsonOut_({ ok: true, service: 'mch-api-gestion', status: 'fase-2-ready', time: new Date().toISOString() });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var user = autenticar_(req, 'gestion');
    if (req.action === 'me') return jsonOut_({ ok: true, data: { user: user } });
    fail_('Acción pendiente de migración (Fase 2): ' + req.action, 'NOT_IMPLEMENTED');
  } catch (err) {
    return jsonOut_({ ok: false, error: err.message, code: err.code || 'ERROR' });
  }
}
