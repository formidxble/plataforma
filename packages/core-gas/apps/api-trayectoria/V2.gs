/**
 * api-trayectoria/V2.gs — Trayectoria Escolar v2 (etapa 1): perfiles por rol, un solo Registro con tipos,
 * línea de tiempo por estudiante, vista de curso y pendientes. Ver docs/TRAYECTORIA_V2.md.
 *
 * Usa el mismo despliegue y las mismas planillas que la versión anterior:
 * - Base_Maestra: funcionarios, cursos, estudiantes y 00_Permisos.rol_trayectoria.
 * - TRAY_REGISTROS_SHEET_ID (Registros_AAAA): pestaña «registros», una fila por registro.
 *
 * Toda la autorización se decide aquí. Apps Script no garantiza el orden de carga de los archivos:
 * nada en el nivel superior usa funciones de otros archivos.
 */

var V2_REG_HOJA = 'registros';
var V2_REG_COLS = ['id', 'estudiante_id', 'curso', 'tipo', 'fecha', 'autor_id', 'sensible', 'estado', 'creado', 'actualizado', 'origen', 'datos_json'];
var V2_MAX_ESTUDIANTES_POR_REGISTRO = 60; // registro masivo de un curso completo
var V2_ROLES_CURSO = ['jefe', 'pie', 'asignatura', 'paradocente'];
var V2_PERFILES = {
  gestion: 'Gestión', convivencia: 'Convivencia', profesor_jefe: 'Profesor jefe', pie: 'Profesor PIE',
  asignatura: 'Profesor de asignatura', paradocente: 'Paradocente', funcionario: 'Funcionario'
};

/**
 * Tipos de registro. `crean`: perfiles globales (gestion, convivencia) y roles por curso (jefe, pie, asignatura,
 * paradocente). `sensible`: 'siempre' | 'si' (marcado por defecto) | 'no' (por defecto sin marcar, se puede marcar).
 * `acuerdos`: el registro admite acuerdos con responsable y plazo (aparecen en Pendientes).
 */
var V2_TIPOS = {
  entrevista: { nombre: 'Entrevista', grupo: 'Entrevistas', sensible: 'no', acuerdos: true, crean: ['gestion', 'convivencia', 'jefe', 'pie', 'asignatura'],
    campos: [{ k: 'con', l: 'Con quién', t: 'opciones', o: ['Apoderado', 'Estudiante', 'Apoderado y estudiante', 'Otro'] }, { k: 'motivo', l: 'Motivo', t: 'texto' }, { k: 'desarrollo', l: 'Desarrollo', t: 'parrafo' }] },
  anotacion_pos: { nombre: 'Anotación positiva', grupo: 'Anotaciones', sensible: 'no', crean: ['gestion', 'convivencia', 'jefe', 'pie', 'asignatura', 'paradocente'],
    campos: [{ k: 'detalle', l: 'Detalle', t: 'parrafo' }] },
  anotacion_neg: { nombre: 'Anotación negativa', grupo: 'Anotaciones', sensible: 'no', crean: ['gestion', 'convivencia', 'jefe', 'pie', 'asignatura', 'paradocente'],
    campos: [{ k: 'detalle', l: 'Detalle', t: 'parrafo' }] },
  atraso: { nombre: 'Atraso', grupo: 'Asistencia', sensible: 'no', masivo: true, crean: ['gestion', 'convivencia', 'jefe', 'paradocente'],
    campos: [{ k: 'hora', l: 'Hora de llegada', t: 'hora' }, { k: 'detalle', l: 'Observación', t: 'texto' }] },
  inasistencia: { nombre: 'Inasistencia', grupo: 'Asistencia', sensible: 'no', masivo: true, crean: ['gestion', 'convivencia', 'jefe', 'paradocente'],
    campos: [{ k: 'detalle', l: 'Observación', t: 'texto' }] },
  justificacion: { nombre: 'Justificación o certificado', grupo: 'Asistencia', sensible: 'no', crean: ['gestion', 'convivencia', 'jefe', 'paradocente'],
    campos: [{ k: 'desde', l: 'Desde', t: 'fecha' }, { k: 'hasta', l: 'Hasta', t: 'fecha' }, { k: 'motivo', l: 'Motivo', t: 'texto' }] },
  enfermeria: { nombre: 'Atención de enfermería', grupo: 'Salud', sensible: 'si', crean: ['gestion', 'convivencia'],
    campos: [{ k: 'motivo', l: 'Motivo de consulta', t: 'texto' }, { k: 'atencion', l: 'Atención realizada', t: 'parrafo' }, { k: 'derivacion', l: 'Derivación', t: 'opciones', o: ['Vuelve a clases', 'Retiro por apoderado', 'Centro de salud'] }] },
  accidente: { nombre: 'Accidente escolar', grupo: 'Salud', sensible: 'si', crean: ['gestion', 'convivencia', 'paradocente'],
    campos: [{ k: 'lugar', l: 'Lugar', t: 'texto' }, { k: 'descripcion', l: 'Qué ocurrió', t: 'parrafo' }, { k: 'seguro', l: 'Declaración de seguro escolar', t: 'opciones', o: ['Emitida', 'Pendiente', 'No corresponde'] }] },
  carta: { nombre: 'Carta de compromiso', grupo: 'Convivencia', sensible: 'no', acuerdos: true, crean: ['gestion', 'convivencia', 'jefe'],
    campos: [{ k: 'motivo', l: 'Motivo', t: 'texto' }, { k: 'compromisos', l: 'Compromisos', t: 'parrafo' }] },
  protocolo: { nombre: 'Protocolo', grupo: 'Convivencia', sensible: 'siempre', acuerdos: true, crean: ['gestion', 'convivencia'],
    campos: [{ k: 'protocolo', l: 'Protocolo activado', t: 'texto' }, { k: 'desarrollo', l: 'Antecedentes y acciones', t: 'parrafo' }] },
  suspension: { nombre: 'Suspensión', grupo: 'Convivencia', sensible: 'no', crean: ['gestion', 'convivencia'],
    campos: [{ k: 'desde', l: 'Desde', t: 'fecha' }, { k: 'hasta', l: 'Hasta', t: 'fecha' }, { k: 'motivo', l: 'Motivo', t: 'parrafo' }] },
  observacion: { nombre: 'Observación', grupo: 'Seguimiento', sensible: 'no', crean: ['gestion', 'convivencia', 'jefe', 'pie', 'asignatura', 'paradocente'],
    campos: [{ k: 'detalle', l: 'Observación', t: 'parrafo' }] },
  pie: { nombre: 'Intervención PIE', grupo: 'Seguimiento', sensible: 'si', acuerdos: true, crean: ['gestion', 'pie'],
    campos: [{ k: 'objetivo', l: 'Objetivo', t: 'texto' }, { k: 'desarrollo', l: 'Desarrollo', t: 'parrafo' }] }
};

// =====================================================================
// PERFIL Y CURSOS DE CADA PERSONA
// =====================================================================
function v2Contexto_(u) {
  var perm = leerPermisosMapa_()[u.email] || null;
  var rol = perm ? String(perm.roles.trayectoria || '') : 'docente';
  var cursos = {}; // clave de curso → rol en el curso
  function poner(curso, r) {
    var k = claveCurso_(curso);
    if (!k) return;
    var previo = cursos[k];
    if (!previo || V2_ROLES_CURSO.indexOf(r) < V2_ROLES_CURSO.indexOf(previo)) cursos[k] = r; // jefe > pie > asignatura > paradocente
  }
  leerHojaCache_(maestraSs_(), MAESTRA_HOJAS.cursos).forEach(function (c) {
    if (c._del) return;
    if (String(c.profesor_jefe_id || '').trim() === String(u.id)) poner(c.id, 'jefe');
    var pie = [c.profesor_pie_id].concat(String(c.equipo_pie_ids || '').split(',')).map(function (x) { return String(x || '').trim(); });
    if (pie.indexOf(String(u.id)) >= 0) poner(c.id, 'pie');
  });

  var perfil;
  if (tiene_(u, 'acceso_total') || rol === 'admin' || rol === 'gestion' || rol === 'lector') perfil = 'gestion';
  else if (rol === 'convivencia') perfil = 'convivencia';
  else if (rol === 'editor') perfil = { 'Convivencia': 'convivencia', 'Equipo PIE': 'pie' }[u.role] || 'gestion';
  else if (V2_PERFILES[rol]) perfil = rol;
  else perfil = '';

  var asignados = perm ? perm.assignedCourses : [];
  var rolAsignado = perfil === 'pie' ? 'pie' : perfil === 'paradocente' ? 'paradocente' : perfil === 'profesor_jefe' ? 'jefe' : 'asignatura';
  if (asignados.indexOf('*') < 0) asignados.forEach(function (c) { poner(c, rolAsignado); });

  if (!perfil) { // docente sin perfil explícito: se deduce de sus cursos
    var roles = Object.keys(cursos).map(function (k) { return cursos[k]; });
    perfil = roles.indexOf('jefe') >= 0 ? 'profesor_jefe' : roles.indexOf('pie') >= 0 ? 'pie' : roles.length ? 'asignatura' : 'funcionario';
  }
  return { id: String(u.id), nombre: u.name, email: u.email, perfil: perfil, cursos: cursos, todos: perfil === 'gestion' || perfil === 'convivencia' };
}

function v2RolEnCurso_(cx, curso) { return cx.cursos[claveCurso_(curso)] || ''; }

function v2PuedeCrear_(cx, tipo, curso) {
  var t = V2_TIPOS[tipo];
  if (!t) return false;
  if (cx.perfil === 'gestion') return true;
  if (cx.perfil === 'convivencia' && t.crean.indexOf('convivencia') >= 0) return true;
  var r = v2RolEnCurso_(cx, curso);
  return !!r && t.crean.indexOf(r) >= 0;
}

/** ¿Puede leer el detalle de un registro sensible? Los protocolos son más restringidos que el resto. */
function v2VeDetalle_(cx, reg) {
  if (!reg.sensible) return true;
  if (cx.todos) return true;
  if (reg.autorId === cx.id) return true;
  if ((reg.compartidoCon || []).indexOf(cx.id) >= 0) return true;
  if (reg.tipo === 'protocolo') return false;
  return !!v2RolEnCurso_(cx, reg.curso);
}

/** Ficha sensible (PIE, salud): quien trabaja en el curso del estudiante, Convivencia y Gestión. */
function v2VeFichaSensible_(cx, curso) { return cx.todos || !!v2RolEnCurso_(cx, curso); }

function v2PuedeEditar_(cx, reg) {
  if (reg.estado === 'anulado') return false;
  if (cx.perfil === 'gestion') return true;
  if (cx.perfil === 'convivencia' && (V2_TIPOS[reg.tipo] || { crean: [] }).crean.indexOf('convivencia') >= 0) return true;
  return reg.autorId === cx.id && v2PuedeCrear_(cx, reg.tipo, reg.curso);
}

// =====================================================================
// DATOS
// =====================================================================
function v2Estudiantes_() {
  return leerHojaCache_(maestraSs_(), MAESTRA_HOJAS.estudiantes)
    .filter(function (s) { return !s._del && s.id; })
    .map(function (s) {
      return {
        id: String(s.id), rut: s.rut || '', nombre: [s.nombres, s.apellidos].filter(Boolean).join(' ').trim() || String(s.id),
        curso: nombreCurso_(s.curso || s.curso_id), estado: s.estado || 'active'
      };
    });
}

/** Nómina una sola vez por solicitud (la leen el directorio, los registros y las validaciones). */
var _V2_USUARIOS = null;
function v2Usuarios_() { return _V2_USUARIOS || (_V2_USUARIOS = leerUsuariosMaestra_()); }

/** filtroFila (opcional) descarta filas antes de leer su JSON: abrir una ficha o un curso no procesa todo el año. */
function v2LeerRegistros_(filtro, filtroFila) {
  var nombres = {};
  v2Usuarios_().forEach(function (u) { nombres[u.id] = u.name; });
  var filas = leerHojaCache_(traySs_('TRAY_REGISTROS_SHEET_ID'), V2_REG_HOJA);
  if (filtroFila) filas = filas.filter(filtroFila);
  return filas.map(function (r) {
    var d = unirJson_('datos_json', r) || {};
    return {
      id: r.id, estudianteId: r.estudiante_id, curso: r.curso, tipo: r.tipo, fecha: r.fecha, autorId: r.autor_id,
      autor: nombres[r.autor_id] || d.autorNombre || '', sensible: r.sensible === 'SI', estado: r.estado || 'vigente',
      creado: r.creado, actualizado: r.actualizado, origen: r.origen || '', compartidoCon: d.compartidoCon || [],
      datos: d.campos || {}, acuerdos: d.acuerdos || [], anulacion: d.anulacion || null
    };
  }).filter(function (r) { return !filtro || filtro(r); });
}

/** Lo que la persona puede ver de un registro: sin detalle si es sensible y no le corresponde. */
function v2Visible_(cx, reg) {
  var out = Object.assign({}, reg, { puedeEditar: v2PuedeEditar_(cx, reg) });
  if (v2VeDetalle_(cx, reg)) return out;
  return Object.assign(out, { datos: {}, acuerdos: [], compartidoCon: [], anulacion: null, restringido: true });
}

function v2Directorio_() {
  return v2Usuarios_().filter(function (u) { return u.active && u.id !== 'ADMIN_OWNER'; })
    .map(function (u) { return { id: String(u.id), nombre: u.name }; })
    .sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
}

function v2Pendientes_(cx, registros) {
  var out = [];
  registros.forEach(function (r) {
    if (r.estado === 'anulado') return;
    (r.acuerdos || []).forEach(function (a, i) {
      if (a.hecho || String(a.responsableId || '') !== cx.id) return;
      out.push({ registroId: r.id, indice: i, texto: a.texto, plazo: a.plazo || '', estudianteId: r.estudianteId, curso: r.curso, tipo: r.tipo, fecha: r.fecha });
    });
  });
  return out.sort(function (a, b) { return String(a.plazo || '9999').localeCompare(String(b.plazo || '9999')); });
}

function v2Inicio_(cx) {
  var regs = v2LeerRegistros_();
  var hace30 = Utilities.formatDate(new Date(Date.now() - 30 * 864e5), 'America/Santiago', 'yyyy-MM-dd');
  var mios = regs.filter(function (r) { return r.autorId === cx.id && r.estado !== 'anulado'; })
    .sort(function (a, b) { return String(b.creado).localeCompare(String(a.creado)); }).slice(0, 12);
  var conteo = {};
  regs.forEach(function (r) {
    if (r.estado === 'anulado' || String(r.fecha) < hace30) return;
    if (!cx.todos && !v2RolEnCurso_(cx, r.curso)) return;
    conteo[r.tipo] = (conteo[r.tipo] || 0) + 1;
  });
  var nombreJefe = {};
  v2Directorio_().forEach(function (d) { nombreJefe[d.id] = d.nombre; });
  return {
    yo: {
      id: cx.id, nombre: cx.nombre, perfil: cx.perfil, perfilNombre: V2_PERFILES[cx.perfil], todos: cx.todos,
      cursos: Object.keys(cx.cursos).map(function (k) { return { curso: nombreCurso_(k), rol: cx.cursos[k] }; })
    },
    tipos: V2_TIPOS,
    cursos: leerHojaCache_(maestraSs_(), MAESTRA_HOJAS.cursos).filter(function (c) { return !c._del && c.id; }).map(function (c) {
      return { id: c.id, nombre: nombreCurso_(c.id), orden: Number(c.orden) || 0, jefe: nombreJefe[c.profesor_jefe_id] || '' };
    }).sort(function (a, b) { return a.orden - b.orden; }),
    estudiantes: v2Estudiantes_(),
    directorio: v2Directorio_(),
    recientes: mios.map(function (r) { return v2Visible_(cx, r); }),
    pendientes: v2Pendientes_(cx, regs),
    conteo30: conteo
  };
}

function v2Estudiante_(id) {
  var s = leerHojaCache_(maestraSs_(), MAESTRA_HOJAS.estudiantes).filter(function (x) { return !x._del && String(x.id) === String(id); })[0];
  if (!s) fail_('Estudiante no encontrado.', 'NOT_FOUND');
  return s;
}

function v2Ficha_(cx, req) {
  var s = v2Estudiante_(idValido_(req.id));
  var curso = nombreCurso_(s.curso || s.curso_id);
  var regs = v2LeerRegistros_(null, function (f) { return String(f.estudiante_id) === String(s.id); })
    .sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)) || String(b.creado).localeCompare(String(a.creado)); });
  var filaFicha = leerHojaCache_(shardParaColeccion_('fichas'), 'fichas').filter(function (f) { return String(f.id) === String(s.id); })[0];
  var ficha = (filaFicha && unirJson_('datos_json', filaFicha)) || {};
  var sensible = v2VeFichaSensible_(cx, curso);
  return {
    estudiante: {
      id: String(s.id), rut: s.rut || '', nombre: [s.nombres, s.apellidos].filter(Boolean).join(' ').trim(), curso: curso, estado: s.estado || 'active',
      correoApoderado: s.correo_apoderado || '', telefonoApoderado: s.telefono_apoderado || ''
    },
    registros: regs.map(function (r) { return v2Visible_(cx, r); }),
    apoyos: sensible ? { pie: ficha.pie || null, salud: ficha.salud || null, nee: ficha.nee || ficha.diagnostico || null } : null,
    puedeCrear: Object.keys(V2_TIPOS).filter(function (t) { return v2PuedeCrear_(cx, t, curso); })
  };
}

function v2Curso_(cx, req) {
  var clave = claveCurso_(req.curso);
  if (!clave) fail_('Falta el curso.', 'VALIDATION');
  var est = v2Estudiantes_().filter(function (s) { return claveCurso_(s.curso) === clave; })
    .sort(function (a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
  var ids = {};
  est.forEach(function (s) { ids[s.id] = { anotacion_pos: 0, anotacion_neg: 0, atraso: 0, inasistencia: 0, entrevista: 0, total: 0 }; });
  var regs = v2LeerRegistros_(function (r) { return r.estado !== 'anulado'; }, function (f) { return !!ids[f.estudiante_id]; });
  regs.forEach(function (r) {
    var c = ids[r.estudianteId];
    c.total++;
    if (c[r.tipo] !== undefined) c[r.tipo]++;
  });
  return {
    curso: nombreCurso_(req.curso), rol: v2RolEnCurso_(cx, req.curso) || (cx.todos ? cx.perfil : ''),
    estudiantes: est.map(function (s) { return Object.assign({}, s, { conteo: ids[s.id] }); }),
    recientes: regs.sort(function (a, b) { return String(b.fecha).localeCompare(String(a.fecha)); }).slice(0, 40).map(function (r) { return v2Visible_(cx, r); }),
    puedeCrear: Object.keys(V2_TIPOS).filter(function (t) { return v2PuedeCrear_(cx, t, req.curso); })
  };
}

// =====================================================================
// ESCRITURA
// =====================================================================
function v2Fecha_(f) {
  f = String(f || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) fail_('Fecha inválida.', 'VALIDATION');
  return f;
}

/** Deja solo los campos que define el tipo, como texto acotado. */
function v2Campos_(tipo, datos) {
  var out = {};
  (V2_TIPOS[tipo].campos || []).forEach(function (c) {
    var v = datos && datos[c.k];
    if (v === undefined || v === null || v === '') return;
    v = String(v).slice(0, c.t === 'parrafo' ? 20000 : 500);
    if (c.t === 'opciones' && c.o.indexOf(v) < 0) fail_('Valor no válido en «' + c.l + '».', 'VALIDATION');
    out[c.k] = v;
  });
  return out;
}

function v2Acuerdos_(tipo, lista, directorio) {
  if (!V2_TIPOS[tipo].acuerdos || !lista) return [];
  if (!Array.isArray(lista) || lista.length > 30) fail_('Acuerdos inválidos.', 'VALIDATION');
  return lista.filter(function (a) { return a && String(a.texto || '').trim(); }).map(function (a) {
    var resp = String(a.responsableId || '');
    if (resp && !directorio[resp]) fail_('El responsable de un acuerdo no está en la nómina.', 'VALIDATION');
    return { texto: String(a.texto).trim().slice(0, 1000), responsableId: resp, plazo: a.plazo ? v2Fecha_(a.plazo) : '', hecho: !!a.hecho };
  });
}

function v2Sensible_(tipo, pedido) {
  var s = V2_TIPOS[tipo].sensible;
  if (s === 'siempre') return true;
  if (pedido === undefined || pedido === null) return s === 'si';
  return !!pedido;
}

function v2Ahora_() { return Utilities.formatDate(new Date(), 'America/Santiago', "yyyy-MM-dd'T'HH:mm:ss"); }

function v2FilaRegistro_(t, reg, doc) {
  ponerFila_(t, reg.id, Object.assign({
    estudiante_id: reg.estudianteId, curso: reg.curso, tipo: reg.tipo, fecha: reg.fecha, autor_id: reg.autorId,
    sensible: reg.sensible ? 'SI' : '', estado: reg.estado || 'vigente', creado: reg.creado, actualizado: reg.actualizado, origen: reg.origen || ''
  }, partirJson_('datos_json', doc, t.head)));
}

function v2Registrar_(cx, req) {
  var tipo = String(req.tipo || '');
  if (!V2_TIPOS[tipo]) fail_('Tipo de registro desconocido.', 'VALIDATION');
  var ids = (Array.isArray(req.estudianteIds) ? req.estudianteIds : [req.estudianteId]).map(function (x) { return String(x || ''); }).filter(Boolean);
  if (!ids.length) fail_('Elija al menos un estudiante.', 'VALIDATION');
  if (ids.length > V2_MAX_ESTUDIANTES_POR_REGISTRO) fail_('Demasiados estudiantes en un solo registro.', 'VALIDATION');
  if (ids.length > 1 && !V2_TIPOS[tipo].masivo && ids.length > 8) fail_('Este tipo de registro admite hasta 8 estudiantes a la vez.', 'VALIDATION');
  var fecha = v2Fecha_(req.fecha);
  var porId = {};
  v2Estudiantes_().forEach(function (s) { porId[s.id] = s; });
  var dir = {};
  v2Directorio_().forEach(function (d) { dir[d.id] = true; });
  var campos = v2Campos_(tipo, req.datos || {});
  var acuerdos = v2Acuerdos_(tipo, req.acuerdos, dir);
  var compartido = (Array.isArray(req.compartidoCon) ? req.compartidoCon : []).map(String).filter(function (x) { return dir[x]; }).slice(0, 20);
  var sensible = v2Sensible_(tipo, req.sensible);
  ids.forEach(function (id) {
    var s = porId[id];
    if (!s) fail_('Estudiante no encontrado.', 'NOT_FOUND');
    if (!v2PuedeCrear_(cx, tipo, s.curso)) fail_('Su perfil no puede crear «' + V2_TIPOS[tipo].nombre + '» en ' + s.curso + '.', 'FORBIDDEN');
  });
  var ahora = v2Ahora_(), creados = [];
  conLock_(function () {
    var t = abrirTabla_(traySs_('TRAY_REGISTROS_SHEET_ID'), V2_REG_HOJA, V2_REG_COLS, 'id');
    ids.forEach(function (id) {
      var reg = { id: 'R' + Utilities.getUuid().replace(/-/g, '').slice(0, 14), estudianteId: id, curso: porId[id].curso, tipo: tipo, fecha: fecha, autorId: cx.id, sensible: sensible, estado: 'vigente', creado: ahora, actualizado: ahora };
      v2FilaRegistro_(t, reg, { campos: campos, acuerdos: acuerdos, compartidoCon: compartido });
      creados.push(reg.id);
    });
    guardarTabla_(t);
  });
  auditar_(v2Usuario_(cx), 'Crear', 'registros', creados.join(',').slice(0, 300), V2_TIPOS[tipo].nombre + ' · ' + ids.length + ' estudiante(s)');
  return { ids: creados };
}

function v2Usuario_(cx) { return { id: cx.id, name: cx.nombre, role: V2_PERFILES[cx.perfil] }; }

/** Cambia un registro existente dentro del lock. `fn(reg, doc)` devuelve el texto para la bitácora. */
function v2Modificar_(cx, id, permiso, fn) {
  id = idValido_(id);
  var detalle = '';
  conLock_(function () {
    var t = abrirTabla_(traySs_('TRAY_REGISTROS_SHEET_ID'), V2_REG_HOJA, V2_REG_COLS, 'id');
    var f = filaObjeto_(t, id);
    if (!f) fail_('Registro no encontrado.', 'NOT_FOUND');
    var doc = unirJson_('datos_json', f) || {};
    var reg = { id: id, estudianteId: f.estudiante_id, curso: f.curso, tipo: f.tipo, fecha: f.fecha, autorId: f.autor_id, sensible: f.sensible === 'SI', estado: f.estado || 'vigente', creado: f.creado, actualizado: f.actualizado, origen: f.origen, compartidoCon: doc.compartidoCon || [] };
    permiso(reg, doc);
    detalle = fn(reg, doc);
    reg.actualizado = v2Ahora_();
    v2FilaRegistro_(t, reg, doc);
    guardarTabla_(t);
  });
  return detalle;
}

function v2Editar_(cx, req) {
  var dir = {};
  v2Directorio_().forEach(function (d) { dir[d.id] = true; });
  var detalle = v2Modificar_(cx, req.id, function (reg) {
    if (!v2PuedeEditar_(cx, reg)) fail_('No puede modificar este registro.', 'FORBIDDEN');
  }, function (reg, doc) {
    if (req.fecha) reg.fecha = v2Fecha_(req.fecha);
    if (req.datos) doc.campos = v2Campos_(reg.tipo, req.datos);
    if (req.acuerdos) doc.acuerdos = v2Acuerdos_(reg.tipo, req.acuerdos, dir);
    if (req.sensible !== undefined) reg.sensible = v2Sensible_(reg.tipo, req.sensible);
    if (req.compartidoCon) doc.compartidoCon = req.compartidoCon.map(String).filter(function (x) { return dir[x]; }).slice(0, 20);
    return V2_TIPOS[reg.tipo] ? V2_TIPOS[reg.tipo].nombre : reg.tipo;
  });
  auditar_(v2Usuario_(cx), 'Editar', 'registros', req.id, detalle);
  return { ok: true };
}

function v2Anular_(cx, req) {
  var motivo = String(req.motivo || '').trim();
  if (motivo.length < 5) fail_('Indique el motivo de la anulación.', 'VALIDATION');
  var detalle = v2Modificar_(cx, req.id, function (reg) {
    if (!v2PuedeEditar_(cx, reg)) fail_('No puede anular este registro.', 'FORBIDDEN');
  }, function (reg, doc) {
    reg.estado = 'anulado';
    doc.anulacion = { motivo: motivo.slice(0, 500), porId: cx.id, fecha: v2Ahora_() };
    return (V2_TIPOS[reg.tipo] ? V2_TIPOS[reg.tipo].nombre : reg.tipo) + ' · ' + motivo.slice(0, 200);
  });
  auditar_(v2Usuario_(cx), 'Anular', 'registros', req.id, detalle);
  return { ok: true };
}

/** Marca un acuerdo como cumplido (o lo reabre): su responsable, quien creó el registro o Gestión. */
function v2Acuerdo_(cx, req) {
  var i = Number(req.indice);
  v2Modificar_(cx, req.id, function (reg, doc) {
    var a = (doc.acuerdos || [])[i];
    if (!a) fail_('Acuerdo no encontrado.', 'NOT_FOUND');
    if (reg.estado === 'anulado') fail_('El registro está anulado.', 'VALIDATION');
    if (!(cx.perfil === 'gestion' || reg.autorId === cx.id || String(a.responsableId) === cx.id)) fail_('Solo el responsable puede cerrar este acuerdo.', 'FORBIDDEN');
  }, function (reg, doc) {
    doc.acuerdos[i].hecho = !!req.hecho;
    doc.acuerdos[i].cerrado = req.hecho ? v2Ahora_().slice(0, 10) : '';
    return 'Acuerdo ' + (req.hecho ? 'cumplido' : 'reabierto');
  });
  return { ok: true };
}

// =====================================================================
// ENTRADA (doPost de Code.gs deriva aquí toda acción que empiece con «v2.»)
// =====================================================================
function v2Accion_(req) {
  _V2_USUARIOS = null;
  if (req.action === 'v2.entrar') {
    var s = loginGoogle_(req);
    return { token: s.token, datos: v2Inicio_(v2Contexto_(s.user)) };
  }
  var cx = v2Contexto_(autenticarSesionTray_(req));
  switch (req.action) {
    case 'v2.inicio': return v2Inicio_(cx);
    case 'v2.ficha': return v2Ficha_(cx, req);
    case 'v2.curso': return v2Curso_(cx, req);
    case 'v2.registrar': return v2Registrar_(cx, req);
    case 'v2.editar': return v2Editar_(cx, req);
    case 'v2.anular': return v2Anular_(cx, req);
    case 'v2.acuerdo': return v2Acuerdo_(cx, req);
    case 'v2.salir':
      if (req.token) CacheService.getScriptCache().remove('tray_s2_' + req.token);
      return {};
  }
  fail_('Acción desconocida (' + String(req.action).slice(0, 40) + ').', 'NO_MIGRADA');
}

// =====================================================================
// CONVERSIÓN: registros de la versión anterior → «registros» v2. Ejecutar desde el editor.
// Se puede repetir: cada registro convertido conserva su origen y no se duplica.
// =====================================================================
function v2ConvertirSimular() { Logger.log(v2Convertir_(true)); }
function v2ConvertirEjecutar() { Logger.log(v2Convertir_(false)); }

function v2TipoDesdeV1_(col, d) {
  if (col === 'nursings') return /accidente/i.test(d.reason || '') ? 'accidente' : 'enfermeria';
  if (col === 'observations') return 'observacion';
  var t = String(d.type || '');
  if (t === 'Activación de Protocolo') return 'protocolo';
  if (/carta/i.test(t)) return 'carta';
  if (/anotaci/i.test(t) || d.anotacion) return /posit/i.test((d.anotacion && d.anotacion.tipo) || '') ? 'anotacion_pos' : 'anotacion_neg';
  return 'entrevista';
}

function v2CamposDesdeV1_(tipo, col, d) {
  var txt = function (v) { return v === undefined || v === null ? '' : String(typeof v === 'object' ? JSON.stringify(v) : v); };
  if (col === 'nursings') {
    return tipo === 'accidente'
      ? { descripcion: txt(d.intervention || d.observation), seguro: d.accidente && d.accidente.seguro ? 'Emitida' : '' }
      : { motivo: txt(d.reason), atencion: [txt(d.intervention), txt(d.observation)].filter(Boolean).join('\n\n') };
  }
  if (col === 'observations') return { detalle: txt(d.content || d.observation || d.text) };
  if (tipo === 'protocolo') return { protocolo: txt(d.protocolo || d.reason || d.motivo), desarrollo: txt(d.background) };
  if (tipo === 'carta') return { motivo: txt(d.reason || d.motivo), compromisos: txt(d.background) };
  if (tipo === 'anotacion_pos' || tipo === 'anotacion_neg') return { detalle: txt(d.background || d.detail || d.reason) };
  var con = /apoderado/i.test(d.type || '') ? 'Apoderado' : /estudiante/i.test(d.type || '') ? 'Estudiante' : '';
  return { con: con, motivo: [d.type && !con ? d.type : '', txt(d.reason || d.motivo)].filter(Boolean).join(': '), desarrollo: txt(d.background) };
}

function v2Convertir_(simular) {
  var inicio = Date.now();
  var porId = {}, porRut = {};
  v2Estudiantes_().forEach(function (s) { porId[s.id] = s; if (s.rut) porRut[v2Rut_(s.rut)] = s; });
  var usuarios = {};
  leerUsuariosMaestra_().forEach(function (u) { usuarios[String(u.id)] = true; });
  var ss = traySs_('TRAY_REGISTROS_SHEET_ID');
  var existentes = {};
  leerTablaObjetos_(ss, V2_REG_HOJA).forEach(function (r) { if (r.origen) existentes[r.origen] = true; });
  var nuevos = [], cuenta = {}, sinEstudiante = 0, yaEstaban = 0;
  function agregar(origen, sid, tipo, fecha, autorId, sensible, campos, acuerdos, autorNombre) {
    if (existentes[origen]) { yaEstaban++; return; }
    var s = porId[String(sid)] || porRut[v2Rut_(sid)];
    if (!s) { sinEstudiante++; return; }
    var f = String(fecha || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) f = '2026-01-01';
    var limpio = {};
    Object.keys(campos).forEach(function (k) { if (campos[k]) limpio[k] = String(campos[k]).slice(0, 20000); });
    nuevos.push({
      reg: { id: 'R' + Utilities.getUuid().replace(/-/g, '').slice(0, 14), estudianteId: s.id, curso: s.curso, tipo: tipo, fecha: f, autorId: usuarios[String(autorId)] ? String(autorId) : '', sensible: sensible, estado: 'vigente', creado: v2Ahora_(), actualizado: v2Ahora_(), origen: origen },
      doc: { campos: limpio, acuerdos: acuerdos || [], compartidoCon: [], autorNombre: autorNombre || '' }
    });
    existentes[origen] = true;
    cuenta[tipo] = (cuenta[tipo] || 0) + 1;
  }
  ['interventions', 'nursings', 'observations'].forEach(function (col) {
    leerJsonShard_(col).forEach(function (d) {
      var tipo = v2TipoDesdeV1_(col, d);
      var acuerdos = (d.agreements || []).filter(function (a) { return a && a.text; }).map(function (a) {
        return { texto: String(a.text).slice(0, 1000), responsableId: '', responsable: String(a.responsable || ''), plazo: '', hecho: a.progress === 'Logrado' };
      });
      var sensible = tipo === 'protocolo' || tipo === 'enfermeria' || tipo === 'accidente' || !!d.isPrivate;
      agregar('v1:' + col + ':' + d.id, d.studentId, tipo, d.date, d.professionalId, sensible, v2CamposDesdeV1_(tipo, col, d), V2_TIPOS[tipo].acuerdos ? acuerdos : [], d.professional);
    });
  });
  leerJsonShard_('fichas').forEach(function (f) {
    (f.registroAsistencia || []).forEach(function (a, i) {
      var tipo = a.tipo === 'atraso' ? 'atraso' : a.tipo === 'inasistencia' ? 'inasistencia' : '';
      if (!tipo) return;
      agregar('v1:asistencia:' + f.id + ':' + i + ':' + a.fecha, f.id, tipo, a.fecha, '', false, { detalle: a.detalle || '' }, [], a.por);
    });
  });
  if (!simular && nuevos.length) {
    conLock_(function () {
      var t = abrirTabla_(ss, V2_REG_HOJA, V2_REG_COLS, 'id');
      nuevos.forEach(function (n) { v2FilaRegistro_(t, n.reg, n.doc); });
      guardarTabla_(t);
    });
  }
  var lineas = [(simular ? 'SIMULACIÓN (no se escribió nada)' : 'Conversión a registros v2 terminada') + ' en ' + Math.round((Date.now() - inicio) / 1000) + ' s.'];
  Object.keys(cuenta).sort().forEach(function (k) { lineas.push('  ' + (V2_TIPOS[k] ? V2_TIPOS[k].nombre : k) + ': ' + cuenta[k]); });
  lineas.push('Nuevos: ' + nuevos.length + ' · ya convertidos antes: ' + yaEstaban + ' · sin estudiante en Base_Maestra: ' + sinEstudiante);
  return lineas.join('\n');
}

function v2Rut_(v) { return String(v == null ? '' : v).replace(/[^0-9kK]/g, '').toUpperCase(); }
