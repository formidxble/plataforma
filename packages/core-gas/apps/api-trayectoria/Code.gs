/**
 * api-trayectoria/Code.gs — Despliegue #3: Trayectoria Escolar unificada con Base_Maestra + Sharding por año
 *
 * Compatible con:
 * - Frontend actual de Trayectoria Escolar (bootstrap, loginGoogle, getAll, save, remove, batch, logout, getAudit, registrarEvento)
 * - Nuevas APIs livianas (me, getBoot, getStudentDetail, getChanges)
 *
 * Sharding en Drive / MCH-Plataforma/:
 * 1. Base_Maestra.gsheet (MAESTRA_SHEET_ID): 04_Funcionarios, 06_Cursos, 00_Estudiantes, 00_Permisos, 00_Variables
 * 2. Registros_2026.gsheet (TRAY_REGISTROS_SHEET_ID): interventions, nursings, observations, evidences, reports, bitacora
 * 3. Planes_2026.gsheet (TRAY_PLANES_SHEET_ID): coursePlans, studentPlans, traspasos, riesgos, dia, reuniones, knowledgeDocs
 */

var REGISTROS_COLS = ['interventions', 'nursings', 'observations', 'evidences', 'reports'];
var PLANES_COLS = ['coursePlans', 'studentPlans', 'traspasos', 'riesgos', 'dia', 'reuniones', 'knowledgeDocs'];
var TRAY_SESSION_SEC = 21600; // 6 horas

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

function funcionesPorRolTray_(rol, extras) {
  var r = String(rol || '').toLowerCase();
  var base = {
    admin: ['acceso_total'],
    editor: ['ver_fichas', 'agregar_entrevistas', 'editar_fichas', 'ver_reportes', 'ver_resumen_cursos', 'ver_top_intervenciones'],
    docente: ['ver_fichas', 'agregar_entrevistas', 'ver_reportes'],
    lector: ['ver_fichas', 'ver_reportes']
  }[r] || ['ver_fichas'];
  (extras || []).forEach(function (f) { if (f && base.indexOf(f) < 0) base.push(f); });
  return base;
}

function etiquetaRolTray_(rol) {
  return { admin: 'Administrador', editor: 'Convivencia', docente: 'Docente', lector: 'Directivo' }[String(rol || '').toLowerCase()] || 'Docente';
}

/**
 * Construye la lista unificada de usuarios de Trayectoria desde Base_Maestra (04_Funcionarios + 00_Permisos).
 * Siempre garantiza que el dueño del script (@andaliensur.cl) exista como Administrador con acceso_total.
 */
function leerUsuariosMaestra_() {
  var ssM = maestraSs_();
  var funcs = leerTablaObjetos_(ssM, MAESTRA_HOJAS.funcionarios).filter(function (f) { return !f._del; });
  var perms = leerPermisosMapa_();
  var porEmail = {};
  var out = [];

  funcs.forEach(function (f) {
    var email = String(f.email || '').trim().toLowerCase();
    var p = email ? perms[email] : null;
    var rolT = p ? p.roles.trayectoria : 'docente';
    if (rolT === 'sin_acceso') return;
    var nombre = [f.nombres, f.apellidos].filter(Boolean).join(' ').trim() || email || f.id;
    var u = {
      id: String(f.id || email),
      name: nombre,
      email: email,
      role: etiquetaRolTray_(rolT),
      customRole: f.cargo || f.estamento || etiquetaRolTray_(rolT),
      active: true,
      functions: funcionesPorRolTray_(rolT, p ? p.extraFunctions : []),
      assignedCourses: p ? p.assignedCourses : []
    };
    out.push(u);
    if (email) porEmail[email] = u;
  });

  // Agregar cuentas presentes en 00_Permisos que aún no estén en 04_Funcionarios
  Object.keys(perms).forEach(function (email) {
    if (porEmail[email]) return;
    var p = perms[email];
    if (p.roles.trayectoria === 'sin_acceso') return;
    var u = {
      id: p.funcId || email,
      name: email.split('@')[0],
      email: email,
      role: etiquetaRolTray_(p.roles.trayectoria),
      customRole: etiquetaRolTray_(p.roles.trayectoria),
      active: true,
      functions: funcionesPorRolTray_(p.roles.trayectoria, p.extraFunctions),
      assignedCourses: p.assignedCourses || []
    };
    out.push(u);
    porEmail[email] = u;
  });

  // Garantizar siempre al dueño del script como Administrador activo
  var owner = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  if (owner && !porEmail[owner]) {
    var adminOwner = {
      id: 'ADMIN_OWNER',
      name: 'Administrador Principal',
      email: owner,
      role: 'Administrador',
      customRole: 'Administrador General',
      active: true,
      functions: ['acceso_total'],
      assignedCourses: []
    };
    out.unshift(adminOwner);
    porEmail[owner] = adminOwner;
  }
  return out;
}

/**
 * Ejecutar una vez si deseas asegurar explícitamente tu correo como admin en las 3 apps dentro de Base_Maestra -> 00_Permisos.
 */
function asegurarAdminEnPlataformas() {
  var ssM = maestraSs_();
  var sh = asegurarHoja_(ssM, MAESTRA_HOJAS.permisos, MAESTRA_TABLAS.permisos);
  var owner = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  var vals = sh.getDataRange().getDisplayValues();
  var head = vals[0];
  var ie = head.indexOf('email');
  var fila = 0;
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][ie]).trim().toLowerCase() === owner) { fila = i + 1; break; }
  }
  var row = [owner, 'F01', 'admin', 'admin', 'admin', '', 'acceso_total', 'SI', '1', '', 'asegurarAdmin'];
  if (fila > 0) sh.getRange(fila, 1, 1, row.length).setNumberFormat('@').setValues([row]);
  else sh.appendRow(row);
  invalidarCacheMaestra_();
  Logger.log('Admin asegurado en Base_Maestra (00_Permisos) para: ' + owner);
}

function leerCursosMaestra_() {
  return leerTablaObjetos_(maestraSs_(), MAESTRA_HOJAS.cursos)
    .filter(function (c) { return !c._del; })
    .map(function (c) {
      return { id: String(c.id), name: String(c.id), ciclo: c.ciclo || '', orden: Number(c.orden) || 0, profesorJefeId: c.profesor_jefe_id || '' };
    });
}

function leerEstudiantesMaestra_() {
  return leerTablaObjetos_(maestraSs_(), MAESTRA_HOJAS.estudiantes)
    .filter(function (s) { return !s._del; })
    .map(function (s) {
      var extra = {};
      if (s.datos_extra_json) { try { extra = JSON.parse(s.datos_extra_json); } catch (e) {} }
      var nombre = [s.nombres, s.apellidos].filter(Boolean).join(' ').trim() || extra.name || s.id;
      return Object.assign({}, extra, {
        id: String(s.id),
        rut: s.rut || extra.rut || '',
        name: nombre,
        curso: s.curso || extra.curso || '',
        courseId: s.curso_id || extra.courseId || s.curso || '',
        status: s.estado || extra.status || 'active'
      });
    });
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

function guardarJsonShard_(col, doc, merge) {
  var ss = shardParaColeccion_(col);
  var sh = ss.getSheetByName(col);
  if (!sh) fail_('Falta la pestaña ' + col + ' en el shard correspondiente.', 'MISSING_SHEET');
  var id = String(doc.id || Utilities.getUuid().slice(0, 12));

  return conLock_(function () {
    var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
    var idxJson = head.indexOf('datos_json');
    var last = sh.getLastRow();
    var targetRow = 0;
    var prev = null;
    if (last >= 2) {
      var ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === id) { targetRow = i + 2; break; }
      }
      if (targetRow > 0 && merge && idxJson >= 0) {
        try { prev = JSON.parse(sh.getRange(targetRow, idxJson + 1).getDisplayValue()); } catch (e) {}
      }
    }
    var finalDoc = merge && prev ? Object.assign({}, prev, doc) : Object.assign({}, doc);
    finalDoc.id = id;
    finalDoc.updatedAt = Date.now();
    var row = head.map(function (c) {
      if (c === 'id') return id;
      if (c === 'updatedAt') return String(finalDoc.updatedAt);
      if (c === 'datos_json') return JSON.stringify(finalDoc);
      return finalDoc[c] !== undefined && finalDoc[c] !== null ? String(finalDoc[c]) : '';
    });
    if (targetRow > 0) sh.getRange(targetRow, 1, 1, row.length).setNumberFormat('@').setValues([row]);
    else sh.appendRow(row);
    return finalDoc;
  });
}

function eliminarJsonShard_(col, id) {
  var ss = shardParaColeccion_(col);
  var sh = ss.getSheetByName(col);
  if (!sh || sh.getLastRow() < 2) return { removed: 0 };
  return conLock_(function () {
    var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(id)) { sh.deleteRow(i + 2); return { removed: 1 }; }
    }
    return { removed: 0 };
  });
}

function guardarEstudianteMaestra_(doc, merge) {
  var ssM = maestraSs_();
  var sh = asegurarHoja_(ssM, MAESTRA_HOJAS.estudiantes, MAESTRA_TABLAS.estudiantes);
  var id = String(doc.id || Utilities.getUuid().slice(0, 12));
  var partes = String(doc.name || '').trim().split(/\s+/);
  var nombres = doc.nombres || partes.slice(0, Math.ceil(partes.length / 2)).join(' ');
  var apellidos = doc.apellidos || partes.slice(Math.ceil(partes.length / 2)).join(' ');
  var rec = {
    id: id,
    rut: doc.rut || '',
    nombres: nombres,
    apellidos: apellidos,
    curso_id: doc.courseId || doc.curso || '',
    curso: doc.curso || doc.courseId || '',
    estado: doc.status || 'active',
    correo_apoderado: (doc.contacto && doc.contacto.email) || '',
    telefono_apoderado: (doc.contacto && doc.contacto.telefono) || '',
    datos_extra_json: JSON.stringify(doc)
  };
  upsertFilas_(ssM, MAESTRA_HOJAS.estudiantes, MAESTRA_TABLAS.estudiantes, [rec], 'trayectoria');
  return Object.assign({}, doc, { id: id });
}

function autenticarSesionTray_(req) {
  // 1) Token de sesión de Trayectoria (emitido por loginGoogle)
  if (req.token) {
    var raw = CacheService.getScriptCache().get('tray_s_' + req.token);
    if (raw) {
      var u = JSON.parse(raw);
      CacheService.getScriptCache().put('tray_s_' + req.token, raw, TRAY_SESSION_SEC);
      return u;
    }
  }
  // 2) ID token de Google directo (nuevas APIs)
  if (req.idToken) {
    var au = autenticar_(req, 'trayectoria');
    return {
      id: au.funcId || au.email,
      name: au.name,
      email: au.email,
      role: etiquetaRolTray_(au.role),
      customRole: etiquetaRolTray_(au.role),
      active: true,
      functions: funcionesPorRolTray_(au.role, au.extraFunctions),
      assignedCourses: au.assignedCourses || []
    };
  }
  fail_('La sesión expiró. Vuelva a ingresar.', 'AUTH');
}

function puedeVerConfidencial_(user, item) {
  var privado = item.isPrivate || item.type === 'Activación de Protocolo';
  if (!privado) return true;
  var fn = user.functions || [];
  if (fn.indexOf('acceso_total') >= 0 || fn.indexOf('gestionar_protocolos') >= 0) return true;
  return String(item.professionalId) === String(user.id) ||
    String(item.professionalEmail || '').toLowerCase() === String(user.email || '').toLowerCase() ||
    (item.sharedWith || []).map(String).indexOf(String(user.id)) >= 0;
}

function doGet() {
  return jsonOut_({ ok: true, service: 'mch-api-trayectoria', sharded: true, time: new Date().toISOString() });
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();

    // ---------- ACCIONES PÚBLICAS (compatibles con apps/trayectoria) ----------
    if (req.action === 'bootstrap') {
      var users = leerUsuariosMaestra_();
      return jsonOut_({
        ok: true,
        data: {
          appName: 'Trayectoria Escolar',
          appTagline: 'Colegio Marina de Chile',
          soloGoogle: true,
          roles: ['Administrador', 'Directivo', 'Convivencia', 'UTP', 'Equipo PIE', 'Docente', 'Asistente de la Educación'],
          users: users.map(function (u) { return { id: String(u.id), name: u.name, role: u.role }; }),
          schoolLogo: 'img/logo-colegio.png',
          slepLogo: 'img/logo-slep.png',
          bgImage: 'img/COLEGIO.jpg',
          googleClientId: props.getProperty('GOOGLE_CLIENT_ID') || '',
          dominio: props.getProperty('DOMINIO') || 'andaliensur.cl'
        }
      });
    }

    if (req.action === 'loginGoogle') {
      var g = verificarGoogleToken_(req.credential || req.idToken);
      var lista = leerUsuariosMaestra_();
      var u = null;
      for (var i = 0; i < lista.length; i++) {
        if (String(lista[i].email || '').toLowerCase() === g.email) { u = lista[i]; break; }
      }
      if (!u) {
        // Si está en @andaliensur.cl y es el dueño del script, darle acceso admin automático
        var owner = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
        if (g.email === owner) {
          u = { id: 'ADMIN_OWNER', name: g.name, email: g.email, role: 'Administrador', customRole: 'Administrador General', active: true, functions: ['acceso_total'], assignedCourses: [] };
        } else {
          fail_('Su correo (' + g.email + ') no está registrado en Base_Maestra (04_Funcionarios / 00_Permisos).', 'AUTH');
        }
      } else if (!u.name || u.name === g.email.split('@')[0]) {
        u.name = g.name;
      }
      var token = Utilities.getUuid() + Utilities.getUuid();
      CacheService.getScriptCache().put('tray_s_' + token, JSON.stringify(u), TRAY_SESSION_SEC);
      return jsonOut_({ ok: true, data: { token: token, user: u } });
    }

    // ---------- ACCIONES CON SESIÓN ----------
    var user = autenticarSesionTray_(req);

    if (req.action === 'logout') {
      if (req.token) CacheService.getScriptCache().remove('tray_s_' + req.token);
      return jsonOut_({ ok: true, data: {} });
    }

    if (req.action === 'me') {
      return jsonOut_({ ok: true, data: { user: user } });
    }

    if (req.action === 'getAll') {
      var allUsers = leerUsuariosMaestra_();
      var allCourses = leerCursosMaestra_();
      var allStudents = leerEstudiantesMaestra_();
      var assigned = user.assignedCourses || [];
      var isFull = (user.functions || []).indexOf('acceso_total') >= 0;
      if (!isFull && assigned.length) {
        allStudents = allStudents.filter(function (s) { return assigned.indexOf(s.curso) >= 0; });
      }
      var out = {
        users: allUsers,
        courses: allCourses,
        students: allStudents,
        me: user,
        directorio: allUsers.map(function (x) { return { id: x.id, name: x.name, role: x.role, email: x.email }; }),
        variables: {
          appName: 'Trayectoria Escolar',
          appTagline: 'Colegio Marina de Chile',
          soloGoogle: true,
          schoolLogo: 'img/logo-colegio.png',
          slepLogo: 'img/logo-slep.png',
          diasTotalesClases: 180,
          aiConfigured: !!props.getProperty('GROQ_API_KEY')
        }
      };
      REGISTROS_COLS.concat(PLANES_COLS).forEach(function (col) {
        var rows = leerJsonShard_(col);
        if (col === 'interventions') {
          rows = rows.map(function (it) {
            return puedeVerConfidencial_(user, it) ? it : {
              id: it.id, studentId: it.studentId, studentName: it.studentName, date: it.date, type: it.type,
              professional: it.professional, professionalId: it.professionalId, isPrivate: true, sharedWith: it.sharedWith || [],
              background: '', agreements: [], restricted: true
            };
          });
        }
        out[col] = rows;
      });
      return jsonOut_({ ok: true, data: out });
    }

    if (req.action === 'getBoot') {
      return jsonOut_({
        ok: true,
        data: { user: user, cursos: leerCursosMaestra_(), estudiantes: leerEstudiantesMaestra_(), serverTime: Date.now() }
      });
    }

    if (req.action === 'getStudentDetail') {
      var sid = String(req.studentId || '');
      if (!sid) fail_('Falta studentId.', 'BAD_REQUEST');
      var porEst = function (x) { return String(x.studentId) === sid; };
      return jsonOut_({
        ok: true,
        data: {
          interventions: leerJsonShard_('interventions', porEst).map(function (it) {
            return puedeVerConfidencial_(user, it) ? it : { id: it.id, studentId: it.studentId, date: it.date, type: it.type, professional: it.professional, isPrivate: true, restricted: true };
          }),
          nursings: leerJsonShard_('nursings', porEst),
          observations: leerJsonShard_('observations', porEst),
          evidences: leerJsonShard_('evidences', porEst),
          reports: leerJsonShard_('reports', porEst),
          studentPlans: leerJsonShard_('studentPlans', porEst)
        }
      });
    }

    if (req.action === 'getChanges') {
      var since = Number(req.since) || 0;
      var reciente = function (x) { return (Number(x.updatedAt) || 0) > since; };
      var cambios = {};
      REGISTROS_COLS.concat(PLANES_COLS).forEach(function (col) {
        var rows = leerJsonShard_(col, reciente);
        if (rows.length) cambios[col] = rows;
      });
      return jsonOut_({ ok: true, data: { serverTime: Date.now(), changes: cambios } });
    }

    if (req.action === 'save') {
      if (req.col === 'students') return jsonOut_({ ok: true, data: guardarEstudianteMaestra_(req.data || {}, !!req.merge) });
      if (req.col === 'variables') return jsonOut_({ ok: true, data: req.data || {} });
      var saved = guardarJsonShard_(req.col, req.data || {}, !!req.merge);
      return jsonOut_({ ok: true, data: saved });
    }

    if (req.action === 'remove') {
      return jsonOut_({ ok: true, data: eliminarJsonShard_(req.col, req.id) });
    }

    if (req.action === 'batch') {
      var ops = req.ops || [];
      ops.forEach(function (op) {
        if (op.col === 'students') guardarEstudianteMaestra_(op.data || {}, !!op.merge);
        else guardarJsonShard_(op.col, Object.assign({}, op.data || {}, { id: op.id }), !!op.merge);
      });
      return jsonOut_({ ok: true, data: { saved: ops.length } });
    }

    if (req.action === 'getAudit') {
      return jsonOut_({ ok: true, data: { rows: [], total: 0 } });
    }

    fail_('Acción desconocida en api-trayectoria: ' + req.action, 'UNKNOWN_ACTION');
  } catch (err) {
    return jsonOut_({ ok: false, error: err.message, code: err.code || 'ERROR' });
  }
}
