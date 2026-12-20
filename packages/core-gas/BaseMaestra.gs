/**
 * BaseMaestra.gs — Núcleo compartido (Fuente Única de Verdad en Google Drive)
 *
 * Planilla única: Base_Maestra.gsheet (ID en Propiedad del Script: MAESTRA_SHEET_ID)
 * Tablas:
 * - 00_Variables: configuración institucional (nombre, logos, año activo, IDs de shards por año)
 * - 00_Permisos: email -> roles por app (material, gestion, trayectoria) + cursos asignados
 * - 04_Funcionarios: nómina única (100 funcionarios, compatible con mch-gestion v2)
 * - 06_Cursos: catálogo único de cursos, ciclos, profesor jefe y equipo PIE
 * - 00_Estudiantes: nómina única (900 estudiantes, sin datos clínicos/protocolos)
 */

var MAESTRA_TABLAS = {
  variables: ['clave', 'valor', '_rev', '_del', '_por'],
  permisos: ['email', 'func_id', 'rol_material', 'rol_gestion', 'rol_trayectoria', 'cursos_asignados', 'funciones_extra', 'activo', 'perfil_trayectoria_json', '_rev', '_del', '_por'],
  funcionarios: ['id', 'nombres', 'apellidos', 'estamento', 'departamento', 'cargo', 'horas_contrato', 'horas_lectivas', 'horas_no_lectivas', 'cumpleanos', 'email', 'cubre_ciclos', 'ciclo', '_rev', '_del', '_por'],
  cursos: ['id', 'orden', 'ciclo', 'jornada', 'sala_id', 'profesor_jefe_id', 'profesor_pie_id', 'equipo_pie_ids', '_rev', '_del', '_por'],
  estudiantes: ['id', 'rut', 'nombres', 'apellidos', 'curso_id', 'curso', 'estado', 'correo_apoderado', 'telefono_apoderado', '_rev', '_del', '_por']
};

var MAESTRA_HOJAS = {
  variables: '00_Variables',
  permisos: '00_Permisos',
  funcionarios: '04_Funcionarios',
  cursos: '06_Cursos',
  estudiantes: '00_Estudiantes'
};

var MAESTRA_CACHE_TTL = 300; // 5 minutos en CacheService

var _MAESTRA_SS = null;

function maestraSs_() {
  if (_MAESTRA_SS) return _MAESTRA_SS;
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('MAESTRA_SHEET_ID');
  if (id) {
    _MAESTRA_SS = SpreadsheetApp.openById(id);
    return _MAESTRA_SS;
  }
  _MAESTRA_SS = SpreadsheetApp.getActiveSpreadsheet();
  if (!_MAESTRA_SS) throw new Error('Falta configurar la propiedad MAESTRA_SHEET_ID en Propiedades del Script.');
  props.setProperty('MAESTRA_SHEET_ID', _MAESTRA_SS.getId());
  return _MAESTRA_SS;
}

/**
 * Ejecutar UNA vez desde el editor de Apps Script en Base_Maestra.gsheet.
 * Crea las pestañas maestras si no existen y registra al dueño como admin en las 3 apps.
 */
function instalarMaestra() {
  var ss = maestraSs_();
  Object.keys(MAESTRA_TABLAS).forEach(function (k) {
    asegurarHoja_(ss, MAESTRA_HOJAS[k], MAESTRA_TABLAS[k]);
  });

  if (ss.getSheetByName(MAESTRA_HOJAS.permisos).getLastRow() < 2) registrarAdmin_(ss, 'instalar');

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('DOMINIO')) props.setProperty('DOMINIO', 'andaliensur.cl');
  if (!props.getProperty('GOOGLE_CLIENT_ID')) {
    props.setProperty('GOOGLE_CLIENT_ID', '869577008731-caerolmm4ch1gj1sprhmibkifljajll1.apps.googleusercontent.com');
  }
  invalidarCacheMaestra_();
  Logger.log('Base_Maestra lista en: ' + ss.getUrl() + ' (ID: ' + ss.getId() + ')');
}

function asegurarHoja_(ss, nombre, cols) {
  var sh = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else {
    var head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0];
    var faltan = cols.filter(function (c) { return head.indexOf(c) < 0; });
    if (faltan.length) {
      if (sh.getMaxColumns() < head.length + faltan.length) {
        sh.insertColumnsAfter(sh.getMaxColumns(), head.length + faltan.length - sh.getMaxColumns());
      }
      sh.getRange(1, head.length + 1, 1, faltan.length).setValues([faltan]).setFontWeight('bold');
    }
  }
  return sh;
}

/** Deja a quien ejecuta el script como admin en las 3 apps, vinculado a SU ficha de la nómina (por correo). */
function registrarAdmin_(ss, autor) {
  var owner = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  if (!owner) throw new Error('No se pudo identificar la cuenta que ejecuta el script.');
  var ficha = leerTablaObjetos_(ss, MAESTRA_HOJAS.funcionarios).filter(function (f) {
    return !f._del && String(f.email || '').trim().toLowerCase() === owner;
  })[0];
  conLock_(function () {
    var t = abrirTabla_(ss, MAESTRA_HOJAS.permisos, MAESTRA_TABLAS.permisos, 'email');
    ponerFila_(t, owner, {
      func_id: ficha ? ficha.id : '', rol_material: 'admin', rol_gestion: 'admin', rol_trayectoria: 'admin',
      cursos_asignados: '', funciones_extra: 'acceso_total', activo: 'SI', perfil_trayectoria_json: '', _rev: '1', _del: '', _por: autor
    });
    guardarTabla_(t);
  });
  invalidarCacheMaestra_();
  return owner;
}

/**
 * Devuelve el mapa de permisos por correo, cacheado en CacheService para evitar leer Sheets en cada request.
 */
function leerPermisosMapa_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('mch_permisos_v2');
  if (hit) {
    try { return JSON.parse(hit); } catch (e) { /* reconstruir */ }
  }
  var rows = leerTablaObjetos_(maestraSs_(), MAESTRA_HOJAS.permisos);
  var mapa = {};
  rows.forEach(function (r) {
    if (r._del || String(r.activo || 'SI').toUpperCase() === 'NO') return;
    var email = String(r.email || '').trim().toLowerCase();
    if (!email) return;
    mapa[email] = {
      email: email,
      funcId: String(r.func_id || ''),
      roles: {
        material: String(r.rol_material || 'docente'),
        gestion: String(r.rol_gestion || 'sin_acceso'),
        trayectoria: String(r.rol_trayectoria || 'sin_acceso')
      },
      assignedCourses: String(r.cursos_asignados || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean),
      extraFunctions: String(r.funciones_extra || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean)
    };
    if (r.perfil_trayectoria_json) {
      try { mapa[email].perfilTray = JSON.parse(r.perfil_trayectoria_json); } catch (e) { /* perfil dañado: se usa el rol */ }
    }
  });
  try { cache.put('mch_permisos_v2', JSON.stringify(mapa), MAESTRA_CACHE_TTL); } catch (e) { /* supera 100 KB */ }
  return mapa;
}

function invalidarCacheMaestra_() {
  CacheService.getScriptCache().removeAll(['mch_permisos_v2', 'mch_cursos_v1', 'mch_funcionarios_v1']);
}
