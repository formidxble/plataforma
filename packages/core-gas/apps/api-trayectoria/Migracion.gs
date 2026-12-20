/**
 * api-trayectoria/Migracion.gs — Traspaso de la base antigua de Trayectoria («Base Trayectoria Escolar»,
 * una pestaña por colección con columnas id | actualizado | datos JSON) a Base_Maestra y a las planillas del año.
 *
 * Cómo usarla (desde el editor de Apps Script, con la cuenta que publica este proyecto):
 *   1. Compartir la planilla antigua con esa cuenta (basta «Lector») y crear la Propiedad del Script
 *      TRAY_BASE_ANTIGUA_ID con su ID.
 *   2. Ejecutar migracionSimular(). No escribe nada: el registro de ejecución muestra qué haría
 *      (solo cantidades y nombres de funcionarios; nunca datos de estudiantes).
 *   3. Ejecutar migracionEjecutar(). Si se acerca al límite de 6 minutos de Apps Script se detiene y lo avisa:
 *      se vuelve a ejecutar hasta que diga «Migración terminada».
 *
 * Repetirla es seguro: solo agrega lo que falta. Nunca reemplaza ni borra datos que ya estén en la base nueva
 * (los nombres de la nómina de Gestión, por ejemplo, mandan sobre los de la base antigua).
 *
 * Qué hace con cada cosa:
 *   - Funcionarios: se vinculan con la nómina (04_Funcionarios) por correo y, si no, por nombre exacto. Quien no
 *     está se agrega a la nómina con un código nuevo (F + número, como en Gestión) para completarlo allá.
 *     Su perfil de Trayectoria (rol, funciones, cursos) pasa a 00_Permisos solo si aún no tiene uno.
 *     Todas las referencias a funcionarios en los registros se cambian al código de la nómina.
 *   - Estudiantes: se vinculan por ID y, si no, por RUN. Los que no están se crean; los que están solo se completan.
 *   - Cursos: solo se completa el profesor jefe si falta (los cursos se crean en Gestión).
 *   - Configuración (variables): se completa sin reemplazar; no se copian claves ni URL privadas.
 *   - Intervenciones, enfermería, observaciones, reportes, respaldos, planes, traspasos, riesgos, día y reuniones:
 *     se agregan los que no están y se completan los que sí.
 *   - La bitácora antigua no se copia (queda en la planilla antigua como archivo).
 */

var MIG_COLS_JSON = ['interventions', 'nursings', 'observations', 'reports', 'evidences', 'knowledgeDocs', 'coursePlans', 'studentPlans', 'traspasos', 'riesgos', 'dia', 'reuniones'];
var MIG_MAX_MS = 270000; // 4,5 minutos: deja margen para guardar antes del límite de 6
var MIG_CLAVES_USUARIO = ['userId', 'professionalId', 'profesionalId', 'uploaderId', 'responsableId', 'creatorId', 'creadoPorId', 'registradoPorId', 'porId', 'editingUserId', 'profesorJefeId', 'sharedWith'];
var MIG_CLAVES_ESTUDIANTE = ['studentId', 'estudianteId', 'studentIds'];
var MIG_OMITIR = ['eliminado', 'passwordHash', 'salt', 'password', 'sesionVer'];
var MIG_SECRETOS_VARIABLES = ['aiApiKey', 'driveApiUrl', 'claveMaestra', 'masterKey'];

/** Muestra lo que haría la migración sin escribir nada. */
function migracionSimular() {
  var r = migrar_({ simular: true });
  Logger.log(r.texto);
  return r;
}

/** Ejecuta (o continúa) la migración. */
function migracionEjecutar() {
  var r = migrar_({ simular: false });
  Logger.log(r.texto);
  return r;
}

/** Olvida el avance guardado para volver a recorrer todo desde el principio (no borra nada de las planillas). */
function migracionReiniciar() {
  var p = PropertiesService.getScriptProperties();
  p.deleteProperty('MIG_ESTADO');
  p.deleteProperty('MIG_MAPA_U');
  Logger.log('Avance de la migración reiniciado. La próxima ejecución recorre todo de nuevo (sin duplicar nada).');
}

function migrar_(opt) {
  var t0 = Date.now(), simular = !!opt.simular;
  var props = PropertiesService.getScriptProperties();
  var idAnt = props.getProperty('TRAY_BASE_ANTIGUA_ID');
  if (!idAnt) fail_('Falta la Propiedad del Script TRAY_BASE_ANTIGUA_ID con el ID de la planilla antigua.', 'CONFIG');
  var ant;
  try { ant = SpreadsheetApp.openById(idAnt); } catch (e) { fail_('No se pudo abrir la planilla antigua. Compártala (como lector) con la cuenta que ejecuta este script.', 'CONFIG'); }

  var estado = simular ? { offsets: {}, hechas: {} } : migLeerJson_(props, 'MIG_ESTADO', { offsets: {}, hechas: {} });
  var admin = { id: 'MIGRACION', name: 'Migración desde la base antigua', email: duenio_(), role: 'Administrador', customRole: 'Migración', functions: ['acceso_total'], assignedCourses: [] };
  var inf = { simular: simular, funcionarios: { antiguos: 0, vinculados: [], nuevos: [], sinDatos: 0, permisos: 0, correosCompletados: 0 }, colecciones: {}, avisos: [] };

  var mu = migUsuarios_(ant, admin, simular, inf, props);
  migCursos_(ant, admin, simular, mu, inf);
  migVariables_(ant, simular, inf);
  var me = migEstudiantes_(ant, admin, simular, mu, inf);

  var completa = true;
  for (var i = 0; i < MIG_COLS_JSON.length; i++) {
    var col = MIG_COLS_JSON[i];
    if (estado.hechas[col]) { inf.colecciones[col] = { yaMigrada: true }; continue; }
    var listo = migColeccion_(ant, col, simular, mu, me, estado, t0, inf);
    if (!listo) { completa = false; break; }
    estado.hechas[col] = true;
    delete estado.offsets[col];
    if (!simular) props.setProperty('MIG_ESTADO', JSON.stringify(estado));
  }
  if (!simular) {
    props.setProperty('MIG_ESTADO', JSON.stringify(estado));
    olvidarUsuarios_(leerUsuariosMaestra_());
    auditar_(admin, 'Migración desde la base antigua', 'variables', '', migResumenCorto_(inf, completa));
  }
  inf.terminada = completa;
  inf.texto = migTexto_(inf, completa, Date.now() - t0);
  return inf;
}

function migLeerJson_(props, clave, porDefecto) {
  try { return JSON.parse(props.getProperty(clave) || '') || porDefecto; } catch (e) { return porDefecto; }
}

/** Lee una colección de la planilla antigua: cada fila es id | actualizado | JSON repartido en las columnas siguientes. */
function migLeer_(ant, col, inf) {
  var sh = ant.getSheetByName(col);
  if (!sh || sh.getLastRow() < 2) return [];
  var filas = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(3, sh.getLastColumn())).getValues();
  var out = [], malas = 0;
  filas.forEach(function (r) {
    var txt = r.slice(2).map(function (x) { return x === null || x === undefined ? '' : String(x); }).join('');
    if (!txt) return;
    try { out.push(JSON.parse(txt)); } catch (e) { malas++; }
  });
  if (malas && inf) inf.avisos.push(col + ': ' + malas + ' fila(s) ilegibles en la planilla antigua (se omiten).');
  return out;
}

/** Abre una pestaña nueva. Al simular no la crea ni le agrega columnas: todo queda en memoria. */
function migAbrir_(ss, hoja, cols, clave, simular) {
  if (!simular) return abrirTabla_(ss, hoja, cols, clave);
  var sh = ss.getSheetByName(hoja);
  var vals = sh && sh.getLastRow() ? sh.getDataRange().getDisplayValues() : [cols.slice()];
  var t = { sh: null, nombre: hoja, head: vals[0].slice(), filas: vals.slice(1), idx: {}, clave: clave, cambiadas: {}, base: vals.length - 1 };
  var ic = t.head.indexOf(clave);
  t.filas.forEach(function (f, i) { if (f[ic]) t.idx[normClave_(f[ic], clave)] = i; });
  return t;
}

function migGuardar_(t, simular) { if (!simular) guardarTabla_(t); }

/** Cambia las referencias a funcionarios y estudiantes de la base antigua por las de la base nueva. */
function migRemap_(x, mu, me, clave) {
  if (Array.isArray(x)) return x.map(function (y) { return migRemap_(y, mu, me, clave); });
  if (x && typeof x === 'object') {
    var o = {};
    Object.keys(x).forEach(function (k) { o[k] = migRemap_(x[k], mu, me, k); });
    return o;
  }
  if (typeof x !== 'string' && typeof x !== 'number') return x;
  var s = String(x);
  if (MIG_CLAVES_USUARIO.indexOf(clave) >= 0 && mu[s]) return mu[s];
  if (MIG_CLAVES_ESTUDIANTE.indexOf(clave) >= 0 && me[s]) return me[s];
  // Los ID antiguos de funcionarios (fecha en milisegundos + azar) son únicos: se reemplazan donde aparezcan
  if (s.length >= 14 && mu[s]) return mu[s];
  if (clave === 'id' && s.length >= 15 && s.charAt(0) === 'u' && mu[s.slice(1)]) return 'u' + mu[s.slice(1)]; // participantes de reuniones
  return x;
}

// ---------------------------------------------------------------------
// Funcionarios
// ---------------------------------------------------------------------
function migUsuarios_(ant, admin, simular, inf, props) {
  var viejos = migLeer_(ant, 'users', inf);
  inf.funcionarios.antiguos = viejos.length;
  var guardado = migLeerJson_(props, 'MIG_MAPA_U', {});
  var mapa = {};
  return conLock_(function () {
    var ssM = maestraSs_();
    var tF = migAbrir_(ssM, MAESTRA_HOJAS.funcionarios, MAESTRA_TABLAS.funcionarios, 'id', simular);
    var tP = migAbrir_(ssM, MAESTRA_HOJAS.permisos, MAESTRA_TABLAS.permisos, 'email', simular);
    var nomina = Object.keys(tF.idx).map(function (id) { return filaObjeto_(tF, id); }).filter(function (f) { return !f._del; });
    var porEmail = {}, porNombre = {}, porId = {}, maxF = 0, digitos = 2;
    function indexar(f) {
      var email = String(f.email || '').trim().toLowerCase(), k = claveCurso_([f.nombres, f.apellidos].filter(Boolean).join(' '));
      porId[f.id] = f;
      if (email) porEmail[email] = f;
      if (k) porNombre[k] = porNombre[k] && porNombre[k] !== f ? 'VARIOS' : f;
      var m = /^F(\d+)$/.exec(f.id);
      if (m) maxF = Math.max(maxF, Number(m[1]));
    }
    nomina.forEach(indexar);
    if (nomina.length < 20 && viejos.length > nomina.length) {
      inf.avisos.push('La nómina (04_Funcionarios) tiene solo ' + nomina.length + ' persona(s). Si Gestión aún no carga la nómina completa, hágalo antes de ejecutar: así los funcionarios se vinculan en vez de agregarse como nuevos.');
    }
    Object.keys(tF.idx).forEach(function (id) { var m = /^F(\d+)$/.exec(id); if (m) { maxF = Math.max(maxF, Number(m[1])); digitos = Math.max(digitos, m[1].length); } });
    var dueno = duenio_(), ahora = Date.now();

    viejos.forEach(function (v) {
      var oldId = String(v.id === undefined ? '' : v.id), nombre = String(v.name || '').trim(), email = String(v.email || '').trim().toLowerCase();
      if (!oldId || (!nombre && !email)) { inf.funcionarios.sinDatos++; return; }
      var f = (guardado[oldId] && porId[guardado[oldId]]) || (email && porEmail[email]) || null;
      if (!f && nombre) { var porN = porNombre[claveCurso_(nombre)]; if (porN && porN !== 'VARIOS') f = porN; }
      if (f) {
        mapa[oldId] = String(f.id);
        inf.funcionarios.vinculados.push(nombre + ' → ' + f.id);
        // Completar la nómina sin reemplazar: correo y cargo si faltan
        var cambios = {};
        if (email && !String(f.email || '').trim() && !porEmail[email]) { cambios.email = email; f.email = email; porEmail[email] = f; inf.funcionarios.correosCompletados++; }
        if (!String(f.cargo || '').trim() && (v.customRole || v.role)) { cambios.cargo = v.customRole || v.role; f.cargo = cambios.cargo; }
        if (Object.keys(cambios).length) { cambios._rev = ahora; cambios._por = admin.email; ponerFila_(tF, f.id, cambios); }
      } else {
        var nuevoId = 'F' + String(++maxF).padStart(digitos, '0'); // mismo formato que la nómina (F01, F02…)
        var fila = { id: nuevoId, nombres: nombre || email.split('@')[0], apellidos: '', email: email && !porEmail[email] ? email : '', cargo: v.customRole || v.role || '', _rev: ahora, _del: '', _por: admin.email };
        ponerFila_(tF, nuevoId, fila);
        indexar(fila);
        mapa[oldId] = nuevoId;
        inf.funcionarios.nuevos.push((nombre || email) + ' → ' + nuevoId + ' (nuevo en la nómina)');
      }
      // Perfil de Trayectoria en la cuenta de la nómina, solo si la persona aún no tiene uno en 00_Permisos
      var cuenta = String(porId[mapa[oldId]].email || '').trim().toLowerCase();
      if (!cuenta || cuenta === dueno) return;
      var p = filaObjeto_(tP, cuenta);
      if (p && String(p.rol_trayectoria || '').trim()) return;
      var inactivo = v.active === false || v.eliminado === true;
      var rol = inactivo ? 'sin_acceso' : rolDesdePerfil_(v);
      var cursos = (v.assignedCourses || []).map(nombreCurso_).filter(function (c) { return c && c !== SIN_CURSOS; });
      var datos = {};
      Object.keys(v).forEach(function (k) {
        if (['id', 'name', 'email', 'role', 'customRole', 'active', 'functions', 'assignedCourses'].concat(MIG_OMITIR).indexOf(k) < 0) datos[k] = migRemap_(v[k], mapa, {}, k);
      });
      var cambiosP = {
        func_id: mapa[oldId], rol_trayectoria: rol, _por: admin.email, _del: '',
        cursos_asignados: cursos.length ? cursos.join(',') : rol === 'docente' ? '' : '*',
        perfil_trayectoria_json: JSON.stringify({ rol: rol, role: v.role || etiquetaRolTray_(rol), customRole: v.customRole || '', functions: (v.functions && v.functions.length) ? v.functions : funcionesPorRolTray_(rol), datos: datos })
      };
      if (!p) cambiosP.activo = 'SI';
      ponerFila_(tP, cuenta, cambiosP);
      inf.funcionarios.permisos++;
    });

    migGuardar_(tF, simular);
    migGuardar_(tP, simular);
    if (!simular) {
      var txt = JSON.stringify(mapa);
      if (txt.length < 9000) props.setProperty('MIG_MAPA_U', txt);
      invalidarCacheMaestra_();
    }
    return mapa;
  });
}

// ---------------------------------------------------------------------
// Cursos: solo se completa el profesor jefe si falta
// ---------------------------------------------------------------------
function migCursos_(ant, admin, simular, mu, inf) {
  var viejos = migLeer_(ant, 'courses', inf);
  var r = inf.colecciones.courses = { antiguos: viejos.length, completados: 0, iguales: 0, noExisten: [] };
  if (!viejos.length) return;
  conLock_(function () {
    var t = migAbrir_(maestraSs_(), MAESTRA_HOJAS.cursos, MAESTRA_TABLAS.cursos, 'id', simular);
    var porClave = {};
    Object.keys(t.idx).forEach(function (id) { porClave[claveCurso_(id)] = id; });
    var tF = migAbrir_(maestraSs_(), MAESTRA_HOJAS.funcionarios, MAESTRA_TABLAS.funcionarios, 'id', simular);
    var porNombre = {};
    Object.keys(tF.idx).forEach(function (id) {
      var f = filaObjeto_(tF, id), k = claveCurso_([f.nombres, f.apellidos].filter(Boolean).join(' '));
      if (k && !f._del) porNombre[k] = porNombre[k] ? 'VARIOS' : id;
    });
    viejos.forEach(function (c) {
      var real = porClave[claveCurso_(c.name || c.id)];
      if (!real) { r.noExisten.push(String(c.name || c.id)); return; }
      var fila = filaObjeto_(t, real);
      var jefe = c.profesorJefeId && mu[String(c.profesorJefeId)];
      if (!jefe && c.profesorJefe) { var k = porNombre[claveCurso_(c.profesorJefe)]; if (k && k !== 'VARIOS') jefe = k; }
      if (jefe && !String(fila.profesor_jefe_id || '').trim()) { ponerFila_(t, real, { profesor_jefe_id: jefe, _rev: Date.now(), _por: admin.email }); r.completados++; }
      else r.iguales++;
    });
    migGuardar_(t, simular);
  });
  if (r.noExisten.length) inf.avisos.push('Cursos de la base antigua que no están en 06_Cursos (créelos en Gestión y vuelva a ejecutar): ' + r.noExisten.join(', '));
}

// ---------------------------------------------------------------------
// Configuración
// ---------------------------------------------------------------------
function migVariables_(ant, simular, inf) {
  var vieja = migLeer_(ant, 'variables', inf).filter(function (d) { return String(d.id) === 'main'; })[0];
  var r = inf.colecciones.variables = { antiguos: vieja ? 1 : 0, completados: 0 };
  if (!vieja) return;
  vieja = Object.assign({}, vieja, { id: 'main' });
  MIG_SECRETOS_VARIABLES.forEach(function (k) { delete vieja[k]; });
  var actual = Object.assign({ id: 'main' }, leerVariables_());
  var ctr = { n: 0 }, mezcla = completar_(actual, vieja, ctr, MIG_OMITIR);
  r.completados = ctr.n;
  if (ctr.n && !simular) putDoc_('variables', 'main', mezcla);
}

// ---------------------------------------------------------------------
// Estudiantes: identificación en Base_Maestra, ficha completa en Registros/fichas
// ---------------------------------------------------------------------
function migEstudiantes_(ant, admin, simular, mu, inf) {
  var viejos = migLeer_(ant, 'students', inf);
  var r = inf.colecciones.students = { antiguos: viejos.length, nuevos: 0, completados: 0, iguales: 0, omitidos: 0 };
  var me = {};
  if (!viejos.length) return me;
  conLock_(function () {
    var tM = migAbrir_(maestraSs_(), MAESTRA_HOJAS.estudiantes, MAESTRA_TABLAS.estudiantes, 'id', simular);
    var tF = migAbrir_(shardParaColeccion_('fichas'), 'fichas', JSON_COLS_BASE, 'id', simular);
    var porRun = {};
    Object.keys(tM.idx).forEach(function (id) { var b = filaObjeto_(tM, id), k = runKey_(b.rut); if (k) porRun[k] = id; });
    viejos.forEach(function (v) {
      var oldId = String(v.id === undefined ? '' : v.id);
      if (!oldId) { r.omitidos++; return; }
      var nid = tM.idx[oldId] !== undefined ? oldId : (runKey_(v.rut) && porRun[runKey_(v.rut)]) || '';
      var doc = migRemap_(v, mu, {}, '');
      MIG_OMITIR.forEach(function (k) { delete doc[k]; });
      try {
        if (nid) {
          me[oldId] = nid;
          var f = filaObjeto_(tF, nid), prev = f ? unirJson_('datos_json', f) : null;
          if (f && f.datos_json && !prev) { r.omitidos++; inf.avisos.push('La ficha ' + nid + ' está dañada en la base nueva: no se tocó.'); return; }
          doc.id = nid;
          var ctr = { n: 0 }, mezcla = completar_(prev || { id: nid }, doc, ctr, MIG_OMITIR);
          if (ctr.n) { migPonerJson_(tF, nid, mezcla); r.completados++; } else r.iguales++;
        } else {
          idValido_(oldId);
          prepararEstudiante_(admin, oldId, doc, false, null, tM, tF);
          porRun[runKey_(v.rut)] = oldId;
          me[oldId] = oldId;
          r.nuevos++;
        }
      } catch (e) { r.omitidos++; }
    });
    migGuardar_(tM, simular);
    migGuardar_(tF, simular);
  });
  Object.keys(me).forEach(function (k) { if (me[k] === k) delete me[k]; }); // solo interesan los que cambian de ID
  return me;
}

/** Como prepararJson_, pero conserva la fecha de modificación original del registro. */
function migPonerJson_(t, id, doc) {
  if (doc.id === undefined) doc.id = id;
  if (!doc.updatedAt) doc.updatedAt = Date.now();
  var cambios = partirJson_('datos_json', doc, t.head);
  t.head.forEach(function (c) {
    if (c === 'id' || c.indexOf('datos_json') === 0) return;
    cambios[c] = doc[c] === undefined || doc[c] === null || typeof doc[c] === 'object' ? '' : doc[c];
  });
  ponerFila_(t, id, cambios);
}

// ---------------------------------------------------------------------
// Registros (JSON por fila). Reanudable: guarda en qué registro quedó.
// ---------------------------------------------------------------------
function migColeccion_(ant, col, simular, mu, me, estado, t0, inf) {
  var viejos = migLeer_(ant, col, inf);
  var r = inf.colecciones[col] = inf.colecciones[col] || { antiguos: viejos.length, nuevos: 0, completados: 0, iguales: 0, omitidos: 0 };
  if (col === 'evidences') r.archivosEnDrive = viejos.filter(function (d) { return d.driveId; }).length;
  if (!viejos.length) return true;
  return conLock_(function () {
    var t = migAbrir_(shardParaColeccion_(col), col, JSON_COLS_BASE, 'id', simular);
    var desde = estado.offsets[col] || 0;
    for (var i = desde; i < viejos.length; i++) {
      var d = migRemap_(viejos[i], mu, me, '');
      var id = String(d.id === undefined || d.id === null ? '' : d.id);
      try { idValido_(id); } catch (e) { r.omitidos++; continue; }
      var fila = filaObjeto_(t, id), prev = fila ? unirJson_('datos_json', fila) : null;
      if (fila && fila.datos_json && !prev) { r.omitidos++; continue; } // dañado en la base nueva: no se toca
      if (!prev) { MIG_OMITIR.forEach(function (k) { if (k !== 'eliminado') delete d[k]; }); migPonerJson_(t, id, d); r.nuevos++; }
      else {
        var ctr = { n: 0 }, mezcla = completar_(prev, d, ctr, MIG_OMITIR);
        if (ctr.n) { migPonerJson_(t, id, mezcla); r.completados++; } else r.iguales++;
      }
      if (!simular && (i - desde) % 100 === 99 && Date.now() - t0 > MIG_MAX_MS) {
        guardarTabla_(t);
        estado.offsets[col] = i + 1;
        r.pendientes = viejos.length - i - 1;
        return false;
      }
    }
    migGuardar_(t, simular);
    return true;
  });
}

// ---------------------------------------------------------------------
// Informe (solo cantidades y nombres de funcionarios; nunca datos de estudiantes)
// ---------------------------------------------------------------------
var MIG_NOMBRES = {
  courses: 'Cursos', variables: 'Configuración', students: 'Estudiantes', interventions: 'Intervenciones y protocolos', nursings: 'Enfermería',
  observations: 'Observaciones docentes', reports: 'Reportes PIE', evidences: 'Respaldos y archivos', knowledgeDocs: 'Normativas IA',
  coursePlans: 'Planes de curso', studentPlans: 'Planes individuales', traspasos: 'Fichas de traspaso', riesgos: 'Riesgo de repitencia', dia: 'Registro del día', reuniones: 'Reuniones'
};

function migResumenCorto_(inf, completa) {
  var n = 0;
  Object.keys(inf.colecciones).forEach(function (c) { n += (inf.colecciones[c].nuevos || 0) + (inf.colecciones[c].completados || 0); });
  return (completa ? 'Terminada. ' : 'Parcial (continúa en la próxima ejecución). ') + n + ' registros agregados o completados; ' +
    inf.funcionarios.vinculados.length + ' funcionarios vinculados y ' + inf.funcionarios.nuevos.length + ' agregados a la nómina.';
}

function migTexto_(inf, completa, ms) {
  var L = [];
  L.push(inf.simular ? '=== SIMULACIÓN: no se escribió nada ===' : completa ? '=== Migración terminada ===' : '=== Migración parcial: vuelva a ejecutar migracionEjecutar() para continuar ===');
  var fu = inf.funcionarios;
  L.push('');
  L.push('FUNCIONARIOS (' + fu.antiguos + ' en la base antigua)');
  L.push('  Vinculados con la nómina: ' + fu.vinculados.length);
  L.push('  ' + (inf.simular ? 'Se agregarían' : 'Agregados') + ' a la nómina (04_Funcionarios): ' + fu.nuevos.length);
  fu.nuevos.forEach(function (x) { L.push('    · ' + x); });
  L.push('  Perfiles de Trayectoria ' + (inf.simular ? 'que se copiarían' : 'copiados') + ' a 00_Permisos: ' + fu.permisos);
  if (fu.correosCompletados) L.push('  Correos completados en la nómina: ' + fu.correosCompletados);
  if (fu.sinDatos) L.push('  Omitidos sin nombre ni correo: ' + fu.sinDatos);
  L.push('');
  L.push('REGISTROS');
  Object.keys(inf.colecciones).forEach(function (c) {
    var r = inf.colecciones[c], nom = MIG_NOMBRES[c] || c;
    if (r.yaMigrada) { L.push('  ' + nom + ': ya migrada en una ejecución anterior'); return; }
    var partes = ['antiguos ' + (r.antiguos || 0)];
    ['nuevos', 'completados', 'iguales', 'omitidos', 'pendientes'].forEach(function (k) { if (r[k]) partes.push(k + ' ' + r[k]); });
    if (r.archivosEnDrive) partes.push('con archivo en Drive ' + r.archivosEnDrive);
    L.push('  ' + nom + ': ' + partes.join(', '));
  });
  if (inf.colecciones.evidences && inf.colecciones.evidences.archivosEnDrive) {
    inf.avisos.push('Los archivos de los respaldos siguen en la carpeta de Drive de la plataforma antigua. Compártala (como lector) con la cuenta que publica este script para que se puedan abrir desde la plataforma nueva.');
  }
  if (inf.avisos.length) { L.push(''); L.push('AVISOS'); inf.avisos.forEach(function (a) { L.push('  · ' + a); }); }
  L.push('');
  L.push('Tiempo: ' + Math.round(ms / 1000) + ' s');
  return L.join('\n');
}
