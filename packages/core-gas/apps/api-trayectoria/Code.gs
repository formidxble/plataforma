/**
 * api-trayectoria/Code.gs — Despliegue #3: Trayectoria Escolar sobre Base_Maestra + planillas por año
 *
 * Planillas (Propiedades del Script):
 * 1. MAESTRA_SHEET_ID: 04_Funcionarios, 06_Cursos, 00_Estudiantes (solo identificación y contacto), 00_Permisos
 * 2. TRAY_REGISTROS_SHEET_ID: fichas (datos sensibles del estudiante), variables, interventions, nursings,
 *    observations, evidences, reports, bitacora
 * 3. TRAY_PLANES_SHEET_ID: coursePlans, studentPlans, traspasos, riesgos, dia, reuniones, knowledgeDocs
 *
 * Todos los permisos se validan aquí: ocultar un botón en la página no es un control de acceso.
 */

var REGISTROS_COLS = ['interventions', 'nursings', 'observations', 'evidences', 'reports'];
var PLANES_COLS = ['coursePlans', 'studentPlans', 'traspasos', 'riesgos', 'dia', 'reuniones', 'knowledgeDocs'];
var COLS_INTERNAS = ['fichas', 'variables']; // no se pueden pedir directamente desde la página
var JSON_COLS_BASE = ['id', 'updatedAt', 'datos_json'];
var TRAY_SESSION_SEC = 21600; // 6 horas
var TRAY_USER_CACHE_SEC = 120; // un cambio de permisos tarda como máximo 2 minutos
var MAX_OPS_TRAY = 200;
var SIN_CURSOS = '(sin cursos asignados)'; // para la página, una lista vacía significa "todos los cursos"
var BITACORA_COLS = ['Fecha y hora', 'Funcionario', 'Perfil', 'Acción', 'Sección', 'Registro', 'Detalle', 'ID funcionario'];
var SECCIONES_TRAY = {
  students: 'Estudiantes', interventions: 'Intervenciones y protocolos', observations: 'Observaciones docentes',
  nursings: 'Enfermería', users: 'Funcionarios', courses: 'Cursos', coursePlans: 'Planes de curso',
  studentPlans: 'Planes individuales', evidences: 'Respaldos', knowledgeDocs: 'Normativas IA',
  variables: 'Configuración', reports: 'Reportes PIE', sesion: 'Sesión'
};
// Nombres de curso que usa la página de Trayectoria
var CURSOS_TRAY = ['Pre -Kínder', 'Kínder'].concat(
  ['1', '2', '3', '4', '5', '6', '7', '8'].reduce(function (a, n) { return a.concat([n + '° Básico A', n + '° Básico B']); }, []),
  ['1', '2', '3', '4'].reduce(function (a, n) { return a.concat([n + '° Medio A', n + '° Medio B', n + '° Medio C']); }, [])
);

var _TRAY_SS = {};
var AUDIT = null; // las funciones de Acciones.gs dejan aquí lo que va a la bitácora

function traySs_(propKey) {
  if (_TRAY_SS[propKey]) return _TRAY_SS[propKey];
  var id = PropertiesService.getScriptProperties().getProperty(propKey);
  if (!id) fail_('Falta configurar ' + propKey + ' en Propiedades del Script.', 'CONFIG');
  return (_TRAY_SS[propKey] = SpreadsheetApp.openById(id));
}

function shardParaColeccion_(col) {
  if (REGISTROS_COLS.indexOf(col) >= 0 || COLS_INTERNAS.indexOf(col) >= 0) return traySs_('TRAY_REGISTROS_SHEET_ID');
  if (PLANES_COLS.indexOf(col) >= 0) return traySs_('TRAY_PLANES_SHEET_ID');
  fail_('Colección no soportada en api-trayectoria: ' + col, 'INVALID_COL');
}

// =====================================================================
// CACHÉ DE LECTURA
// Leer una pestaña de Sheets toma ~0,2–0,5 s; abrir la app leía ~25. Cada pestaña leída se guarda comprimida en
// CacheService con la "versión" de la pestaña (Propiedades del Script). Toda escritura de esta app pasa por
// guardarTabla_ (o avisa a mano al borrar filas) y cambia la versión: la siguiente lectura va de nuevo a la planilla.
// Base_Maestra también la editan Gestión y Material (otros proyectos, otra caché): ahí la copia dura 2 minutos.
// =====================================================================
var CACHE_TTL_SHARD = 21600, CACHE_TTL_MAESTRA = 120, CACHE_PARTE = 90000, CACHE_MAX_PARTES = 90;
var _VERSIONES_HOJA = null, _MEMO_HOJAS = {}, _ID_MAESTRA = '';

function versionesHoja_() {
  if (!_VERSIONES_HOJA) {
    var todas = PropertiesService.getScriptProperties().getProperties();
    _VERSIONES_HOJA = {};
    _ID_MAESTRA = todas.MAESTRA_SHEET_ID || '';
    Object.keys(todas).forEach(function (k) { if (k.indexOf('vh:') === 0) _VERSIONES_HOJA[k.slice(3)] = todas[k]; });
  }
  return _VERSIONES_HOJA;
}

/** Llamada por SyncCore.guardarTabla_ y al borrar filas: invalida la copia en caché de esa pestaña. */
function alGuardarHoja_(nombreHoja) {
  if (!nombreHoja) return;
  var v = String(Date.now()) + Math.random().toString(36).slice(2, 6);
  PropertiesService.getScriptProperties().setProperty('vh:' + nombreHoja, v);
  versionesHoja_()[nombreHoja] = v;
  Object.keys(_MEMO_HOJAS).forEach(function (k) { if (k.split('|')[1] === nombreHoja) delete _MEMO_HOJAS[k]; });
}

function cacheGuardarGrande_(clave, texto, ttl) {
  try {
    var z = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(texto, 'application/json')).getBytes());
    var n = Math.ceil(z.length / CACHE_PARTE) || 1;
    if (n > CACHE_MAX_PARTES) return false; // demasiado grande: se lee siempre de la planilla
    var partes = {};
    for (var i = 0; i < n; i++) partes[clave + '#' + i] = z.substr(i * CACHE_PARTE, CACHE_PARTE);
    partes[clave] = String(n);
    CacheService.getScriptCache().putAll(partes, ttl);
    return true;
  } catch (e) { console.error('caché (guardar)', e); return false; }
}

function cacheLeerGrande_(clave) {
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get(clave));
    if (!n) return null;
    var claves = [];
    for (var i = 0; i < n; i++) claves.push(clave + '#' + i);
    var got = c.getAll(claves), z = '';
    for (i = 0; i < n; i++) {
      if (got[claves[i]] == null) return null; // se perdió una parte: se vuelve a leer la planilla
      z += got[claves[i]];
    }
    return Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(z), 'application/x-gzip')).getDataAsString('UTF-8');
  } catch (e) { console.error('caché (leer)', e); return null; }
}

/** Igual que leerTablaObjetos_, pero con caché. Devuelve copias: quien las modifica no altera la caché. */
function leerHojaCache_(ss, nombreHoja) {
  var ver = versionesHoja_()[nombreHoja] || '0', esMaestra = ss.getId() === _ID_MAESTRA;
  var clave = 'lh2|' + nombreHoja + '|' + ss.getId() + '|' + ver;
  var txt = _MEMO_HOJAS[clave] || cacheLeerGrande_(clave);
  if (!txt) {
    txt = JSON.stringify(leerTablaObjetos_(ss, nombreHoja));
    cacheGuardarGrande_(clave, txt, esMaestra ? CACHE_TTL_MAESTRA : CACHE_TTL_SHARD);
  }
  _MEMO_HOJAS[clave] = txt;
  return JSON.parse(txt);
}

// =====================================================================
// CURSOS: Base_Maestra escribe "1° BÁSICO A" y la página "1° Básico A"
// =====================================================================
function claveCurso_(s) {
  var k = String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return { prekindera: 'prekinder', kindera: 'kinder' }[k] || k;
}
var _CURSOS_POR_CLAVE = null;
function nombreCurso_(s) {
  if (!_CURSOS_POR_CLAVE) {
    _CURSOS_POR_CLAVE = {};
    CURSOS_TRAY.forEach(function (c) { _CURSOS_POR_CLAVE[claveCurso_(c)] = c; });
  }
  return _CURSOS_POR_CLAVE[claveCurso_(s)] || String(s || '').trim();
}

// =====================================================================
// FUNCIONARIOS Y PERMISOS (04_Funcionarios + 00_Permisos)
// =====================================================================
function funcionesPorRolTray_(rol, extras) {
  var base = {
    admin: ['acceso_total'],
    editor: ['ver_fichas', 'agregar_entrevistas', 'editar_fichas', 'ver_reportes', 'ver_resumen_cursos', 'ver_top_intervenciones'],
    docente: ['ver_fichas', 'agregar_entrevistas', 'ver_reportes'],
    lector: ['ver_fichas', 'ver_reportes']
  }[ALIAS_V2_TRAY[rol] || rol] || [];
  (extras || []).forEach(function (f) { if (base.indexOf(f) < 0) base.push(f); });
  return base;
}

// Perfiles de Trayectoria v2 escritos en 00_Permisos.rol_trayectoria: equivalencia en la versión anterior
var ALIAS_V2_TRAY = { gestion: 'editor', convivencia: 'editor', pie: 'editor', profesor_jefe: 'docente', asignatura: 'docente', paradocente: 'docente', funcionario: 'lector' };
function etiquetaRolTray_(rol) {
  var v2 = { gestion: 'Gestión', convivencia: 'Convivencia', pie: 'Equipo PIE', profesor_jefe: 'Docente', asignatura: 'Docente', paradocente: 'Paradocente', funcionario: 'Funcionario' }[rol];
  if (v2) return v2;
  return { admin: 'Administrador', editor: 'Convivencia', docente: 'Docente', lector: 'Directivo' }[rol] || 'Docente';
}

function rolDesdePerfil_(u) {
  if ((u.functions || []).indexOf('acceso_total') >= 0) return 'admin';
  return { 'Convivencia': 'editor', 'UTP': 'editor', 'Equipo PIE': 'editor', 'Administrador': 'editor', 'Directivo': 'lector' }[u.role] || 'docente';
}

function tiene_(u, f) {
  var fn = u.functions || [];
  return fn.indexOf('acceso_total') >= 0 || fn.indexOf(f) >= 0;
}

/**
 * Lista de funcionarios. Quien está en la nómina sin fila en 00_Permisos entra como docente y solo ve los
 * cursos donde figura en 06_Cursos (jefatura o equipo PIE). Para ver otros cursos: columna cursos_asignados
 * de 00_Permisos ("*" = todos).
 */
function leerUsuariosMaestra_() {
  var ssM = maestraSs_();
  var perms = leerPermisosMapa_();
  var bloqueados = {};
  leerHojaCache_(ssM, MAESTRA_HOJAS.permisos).forEach(function (r) {
    if (r._del || String(r.activo || 'SI').toUpperCase() === 'NO') bloqueados[String(r.email).trim().toLowerCase()] = true;
  });
  var porFicha = {};
  leerHojaCache_(ssM, MAESTRA_HOJAS.cursos).forEach(function (c) {
    if (c._del) return;
    [c.profesor_jefe_id, c.profesor_pie_id].concat(String(c.equipo_pie_ids || '').split(',')).forEach(function (f) {
      f = String(f || '').trim();
      if (!f) return;
      var l = porFicha[f] = porFicha[f] || [];
      if (l.indexOf(nombreCurso_(c.id)) < 0) l.push(nombreCurso_(c.id));
    });
  });

  var out = [], vistos = {};
  function agregar(id, nombre, email, cargo) {
    var p = perms[email] || null;
    var rol = p ? p.roles.trayectoria : 'docente';
    var perfil = p && p.perfilTray && p.perfilTray.rol === rol ? p.perfilTray : {}; // si el rol se cambió a mano en la planilla, manda la planilla
    var u = Object.assign({}, perfil.datos || {}, {
      id: String(id), name: nombre, email: email,
      role: perfil.role || etiquetaRolTray_(rol),
      customRole: perfil.customRole || cargo || etiquetaRolTray_(rol),
      active: rol !== 'sin_acceso' && !bloqueados[email],
      functions: perfil.functions || funcionesPorRolTray_(rol, p ? p.extraFunctions : [])
    });
    var cursos = p ? p.assignedCourses : [];
    if (cursos.indexOf('*') >= 0 || (u.functions.indexOf('acceso_total') >= 0)) cursos = [];
    else if (cursos.length) cursos = cursos.map(nombreCurso_);
    else if (rol === 'docente') cursos = porFicha[String(id)] || [SIN_CURSOS];
    u.assignedCourses = cursos;
    out.push(u);
    if (email) vistos[email] = true;
  }

  leerHojaCache_(ssM, MAESTRA_HOJAS.funcionarios).forEach(function (f) {
    if (f._del) return;
    var email = String(f.email || '').trim().toLowerCase();
    agregar(f.id, [f.nombres, f.apellidos].filter(Boolean).join(' ').trim() || email || f.id, email, f.cargo || f.estamento);
  });
  Object.keys(perms).forEach(function (email) { // cuentas autorizadas que no están en la nómina
    if (!vistos[email]) agregar(perms[email].funcId && !out.some(function (u) { return u.id === perms[email].funcId; }) ? perms[email].funcId : email, email.split('@')[0], email, '');
  });

  // El dueño del despliegue siempre puede entrar a administrar
  var owner = duenio_();
  var yo = out.filter(function (u) { return u.email === owner; })[0];
  if (owner && !yo) {
    yo = { id: 'ADMIN_OWNER', name: 'Administrador Principal', email: owner };
    out.unshift(yo);
  }
  if (yo) Object.assign(yo, { role: 'Administrador', customRole: yo.customRole || 'Administrador General', active: true, functions: ['acceso_total'], assignedCourses: [] });
  return out;
}

function duenio_() { return String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase(); }

function usuarioPorEmail_(email) {
  var cache = CacheService.getScriptCache();
  var k = 'tray_u_' + email;
  var hit = cache.get(k);
  if (hit) return JSON.parse(hit);
  var u = leerUsuariosMaestra_().filter(function (x) { return x.email === email; })[0] || null;
  if (u) { try { cache.put(k, JSON.stringify(u), TRAY_USER_CACHE_SEC); } catch (e) { /* perfil muy grande */ } }
  return u;
}

/** Ejecutar una vez desde el editor: deja tu correo como admin en las 3 apps, vinculado a tu ficha de la nómina. */
function asegurarAdminEnPlataformas() {
  Logger.log('Admin asegurado en Base_Maestra (00_Permisos) para: ' + registrarAdmin_(maestraSs_(), 'asegurarAdmin'));
}

// =====================================================================
// SESIÓN
// =====================================================================
function autenticarSesionTray_(req) {
  var email = '';
  if (req.token) {
    var cache = CacheService.getScriptCache();
    email = cache.get('tray_s2_' + req.token) || '';
    if (email) cache.put('tray_s2_' + req.token, email, TRAY_SESSION_SEC);
  }
  if (!email && req.idToken) email = verificarGoogleToken_(req.idToken).email;
  if (!email) fail_('La sesión expiró. Vuelva a ingresar.', 'AUTH');
  var u = usuarioPorEmail_(email); // se relee: quitar un permiso corta el acceso aunque la sesión siga abierta
  if (!u || !u.active) fail_('Usuario no autorizado.', 'AUTH');
  return u;
}

// =====================================================================
// ALCANCE: qué puede ver y escribir cada persona
// =====================================================================
/** Solo registra anotaciones, atrasos e inasistencias: no ve fichas. */
function soloRapido_(u) {
  return tiene_(u, 'registro_rapido') && !tiene_(u, 'ver_fichas') && !tiene_(u, 'editar_fichas') && !tiene_(u, 'agregar_entrevistas');
}

function puedeVerConfidencial_(user, item) {
  if (!(item.isPrivate || item.type === 'Activación de Protocolo')) return true;
  if (tiene_(user, 'gestionar_protocolos')) return true;
  return String(item.professionalId) === String(user.id) || (item.sharedWith || []).map(String).indexOf(String(user.id)) >= 0;
}

/** Cursos visibles como conjunto de claves; null = todos. */
function alcance_(user) {
  var l = user.assignedCourses || [];
  if (tiene_(user, 'acceso_total') || !l.length) return null;
  var m = {};
  l.forEach(function (c) { m[claveCurso_(c)] = true; });
  return m;
}

function estaInvitado_(user, doc) {
  return (doc.participantes || []).some(function (p) { return String(p.userId) === String(user.id); });
}

/** ¿El registro pertenece a un curso o estudiante visible? `cursoDe` = mapa id de estudiante → curso. */
function enAlcance_(user, alc, cursoDe, col, doc) {
  if (!alc || col === 'knowledgeDocs') return true;
  if (col === 'reuniones' && estaInvitado_(user, doc)) return true;
  if (doc.studentId !== undefined && doc.studentId !== '') return !!alc[claveCurso_(cursoDe[String(doc.studentId)])];
  return !!alc[claveCurso_(doc.course || doc.curso)];
}

function mapaCursos_(estudiantes) {
  var m = {};
  estudiantes.forEach(function (s) { m[String(s.id)] = s.curso; });
  return m;
}

function visibles_(user, col, docs, alc, cursoDe) {
  if (soloRapido_(user)) return [];
  docs = docs.filter(function (d) { return enAlcance_(user, alc, cursoDe, col, d); });
  if (col === 'reuniones') return docs.map(function (r) { return reunionVisible_(user, r); });
  if (col !== 'interventions') return docs;
  return docs.map(function (it) {
    return puedeVerConfidencial_(user, it) ? it : {
      id: it.id, studentId: it.studentId, studentName: it.studentName, date: it.date, type: it.type,
      professional: it.professional, professionalId: it.professionalId, isPrivate: true, sharedWith: it.sharedWith || [],
      background: '', agreements: [], restricted: true
    };
  });
}

function estudiantesVisibles_(user) {
  var alc = alcance_(user);
  var lista = leerEstudiantesMaestra_().filter(function (s) { return !alc || alc[claveCurso_(s.curso)]; });
  if (!soloRapido_(user)) return lista;
  return lista.map(function (s) { return { id: s.id, name: s.name, rut: s.rut, curso: s.curso, courseId: s.courseId, status: s.status }; });
}

/** Valida una escritura. `previo` es el registro guardado (o null si es nuevo). */
function validarEscritura_(user, op, previo, ctx) {
  var col = op.col, data = op.data || {};
  if (col === 'users') {
    if (!tiene_(user, 'gestionar_usuarios')) fail_('No tiene permiso para gestionar funcionarios.', 'FORBIDDEN');
    return;
  }
  if (col === 'courses') {
    if (!tiene_(user, 'gestionar_usuarios') && !tiene_(user, 'configurar_sistema')) fail_('No tiene permiso para modificar los cursos.', 'FORBIDDEN');
    return;
  }
  if (col === 'knowledgeDocs' || col === 'variables') {
    if (!tiene_(user, 'configurar_sistema')) fail_('No tiene permiso para configurar el sistema.', 'FORBIDDEN');
    if (col === 'variables' && 'traspasoReinicio' in data && JSON.stringify(data.traspasoReinicio) !== JSON.stringify((previo || {}).traspasoReinicio) && !esAdminTotal_(user)) {
      fail_('Solo un administrador con acceso total autoriza quién puede reiniciar una ficha de traspaso.', 'FORBIDDEN');
    }
    return;
  }
  bloqueoArchivo_(col, previo, data);
  if (col === 'reuniones') {
    checkReunion_(user, data, previo); // los invitados escriben aunque la reunión sea de otro curso
    if (!previo && !enAlcance_(user, ctx.alc, ctx.cursoDe, col, data)) fail_('El registro no pertenece a sus cursos asignados.', 'FORBIDDEN');
    return;
  }
  var edita = tiene_(user, 'editar_fichas'), agrega = tiene_(user, 'agregar_entrevistas');
  var asignadoTraspaso = col === 'traspasos' && previo && Object.keys(previo.asignaciones || {}).some(function (k) {
    var a = previo.asignaciones[k] || {};
    return String(a.userId) === String(user.id) || (a.otros || []).some(function (o) { return String(o.userId) === String(user.id); });
  });
  if (!edita && !agrega && !asignadoTraspaso) fail_('Su perfil es de solo lectura.', 'FORBIDDEN');
  if (col === 'traspasos' && !edita && !tiene_(user, 'gestionar_usuarios') && !asignadoTraspaso) fail_('Solo el equipo autorizado o quien tenga una sección asignada puede editar esta ficha de traspaso.', 'FORBIDDEN');
  if ((col === 'reports' || col === 'evidences') && esPie_(col, data, previo) && !puedePie_(user)) fail_('Solo el Equipo PIE y los administrativos pueden modificar el trabajo PIE. Los demás funcionarios pueden verlo.', 'FORBIDDEN');
  if (col === 'students') {
    if (!previo && !tiene_(user, 'gestionar_usuarios') && !edita) fail_('No tiene permiso para crear estudiantes.', 'FORBIDDEN');
    if (previo && !op.merge && !edita) fail_('No tiene permiso para reemplazar la ficha.', 'FORBIDDEN');
    if (!edita && ['name', 'nombres', 'apellidoPaterno', 'apellidoMaterno', 'rut', 'curso', 'courseId', 'status'].some(function (k) { return data[k] !== undefined && previo && String(data[k]) !== String(previo[k]); })) {
      fail_('No tiene permiso para cambiar la identificación o el curso del estudiante.', 'FORBIDDEN');
    }
    var cursoFinal = data.curso || data.courseId || (previo && previo.curso);
    if (ctx.alc && ((previo && !ctx.alc[claveCurso_(previo.curso)]) || !ctx.alc[claveCurso_(cursoFinal)])) {
      fail_('El estudiante no pertenece a sus cursos asignados.', 'FORBIDDEN');
    }
    return;
  }
  if (previo && col === 'interventions' && !puedeVerConfidencial_(user, previo)) fail_('Registro confidencial.', 'FORBIDDEN');
  if (previo && !enAlcance_(user, ctx.alc, ctx.cursoDe, col, previo)) fail_('El registro no pertenece a sus cursos asignados.', 'FORBIDDEN');
  var final = op.merge && previo ? Object.assign({}, previo, data) : data;
  if (!enAlcance_(user, ctx.alc, ctx.cursoDe, col, final)) fail_('El registro no pertenece a sus cursos asignados.', 'FORBIDDEN');
}

// =====================================================================
// LECTURA
// =====================================================================
function leerCursosMaestra_(usuarios) {
  var nombre = {};
  usuarios.forEach(function (u) { nombre[u.id] = u.name; });
  return leerHojaCache_(maestraSs_(), MAESTRA_HOJAS.cursos)
    .filter(function (c) { return !c._del; })
    .map(function (c) {
      return { id: c.id, name: nombreCurso_(c.id), ciclo: c.ciclo || '', orden: Number(c.orden) || 0, profesorJefeId: c.profesor_jefe_id || '', profesorJefe: nombre[c.profesor_jefe_id] || '' };
    });
}

/** Une la identificación (Base_Maestra) con la ficha sensible (Registros/fichas). */
function armarEstudiante_(s, ficha) {
  ficha = ficha || {};
  var curso = nombreCurso_(s.curso || s.curso_id);
  return Object.assign({}, ficha, {
    id: ficha.id !== undefined ? ficha.id : s.id,
    rut: s.rut || '',
    name: [s.nombres, s.apellidos].filter(Boolean).join(' ').trim() || ficha.name || s.id,
    curso: curso,
    courseId: s.curso_id || curso,
    status: s.estado || 'active'
  });
}

function leerEstudiantesMaestra_() {
  var fichas = {};
  leerJsonShard_('fichas').forEach(function (f) { fichas[String(f.id)] = f; });
  return leerHojaCache_(maestraSs_(), MAESTRA_HOJAS.estudiantes)
    .filter(function (s) { return !s._del; })
    .map(function (s) { return armarEstudiante_(s, fichas[s.id]); });
}

function leerJsonShard_(col, filtroFn) {
  return leerHojaCache_(shardParaColeccion_(col), col).map(function (r) {
    var doc = unirJson_('datos_json', r);
    if (!doc) { console.error('Fila ilegible en ' + col + ': ' + r.id); return null; }
    if (r.updatedAt && !doc.updatedAt) doc.updatedAt = Number(r.updatedAt) || 0;
    return doc;
  }).filter(function (d) { return d && (!filtroFn || filtroFn(d)); });
}

function leerVariables_() {
  return leerJsonShard_('variables', function (d) { return d.id === 'main'; })[0] || {};
}

function variablesPublicas_() {
  var v = leerVariables_();
  return Object.assign({ appName: 'Trayectoria Escolar', appTagline: 'Colegio Marina de Chile', schoolLogo: 'img/logo-colegio.png', slepLogo: 'img/logo-slep.png', diasTotalesClases: 180 }, v, {
    soloGoogle: true, aiConfigured: groqKeys_().length > 0
  });
}

function datosParaUsuario_(user) {
  var rapido = soloRapido_(user);
  var usuarios = leerUsuariosMaestra_();
  var estudiantes = estudiantesVisibles_(user);
  var alc = alcance_(user), cursoDe = mapaCursos_(estudiantes);
  var directorio = usuarios.filter(function (x) { return x.active; }).map(function (x) { return { id: x.id, name: x.name, role: x.role, email: x.email }; });
  var out = {
    users: tiene_(user, 'gestionar_usuarios') ? usuarios : rapido ? [user] : usuarios.filter(function (x) { return x.active; }),
    courses: leerCursosMaestra_(usuarios),
    students: estudiantes,
    me: user,
    directorio: rapido ? [] : directorio,
    variables: variablesPublicas_()
  };
  out.opciones = bootstrap_(out.variables); // la página no necesita pedir bootstrap aparte si ya tiene sesión
  REGISTROS_COLS.concat(PLANES_COLS).forEach(function (col) {
    out[col] = rapido ? [] : visibles_(user, col, leerJsonShard_(col), alc, cursoDe);
  });
  if (rapido) { // solo lo que la misma persona registró, sus certificados por asignar y las reuniones a las que la invitaron
    var yo = String(user.id);
    out.interventions = leerJsonShard_('interventions').filter(function (i) { return String(i.professionalId) === yo && i.type !== 'Activación de Protocolo'; });
    out.evidences = leerJsonShard_('evidences').filter(function (e) { return e.pendiente && String(e.uploaderId) === yo; });
    out.reuniones = leerJsonShard_('reuniones').filter(function (r) { return estaInvitado_(user, r); }).map(function (r) { return reunionVisible_(user, r); });
  }
  return out;
}

// =====================================================================
// ESCRITURA: save y batch comparten el mismo camino. Primero se valida todo; si algo falla no se escribe nada.
// =====================================================================
function idValido_(id) {
  id = String(id === undefined || id === null ? '' : id);
  if (!id || id.length > 200 || /^[=+@'~]/.test(id) || /[\r\n]/.test(id)) fail_('Identificador de registro no válido.', 'BAD_REQUEST');
  return id;
}

function guardarLote_(user, ops) {
  if (!Array.isArray(ops) || !ops.length) return [];
  if (ops.length > MAX_OPS_TRAY) fail_('Demasiados cambios en una sola petición.', 'BAD_REQUEST');
  return conLock_(function () {
    var tablas = {}, pendientes = [], resultados = [], detalle = [];
    var abrir = function (ss, hoja, cols, clave) { return tablas[hoja] || (tablas[hoja] = abrirTabla_(ss, hoja, cols, clave)); };
    var ctx = { alc: alcance_(user), cursoDe: {} };
    if (ctx.alc) ctx.cursoDe = mapaCursos_(leerEstudiantesMaestra_());
    var usuarios = null;

    ops.forEach(function (op) {
      var data = op.data || {}, col = op.col;
      var id = idValido_(op.id !== undefined ? op.id : data.id);
      if (COLS_INTERNAS.indexOf(col) >= 0 && col !== 'variables') fail_('Colección no soportada: ' + col, 'INVALID_COL');

      if (col === 'users') {
        validarEscritura_(user, op, null, ctx);
        usuarios = usuarios || leerUsuariosMaestra_();
        resultados.push(prepararUsuario_(user, id, data, usuarios, abrir));
      } else if (col === 'courses') {
        validarEscritura_(user, op, null, ctx);
        usuarios = usuarios || leerUsuariosMaestra_();
        resultados.push(prepararCurso_(user, id, data, usuarios, abrir));
      } else if (col === 'students') {
        var tM = abrir(maestraSs_(), MAESTRA_HOJAS.estudiantes, MAESTRA_TABLAS.estudiantes, 'id');
        var tF = abrir(shardParaColeccion_('fichas'), 'fichas', JSON_COLS_BASE, 'id');
        var basePrev = filaObjeto_(tM, id), fichaPrev = filaObjeto_(tF, id);
        var previo = basePrev && !basePrev._del ? armarEstudiante_(basePrev, fichaPrev ? unirJson_('datos_json', fichaPrev) : null) : null;
        validarEscritura_(user, op, previo, ctx);
        resultados.push(prepararEstudiante_(user, id, data, !!op.merge, previo, tM, tF));
      } else {
        var t = abrir(shardParaColeccion_(col), col, JSON_COLS_BASE, 'id');
        var fila = filaObjeto_(t, id), prev = fila ? unirJson_('datos_json', fila) : null;
        if (fila && fila.datos_json && !prev) fail_('El registro ' + id + ' está dañado en la planilla y no se modificó.', 'DATA');
        validarEscritura_(user, op, prev, ctx);
        // La configuración siempre se combina: un guardado parcial no puede borrar el resto
        var doc = (op.merge || col === 'variables') && prev ? Object.assign({}, prev, data) : Object.assign({}, data);
        if (col === 'reuniones') marcaCierreReunion_(prev, doc);
        if (col === 'traspasos' && prev) mezclaTraspaso_(prev, doc);
        resultados.push(prepararJson_(t, id, doc));
      }
      detalle.push((SECCIONES_TRAY[col] || col) + ' ' + id);
      pendientes.push(col);
    });

    Object.keys(tablas).forEach(function (h) { guardarTabla_(tablas[h]); });
    if (pendientes.indexOf('users') >= 0 || pendientes.indexOf('courses') >= 0) olvidarUsuarios_(usuarios);
    auditar_(user, ops.length > 1 ? 'Modificación masiva' : 'Modificación', pendientes[0], ops.length > 1 ? '' : String(ops[0].id !== undefined ? ops[0].id : ops[0].data.id),
      ops.length > 1 ? ops.length + ' registros: ' + detalle.slice(0, 15).join(', ') : 'Campos: ' + Object.keys(ops[0].data || {}).filter(function (k) { return k !== 'password'; }).slice(0, 12).join(', '));
    return resultados;
  });
}

function prepararJson_(t, id, doc) {
  if (doc.id === undefined) doc.id = id;
  doc.updatedAt = Date.now();
  var cambios = partirJson_('datos_json', doc, t.head);
  t.head.forEach(function (c) {
    if (c === 'id' || c.indexOf('datos_json') === 0) return;
    cambios[c] = doc[c] === undefined || doc[c] === null || typeof doc[c] === 'object' ? '' : doc[c];
  });
  ponerFila_(t, id, cambios);
  return doc;
}

function prepararEstudiante_(user, id, data, merge, previo, tM, tF) {
  var doc = merge && previo ? Object.assign({}, previo, data) : Object.assign({}, data);
  if (doc.id === undefined) doc.id = id;
  var c = doc.contacto || {};
  // Solo se toca la identificación que venga en el cambio
  var base = { _rev: Date.now(), _por: user.email, _del: '' };
  if (!merge || data.rut !== undefined || !previo) base.rut = doc.rut || '';
  if (!merge || !previo || data.name !== undefined || data.nombres !== undefined) {
    if (doc.nombres && doc.apellidoPaterno && data.name === undefined) {
      base.nombres = doc.nombres;
      base.apellidos = [doc.apellidoPaterno, doc.apellidoMaterno].filter(Boolean).join(' ');
    } else if (doc.name) { // nombre completo en un solo campo: no se adivina dónde parten los apellidos
      base.nombres = doc.name;
      base.apellidos = '';
    } else fail_('Falta el nombre del estudiante.', 'BAD_REQUEST');
  }
  if (!merge || !previo || data.curso !== undefined || data.courseId !== undefined) {
    var curso = nombreCurso_(data.curso !== undefined ? data.curso : data.courseId);
    base.curso = curso;
    base.curso_id = curso;
    doc.curso = curso;
    doc.courseId = curso;
  }
  if (!merge || !previo || data.status !== undefined) base.estado = doc.status || 'active';
  if (!merge || !previo || data.contacto !== undefined) {
    base.correo_apoderado = c.email || '';
    base.telefono_apoderado = c.telefono || '';
  }
  ponerFila_(tM, id, base);
  prepararJson_(tF, id, doc);
  return doc;
}

function prepararUsuario_(admin, id, data, usuarios, abrir) {
  var prev = usuarios.filter(function (u) { return String(u.id) === id; })[0] || null;
  var total = tiene_(admin, 'acceso_total');
  var u = Object.assign({ role: 'Docente', customRole: '', functions: ['ver_fichas'], assignedCourses: [], active: true, email: '', name: '' }, prev || {}, data, { id: id });
  delete u.password; delete u.passwordHash; delete u.salt; // el ingreso es solo con Google
  u.email = String(u.email || '').trim().toLowerCase();
  u.name = String(u.name || '').trim();
  if (!u.name) fail_('El nombre del funcionario es obligatorio.', 'BAD_REQUEST');

  var delicadas = ['acceso_total', 'gestionar_usuarios', 'configurar_sistema', 'gestionar_protocolos'];
  if (!total && delicadas.some(function (f) { return (u.functions.indexOf(f) >= 0) !== !!(prev && prev.functions.indexOf(f) >= 0); })) {
    fail_('Solo un administrador con acceso total puede dar o quitar ese permiso.', 'FORBIDDEN');
  }
  if (!total && prev && prev.functions.indexOf('acceso_total') >= 0) fail_('Solo un administrador con acceso total puede modificar esa cuenta.', 'FORBIDDEN');
  if (id === String(admin.id) && (u.active === false || (total && u.functions.indexOf('acceso_total') < 0))) {
    fail_('No puede quitarse a sí mismo el acceso de administrador.', 'FORBIDDEN');
  }
  if (u.email && usuarios.some(function (x) { return String(x.id) !== id && x.email === u.email; })) fail_('Ese correo ya está asignado a otro funcionario.', 'BAD_REQUEST');
  if (prev && prev.email && prev.email !== u.email && (id === String(admin.id) || prev.email === duenio_())) fail_('No puede cambiar el correo de esta cuenta administradora.', 'FORBIDDEN');
  var soloNomina = Object.keys(data).every(function (k) { return ['id', 'name', 'email'].indexOf(k) >= 0; });
  if (!u.email && !soloNomina) fail_('Registre primero el correo institucional de ' + u.name + ': los permisos se guardan por correo.', 'BAD_REQUEST');

  // Nómina
  var nomina = { _por: admin.email, _del: '' };
  if (!prev || data.name !== undefined && u.name !== prev.name) { nomina.nombres = u.name; nomina.apellidos = ''; }
  if (!prev || u.email !== prev.email) nomina.email = u.email;
  if (!prev && u.customRole) nomina.cargo = u.customRole;
  if (Object.keys(nomina).length > 2) {
    ponerFila_(abrir(maestraSs_(), MAESTRA_HOJAS.funcionarios, MAESTRA_TABLAS.funcionarios, 'id'), id, nomina);
  }

  // Permisos de Trayectoria. Nunca toca los roles de Gestión ni de Material.
  if (u.email && (!soloNomina || (prev && prev.email !== u.email))) {
    var tP = abrir(maestraSs_(), MAESTRA_HOJAS.permisos, MAESTRA_TABLAS.permisos, 'email');
    var vieja = prev && prev.email && prev.email !== u.email ? filaObjeto_(tP, prev.email) : null;
    var fila = filaObjeto_(tP, u.email);
    var rol = u.active === false ? 'sin_acceso' : rolDesdePerfil_(u);
    var cursos = (u.assignedCourses || []).filter(function (c) { return c !== SIN_CURSOS; }).map(nombreCurso_);
    var datos = Object.assign({}, u);
    ['id', 'name', 'email', 'role', 'customRole', 'active', 'functions', 'assignedCourses'].forEach(function (k) { delete datos[k]; });
    var cambios = {
      func_id: id, rol_trayectoria: rol, _por: admin.email, _del: '',
      perfil_trayectoria_json: JSON.stringify({ rol: rol, role: u.role, customRole: u.customRole, functions: u.functions, datos: datos })
    };
    if (data.assignedCourses !== undefined || !prev) cambios.cursos_asignados = cursos.length ? cursos.join(',') : rol === 'docente' ? '' : '*';
    if (!fila) {
      cambios.activo = 'SI';
      if (vieja) ['rol_material', 'rol_gestion', 'funciones_extra', 'activo'].forEach(function (k) { cambios[k] = vieja[k]; });
      if (vieja && cambios.cursos_asignados === undefined) cambios.cursos_asignados = vieja.cursos_asignados;
    }
    ponerFila_(tP, u.email, cambios);
    if (vieja) ponerFila_(tP, prev.email, { activo: 'NO', _del: 'SI', _por: admin.email });
  }
  if (prev) Object.assign(prev, u); else usuarios.push(u);
  return u;
}

function prepararCurso_(admin, id, data, usuarios, abrir) {
  var t = abrir(maestraSs_(), MAESTRA_HOJAS.cursos, MAESTRA_TABLAS.cursos, 'id');
  var clave = claveCurso_(data.name || id);
  var real = Object.keys(t.idx).filter(function (k) { return claveCurso_(k) === clave; })[0];
  if (!real) fail_('El curso "' + (data.name || id) + '" no existe en 06_Cursos. Los cursos se crean en Gestión.', 'BAD_REQUEST');
  var out = { id: real, name: nombreCurso_(real) };
  if (data.profesorJefe !== undefined) {
    var buscado = claveCurso_(data.profesorJefe); // misma normalización: sin tildes, mayúsculas ni espacios
    var f = buscado ? usuarios.filter(function (u) { return claveCurso_(u.name) === buscado; }) : [];
    if (buscado && f.length !== 1) fail_('"' + data.profesorJefe + '" no coincide con un funcionario de la nómina. Escriba el nombre completo tal como aparece ahí.', 'BAD_REQUEST');
    ponerFila_(t, real, { profesor_jefe_id: f.length ? f[0].id : '', _por: admin.email });
    out.profesorJefe = f.length ? f[0].name : '';
  }
  return out;
}

function olvidarUsuarios_(usuarios) {
  invalidarCacheMaestra_();
  CacheService.getScriptCache().removeAll((usuarios || []).map(function (u) { return 'tray_u_' + u.email; }));
}

function eliminar_(user, col, idRaw) {
  var id = idValido_(idRaw);
  if (col === 'users' || col === 'variables' || col === 'courses') fail_('Este registro no se puede eliminar.', 'FORBIDDEN');
  return conLock_(function () {
    if (col === 'students') {
      if (!tiene_(user, 'gestionar_usuarios')) fail_('No tiene permiso para eliminar estudiantes.', 'FORBIDDEN');
      var t = abrirTabla_(maestraSs_(), MAESTRA_HOJAS.estudiantes, MAESTRA_TABLAS.estudiantes, 'id');
      var s = filaObjeto_(t, id);
      if (!s || s._del) return { removed: 0 };
      ponerFila_(t, id, { _del: 'SI', _rev: Date.now(), _por: user.email }); // borrado recuperable
      guardarTabla_(t);
    } else {
      if (COLS_INTERNAS.indexOf(col) >= 0) fail_('Colección no soportada: ' + col, 'INVALID_COL');
      var tj = abrirTabla_(shardParaColeccion_(col), col, JSON_COLS_BASE, 'id');
      var fila = filaObjeto_(tj, id);
      if (!fila) return { removed: 0 };
      var doc = unirJson_('datos_json', fila) || {};
      if (col === 'traspasos') fail_('Una ficha de traspaso no se elimina: solo puede reiniciarse.', 'FORBIDDEN');
      bloqueoArchivo_(col, doc, null);
      if (col === 'reuniones') puedeEliminarReunion_(user, doc);
      if ((col === 'reports' || col === 'evidences') && esPie_(col, null, doc) && !puedePie_(user)) fail_('Solo el Equipo PIE y los administrativos pueden eliminar trabajo PIE.', 'FORBIDDEN');
      if (col === 'interventions' && (doc.cartaMeta || /carta/i.test(String(doc.type || ''))) && String(doc.professionalId) !== String(user.id) && !esAdminTotal_(user)) fail_('Solo quien creó la carta o un administrador con acceso total puede eliminarla.', 'FORBIDDEN');
      var alc = alcance_(user);
      validarEscritura_(user, { col: col, data: {}, merge: true }, doc, { alc: alc, cursoDe: alc ? mapaCursos_(leerEstudiantesMaestra_()) : {} });
      var autor = [doc.professionalId, doc.creatorId, doc.uploaderId].map(String).indexOf(String(user.id)) >= 0;
      if (col !== 'reuniones' && !tiene_(user, 'editar_fichas') && !tiene_(user, 'configurar_sistema') && !autor) fail_('Solo puede eliminar sus propios registros.', 'FORBIDDEN');
      tj.sh.deleteRow(tj.idx[id] + 2); avisarEscritura_(tj.nombre);
      if (col === 'evidences' && doc.storage === 'drive' && doc.driveId) {
        // Solo va a la papelera lo que está en la carpeta del sistema; lo vinculado desde carpetas del equipo nunca se borra
        try { var f = DriveApp.getFileById(doc.driveId); if (enArchivo_(f)) f.setTrashed(true); } catch (e) { /* ya no existe */ }
      }
      if (col === 'evidences' && doc.categoria === 'certificado' && doc.studentId) {
        var st = estudiantePorId_(doc.studentId);
        if (st) { st.justificativos = (st.justificativos || []).filter(function (j) { return j.evidenceId !== doc.id; }); escribirEstudiantes_([st]); }
      }
    }
    auditar_(user, 'Eliminación', col, id, '');
    return { removed: 1 };
  });
}

// =====================================================================
// BITÁCORA
// =====================================================================
function auditar_(user, accion, seccion, registro, detalle) {
  try {
    conLock_(function () {
      var sh = asegurarHoja_(traySs_('TRAY_REGISTROS_SHEET_ID'), 'bitacora', BITACORA_COLS);
      var n = sh.getLastRow() + 1;
      if (sh.getMaxRows() < n) sh.insertRowsAfter(sh.getMaxRows(), 200);
      sh.getRange(n, 1, 1, BITACORA_COLS.length).setNumberFormat('@').setValues([[
        Utilities.formatDate(new Date(), 'America/Santiago', "yyyy-MM-dd'T'HH:mm:ss"), user.name, user.customRole || user.role, accion,
        SECCIONES_TRAY[seccion] || seccion || '', registro, String(detalle || '').slice(0, 900), user.id
      ].map(celda_)]);
    });
  } catch (e) { console.error('bitácora', e); } // la bitácora nunca impide la acción
}

function leerBitacora_(user, req) {
  if (!tiene_(user, 'gestionar_usuarios') && !tiene_(user, 'ver_bitacora')) fail_('No tiene permiso para ver la bitácora.', 'FORBIDDEN');
  var desde = String(req.desde || ''), hasta = String(req.hasta || '');
  var rows = leerTablaObjetos_(traySs_('TRAY_REGISTROS_SHEET_ID'), 'bitacora').map(function (r) {
    return { fecha: r['Fecha y hora'], funcionario: r['Funcionario'], perfil: r['Perfil'], accion: r['Acción'], seccion: r['Sección'], registro: r['Registro'], detalle: r['Detalle'], userId: r['ID funcionario'] };
  }).filter(function (r) {
    var f = r.fecha.slice(0, 10);
    return (!desde || f >= desde) && (!hasta || f <= hasta);
  }).reverse();
  return { rows: rows.slice(0, 5000), total: rows.length };
}

// =====================================================================
// ENTRADA HTTP
// =====================================================================
var ACCIONES_TRAY = {
  logout: function (req, user) {
    if (req.token) CacheService.getScriptCache().remove('tray_s2_' + req.token);
    auditar_(user, 'Cierre de sesión', 'sesion', '', '');
    return {};
  },
  me: function (req, user) { return { user: user }; },
  getAll: function (req, user) { return datosParaUsuario_(user); },
  getStudentDetail: function (req, user) {
    var sid = idValido_(req.studentId), ests = estudiantesVisibles_(user), alc = alcance_(user), cursoDe = mapaCursos_(ests), out = {};
    if (cursoDe[sid] === undefined) fail_('El estudiante no pertenece a sus cursos asignados.', 'FORBIDDEN');
    ['interventions', 'nursings', 'observations', 'evidences', 'reports', 'studentPlans'].forEach(function (col) {
      out[col] = visibles_(user, col, leerJsonShard_(col, function (x) { return String(x.studentId) === sid; }), alc, cursoDe);
    });
    return out;
  },
  save: function (req, user) {
    return guardarLote_(user, [{ col: req.col, id: req.id, data: req.data, merge: req.merge }])[0];
  },
  batch: function (req, user) { return { saved: guardarLote_(user, req.ops).length }; },
  remove: function (req, user) { return eliminar_(user, req.col, req.id); },
  getAudit: function (req, user) { return leerBitacora_(user, req); }
};

function bootstrap_(variables) {
  var v = variables || variablesPublicas_(), props = PropertiesService.getScriptProperties();
  return {
    appName: v.appName, appTagline: v.appTagline, soloGoogle: true, roles: [],
    users: [], // sin sesión nunca se entrega la nómina
    schoolLogo: v.schoolLogo, slepLogo: v.slepLogo, bgImage: v.bgImage || 'img/COLEGIO.jpg', loginImages: v.loginImages || [],
    googleClientId: props.getProperty('GOOGLE_CLIENT_ID') || '', dominio: props.getProperty('DOMINIO') || 'andaliensur.cl'
  };
}

function loginGoogle_(req) {
  var g = verificarGoogleToken_(req.credential || req.idToken);
  var u = usuarioPorEmail_(g.email);
  if (!u) fail_('La cuenta ' + g.email + ' no está registrada en la nómina (Base_Maestra).', 'AUTH');
  if (!u.active) fail_('La cuenta ' + g.email + ' no tiene acceso a Trayectoria Escolar.', 'AUTH');
  var token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('tray_s2_' + token, g.email, TRAY_SESSION_SEC);
  auditar_(u, 'Ingreso', 'sesion', '', 'Con cuenta de Google');
  return { token: token, user: u };
}

function doGet() {
  return jsonOut_({ ok: true, service: 'mch-api-trayectoria', version: 2, time: new Date().toISOString() });
}

function doPost(e) {
  _VERSIONES_HOJA = null; _MEMO_HOJAS = {}; // cada consulta parte de cero (Apps Script ya lo hace; las pruebas lo necesitan)
  try {
    var req = JSON.parse(e.postData.contents);
    if (req.action === 'bootstrap') return jsonOut_({ ok: true, data: bootstrap_() });
    if (req.action === 'loginGoogle') return jsonOut_({ ok: true, data: loginGoogle_(req) });
    // Ingreso y datos en una sola consulta (la página venía de hacer bootstrap + loginGoogle + getAll)
    if (req.action === 'entrar') {
      var sesion = loginGoogle_(req);
      return jsonOut_({ ok: true, data: { token: sesion.token, user: sesion.user, datos: datosParaUsuario_(sesion.user) } });
    }
    if (String(req.action).indexOf('v2.') === 0) return jsonOut_({ ok: true, data: v2Accion_(req) }); // Trayectoria v2 (V2.gs)
    var propia = function (t) { return Object.prototype.hasOwnProperty.call(t, req.action) ? t[req.action] : null; };
    if (propia(PUBLICAS_EXTRA)) return jsonOut_({ ok: true, data: propia(PUBLICAS_EXTRA)(req) });
    var user = autenticarSesionTray_(req);
    var fn = propia(ACCIONES_TRAY) || propia(ACCIONES_EXTRA);
    if (!fn) fail_('Acción desconocida (' + String(req.action).slice(0, 40) + ').', 'NO_MIGRADA');
    AUDIT = null;
    var data = fn(req, user);
    if (AUDIT) auditar_(user, AUDIT.accion, AUDIT.seccion, AUDIT.registro === undefined ? '' : String(AUDIT.registro), AUDIT.detalle);
    return jsonOut_({ ok: true, data: data });
  } catch (err) {
    if (!err.code) console.error(err);
    return jsonOut_({ ok: false, error: err.message, code: err.code || 'ERROR' });
  }
}
