/**
 * api-trayectoria/Code.gs — Despliegue #3 (Fase 3): Trayectoria Escolar (Ley N° 21.719)
 *
 * Despliegue dedicado para datos sensibles de estudiantes (shardeado por año: Registros_2026 + Planes_2026).
 * Mantiene 30 ejecuciones simultáneas propias y aislamiento estricto de permisos.
 */

function doGet() {
  return jsonOut_({ ok: true, service: 'mch-api-trayectoria', status: 'fase-3-ready', time: new Date().toISOString() });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var user = autenticar_(req, 'trayectoria');
    if (req.action === 'me') return jsonOut_({ ok: true, data: { user: user } });
    fail_('Acción pendiente de migración (Fase 3): ' + req.action, 'NOT_IMPLEMENTED');
  } catch (err) {
    return jsonOut_({ ok: false, error: err.message, code: err.code || 'ERROR' });
  }
}
