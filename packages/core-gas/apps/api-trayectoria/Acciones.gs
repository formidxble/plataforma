/**
 * api-trayectoria/Acciones.gs — Funciones de Trayectoria Escolar traídas del backend anterior:
 * registro rápido, fotos, reuniones con PIN, certificados, suspensiones, documentos Word, IA, correos,
 * fichas de matrícula, respaldo, cierre de año y espacio de Drive.
 *
 * Se adaptaron al modelo nuevo: permisos de Base_Maestra, alcance por curso (alcance_), datos sensibles del
 * estudiante en Registros/fichas y archivos en la carpeta TRAY_EVIDENCIAS_FOLDER_ID.
 *
 * Propiedades del Script que usan estas funciones (todas opcionales salvo la carpeta):
 *   TRAY_EVIDENCIAS_FOLDER_ID  carpeta de Drive para fotos, documentos y certificados
 *   FICHAS_SHEET_ID            planilla «Fichas de Matrícula» (hoja «Fichas»)
 *   GROQ_API_KEYS              se administra desde Administración > IA, nunca a mano
 *   CORREO_CONTACTO, NOMBRE_REMITENTE, LOGO_CORREO_URL, CLAVE_PLANIFICACION
 */

// =====================================================================
// PUENTE CON LAS PLANILLAS NUEVAS (mismos nombres que el backend anterior)
// =====================================================================
function esAdminT_(u) { return tiene_(u, 'gestionar_usuarios') || tiene_(u, 'configurar_sistema'); }
/** Reemplaza la antigua regla «autor de la plataforma»: ahora la tiene quien posee acceso total. */
function esAdminTotal_(u) { return ((u && u.functions) || []).indexOf('acceso_total') >= 0; }
function cursoPermitido_(u, curso) { var a = alcance_(u); return !a || !!a[claveCurso_(curso)]; }

function estudiantePorId_(id) {
  id = String(id || '');
  if (!id) return null;
  var b = filaObjeto_(abrirTabla_(maestraSs_(), MAESTRA_HOJAS.estudiantes, MAESTRA_TABLAS.estudiantes, 'id'), id);
  if (!b || b._del) return null;
  var f = filaObjeto_(abrirTabla_(shardParaColeccion_('fichas'), 'fichas', JSON_COLS_BASE, 'id'), id);
  return armarEstudiante_(b, f ? unirJson_('datos_json', f) : null);
}

/** El estudiante (o null si no existe). Falla si no pertenece a los cursos de la persona. */
function estudianteEnAlcance_(u, id) {
  var s = estudiantePorId_(id);
  if (s && !cursoPermitido_(u, s.curso)) fail_('El estudiante no pertenece a sus cursos asignados', 'FORBIDDEN');
  return s;
}

/** Respaldo o documento que la persona puede ver. Con `suave` devuelve null en vez de fallar. */
function evidenciaVisible_(u, id, suave) {
  var ev = getDoc_('evidences', id);
  if (!ev) return null;
  var propio = String(ev.uploaderId) === String(u.id);
  var ok;
  if (ev.studentId) { var s = estudiantePorId_(ev.studentId); ok = !soloRapido_(u) && (!s || cursoPermitido_(u, s.curso)); }
  else ok = propio || !soloRapido_(u);
  if (ok) return ev;
  if (suave) return null;
  fail_('El documento no pertenece a sus cursos asignados', 'FORBIDDEN');
}

function readAll_(col) {
  if (col === 'students') return leerEstudiantesMaestra_();
  if (col === 'users') return leerUsuariosMaestra_();
  return leerJsonShard_(col);
}

function getDoc_(col, id) {
  id = String(id === undefined || id === null ? '' : id);
  if (!id) return null;
  if (col === 'students') return estudiantePorId_(id);
  if (col === 'users') return leerUsuariosMaestra_().filter(function (x) { return String(x.id) === id; })[0] || null;
  var f = filaObjeto_(abrirTabla_(shardParaColeccion_(col), col, JSON_COLS_BASE, 'id'), id);
  return f ? unirJson_('datos_json', f) : null;
}

function writeMany_(col, docs) {
  if (!docs.length) return;
  if (col === 'users' || col === 'courses') fail_('Los funcionarios y los cursos se modifican en Base_Maestra.', 'FORBIDDEN');
  if (col === 'students') return escribirEstudiantes_(docs);
  conLock_(function () {
    var t = abrirTabla_(shardParaColeccion_(col), col, JSON_COLS_BASE, 'id');
    docs.forEach(function (d) { prepararJson_(t, idValido_(d.id), d); });
    guardarTabla_(t);
  });
}

function putDoc_(col, id, doc) { writeMany_(col, [Object.assign({}, doc, { id: doc.id !== undefined ? doc.id : id })]); }

function delDoc_(col, id) {
  conLock_(function () {
    var t = abrirTabla_(shardParaColeccion_(col), col, JSON_COLS_BASE, 'id');
    var i = t.idx[String(id)];
    if (i !== undefined) { t.sh.deleteRow(i + 2); avisarEscritura_(t.nombre); }
  });
}

/** La ficha completa va a Registros/fichas; en Base_Maestra solo cambian el curso y el estado si cambiaron. */
function escribirEstudiantes_(docs) {
  conLock_(function () {
    var tM = abrirTabla_(maestraSs_(), MAESTRA_HOJAS.estudiantes, MAESTRA_TABLAS.estudiantes, 'id');
    var tF = abrirTabla_(shardParaColeccion_('fichas'), 'fichas', JSON_COLS_BASE, 'id');
    docs.forEach(function (d) {
      var id = idValido_(d.id), b = filaObjeto_(tM, id);
      if (!b || b._del) fail_('Estudiante no encontrado: ' + id, 'BAD_REQUEST');
      var cambios = {};
      if (d.curso && claveCurso_(d.curso) !== claveCurso_(b.curso)) { cambios.curso = nombreCurso_(d.curso); cambios.curso_id = cambios.curso; d.curso = d.courseId = cambios.curso; }
      if (d.status && d.status !== (b.estado || 'active')) cambios.estado = d.status;
      if (Object.keys(cambios).length) { cambios._rev = Date.now(); ponerFila_(tM, id, cambios); }
      prepararJson_(tF, id, d);
    });
    guardarTabla_(tM);
    guardarTabla_(tF);
  });
}

function rootFolder_() {
  var id = PropertiesService.getScriptProperties().getProperty('TRAY_EVIDENCIAS_FOLDER_ID');
  if (!id) fail_('Falta configurar TRAY_EVIDENCIAS_FOLDER_ID en Propiedades del Script.', 'CONFIG');
  return DriveApp.getFolderById(id);
}
function prop_(k, def) { return PropertiesService.getScriptProperties().getProperty(k) || def; }
function dominio_() { return String(prop_('DOMINIO', 'andaliensur.cl')).toLowerCase(); }
function nombreRemitente_() { return prop_('NOMBRE_REMITENTE', 'Trayectoria Escolar'); }
function correoContacto_() { return prop_('CORREO_CONTACTO', duenio_()); }
/** Se calcula al usarse: Apps Script puede cargar este archivo antes que Code.gs. */
function logoCorreo_() { return prop_('LOGO_CORREO_URL', 'https://plataforma.colegiomarinadechile.cl/trayectoria/img/logo-colegio.png'); }

// =====================================================================
// FUNCIONES REESCRITAS PARA EL MODELO NUEVO
// =====================================================================
/** Quién ha ingresado (según la bitácora) y los intentos fallidos. */
function accesosUsuarios_(req, u) {
  if (!tiene_(u, 'gestionar_usuarios') && !tiene_(u, 'ver_bitacora')) fail_('No tiene permiso para ver los accesos');
  var out = { ingresos: {}, fallidos: [] };
  leerTablaObjetos_(traySs_('TRAY_REGISTROS_SHEET_ID'), 'bitacora').slice(-30000).forEach(function (r) {
    var f = String(r['Fecha y hora'] || '').slice(0, 10), accion = r['Acción'];
    if (accion === 'Ingreso') {
      var o = out.ingresos[r['ID funcionario']] = out.ingresos[r['ID funcionario']] || { ultimo: '', n: 0 };
      o.n++; if (f > o.ultimo) o.ultimo = f;
    } else if (accion === 'Ingreso fallido') out.fallidos.push({ fecha: f, nombre: r['Funcionario'], detalle: r['Detalle'] });
  });
  out.fallidos = out.fallidos.slice(-400).reverse();
  return out;
}

function upload_(req, u) {
  if (!['registro_rapido', 'agregar_entrevistas', 'editar_fichas', 'gestionar_usuarios', 'configurar_sistema'].some(function (f) { return tiene_(u, f); })) fail_('No tiene permiso para subir archivos');
  exigirEspacio_();
  if (!req.base64) fail_('Archivo vacío');
  if (String(req.base64).length > 30000000) fail_('El archivo es demasiado grande');
  var root = rootFolder_();
  var name = String(req.folderName || 'Sin curso').replace(/[\\/]/g, '-').slice(0, 120);
  var it = root.getFoldersByName(name);
  var folder = it.hasNext() ? it.next() : root.createFolder(name);
  var file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(req.base64), req.mimeType || 'application/octet-stream', String(req.fileName || 'respaldo')));
  AUDIT = { accion: 'Subida de archivo', seccion: 'evidences', detalle: String(req.fileName || '') + ' (' + name + ')' };
  return { fileId: file.getId(), url: file.getUrl() };
}

function file_(req, u) {
  if (req.diaId) {
    if (soloRapido_(u)) fail_('Su perfil no permite ver informes');
    var d = getDoc_('dia', req.diaId);
    if (!d || !d.driveId) fail_('Informe no encontrado');
    if (!cursoPermitido_(u, d.course)) fail_('El informe no pertenece a sus cursos asignados', 'FORBIDDEN');
    var fd = DriveApp.getFileById(d.driveId);
    AUDIT = { accion: 'Apertura de archivo', seccion: 'dia', registro: req.diaId, detalle: fd.getName() };
    return { base64: Utilities.base64Encode(fd.getBlob().getBytes()), mimeType: fd.getMimeType(), fileName: fd.getName() };
  }
  var ev = evidenciaVisible_(u, req.id);
  if (!ev) fail_('Respaldo no encontrado');
  AUDIT = { accion: 'Apertura de archivo', seccion: 'evidences', registro: req.id, detalle: (ev.fileName || '') + ' de ' + (ev.studentName || '') };
  if (ev.storage !== 'drive') return { base64: String(ev.base64 || '').split(',').pop(), mimeType: ev.mimeType, fileName: ev.fileName };
  var f = DriveApp.getFileById(ev.driveId), mt = f.getMimeType();
  var base = String(ev.fileName || f.getName()).replace(/\.\w{2,5}$/, '');
  if (mt === MimeType.GOOGLE_DOCS || CONVERTIBLES_.indexOf(mt) >= 0 || (req.comoWord && mt === MimeType.PDF)) {
    var dx = aFormato_(f, DOCX_MIME);
    return { base64: Utilities.base64Encode(dx.getBytes()), mimeType: DOCX_MIME, fileName: base + '.docx', url: f.getUrl(), convertido: mt !== MimeType.GOOGLE_DOCS };
  }
  var blob = f.getBlob();
  return { base64: Utilities.base64Encode(blob.getBytes()), mimeType: blob.getContentType() || mt, fileName: ev.fileName || f.getName(), url: f.getUrl() };
}

function colsRespaldo_() { return REGISTROS_COLS.concat(PLANES_COLS); }
function exportarTodo_(req, u) {
  if (!esAdminT_(u)) fail_('Solo un administrador puede descargar el respaldo completo');
  var out = { formato: 'trayectoria-escolar-respaldo', version: 2, fecha: Utilities.formatDate(new Date(), 'America/Santiago', "yyyy-MM-dd'T'HH:mm"), por: u.name, colecciones: {} };
  colsRespaldo_().forEach(function (c) { out.colecciones[c] = leerJsonShard_(c); });
  out.colecciones.variables = [Object.assign({ id: 'main' }, leerVariables_())];
  out.colecciones.students = leerEstudiantesMaestra_();
  out.colecciones.users = leerUsuariosMaestra_();
  AUDIT = { accion: 'Descarga de respaldo completo', seccion: 'variables', detalle: Object.keys(out.colecciones).map(function (c) { return c + ': ' + out.colecciones[c].length; }).join(', ') };
  return out;
}

/** Agrega o actualiza; nunca borra ni toca años cerrados. Funcionarios y cursos se administran en Base_Maestra. */
function restaurarTodo_(req, u) {
  if (!esAdminT_(u)) fail_('Solo un administrador puede restaurar un respaldo');
  var cols = req.colecciones || {}, res = {};
  Object.keys(cols).forEach(function (col) {
    var lista = Array.isArray(cols[col]) ? cols[col] : [];
    if (col === 'users' || col === 'courses') { res[col] = { nuevos: 0, actualizados: 0, omitidos: lista.length }; return; }
    if (col === 'students') {
      var existentes = {}, r = { nuevos: 0, actualizados: 0, omitidos: 0 }, ops = [];
      leerEstudiantesMaestra_().forEach(function (s) { existentes[String(s.id)] = true; });
      lista.forEach(function (d) {
        if (!d || d.id === undefined || d.id === '') { r.omitidos++; return; }
        ops.push({ col: 'students', id: String(d.id), data: d, merge: true });
        r[existentes[String(d.id)] ? 'actualizados' : 'nuevos']++;
      });
      for (var i = 0; i < ops.length; i += MAX_OPS_TRAY) guardarLote_(u, ops.slice(i, i + MAX_OPS_TRAY));
      res[col] = r;
      return;
    }
    if (col === 'variables') {
      conLock_(function () { putDoc_('variables', 'main', Object.assign({}, lista[0] || {}, leerVariables_(), { id: 'main' })); });
      res[col] = { nuevos: 0, actualizados: 1, omitidos: 0 };
      return;
    }
    if (colsRespaldo_().indexOf(col) < 0) return;
    conLock_(function () {
      var actual = {}, docs = [], r2 = { nuevos: 0, actualizados: 0, omitidos: 0 };
      leerJsonShard_(col).forEach(function (d) { actual[String(d.id)] = d; });
      lista.forEach(function (d) {
        if (!d || d.id === undefined || d.id === null || d.id === '') { r2.omitidos++; return; }
        var prev = actual[String(d.id)];
        if (prev && prev.anioArchivo) { r2.omitidos++; return; }
        docs.push(Object.assign({}, d));
        r2[prev ? 'actualizados' : 'nuevos']++;
      });
      writeMany_(col, docs);
      res[col] = r2;
    });
  });
  AUDIT = { accion: 'Restauración de respaldo', seccion: 'variables', detalle: JSON.stringify(res).slice(0, 800) };
  return { resultado: res };
}

/** Reinicia una ficha de traspaso: quien tiene acceso total y los funcionarios que autorice. */
function reiniciarTraspaso_(req, u) {
  var aut = ((leerVariables_().traspasoReinicio || {}).autorizados || []).map(String);
  if (!esAdminTotal_(u) && aut.indexOf(String(u.id)) < 0) fail_('No tiene autorización para reiniciar una ficha de traspaso. La entrega un administrador con acceso total.', 'FORBIDDEN');
  var id = String(req.id || '');
  if (!id) fail_('Indique la ficha que desea reiniciar');
  return conLock_(function () {
    var ex = getDoc_('traspasos', id);
    if (!ex) return { reiniciada: 0, mensaje: 'La ficha ya estaba en cero' };
    bloqueoArchivo_('traspasos', ex, null);
    if (!cursoPermitido_(u, ex.course)) fail_('La ficha no pertenece a sus cursos asignados', 'FORBIDDEN');
    delDoc_('traspasos', id);
    AUDIT = { accion: 'Ficha de traspaso reiniciada', seccion: 'traspasos', registro: id, detalle: 'Ficha de ' + (ex.course || '') + ' ' + (ex.anio || '') + ' vuelta a cero por ' + u.name + (req.motivo ? '. Motivo: ' + String(req.motivo).slice(0, 200) : '') };
    return { reiniciada: 1 };
  });
}

/** Cierre del año escolar: respaldo de las planillas, archivo de los registros y promoción de los estudiantes. */
function cerrarAnio_(req, u) {
  if (!esAdminT_(u)) fail_('Solo un administrador puede cerrar el año escolar');
  var anio = parseInt(req.anio, 10);
  if (!anio || anio < 2000) fail_('Indique el año que se cierra');
  var vars = Object.assign({ id: 'main' }, leerVariables_());
  var cerrados = (vars.aniosCerrados || []).map(Number);
  if (cerrados.indexOf(anio) >= 0) fail_('El año ' + anio + ' ya fue cerrado');
  var hoy = Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd');
  var respaldo = [];
  try {
    ['TRAY_REGISTROS_SHEET_ID', 'TRAY_PLANES_SHEET_ID'].forEach(function (k) {
      var copia = DriveApp.getFileById(traySs_(k).getId()).makeCopy('Respaldo año escolar ' + anio + ' - ' + traySs_(k).getName() + ' (' + hoy + ')', rootFolder_());
      respaldo.push({ id: copia.getId(), url: copia.getUrl() });
    });
  } catch (e) { fail_('No se pudo crear el respaldo en Drive, así que el año no se cerró: ' + (e.message || e)); }
  return conLock_(function () {
    var archivados = {};
    ARCHIVABLES.forEach(function (col) {
      var docs = leerJsonShard_(col).filter(function (d) {
        if (d.anioArchivo) return false;
        if (POR_ANIO.indexOf(col) >= 0 && d.anio && parseInt(d.anio, 10) > anio) return false;
        return true;
      }).map(function (d) { return Object.assign(d, { anioArchivo: anio, archivadoEl: hoy }); });
      writeMany_(col, docs);
      archivados[col] = docs.length;
    });
    var prom = {};
    (req.promociones || []).forEach(function (p) { prom[String(p.id)] = p; });
    var cuenta = { promovidos: 0, repiten: 0, cambios: 0, egresados: 0, retirados: 0 };
    var estudiantes = leerEstudiantesMaestra_().map(function (s) {
      var p = prom[String(s.id)], retirado = s.status === 'blocked';
      if (!p && !retirado) return null;
      var accion = retirado ? 'retirado' : String(p.accion || 'promovido');
      var destino = p && p.curso ? String(p.curso) : '';
      var hist = (s.historialCursos || []).filter(function (h) { return Number(h.anio) !== anio; });
      hist.push({ anio: anio, curso: s.curso || '', situacion: accion, cursoSiguiente: accion === 'egresa' || retirado ? '' : destino, pie: !!(p && p.pie), riesgoRepitencia: !!(s.riesgoRepitencia && s.riesgoRepitencia.activo), fecha: hoy, por: u.name });
      s.historialCursos = hist;
      if (s.riesgoRepitencia) { s.riesgoRepitenciaAnterior = Object.assign({}, s.riesgoRepitencia, { anio: anio }); delete s.riesgoRepitencia; }
      if (p && p.pie) s.pieAnterior = anio;
      if (retirado) { cuenta.retirados++; return s; }
      if (accion === 'egresa') {
        Object.assign(s, { status: 'blocked', egresado: true, anioEgreso: anio, fechaRetiro: hoy, motivoRetiro: 'Egresado(a) de ' + (s.curso || 'IV medio') + ' en ' + anio });
        cuenta.egresados++;
      } else {
        if (!destino) fail_('Falta el curso de destino de ' + (s.name || s.id));
        s.curso = destino; s.courseId = destino;
        cuenta[accion === 'repite' ? 'repiten' : accion === 'cambio' ? 'cambios' : 'promovidos']++;
      }
      return s;
    }).filter(Boolean);
    writeMany_('students', estudiantes);
    vars.aniosCerrados = cerrados.concat([anio]).sort();
    vars.anioActual = anio + 1;
    vars.cierres = (vars.cierres || []).concat([{ anio: anio, fecha: hoy, por: u.name, respaldo: respaldo, archivados: archivados, estudiantes: cuenta }]);
    putDoc_('variables', 'main', vars);
    AUDIT = { accion: 'Cierre del año escolar', seccion: 'variables', registro: String(anio), detalle: 'Año ' + anio + ' archivado. ' + JSON.stringify(cuenta) + '. Respaldo: ' + respaldo.map(function (r) { return r.url; }).join(' ') };
    return { anio: anio, anioActual: anio + 1, respaldo: respaldo[0] || null, archivados: archivados, estudiantes: cuenta };
  });
}

/** Traspaso que solo complementa: agrega lo que no está y nunca reemplaza ni borra. */
function importComplementar_(req, u) {
  var col = req.col, docs = (req.docs || []).map(function (d) { return Object.assign({}, d); });
  var OMITIR = ['eliminado', 'passwordHash', 'salt', 'password', 'sesionVer'];
  var nuevos = 0, completados = 0, iguales = 0, escribir = [], idx = {};
  (col === 'students' ? leerEstudiantesMaestra_() : col === 'variables' ? [Object.assign({ id: 'main' }, leerVariables_())] : leerJsonShard_(col)).forEach(function (x) { idx[String(x.id)] = x; });
  docs.forEach(function (d) {
    if (col === 'variables') { d.id = 'main'; delete d.aiApiKey; delete d.driveApiUrl; }
    if (d.id === undefined || d.id === null || d.id === '') return;
    var prev = idx[String(d.id)];
    if (!prev) { nuevos++; escribir.push(d); return; }
    var ctr = { n: 0 }, mezclado = completar_(prev, d, ctr, OMITIR);
    if (ctr.n) { completados++; escribir.push(mezclado); } else iguales++;
  });
  if (!req.simular) importEscribir_(u, col, escribir);
  if (!req.simular) AUDIT = { accion: 'Traspaso complementario', seccion: col, detalle: nuevos + ' registros nuevos y ' + completados + ' completados (sin reemplazar datos existentes)' };
  return { saved: nuevos + completados, nuevos: nuevos, completados: completados, iguales: iguales, simulado: !!req.simular };
}

function importEscribir_(u, col, docs) {
  if (!docs.length) return;
  if (col === 'students') {
    var ops = docs.map(function (d) { return { col: 'students', id: String(d.id), data: d, merge: true }; });
    for (var i = 0; i < ops.length; i += MAX_OPS_TRAY) guardarLote_(u, ops.slice(i, i + MAX_OPS_TRAY));
  } else writeMany_(col, docs);
}

function import_(req, u) {
  if (!tiene_(u, 'gestionar_usuarios')) fail_('Solo un administrador puede importar datos');
  var col = req.col;
  if (col === 'users' || col === 'courses') return { saved: 0, nuevos: 0, completados: 0, iguales: (req.docs || []).length, omitido: 'Los funcionarios y los cursos se administran en Base_Maestra.' };
  if (col !== 'students' && col !== 'variables' && colsRespaldo_().indexOf(col) < 0) fail_('Colección no válida: ' + col, 'INVALID_COL');
  if (req.modo === 'complementar') return conLock_(function () { return importComplementar_(req, u); });
  var docs = (req.docs || []).map(function (d) { return Object.assign({}, d); });
  return conLock_(function () {
    if (col === 'variables') {
      var v = Object.assign({}, leerVariables_(), docs[0] || {}, { id: 'main' });
      delete v.aiApiKey; delete v.driveApiUrl;
      putDoc_('variables', 'main', v);
      AUDIT = { accion: 'Traspaso de datos', seccion: 'variables', detalle: 'Configuración importada' };
      return { saved: 1 };
    }
    importEscribir_(u, col, docs);
    AUDIT = { accion: 'Traspaso de datos', seccion: col, detalle: docs.length + ' registros importados' };
    return { saved: docs.length };
  });
}

/** Aviso de cuenta al funcionario. El ingreso es solo con Google: ya no se generan claves. */
function notificarAcceso_(req, u) {
  if (!tiene_(u, 'gestionar_usuarios')) fail_('No tiene permiso para enviar avisos');
  var target = getDoc_('users', req.userId);
  if (!target) fail_('Funcionario no encontrado');
  var email = String(target.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail_('El funcionario no tiene un correo válido');
  var texto = String(req.mensaje || '');
  if (texto.indexOf('{CLAVE}') >= 0) fail_('El ingreso es solo con la cuenta de Google @' + dominio_() + ': quite {CLAVE} del mensaje.');
  var images = {}, logo = imageBlob_(req.logoUrl || logoCorreo_(), 'logo'), slep = imageBlob_(req.slepUrl, 'slep');
  if (logo) images.logo = logo;
  if (slep) images.slep = slep;
  var html = emailHtml_(texto, { pageUrl: req.pageUrl, appName: req.appName || 'Trayectoria Escolar', tagline: req.tagline || 'Colegio Marina de Chile', nombre: target.name, logo: !!logo, slep: !!slep });
  var opciones = { to: email, subject: String(req.asunto || 'Su cuenta en el sistema escolar'), htmlBody: html, inlineImages: images, body: texto.replace(/\*\*/g, ''), name: nombreRemitente_() };
  if (correoContacto_()) opciones.replyTo = correoContacto_();
  MailApp.sendEmail(opciones);
  var fecha = Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd');
  AUDIT = { accion: 'Aviso de acceso', seccion: 'users', registro: target.id, detalle: 'Correo enviado a ' + email };
  return { enviado: email, fecha: fecha, quedan: MailApp.getRemainingDailyQuota() };
}

// ---------- Fichas de matrícula (planilla externa, ID en FICHAS_SHEET_ID) ----------
function fichasHoja_() {
  var id = PropertiesService.getScriptProperties().getProperty('FICHAS_SHEET_ID');
  if (!id) fail_('Falta configurar FICHAS_SHEET_ID (planilla de fichas de matrícula) en Propiedades del Script.', 'CONFIG');
  var ss;
  try { ss = SpreadsheetApp.openById(id); } catch (e) { fail_('No se pudo abrir la planilla de fichas de matrícula. Compártala con la cuenta que publica este Apps Script.'); }
  var sh = ss.getSheetByName(FICHAS_HOJA);
  if (!sh) fail_('La planilla de fichas no tiene la hoja «' + FICHAS_HOJA + '».');
  return sh;
}

/** RUN (normalizados) de los estudiantes que la persona puede ver; null = todos. */
function rutsPermitidos_(u) {
  if (!alcance_(u)) return null;
  var m = {};
  estudiantesVisibles_(u).forEach(function (s) { if (s.rut) m[runKey_(s.rut)] = true; });
  return m;
}

function fichasTraer_(req, u) {
  var unicos = (req.ruts && req.ruts.length ? req.ruts : (req.rut ? [req.rut] : [])).map(runKey_).filter(Boolean), unico = unicos.length > 0;
  if (unico) { if (!(tiene_(u, 'ver_fichas') || tiene_(u, 'editar_fichas') || tiene_(u, 'agregar_entrevistas') || tiene_(u, 'registro_rapido'))) fail_('No tiene permiso para ver fichas'); }
  else if (!(tiene_(u, 'editar_fichas') || esAdminT_(u))) fail_('No tiene permiso para sincronizar las fichas de matrícula');
  var permitidos = rutsPermitidos_(u);
  var e = fichasEstructura_(), n = e.sh.getLastRow();
  if (n < 2) return { filas: [], sinColumnas: [] };
  var datos = e.sh.getRange(2, 1, n - 1, e.cab.length).getValues(), iCurso = e.cab.indexOf('curso'), iEstado = e.cab.indexOf('estado'), iCursoAnt = e.cab.indexOf('cursoAnterior'), out = [];
  datos.forEach(function (r) {
    var rut = fichasValor_(r[e.rutCol - 1]);
    if (!rut) return;
    var k = runKey_(rut);
    if (unico && unicos.indexOf(k) < 0) return;
    if (permitidos && !permitidos[k]) return;
    var v = {};
    Object.keys(e.col).forEach(function (c) { var x = fichasValor_(r[e.col[c] - 1]); if (x !== '') v[c] = x; });
    var todo = {}, tam = 0;
    e.cab.forEach(function (h, j) { if (!FICHAS_TODO.test(h) || FICHAS_NO_TODO.test(h)) return; var x = fichasValor_(r[j]); if (x === '' || tam > 8000) return; todo[h] = x.slice(0, 300); tam += h.length + x.length; });
    out.push({ rut: rut, key: k, curso: iCurso >= 0 ? fichasValor_(r[iCurso]) : '', cursoAnterior: iCursoAnt >= 0 ? fichasValor_(r[iCursoAnt]) : '', estado: iEstado >= 0 ? fichasValor_(r[iEstado]) : '', v: v, todo: todo });
  });
  return { filas: out, sinColumnas: Object.keys(FICHAS_CAMPOS).filter(function (c) { return !e.col[c]; }) };
}

function fichasGuardar_(req, u) {
  if (!(tiene_(u, 'editar_fichas') || tiene_(u, 'agregar_entrevistas') || esAdminT_(u))) fail_('No tiene permiso para modificar fichas');
  var permitidos = rutsPermitidos_(u);
  var ks = (req.ruts && req.ruts.length ? req.ruts : [req.rut]).map(runKey_).filter(Boolean);
  if (!ks.length) fail_('Falta el RUN del estudiante');
  if (permitidos && !ks.some(function (k) { return permitidos[k]; })) fail_('El estudiante no pertenece a sus cursos asignados', 'FORBIDDEN');
  var campos = req.campos || {};
  return conLock_(function () {
    var e = fichasEstructura_(), n = e.sh.getLastRow();
    if (n < 2) return { guardados: 0, encontrado: false };
    var ruts = e.sh.getRange(2, e.rutCol, n - 1, 1).getValues(), fila = 0;
    for (var i = 0; i < ruts.length; i++) { if (ks.indexOf(runKey_(ruts[i][0])) >= 0) { fila = i + 2; break; } }
    if (!fila) return { guardados: 0, encontrado: false };
    var g = 0, cambiados = [];
    Object.keys(campos).forEach(function (c) {
      if (!FICHAS_ESCRIBIBLES.test(c) || !e.col[c]) return;
      var nuevo = String(campos[c] == null ? '' : campos[c]).trim().slice(0, 300), cel = e.sh.getRange(fila, e.col[c]);
      if (fichasValor_(cel.getValue()) !== nuevo) { cel.setNumberFormat('@'); cel.setValue(celda_(nuevo)); g++; cambiados.push(c); }
    });
    if (g) {
      var iU = e.cab.indexOf('ultimaModificacion'), iM = e.cab.indexOf('modificadoPor');
      if (iU >= 0) e.sh.getRange(fila, iU + 1).setValue(Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd HH:mm:ss'));
      if (iM >= 0) e.sh.getRange(fila, iM + 1).setValue(celda_(u.name + ' (Trayectoria Escolar)'));
      AUDIT = { accion: 'Actualización de ficha de matrícula', seccion: 'students', registro: ks[0], detalle: 'Campos: ' + cambiados.join(', ') };
    }
    return { guardados: g, encontrado: true };
  });
}

function fichasEstado_(req, u) {
  if (!esAdminT_(u)) fail_('Solo un administrador puede ver el estado de la vinculación');
  var e = fichasEstructura_();
  return { hoja: FICHAS_HOJA, filas: Math.max(0, e.sh.getLastRow() - 1), columnas: e.cab, usadas: e.col, sinColumnas: Object.keys(FICHAS_CAMPOS).filter(function (c) { return !e.col[c]; }) };
}

// =====================================================================
// FUNCIONES TRAÍDAS DEL BACKEND ANTERIOR (ajustadas a permisos y alcance por curso)
// =====================================================================
const SECCIONES_PLANIFICACION = ['tray_ped', 'fort_ped', 'des_ped', 'ritmo', 'tray_conv', 'fort_conv', 'des_conv', 'convivencia', 'talleres'];

const RITMO_TEXTO = { muy_bueno: 'Muy bueno: ritmo ágil, sigue bien las instrucciones, requiere actividades extra', bueno: 'Bueno: el programa se cumple según lo planeado', apoyo: 'Requiere apoyo: le cuesta seguir el programa y mantener la atención' };

function crearClavePlanificacion() {
  const props = PropertiesService.getScriptProperties();
  let clave = props.getProperty('CLAVE_PLANIFICACION');
  if (!clave) {
    clave = Utilities.getUuid().replace(/-/g, '').slice(0, 24);
    props.setProperty('CLAVE_PLANIFICACION', clave);
  }
  Logger.log('Clave para la plataforma de planificación: ' + clave);
  return clave;
}

function contextoPlanificacion_(req) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE_PLANIFICACION');
  if (!clave) fail_('El servicio de contexto no está activado: ejecute crearClavePlanificacion en Apps Script.');
  if (String(req.clave || '') !== clave) fail_('Clave de planificación incorrecta.');
  const anio = Number(req.anio) || 0;
  return readAll_('traspasos')
    .filter(function (t) { return t && t.course && (!anio || Number(t.anio) === anio); })
    .map(function (t) {
      const sec = {};
      SECCIONES_PLANIFICACION.forEach(function (k) {
        const s = (t.secciones || {})[k];
        const texto = s && String(s.texto || '').trim();
        if (texto) sec[k] = texto.slice(0, 4000);
      });
      return { curso: String(t.course), anio: Number(t.anio) || 0, ritmo: RITMO_TEXTO[t.ritmo] || '', secciones: sec };
    });
}

/**
 * Resultados DIA para la plataforma de planificación: SOLO porcentajes del curso por eje o dimensión.
 * Nunca se entregan nombres ni resultados de estudiantes (mismo cálculo que la página «Resultados DIA»).
 */
function diaPlanificacion_(req) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE_PLANIFICACION');
  if (!clave) fail_('El servicio de contexto no está activado: ejecute crearClavePlanificacion en Apps Script.');
  if (String(req.clave || '') !== clave) fail_('Clave de planificación incorrecta.');
  const anios = (Array.isArray(req.anios) ? req.anios : [req.anio]).map(Number).filter(Boolean);
  const redondear = function (x) { return Math.round(x * 10) / 10; };
  return readAll_('dia')
    .filter(function (d) { return d && d.course && (!anios.length || anios.indexOf(Number(d.anio)) >= 0); })
    .map(function (d) {
      let areas = [];
      if (d.tipo === 'condiciones') {
        areas = (d.dims || []).filter(function (x) { return x && x.nombre; }).map(function (x) { return { nombre: String(x.nombre), pct: redondear(+x.rf || 0) }; });
      } else {
        const est = d.estudiantes || [], cols = d.columnas || [];
        const n = est.length || 1;
        const esLogro = function (v) { return v === 'L' || (/adecuado|satisfactorio|logrado/i.test(v) && !/no logrado/i.test(v)); };
        const num = function (v) { const x = parseFloat(String(v).replace(',', '.').replace('%', '')); return isNaN(x) ? null : x; };
        const ind = cols.map(function (c, i) {
          const vals = est.map(function (e) { return (e.valores || [])[i] || ''; }).filter(Boolean);
          const nums = vals.map(num).filter(function (x) { return x !== null; });
          return nums.length === vals.length && nums.length
            ? nums.reduce(function (a, b) { return a + b; }, 0) / nums.length
            : est.filter(function (e) { return esLogro((e.valores || [])[i] || ''); }).length / n * 100;
        });
        const ejeDe = d.ejeDe && d.ejeDe.length === cols.length ? d.ejeDe : cols;
        const orden = [];
        ejeDe.forEach(function (e, j) { let x = orden.filter(function (o) { return o.nombre === e; })[0]; if (!x) orden.push(x = { nombre: e, cols: [] }); x.cols.push(j); });
        if (est.length) areas = orden.map(function (e) { return { nombre: String(e.nombre), pct: redondear(e.cols.reduce(function (t, j) { return t + ind[j]; }, 0) / (e.cols.length || 1)) }; });
        const pr = d.preguntas || [];
        if (pr.length) {
          const porEje = {};
          pr.forEach(function (p) { const k = p.eje || d.ejePreguntas || 'Preguntas del instrumento'; (porEje[k] = porEje[k] || []).push(+p.pct || 0); });
          Object.keys(porEje).forEach(function (k) { if (!areas.some(function (a) { return a.nombre === k; })) areas.push({ nombre: k, pct: redondear(porEje[k].reduce(function (a, b) { return a + b; }, 0) / porEje[k].length) }); });
        }
        (d.areasManual || []).forEach(function (a) { if (a && a.nombre && !areas.some(function (x) { return x.nombre === a.nombre; })) areas.push({ nombre: String(a.nombre), pct: redondear(+a.pct || 0) }); });
      }
      return { id: String(d.id), curso: String(d.course), anio: Number(d.anio) || 0, asignatura: String(d.asignatura || ''), periodo: String(d.periodo || ''), tipo: d.tipo === 'condiciones' ? 'condiciones' : 'dia', nInforme: +d.nInforme || 0, fechaInforme: String(d.fechaInforme || ''), areas: areas };
    })
    .filter(function (d) { return d.areas.length; });
}

/** Envía un informe (PDF) por correo a un correo institucional (el propio o el de otro funcionario del mismo dominio). */
function enviarInforme_(req, u) {
  if (!(tiene_(u, 'ver_reportes') || tiene_(u, 'ver_todos_reportes') || tiene_(u, 'gestionar_usuarios') || tiene_(u, 'ver_bitacora'))) fail_('No tiene permiso para enviar informes');
  const to = String(req.to || '').trim().toLowerCase();
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) fail_('El correo no es válido');
  if (!to.endsWith('@' + dominio_())) fail_('Solo se puede enviar a un correo institucional @' + dominio_());
  if (!req.base64) fail_('El informe está vacío');
  if (String(req.base64).length > 14000000) fail_('El informe es demasiado grande para enviarlo por correo (más de 10 MB). Descárguelo.');
  if (MailApp.getRemainingDailyQuota() < 1) fail_('Se alcanzó el límite diario de correos. Descargue el informe.');
  const nombre = String(req.fileName || 'Informe.pdf').replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
  const blob = Utilities.newBlob(Utilities.base64Decode(req.base64), 'application/pdf', nombre);
  const asunto = String(req.subject || 'Informe de gestión').slice(0, 150);
  const h = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  const titulo = h(req.titulo || 'Informe');
  const datos = (req.datos || []).slice(0, 12).map(function (d) { return '<tr><td style="padding:9px 14px 9px 0;font-size:17px;color:#16285a;font-weight:700;white-space:nowrap;vertical-align:top">' + h(d[0]) + '</td><td style="padding:9px 0;font-size:18px;color:#111827">' + h(d[1]) + '</td></tr>'; }).join('');
  const res = req.resumen && req.resumen.filas && req.resumen.filas.length ? req.resumen : null;
  let maxv = 1; if (res) res.filas.forEach(function (f) { maxv = Math.max(maxv, parseFloat(String(f[1]).replace(/[^\d.,]/g, '').replace(',', '.')) || 0); });
  const filasRes = res ? res.filas.map(function (f) { const v = parseFloat(String(f[1]).replace(/[^\d.,]/g, '').replace(',', '.')) || 0; return '<tr><td style="padding:8px 12px 8px 0;font-size:17px;color:#111827">' + h(f[0]) + '</td><td style="padding:8px 12px;font-size:20px;font-weight:700;color:#16285a;text-align:right">' + h(f[1]) + '</td><td style="padding:8px 0;width:38%"><div style="background:#e5e7eb;border-radius:8px;height:14px"><div style="background:#2563eb;border-radius:8px;height:14px;width:' + Math.max(4, Math.round(v / maxv * 100)) + '%"></div></div></td></tr>'; }).join('') : '';
  const inline = {};
  if (req.imagen && String(req.imagen).length < 2000000) inline.grafico = Utilities.newBlob(Utilities.base64Decode(req.imagen), 'image/png', 'grafico.png');
  const cuerpo = '<div style="background:#eef2f9;padding:28px 12px;font-family:Arial,Helvetica,sans-serif">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:720px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 6px 24px rgba(22,40,90,.15)">'
    + '<tr><td style="background:#16285a;padding:30px 34px"><div style="font-size:14px;letter-spacing:3px;color:#c7d2fe;font-weight:700">COLEGIO MARINA DE CHILE</div><div style="font-size:31px;line-height:1.25;color:#ffffff;font-weight:800;margin-top:10px">' + titulo + '</div><div style="height:5px;width:90px;background:#facc15;border-radius:4px;margin-top:18px"></div></td></tr>'
    + '<tr><td style="padding:30px 34px 10px 34px;font-size:19px;line-height:1.65;color:#1f2937"><p style="margin:0 0 16px 0;font-size:21px"><strong>Hola,</strong></p><p style="margin:0 0 6px 0"><strong>' + h(u.name || '') + '</strong> le envía este informe desde <strong>Trayectoria Escolar</strong>. Aquí tiene lo principal y, <strong>adjunto en PDF</strong>, el informe completo para leer, guardar o imprimir.</p></td></tr>'
    + (datos ? '<tr><td style="padding:12px 34px 6px 34px"><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;background:#f5f7fc;border-radius:12px;padding:12px 20px;border-left:6px solid #16285a">' + datos + '</table></td></tr>' : '')
    + (res ? '<tr><td style="padding:22px 34px 6px 34px"><div style="font-size:20px;font-weight:800;color:#16285a;margin-bottom:8px">' + h(res.titulo || 'Resumen') + '</div><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%">' + filasRes + '</table></td></tr>' : '')
    + (inline.grafico ? '<tr><td style="padding:16px 34px 6px 34px"><img src="cid:grafico" alt="Gráfico" style="width:100%;max-width:650px;border-radius:12px;border:1px solid #e5e7eb"></td></tr>' : '')
    + '<tr><td style="padding:22px 34px 30px 34px"><div style="background:#fff7d6;border-radius:12px;padding:16px 20px;font-size:16px;line-height:1.55;color:#5b4a00"><strong>Información confidencial (Ley N.° 21.719).</strong> Úsela solo para el fin institucional y no la reenvíe.</div></td></tr>'
    + '<tr><td style="background:#f5f7fc;padding:16px 34px;font-size:13px;color:#6b7280;text-align:center">Enviado desde Trayectoria Escolar · Colegio Marina de Chile</td></tr></table></div>';
  const opciones = { to: to, subject: asunto, name: 'Trayectoria Escolar', attachments: [blob], htmlBody: cuerpo };
  if (inline.grafico) opciones.inlineImages = inline;
  MailApp.sendEmail(opciones);  AUDIT = { accion: 'Envío de informe por correo', seccion: 'reportes', detalle: nombre + ' → ' + to };
  return { enviado: to };
}

function registrarInasistencias_(req, u) {
  if (!(tiene_(u, 'registro_rapido') || tiene_(u, 'agregar_entrevistas') || tiene_(u, 'editar_fichas'))) fail_('No tiene permiso para registrar');
  const kind = req.kind === 'atraso' ? 'atraso' : 'inasistencia';
  const field = kind === 'atraso' ? 'atrasos' : 'inasistencias';
  const fecha = String(req.date || '').slice(0, 10) || Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd');
  const ids = (req.studentIds || []).map(String);
  if (!ids.length) fail_('Marque al menos un estudiante');
  if (ids.length > 80) fail_('Registre como máximo 80 estudiantes por vez');
  return conLock_(function () {
    const docs = [];
    readAll_('students').forEach(function (s) {
      if (ids.indexOf(String(s.id)) < 0) return;
      if (!cursoPermitido_(u, s.curso)) return;
      const yaEse = (s.registroAsistencia || []).some(function (r) { return r.fecha === fecha && r.tipo === kind; });
      if (yaEse && kind === 'inasistencia') return; // no se cuenta dos veces el mismo día
      s[field] = (parseInt(s[field], 10) || 0) + 1;
      const mesNum = parseInt(fecha.slice(5, 7), 10);
      if (kind === 'inasistencia' && mesNum >= 3) { const mk = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'][mesNum - 1]; s.inasistenciasMensuales = Object.assign({}, s.inasistenciasMensuales || {}); s.inasistenciasMensuales[mk] = (parseInt(s.inasistenciasMensuales[mk], 10) || 0) + 1; }
      s.registroAsistencia = (s.registroAsistencia || []).concat([{ fecha: fecha, tipo: kind, detalle: String(req.detail || '').slice(0, 200), por: u.name, masivo: true }]);
      docs.push(s);
    });
    writeMany_('students', docs);
    AUDIT = { accion: 'Registro rápido', seccion: 'students', detalle: (kind === 'atraso' ? 'Atrasos' : 'Inasistencias') + ' de ' + docs.length + ' estudiante(s) (' + fecha + ')' };
    return { registrados: docs.map(function (s) { return String(s.id); }), omitidos: ids.length - docs.length };
  });
}

function puedeFoto_(u) { return !soloRapido_(u) && (tiene_(u, 'editar_fichas') || tiene_(u, 'agregar_entrevistas') || tiene_(u, 'gestionar_usuarios')); }

function carpetaFotos_() {
  const root = rootFolder_();
  const it = root.getFoldersByName('Fotos de estudiantes');
  return it.hasNext() ? it.next() : root.createFolder('Fotos de estudiantes');
}

function subirFoto_(req, u) {
  exigirEspacio_();
  if (!puedeFoto_(u)) fail_('No tiene permiso para cambiar la foto');
  if (!req.base64) fail_('Falta la imagen');
  if (String(req.base64).length > 700000) fail_('La imagen es demasiado grande');
  return conLock_(function () {
    const s = estudianteEnAlcance_(u, req.studentId);
    if (!s) fail_('Estudiante no encontrado');
    const file = carpetaFotos_().createFile(Utilities.newBlob(Utilities.base64Decode(req.base64), 'image/jpeg', 'Foto ' + (s.name || s.id) + '.jpg'));
    if (s.fotoId) { try { DriveApp.getFileById(s.fotoId).setTrashed(true); } catch (e) { /* ya no existe */ } }
    s.fotoId = file.getId(); s.fotoFecha = Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd'); s.fotoPor = u.name;
    // Miniatura pequeña (unos 3 KB) para mostrarla en las listas sin descargar la foto completa
    const mini = String(req.mini || '');
    if (/^data:image\/jpeg;base64,/.test(mini) && mini.length < 16000) s.fotoMini = mini; else delete s.fotoMini;
    putDoc_('students', String(s.id), s);
    AUDIT = { accion: 'Foto del estudiante', seccion: 'students', registro: s.id, detalle: 'Foto actualizada de ' + s.name };
    return { fotoId: s.fotoId, fotoFecha: s.fotoFecha };
  });
}

function quitarFoto_(req, u) {
  if (!puedeFoto_(u)) fail_('No tiene permiso para quitar la foto');
  return conLock_(function () {
    const s = estudianteEnAlcance_(u, req.studentId);
    if (!s) fail_('Estudiante no encontrado');
    if (s.fotoId) { try { DriveApp.getFileById(s.fotoId).setTrashed(true); } catch (e) { /* ya no existe */ } }
    delete s.fotoId; delete s.fotoFecha; delete s.fotoPor; delete s.fotoMini;
    putDoc_('students', String(s.id), s);
    AUDIT = { accion: 'Foto del estudiante', seccion: 'students', registro: s.id, detalle: 'Foto eliminada de ' + s.name };
    return { ok: true };
  });
}

function foto_(req, u) {
  if (soloRapido_(u)) fail_('Su perfil no permite ver fichas');
  const s = estudianteEnAlcance_(u, req.studentId);
  if (!s || !s.fotoId) return { base64: '' };
  if (!cursoPermitido_(u, s.curso)) fail_('El estudiante no pertenece a sus cursos asignados');
  try { return { base64: Utilities.base64Encode(DriveApp.getFileById(s.fotoId).getBlob().getBytes()), mimeType: 'image/jpeg' }; }
  catch (e) { return { base64: '' }; }
}

function esParticipante_(u, r) { return (r.participantes || []).some(function (p) { return p.userId && String(p.userId) === String(u.id); }); }

function organizaReunion_(u, r) { return esAdminT_(u) || tiene_(u, 'editar_fichas') || esAdminTotal_(u) || (r && String(r.creadoPorId) === String(u.id)); }

/** Quien dirige la reunión (la creó): es el único que ve el PIN y registra la asistencia de los demás. */
function dirigeReunion_(u, r) { return !!r && String(r.creadoPorId) === String(u.id); }

function reunionVisible_(u, r) {
  if (r.estado === 'abierta' && !dirigeReunion_(u, r)) { const c = Object.assign({}, r); delete c.pin; return c; }
  return r;
}

function checkReunion_(u, data, existing) {
  data = data || {};
  if (!existing) {
    if (soloRapido_(u) || !(tiene_(u, 'agregar_entrevistas') || tiene_(u, 'editar_fichas') || esAdminT_(u))) fail_('No tiene permiso para iniciar reuniones de nivel');
    return;
  }
  const org = organizaReunion_(u, existing), part = esParticipante_(u, existing);
  if (existing.estado === 'cerrada') {
    // Quien organiza puede reabrirla para corregirla
    if (data.estado === 'abierta' && org) return;
    const claves = Object.keys(data).filter(function (k) { return k !== 'id'; });
    if (claves.some(function (k) { return k !== 'agreements'; })) fail_('La reunión está cerrada: solo se puede marcar el cumplimiento de sus acuerdos.');
    const a = existing.agreements || [], b = data.agreements || [];
    if (a.length !== b.length || a.some(function (x, i) { return String(x.text) !== String(b[i].text); })) fail_('La reunión está cerrada: sus acuerdos no se pueden cambiar, solo marcar.');
    if (!(org || part || tiene_(u, 'agregar_entrevistas'))) fail_('No tiene permiso para marcar estos acuerdos');
    return;
  }
  if (!org && !part) fail_('Solo los participantes de la reunión pueden escribir en ella. Usted puede verla.');
  const cambia = function (k) { return k in data && JSON.stringify(data[k]) !== JSON.stringify(existing[k]); };
  if (['solicitudEliminar', 'cerradaEn'].some(cambia)) fail_('Estos datos los registra el sistema.');
  // La asistencia (presente, justificado, ausente) y el PIN los maneja solo quien dirige, sea o no administrador.
  // Los invitados registran su propia asistencia únicamente con el PIN (acción reunionPin).
  const apagaPin = 'pinActivo' in data && data.pinActivo === false; // al cerrar o reabrir, el PIN se desactiva
  if (!dirigeReunion_(u, existing) && (['participantes', 'pin'].some(cambia) || (cambia('pinActivo') && !apagaPin))) fail_('Solo quien dirige la reunión registra la asistencia y maneja el PIN. Para registrar su asistencia use el PIN que le entrega en la reunión.');
  if (!org && ['estado', 'course', 'creadoPorId'].some(cambia)) fail_('Solo quien organiza la reunión puede cerrarla o cambiar el curso.');
}

/**
 * Ficha de traspaso completada por varias personas a la vez: cada sección guarda la hora de su último cambio (mod)
 * y, al guardar, se conserva la versión más reciente de cada sección. Así nadie borra lo que escribió otra persona.
 */
function mezclaTraspaso_(existing, doc) {
  const prev = existing.secciones || {}, nuevo = doc.secciones || {};
  const out = Object.assign({}, prev);
  Object.keys(nuevo).forEach(function (k) {
    const a = prev[k], b = nuevo[k];
    if (!a || (Number(b && b.mod) || 0) >= (Number(a.mod) || 0)) out[k] = b;
  });
  doc.secciones = out;
}

const REUNION_PLAZO_ELIMINAR_MS = 60 * 60 * 1000;

/** El servidor registra la hora exacta de cierre (no se confía en la hora del equipo). */
function marcaCierreReunion_(existing, doc) {
  if (doc.estado === 'cerrada' && (!existing || existing.estado !== 'cerrada')) doc.cerradaEn = new Date().toISOString();
  if (doc.estado === 'abierta' && existing && existing.estado === 'cerrada') delete doc.cerradaEn;
}

function cierreReunionMs_(r) {
  if (r.cerradaEn) return Date.parse(r.cerradaEn);
  if (r.fechaCierre) return Date.parse(r.fechaCierre + 'T' + (r.horaCierre || '00:00') + ':00-03:00');
  return 0;
}

function puedeEliminarReunion_(u, r) {
  if (!dirigeReunion_(u, r)) fail_('Solo quien inició la reunión puede eliminar su acta.');
  if (r.estado === 'cerrada' && Date.now() - cierreReunionMs_(r) > REUNION_PLAZO_ELIMINAR_MS) fail_('Pasó más de una hora desde el cierre del acta. Para eliminarla debe solicitar la autorización de un administrador indicando el motivo.', 'REQUIERE_AUTORIZACION');
}

function solicitarEliminarReunion_(req, u) {
  const motivo = String(req.motivo || '').trim();
  if (motivo.length < 10) fail_('Explique el motivo de la eliminación (al menos 10 caracteres).');
  return conLock_(function () {
    const r = getDoc_('reuniones', req.id);
    if (!r) fail_('Reunión no encontrada');
    bloqueoArchivo_('reuniones', r, null);
    if (!dirigeReunion_(u, r)) fail_('Solo quien inició la reunión puede solicitar eliminar su acta.');
    if (r.solicitudEliminar && r.solicitudEliminar.estado === 'pendiente') fail_('Ya hay una solicitud pendiente para esta acta.');
    const ahora = Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd HH:mm');
    r.solicitudEliminar = { estado: 'pendiente', por: u.name, porId: String(u.id), motivo: motivo.slice(0, 1000), fecha: ahora };
    putDoc_('reuniones', String(r.id), r);
    // Aviso por correo a los administradores (si tienen correo registrado)
    const admins = readAll_('users').filter(function (x) { return !x.eliminado && x.active !== false && x.email && esAdminT_(x); });
    admins.forEach(function (a) {
      try {
        MailApp.sendEmail({ to: a.email, replyTo: u.email || correoContacto_(), name: nombreRemitente_(),
          subject: 'Solicitud para eliminar un acta de reunión de nivel (' + r.course + ')',
          body: 'Estimado(a) ' + a.name + ':\n\n' + u.name + ' solicita eliminar el acta de la reunión de nivel de ' + r.course + ' del ' + r.fecha + '.\n\nMotivo: ' + motivo + '\n\nPara autorizar o rechazar, ingrese a la plataforma: Reuniones de nivel > Solicitudes de eliminación.\n\nLa solicitud quedó registrada en la bitácora.' });
      } catch (e) { /* el aviso dentro de la plataforma igual queda */ }
    });
    AUDIT = { accion: 'Solicitud de eliminación de acta', seccion: 'reuniones', registro: r.id, detalle: 'Reunión de nivel ' + r.course + ' (' + r.fecha + '). Motivo: ' + motivo.slice(0, 600) };
    return { ok: true, avisados: admins.length };
  });
}

function resolverEliminarReunion_(req, u) {
  if (!esAdminT_(u)) fail_('Solo un administrador puede autorizar la eliminación de un acta.');
  return conLock_(function () {
    const r = getDoc_('reuniones', req.id);
    if (!r) fail_('Reunión no encontrada');
    bloqueoArchivo_('reuniones', r, null);
    const s = r.solicitudEliminar;
    if (!s || s.estado !== 'pendiente') fail_('Esta acta no tiene una solicitud de eliminación pendiente.');
    const comentario = String(req.comentario || '').trim().slice(0, 500);
    if (req.aprobar) {
      delDoc_('reuniones', String(r.id));
      AUDIT = { accion: 'Eliminación de acta autorizada', seccion: 'reuniones', registro: r.id, detalle: 'Reunión de nivel ' + r.course + ' (' + r.fecha + '), solicitada por ' + s.por + '. Motivo: ' + s.motivo + (comentario ? '. Comentario: ' + comentario : '') };
      return { eliminada: true };
    }
    s.estado = 'rechazada'; s.resueltoPor = u.name; s.resueltoEl = Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd HH:mm'); s.comentario = comentario;
    putDoc_('reuniones', String(r.id), r);
    AUDIT = { accion: 'Solicitud de eliminación rechazada', seccion: 'reuniones', registro: r.id, detalle: 'Reunión de nivel ' + r.course + ' (' + r.fecha + '), solicitada por ' + s.por + '. Motivo: ' + s.motivo + (comentario ? '. Respuesta: ' + comentario : '') };
    return { eliminada: false };
  });
}

/** Consulta liviana: reuniones abiertas en las que el funcionario está invitado (para avisarle). */
function reunionesActivas_(req, u) {
  const todas = readAll_('reuniones');
  const solicitudes = esAdminT_(u) ? todas.filter(function (r) { return r.solicitudEliminar && r.solicitudEliminar.estado === 'pendiente'; }).map(function (r) { return { id: r.id, course: r.course, fecha: r.fecha, por: r.solicitudEliminar.por, motivo: r.solicitudEliminar.motivo }; }) : [];
  return { solicitudes: solicitudes, reuniones: todas.filter(function (r) { return r.estado === 'abierta' && esParticipante_(u, r); }).map(function (r) {
    const yo = (r.participantes || []).filter(function (p) { return p.userId && String(p.userId) === String(u.id); })[0] || {};
    return { id: r.id, tipo: r.tipo || '', course: r.course, fecha: r.fecha, hora: r.hora || '', lugar: r.lugar || '', creadoPor: r.creadoPor || '', organiza: String(r.creadoPorId) === String(u.id), presente: !!yo.presente };
  }) };
}

function reunionPin_(req, u) {
  const pin = String(req.pin || '').replace(/\D/g, '');
  if (pin.length !== 6) fail_('El PIN tiene 6 dígitos');
  return conLock_(function () {
    const r = readAll_('reuniones').filter(function (x) { return x.estado === 'abierta' && x.pinActivo && String(x.pin) === pin; })[0];
    if (!r) { Utilities.sleep(800); fail_('PIN no válido, o la reunión ya fue cerrada.'); }
    const hora = Utilities.formatDate(new Date(), 'America/Santiago', 'HH:mm');
    const lista = r.participantes || [];
    const p = lista.filter(function (x) { return x.userId && String(x.userId) === String(u.id); })[0];
    if (p) Object.assign(p, { presente: true, asistencia: 'presente', via: 'pin', hora: hora });
    else lista.push({ id: 'u' + u.id, userId: String(u.id), nombre: u.name, cargo: u.customRole || u.role || '', presente: true, asistencia: 'presente', via: 'pin', hora: hora });
    r.participantes = lista;
    putDoc_('reuniones', String(r.id), r);
    AUDIT = { accion: 'Asistencia con PIN', seccion: 'reuniones', registro: r.id, detalle: u.name + ' en la reunión de nivel de ' + r.course + ' (' + r.fecha + ')' };
    return { reunionId: r.id, course: r.course, fecha: r.fecha };
  });
}

const ARCHIVABLES = ['interventions', 'nursings', 'observations', 'reports', 'studentPlans', 'evidences', 'coursePlans', 'dia', 'traspasos', 'riesgos', 'reuniones'];

const POR_ANIO = ['dia', 'traspasos', 'riesgos'];

function espacioCfg_() {
  const c = (getDoc_('variables', 'main') || {}).espacioDrive || {};
  return { aviso: Number(c.aviso) || 80, bloqueo: Number(c.bloqueo) || 95, bloqueoManual: !!c.bloqueoManual };
}

function espacioMedido_(forzar) {
  const cache = CacheService.getScriptCache();
  if (!forzar) { const t = cache.get('espacio_drive'); if (t) return JSON.parse(t); }
  let usado = 0, limite = 0;
  try { usado = DriveApp.getStorageUsed(); limite = DriveApp.getStorageLimit(); } catch (e) { /* sin dato */ }
  const r = { usado: usado, limite: limite, pct: limite > 0 ? Math.round(usado / limite * 1000) / 10 : null, medido: Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd HH:mm') };
  cache.put('espacio_drive', JSON.stringify(r), 600);
  return r;
}

function avisarEspacio_(m, cfg, critico) {
  const props = PropertiesService.getScriptProperties();
  const ult = Number(props.getProperty('ESPACIO_AVISO_MS') || 0);
  if (Date.now() - ult < (critico ? 24 : 168) * 3600 * 1000) return; // como máximo 1 correo por día (crítico) o por semana
  props.setProperty('ESPACIO_AVISO_MS', String(Date.now()));
  const mails = readAll_('users').filter(function (x) { return !x.eliminado && x.active !== false && x.email && esAdminT_(x); }).map(function (x) { return x.email; });
  if (!mails.length) return;
  const gb = function (b) { return (b / 1073741824).toFixed(1) + ' GB'; };
  try {
    MailApp.sendEmail({ to: mails.join(','), name: nombreRemitente_(), replyTo: correoContacto_(), subject: (critico ? 'URGENTE: ' : '') + 'Espacio de Drive de la plataforma al ' + m.pct + ' %',
      body: 'El espacio de Drive de la cuenta de la plataforma está en ' + m.pct + ' % (' + gb(m.usado) + ' de ' + gb(m.limite) + ').\n\n' +
        (critico ? 'Se bloquearon las subidas de archivos para proteger los datos. Los registros de texto siguen funcionando.\n\n' : 'Al llegar al ' + cfg.bloqueo + ' % se bloquearán las subidas de archivos.\n\n') +
        'Qué hacer: vacíe la papelera de Drive, elimine respaldos antiguos de años cerrados que ya estén guardados en otro lugar y archivos que no se usen, o solicite más espacio al administrador de Google del SLEP.\n' +
        'Puede ver y ajustar el espacio en Administración > Almacenamiento.' });
  } catch (e) { /* no crítico */ }
}

function exigirEspacio_() {
  const cfg = espacioCfg_();
  if (cfg.bloqueoManual) fail_('Las subidas de archivos están pausadas por el administrador por el espacio de Drive. Los registros de texto siguen funcionando.', 'ESPACIO');
  const m = espacioMedido_(false);
  if (m.pct === null) return;
  if (m.pct >= cfg.bloqueo) {
    avisarEspacio_(m, cfg, true);
    fail_('El espacio de Drive está casi lleno (' + m.pct + ' %). Para proteger los datos, las subidas de archivos están bloqueadas hasta liberar espacio. Avise a un administrador. Los registros de texto siguen funcionando.', 'ESPACIO');
  }
  if (m.pct >= cfg.aviso) avisarEspacio_(m, cfg, false);
}

function espacio_(req, u) {
  if (!esAdminT_(u)) fail_('Solo un administrador puede ver el espacio de Drive');
  if (req.config) {
    const aviso = Math.max(50, Math.min(98, parseInt(req.config.aviso, 10) || 80));
    const bloqueo = Math.max(aviso + 1, Math.min(99, parseInt(req.config.bloqueo, 10) || 95));
    conLock_(function () {
      const v = getDoc_('variables', 'main') || { id: 'main' };
      v.espacioDrive = { aviso: aviso, bloqueo: bloqueo, bloqueoManual: !!req.config.bloqueoManual };
      putDoc_('variables', 'main', v);
      AUDIT = { accion: 'Configuración de espacio de Drive', seccion: 'variables', registro: 'main', detalle: 'Aviso ' + aviso + ' %, bloqueo ' + bloqueo + ' %, subidas pausadas: ' + (req.config.bloqueoManual ? 'sí' : 'no') };
    });
  }
  const m = espacioMedido_(true);
  const cfg = espacioCfg_();
  if (m.pct !== null && m.pct >= cfg.aviso) avisarEspacio_(m, cfg, m.pct >= cfg.bloqueo);
  return Object.assign({}, m, { cfg: cfg });
}

function bloqueoArchivo_(col, existing, data) {
  if (ARCHIVABLES.indexOf(col) < 0) return;
  if (existing && existing.anioArchivo) fail_('Este registro pertenece al año escolar ' + existing.anioArchivo + ', que está cerrado y archivado: solo se puede consultar.', 'ARCHIVADO');
  if (data && data.anioArchivo && !(existing && existing.anioArchivo)) fail_('No se puede marcar un registro como archivado desde la página.');
}

/**
 * Lee el texto de una página escaneada (imagen JPEG) con el reconocimiento de Google Drive.
 * Sirve para reconocer al estudiante en cartas de compromiso escaneadas. La imagen temporal se borra.
 */
function ocrPagina_(req, u) {
  if (soloRapido_(u)) fail_('Su perfil no permite subir documentos');
  if (!req.base64) fail_('Falta la imagen de la página');
  const blob = Utilities.newBlob(Utilities.base64Decode(req.base64), 'image/jpeg', 'ocr_pagina.jpg');
  const file = DriveApp.createFile(blob);
  try { return { texto: textoOcr_(file).slice(0, 6000) }; }
  finally { try { file.setTrashed(true); } catch (e) { /* no crítico */ } }
}

/** Equipo PIE: perfil o cargo del Programa de Integración. Junto a los administrativos, son los únicos que modifican el trabajo PIE. */
function puedePie_(u) { return esAdminT_(u) || /\bPIE\b|inclusi[oó]n|integraci[oó]n/i.test(String(u.role || '') + ' ' + String(u.customRole || '')); }

/** ¿El registro es del área PIE? Los planes sin área (antiguos) se consideran PIE; los respaldos generales no. */
function esPie_(col, data, existing) {
  const d = data || {}, e = existing || {};
  if (col === 'reports') return (d.area || e.area || 'PIE') === 'PIE' || e.area === 'PIE';
  return d.area === 'PIE' || e.area === 'PIE';
}

const GROQ_MODELS = ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'llama-3.1-8b-instant'];

function groqKeys_() {
  const props = PropertiesService.getScriptProperties();
  let list = [];
  try { list = JSON.parse(props.getProperty('GROQ_API_KEYS') || '[]'); } catch (e) { list = []; }
  const legacy = props.getProperty('GROQ_API_KEY');
  if (legacy) {
    if (!list.some(function (k) { return k.key === legacy; })) list.unshift({ id: 'k_principal', key: legacy, label: 'Clave principal', added: '' });
    props.setProperty('GROQ_API_KEYS', JSON.stringify(list));
    props.deleteProperty('GROQ_API_KEY');
  }
  return list;
}

function saveGroqKeys_(list) { PropertiesService.getScriptProperties().setProperty('GROQ_API_KEYS', JSON.stringify(list)); }

function keyState_(id) { return CacheService.getScriptCache().get('groq_' + id) || ''; }

function iaClaves_(req, u) {
  if (!esAdminT_(u)) fail_('No tiene permiso para configurar el sistema');
  return { keys: groqKeys_().map(function (k, i) {
    return { id: k.id, label: k.label || ('Clave ' + (i + 1)), fin: String(k.key).slice(-4), added: k.added || '', usos: k.usos || 0, ultimoUso: k.ultimoUso || '', estado: keyState_(k.id) || 'disponible' };
  }) };
}

function iaClaveAgregar_(req, u) {
  if (!esAdminT_(u)) fail_('No tiene permiso para configurar el sistema');
  const key = String(req.key || '').trim();
  if (!/^gsk_[A-Za-z0-9]{20,}$/.test(key)) fail_('La clave no parece una API Key de Groq (debe comenzar con gsk_).');
  return conLock_(function () {
    const list = groqKeys_();
    if (list.some(function (k) { return k.key === key; })) fail_('Esa clave ya está registrada.');
    list.push({ id: 'k_' + Utilities.getUuid().slice(0, 8), key: key, label: String(req.label || '').trim().slice(0, 60) || ('Clave ' + (list.length + 1)), added: Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd') });
    saveGroqKeys_(list);
    AUDIT = { accion: 'Configuración', seccion: 'ia', detalle: 'Agregó una API Key de IA terminada en ' + key.slice(-4) + ' (total: ' + list.length + ')' };
    return { configured: true, total: list.length };
  });
}

function iaClaveQuitar_(req, u) {
  if (!esAdminT_(u)) fail_('No tiene permiso para configurar el sistema');
  return conLock_(function () {
    const list = groqKeys_();
    const k = list.filter(function (x) { return x.id === req.id; })[0];
    if (!k) fail_('Clave no encontrada');
    saveGroqKeys_(list.filter(function (x) { return x.id !== req.id; }));
    AUDIT = { accion: 'Configuración', seccion: 'ia', detalle: 'Quitó la API Key terminada en ' + String(k.key).slice(-4) };
    return { total: list.length - 1 };
  });
}

function ai_(req, u) {
  if (soloRapido_(u)) fail_('Su perfil no permite usar la IA');
  AUDIT = { accion: 'Uso de IA', seccion: 'ia', detalle: req.motivo ? String(req.motivo).slice(0, 200) : 'Consulta de ' + (req.json ? 'generación de plan o medidas' : 'redacción de texto') };
  const keys = groqKeys_();
  if (!keys.length) fail_('Falta la API Key de IA. Configúrela en Administración.');
  const cache = CacheService.getScriptCache();
  // Se prueban las claves en orden; las que agotaron su cuota hace poco quedan al final
  const orden = keys.filter(function (k) { return !keyState_(k.id); }).concat(keys.filter(function (k) { return !!keyState_(k.id); }));
  let last = '', agotadas = 0, invalidas = 0;
  for (let i = 0; i < orden.length; i++) {
    const r = aiConClave_(req, orden[i].key);
    if (r.ok) {
      try {
        const list = groqKeys_();
        list.forEach(function (k) { if (k.id === orden[i].id) { k.usos = (k.usos || 0) + 1; k.ultimoUso = Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd HH:mm'); } });
        saveGroqKeys_(list);
        cache.remove('groq_' + orden[i].id);
      } catch (e) { /* no crítico */ }
      if (i > 0) AUDIT.detalle += ' (con la clave de respaldo "' + (orden[i].label || '') + '")';
      return r.out;
    }
    if (r.code === 429) { agotadas++; cache.put('groq_' + orden[i].id, 'cuota agotada', Math.min(21600, Math.max(60, r.retry || 300))); continue; }
    if (r.code === 401 || r.code === 403) { invalidas++; cache.put('groq_' + orden[i].id, 'no válida', 21600); continue; }
    last = r.error || last;
  }
  if (invalidas === orden.length) fail_('Ninguna API Key de IA es válida. Revíselas en Administración.');
  if (agotadas && agotadas + invalidas === orden.length) fail_('Las ' + orden.length + ' API Keys de IA alcanzaron su límite de uso. Espere unos minutos o agregue otra clave en Administración.');
  fail_(last || 'No fue posible obtener respuesta de la IA.');
}

/** Una consulta a Groq con una clave. Devuelve { ok, out } o { ok: false, code, retry, error }. */
function aiConClave_(req, key) {
  let last = '';
  for (let k = 0; k < GROQ_MODELS.length; k++) {
    const body = { model: GROQ_MODELS[k], temperature: 0.4, messages: [] };
    if (req.json) {
      body.response_format = { type: 'json_object' };
      body.messages.push({ role: 'system', content: 'Responde únicamente con un objeto JSON válido, sin texto adicional ni bloques de código.' });
    }
    body.messages.push({ role: 'user', content: String(req.prompt || '').slice(0, 24000) });
    const res = UrlFetchApp.fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + key }, payload: JSON.stringify(body)
    });
    const code = res.getResponseCode();
    let d = {};
    try { d = JSON.parse(res.getContentText()); } catch (e) { /* respuesta vacía */ }
    if (code === 401 || code === 403) return { ok: false, code: code };
    if (code === 429) {
      const h = res.getHeaders() || {};
      return { ok: false, code: 429, retry: parseInt(h['retry-after'] || h['Retry-After'] || '0', 10) || 300 };
    }
    if (code >= 300) { last = (d.error && d.error.message) || ('Error ' + code); continue; }
    let text = String((((d.choices || [])[0] || {}).message || {}).content || '').trim();
    if (!req.json) return { ok: true, out: { text: text } };
    text = text.replace(/```json|```/g, '').trim();
    const m = text.match(/\{[\s\S]*\}/);
    if (m) text = m[0];
    try { return { ok: true, out: { json: JSON.parse(text) } }; }
    catch (e) {
      try { return { ok: true, out: { json: JSON.parse(text.replace(/[\u0000-\u001F]+/g, ' ')) } }; }
      catch (e2) { last = 'La IA respondió en un formato no válido.'; }
    }
  }
  return { ok: false, code: 0, error: last };
}

const CONVERTIBLES_ = ['application/msword', 'application/vnd.oasis.opendocument.text', 'application/rtf', 'text/rtf'];

/** Convierte un archivo de Drive a Word o PDF (pasando por un Documento de Google temporal si hace falta). */
function aFormato_(f, mime) {
  const mt = f.getMimeType();
  if (mt === mime) return f.getBlob();
  if (mt === MimeType.GOOGLE_DOCS) return exportarDrive_(f.getId(), mime);
  if (mime === MimeType.PDF && mt.indexOf('image/') === 0) return f.getBlob().getAs(MimeType.PDF);
  const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + f.getId() + '/copy?fields=id', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ name: 'tmp ' + f.getName(), mimeType: MimeType.GOOGLE_DOCS, parents: [rootFolder_().getId()] })
  });
  if (res.getResponseCode() >= 300) fail_('Este archivo no se pudo convertir (error ' + res.getResponseCode() + ').');
  const tmpId = JSON.parse(res.getContentText()).id;
  try { return exportarDrive_(tmpId, mime); }
  finally { try { DriveApp.getFileById(tmpId).setTrashed(true); } catch (e) { /* no crítico */ } }
}

/** Descarga de un documento en el formato elegido: 'pdf' o 'docx'. */
function exportarDocumento_(req, u) {
  if (soloRapido_(u)) fail_('Su perfil no permite ver documentos');
  const ev = evidenciaVisible_(u, req.id);
  if (!ev || ev.storage !== 'drive') fail_('Documento no encontrado');
  const f = DriveApp.getFileById(ev.driveId);
  const pdf = req.formato === 'pdf';
  const blob = aFormato_(f, pdf ? MimeType.PDF : DOCX_MIME);
  const nombre = String(ev.fileName || f.getName()).replace(/\.\w{2,5}$/, '') + (pdf ? '.pdf' : '.docx');
  AUDIT = { accion: 'Descarga de archivo', seccion: 'evidences', registro: req.id, detalle: nombre };
  return { base64: Utilities.base64Encode(blob.getBytes()), mimeType: pdf ? MimeType.PDF : DOCX_MIME, fileName: nombre };
}

/** Crea un documento nuevo (desde un modelo) en la carpeta del estudiante, como Word. */
function crearDocumento_(req, u) {
  exigirEspacio_();
  if (req.area === 'PIE' ? !puedePie_(u) : !puedeEditarDocs_(u)) fail_('No tiene permiso para crear documentos en esta área');
  const s = estudianteEnAlcance_(u, req.studentId);
  if (!s) fail_('Estudiante no encontrado');
  const folder = carpetaEstudiante_({ course: req.curso || s.curso, studentName: req.studentName || s.name });
  const nombre = String(req.nombre || 'Documento').replace(/[\\/:*?"<>|]/g, '-').replace(/\.docx$/i, '') + '.docx';
  // Si se creó desde un modelo, se usa su formato institucional (encabezado, pie, logos)
  let base = null;
  if (req.modeloId) { const m = evidenciaVisible_(u, req.modeloId, true); if (m && m.driveId) { try { base = DriveApp.getFileById(m.driveId); } catch (e) { base = null; } } }
  const nuevo = folder.createFile(docxConBase_(String(req.html || ''), nombre, base, folder.getId()));
  AUDIT = { accion: 'Creación de documento', seccion: 'evidences', detalle: nombre + ' de ' + (req.studentName || s.name) };
  return { fileId: nuevo.getId(), url: nuevo.getUrl(), fileName: nombre };
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function exportarDrive_(id, mime) {
  const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=' + encodeURIComponent(mime), { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) fail_('No se pudo convertir el documento (error ' + res.getResponseCode() + ').');
  return res.getBlob();
}

/** ¿El archivo está dentro de la carpeta del sistema (o de alguna subcarpeta)? */
function enArchivo_(file) {
  const rootId = rootFolder_().getId();
  const pend = [], vistos = {};
  const ps = file.getParents(); while (ps.hasNext()) pend.push(ps.next());
  for (let n = 0; n < 40 && pend.length; n++) {
    const p = pend.shift();
    if (p.getId() === rootId) return true;
    if (vistos[p.getId()]) continue;
    vistos[p.getId()] = true;
    const up = p.getParents(); while (up.hasNext()) pend.push(up.next());
  }
  return false;
}

function carpetaEstudiante_(ev) {
  const root = rootFolder_();
  const name = String((ev.course || 'Sin curso') + ' - ' + (ev.studentName || 'Estudiante')).replace(/[\\/]/g, '-').slice(0, 120);
  const it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
}

function puedeEditarDocs_(u) { return tiene_(u, 'editar_fichas') || tiene_(u, 'gestionar_usuarios') || tiene_(u, 'configurar_sistema') || u.role === 'Equipo PIE'; }

/**
 * Guarda una versión editada de un documento (HTML del editor -> Word .docx) en el archivo del sistema.
 * El archivo anterior nunca se modifica: queda en el historial de versiones del registro.
 */
function guardarDocumento_(req, u) {
  exigirEspacio_();
  const ev = evidenciaVisible_(u, req.id);
  if (!ev) fail_('Documento no encontrado');
  if (ev.area === 'PIE' ? !puedePie_(u) : !puedeEditarDocs_(u)) fail_('No tiene permiso para editar este documento');
  const html = String(req.html || '');
  if (!html.trim()) fail_('El documento está vacío');
  const folder = carpetaEstudiante_(ev);
  const base = String(ev.fileName || 'documento').replace(/\.(docx?|pdf|odt)$/i, '').replace(/ \(editado [^)]*\)$/, '');
  const fecha = Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd HH.mm');
  const nombre = base + ' (editado ' + fecha + ').docx';
  // Se conserva el encabezado, el pie y los logos del documento que se está editando
  let original = null;
  try { original = DriveApp.getFileById(ev.driveId); } catch (e) { original = null; }
  const nuevo = folder.createFile(docxConBase_(html, nombre, original, folder.getId()));
  return conLock_(function () {
    const cur = getDoc_('evidences', req.id);
    bloqueoArchivo_('evidences', cur, null);
    const versiones = (cur.versiones || []).concat([{ driveId: cur.driveId, fileName: cur.fileName, url: cur.url, fecha: cur.fechaEdicion || cur.date || '', por: cur.editadoPor || cur.uploadedBy || '' }]);
    const doc = Object.assign({}, cur, { driveId: nuevo.getId(), url: nuevo.getUrl(), fileName: nombre, mimeType: DOCX_MIME, versiones: versiones, editadoPor: u.name, fechaEdicion: Utilities.formatDate(new Date(), 'America/Santiago', "yyyy-MM-dd'T'HH:mm"), archivado: true });
    putDoc_('evidences', req.id, doc);
    AUDIT = { accion: 'Edición de documento', seccion: 'evidences', registro: req.id, detalle: nombre + ' de ' + (cur.studentName || '') + ' (versión ' + (versiones.length + 1) + ')' };
    return doc;
  });
}

/** Copia un archivo de Drive como Documento de Google (temporal). Devuelve su id. */
function copiarComoGdoc_(f) {
  if (f.getMimeType() === MimeType.GOOGLE_DOCS) return f.makeCopy('tmp ' + f.getName(), rootFolder_()).getId();
  const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + f.getId() + '/copy?fields=id', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify({ name: 'tmp ' + f.getName(), mimeType: MimeType.GOOGLE_DOCS, parents: [rootFolder_().getId()] })
  });
  if (res.getResponseCode() >= 300) fail_('Este archivo no se pudo convertir (error ' + res.getResponseCode() + ').');
  return JSON.parse(res.getContentText()).id;
}

/** HTML -> Documento de Google temporal. Devuelve su id. */
function htmlAGdoc_(html, nombre, folderId) {
  const boundary = 'b' + Utilities.getUuid().replace(/-/g, '');
  const meta = JSON.stringify({ name: 'tmp ' + nombre, mimeType: MimeType.GOOGLE_DOCS, parents: [folderId || rootFolder_().getId()] });
  const doc = /<html[\s>]/i.test(html) ? html : '<html><head><meta charset="utf-8"></head><body>' + html + '</body></html>';
  const body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + boundary +
    '\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n' + doc + '\r\n--' + boundary + '--';
  const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'post', contentType: 'multipart/related; boundary=' + boundary, payload: Utilities.newBlob(body).getBytes(),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) fail_('No se pudo crear el documento Word (error ' + res.getResponseCode() + ').');
  return JSON.parse(res.getContentText()).id;
}

const BASES_WORD_ = [DOCX_MIME, 'application/msword', 'application/vnd.oasis.opendocument.text', 'application/rtf', 'text/rtf'];

/**
 * HTML -> Word respetando el formato institucional del documento base: encabezado, pie de página,
 * logos, márgenes y tamaño de hoja se conservan; solo se reemplaza el contenido del cuerpo.
 */
function docxConBase_(html, nombre, baseFile, folderId) {
  if (!baseFile || (baseFile.getMimeType() !== MimeType.GOOGLE_DOCS && BASES_WORD_.indexOf(baseFile.getMimeType()) < 0)) return htmlADocx_(html, nombre, folderId);
  const baseId = copiarComoGdoc_(baseFile);
  const nuevoId = htmlAGdoc_(html, nombre, folderId);
  try {
    const target = DocumentApp.openById(baseId), src = DocumentApp.openById(nuevoId);
    const tb = target.getBody(), sb = src.getBody();
    tb.clear();
    const T = DocumentApp.ElementType;
    for (let i = 0; i < sb.getNumChildren(); i++) {
      const e = sb.getChild(i).copy(), t = e.getType();
      if (t === T.PARAGRAPH) tb.appendParagraph(e);
      else if (t === T.TABLE) tb.appendTable(e);
      else if (t === T.LIST_ITEM) tb.appendListItem(e);
      else if (t === T.PAGE_BREAK) tb.appendPageBreak(e);
      else if (t === T.HORIZONTAL_RULE) tb.appendHorizontalRule();
    }
    // El párrafo vacío que deja clear() al inicio
    try { const p0 = tb.getChild(0); if (tb.getNumChildren() > 1 && p0.getType() === T.PARAGRAPH && !p0.asParagraph().getText() && !p0.asParagraph().getNumChildren()) p0.removeFromParent(); } catch (e) { /* no crítico */ }
    target.saveAndClose();
    return exportarDrive_(baseId, DOCX_MIME).setName(nombre);
  } finally {
    [baseId, nuevoId].forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* no crítico */ } });
  }
}

/** HTML -> Word (.docx): crea un Documento de Google temporal, lo exporta como Word y lo borra. */
function htmlADocx_(html, nombre, folderId) {
  const boundary = 'b' + Utilities.getUuid().replace(/-/g, '');
  const meta = JSON.stringify({ name: 'tmp ' + nombre, mimeType: MimeType.GOOGLE_DOCS, parents: [folderId || rootFolder_().getId()] });
  const doc = /<html[\s>]/i.test(html) ? html : '<html><head><meta charset="utf-8"></head><body>' + html + '</body></html>';
  const body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + boundary +
    '\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n' + doc + '\r\n--' + boundary + '--';
  const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'post', contentType: 'multipart/related; boundary=' + boundary, payload: Utilities.newBlob(body).getBytes(),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) fail_('No se pudo crear el documento Word (error ' + res.getResponseCode() + ').');
  const tmpId = JSON.parse(res.getContentText()).id;
  try { return exportarDrive_(tmpId, DOCX_MIME).setName(nombre); }
  finally { try { DriveApp.getFileById(tmpId).setTrashed(true); } catch (e) { /* no crítico */ } }
}

/** Descarga de informes en Word: recibe el HTML del informe y devuelve el .docx. */
function convertirWord_(req, u) {
  if (soloRapido_(u)) fail_('Su perfil no permite descargar informes');
  const nombre = String(req.nombre || 'informe').replace(/[\\/:*?"<>|]/g, '-').replace(/\.pdf$/i, '') + '.docx';
  const blob = htmlADocx_(String(req.html || ''), nombre);
  AUDIT = { accion: 'Descarga de informe', seccion: 'informes', detalle: nombre + ' (Word)' };
  return { base64: Utilities.base64Encode(blob.getBytes()), fileName: nombre, mimeType: DOCX_MIME };
}

/** Copia documentos vinculados al archivo del sistema, para que no dependan de carpetas personales. */
function archivarDocumentos_(req, u) {
  exigirEspacio_();
  if (!puedeEditarDocs_(u)) fail_('No tiene permiso para archivar documentos');
  const inicio = Date.now(), hechos = [], errores = [];
  (req.ids || []).slice(0, 60).forEach(function (id) {
    if (Date.now() - inicio > 240000) return;
    const ev = evidenciaVisible_(u, id, true);
    if (!ev || ev.storage !== 'drive' || !ev.driveId || ev.archivado) return;
    if (ev.area === 'PIE' && !puedePie_(u)) { errores.push({ id: id, error: 'Documento PIE: solo el Equipo PIE o un administrativo puede archivarlo' }); return; }
    try {
      const f = DriveApp.getFileById(ev.driveId);
      if (enArchivo_(f)) { hechos.push({ id: id, driveId: ev.driveId, url: ev.url }); return; }
      const copia = f.makeCopy(f.getName(), carpetaEstudiante_(ev));
      hechos.push({ id: id, driveId: copia.getId(), url: copia.getUrl(), origenId: ev.driveId });
    } catch (e) { errores.push({ id: id, error: String(e.message || e) }); }
  });
  conLock_(function () {
    hechos.forEach(function (h) {
      const cur = getDoc_('evidences', h.id);
      if (cur) putDoc_('evidences', h.id, Object.assign(cur, { driveId: h.driveId, url: h.url, archivado: true, origenId: h.origenId || cur.origenId || '' }));
    });
  });
  AUDIT = { accion: 'Archivo de documentos', seccion: 'evidences', detalle: hechos.length + ' documentos copiados al archivo del sistema' + (errores.length ? ', ' + errores.length + ' con error' : '') };
  return { archivados: hechos.length, errores: errores, ids: hechos.map(function (h) { return h.id; }) };
}

function vacio_(v) {
  if (v === undefined || v === null || v === '') return true;
  if (Array.isArray(v)) return !v.length;
  if (typeof v === 'object') return !Object.keys(v).length;
  return false;
}

/**
 * Complementa un registro SIN perder nada: lo que ya existe se conserva siempre;
 * solo se agrega lo que falta (campos vacíos y elementos de listas con identificador que no estaban).
 * ctr.n cuenta cuántas cosas se agregaron.
 */
function completar_(cur, inc, ctr, omitir) {
  if (Array.isArray(cur) && Array.isArray(inc)) {
    const out = cur.slice(), ids = {}, llaves = {};
    cur.forEach(function (x) { if (x && typeof x === 'object' && x.id !== undefined) ids[String(x.id)] = 1; else llaves[JSON.stringify(x)] = 1; });
    inc.forEach(function (x) {
      if (!(x && typeof x === 'object')) return; // listas de textos (permisos, etiquetas): no se tocan
      const dup = x.id !== undefined ? ids[String(x.id)] : llaves[JSON.stringify(x)];
      if (!dup) { out.push(x); ctr.n++; }
    });
    return out;
  }
  if (cur && inc && typeof cur === 'object' && typeof inc === 'object' && !Array.isArray(cur) && !Array.isArray(inc)) {
    const out = Object.assign({}, cur);
    Object.keys(inc).forEach(function (k) {
      if (omitir && omitir.indexOf(k) >= 0) return;
      if (vacio_(out[k])) { if (!vacio_(inc[k])) { out[k] = inc[k]; ctr.n++; } }
      else out[k] = completar_(out[k], inc[k], ctr);
    });
    return out;
  }
  return cur;
}

function registrarEvento_(req, u) {
  if (!(tiene_(u, 'registro_rapido') || tiene_(u, 'agregar_entrevistas') || tiene_(u, 'editar_fichas'))) fail_('No tiene permiso para registrar');
  const kind = req.kind;
  if (['anotacion', 'atraso', 'inasistencia', 'entrevista', 'enfermeria'].indexOf(kind) < 0) fail_('Tipo de registro no válido');
  if (kind === 'entrevista') return entrevistaRapida_(req, u);
  if (kind === 'enfermeria') {
    const motivoE = String(req.reason || '').trim().slice(0, 300), interv = String(req.intervention || '').trim().slice(0, 2000);
    if (!motivoE || !interv) fail_('Debe ingresar motivo e intervención');
    return conLock_(function () {
      const s = estudianteEnAlcance_(u, req.studentId);
      if (!s) fail_('Estudiante no encontrado');
      if (!cursoPermitido_(u, s.curso)) fail_('El estudiante no pertenece a sus cursos asignados');
      const fechaE = String(req.date || '').slice(0, 10) || Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd');
      const idE = Date.now();
      const docE = { id: idE, studentId: s.id, date: fechaE, reason: motivoE, intervention: interv, observation: String(req.observation || '').trim().slice(0, 2000), professional: u.name, professionalId: u.id };
      const ac = req.accidente;
      if (ac && typeof ac === 'object') {
        docE.accidente = { seguro: ['si', 'no'].indexOf(ac.seguro) >= 0 ? ac.seguro : '', archivo: ac.archivo && ac.archivo.fileId ? { fileId: String(ac.archivo.fileId).slice(0, 80), url: String(ac.archivo.url || '').slice(0, 300), nombre: String(ac.archivo.nombre || '').slice(0, 150), fecha: fechaE } : null, declaracion: ac.declaracion && typeof ac.declaracion === 'object' ? ac.declaracion : null, registradoPor: u.name };
      }
      putDoc_('nursings', String(idE), docE);
      AUDIT = { accion: 'Registro rápido', seccion: 'nursings', registro: s.id, detalle: 'Enfermería de ' + s.name + ' (' + fechaE + ')' };
      return { ok: true, id: idE };
    });
  }
  return conLock_(function () {
    const s = estudianteEnAlcance_(u, req.studentId);
    if (!s) fail_('Estudiante no encontrado');
    if (!cursoPermitido_(u, s.curso)) fail_('El estudiante no pertenece a sus cursos asignados');
    const fecha = String(req.date || '').slice(0, 10) || Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd');
    if (kind === 'anotacion') {
      const texto = String(req.detail || '').trim();
      if (!texto) fail_('Escriba el detalle de la anotación');
      const tipo = req.tipo === 'Positiva' ? 'Positiva' : 'Negativa';
      putDoc_('interventions', String(Date.now()), {
        id: Date.now(), studentId: s.id, studentName: s.name, date: fecha, type: 'Acción Estudiantil (Anotación)',
        professional: u.name, professionalId: u.id, background: 'Anotación ' + tipo.toLowerCase() + ': ' + texto,
        anotacion: { tipo: tipo }, isPrivate: false, sharedWith: [], agreements: []
      });
    } else {
      const field = kind === 'atraso' ? 'atrasos' : 'inasistencias';
      s[field] = (parseInt(s[field], 10) || 0) + 1;
      // Una inasistencia también suma al mes correspondiente (así el total y los meses siempre coinciden)
      const mesNum = parseInt(fecha.slice(5, 7), 10);
      if (kind === 'inasistencia' && mesNum >= 3) { const mk = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'][mesNum - 1]; s.inasistenciasMensuales = Object.assign({}, s.inasistenciasMensuales || {}); s.inasistenciasMensuales[mk] = (parseInt(s.inasistenciasMensuales[mk], 10) || 0) + 1; }
      s.registroAsistencia = (s.registroAsistencia || []).concat([{ fecha: fecha, tipo: kind, detalle: String(req.detail || ''), por: u.name }]);
      putDoc_('students', String(s.id), s);
    }
    AUDIT = { accion: 'Registro rápido', seccion: 'students', registro: s.id, detalle: { anotacion: 'Anotación', atraso: 'Atraso', inasistencia: 'Inasistencia' }[kind] + ' de ' + s.name + ' (' + fecha + ')' };
    return { ok: true, atrasos: s.atrasos || 0, inasistencias: s.inasistencias || 0 };
  });
}

/**
 * Entrevista (mismo formato en la ficha y en el registro rápido).
 * Guarda entrevistadores, participantes, red de apoyo, acuerdos con responsable y plazo, y próxima entrevista.
 * Los teléfonos y correos de los entrevistados quedan guardados en la ficha del estudiante para la próxima vez.
 */
function entrevistaRapida_(req, u) {
  const tipo = String(req.tipoEntrevista || 'Entrevista Estudiante').trim().slice(0, 80);
  if (/protocolo|carta/i.test(tipo)) fail_('Los protocolos y las cartas se registran desde la ficha del estudiante');
  const motivo = String(req.motivo || '').trim();
  if (!motivo) fail_('Escriba el motivo de la entrevista');
  const txt = function (v, n) { return String(v || '').trim().slice(0, n || 200); };
  return conLock_(function () {
    const s = estudianteEnAlcance_(u, req.studentId);
    if (!s) fail_('Estudiante no encontrado');
    if (!cursoPermitido_(u, s.curso)) fail_('El estudiante no pertenece a sus cursos asignados');
    let previa = null;
    if (req.id) {
      previa = getDoc_('interventions', req.id);
      if (!previa) fail_('Entrevista no encontrada');
      bloqueoArchivo_('interventions', previa, null);
      if (!tiene_(u, 'editar_fichas') && String(previa.professionalId) !== String(u.id)) fail_('Solo quien registró la entrevista o un funcionario con permiso de edición puede modificarla');
    }
    const fecha = String(req.date || '').slice(0, 10) || Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd');
    const participantes = (req.participantes || []).slice(0, 30).map(function (p) { return { tipo: txt(p.tipo, 40), nombre: txt(p.nombre, 120), relacion: txt(p.relacion, 80), correo: txt(p.correo, 120).toLowerCase(), telefono: txt(p.telefono, 40) }; }).filter(function (p) { return p.nombre; });
    const apoyo = (req.apoyo || []).slice(0, 20).map(function (p) { return { id: txt(p.id, 40), name: txt(p.name, 120), cargo: txt(p.cargo, 80) }; }).filter(function (p) { return p.name; });
    const red = req.red && txt(req.red.institucion) ? { institucion: txt(req.red.institucion, 150), tipo: txt(req.red.tipo, 80), correo: txt(req.red.correo, 120).toLowerCase(), telefono: txt(req.red.telefono, 40) } : null;
    const acuerdos = (req.acuerdos || []).slice(0, 20).map(function (a) {
      const prev = previa && (previa.agreements || []).filter(function (x) { return x.text === a.text; })[0];
      // Se conservan las marcas ya hechas (fecha de cumplimiento, avisos enviados) cuando se edita la entrevista
      return Object.assign({}, prev || {}, { text: txt(a.text, 600), progress: (prev && prev.progress) || 'No Iniciado', responsable: txt(a.responsable, 120), responsableId: txt(a.responsableId, 40), plazo: txt(a.plazo, 10), plazoTipo: a.plazoTipo === 'mes' ? 'mes' : 'dia',
        familia: !!a.familia, correo: a.familia ? txt(a.correo, 120).toLowerCase() : '', avisado: (prev && prev.avisado) || '' });
    }).filter(function (a) { return a.text; });
    const proxima = req.proxima && req.proxima.fecha ? { fecha: txt(req.proxima.fecha, 10), hora: txt(req.proxima.hora, 5), con: txt(req.proxima.con, 150), lugar: txt(req.proxima.lugar, 120) } : null;
    // Texto legible (para listados, informes y compatibilidad)
    const partes = [];
    if (participantes.length) partes.push('Participantes: ' + participantes.map(function (p) { return p.nombre + (p.relacion ? ' (' + p.relacion + ')' : p.tipo ? ' (' + p.tipo + ')' : ''); }).join('; '));
    if (red) partes.push('Red de apoyo: ' + red.institucion + (red.tipo ? ' (' + red.tipo + ')' : ''));
    if (apoyo.length) partes.push('Apoyan la entrevista: ' + apoyo.map(function (p) { return p.name; }).join(', '));
    partes.push('Motivo: ' + motivo);
    if (txt(req.desarrollo, 8000)) partes.push('Desarrollo: ' + txt(req.desarrollo, 8000));
    if (proxima) partes.push('Próxima entrevista: ' + proxima.fecha + (proxima.hora ? ' a las ' + proxima.hora : '') + (proxima.con ? ' con ' + proxima.con : ''));
    if (req.seguimiento) partes.push('Se solicita seguimiento del equipo de convivencia escolar.');
    const id = previa ? previa.id : Date.now();
    const doc = Object.assign({}, previa || {}, {
      id: id, studentId: s.id, studentName: s.name, date: fecha, type: tipo,
      professional: previa ? previa.professional : u.name, professionalId: previa ? previa.professionalId : u.id,
      background: partes.join('\n\n').slice(0, 12000), agreements: acuerdos,
      isPrivate: !!req.confidencial && !soloRapido_(u), sharedWith: (previa && previa.sharedWith) || [],
      registroRapido: previa ? !!previa.registroRapido : !!req.desdeRegistroRapido, solicitaSeguimiento: !!req.seguimiento,
      entrevista: { version: 2, hora: txt(req.hora, 5), lugar: txt(req.lugar, 120), citado: ['si', 'no'].indexOf(String(req.citado || '')) >= 0 ? String(req.citado) : '', entrevistador: { id: String(previa ? previa.professionalId : u.id), name: previa ? previa.professional : u.name, cargo: u.customRole || u.role || '' }, apoyo: apoyo, participantes: participantes, red: red, motivo: motivo, desarrollo: txt(req.desarrollo, 8000), proxima: proxima }
    });
    putDoc_('interventions', String(id), doc);

    // Contactos del estudiante: se guardan para la próxima entrevista
    const N = function (v) { return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); };
    const contactos = (s.contactos || []).slice();
    participantes.filter(function (p) { return p.tipo !== 'Estudiante' && p.tipo !== 'Red de apoyo' && (p.correo || p.telefono); }).forEach(function (p) {
      const k = contactos.filter(function (c) { return N(c.nombre) === N(p.nombre); })[0];
      const dato = { nombre: p.nombre, relacion: p.relacion || p.tipo, correo: p.correo, telefono: p.telefono, actualizado: fecha, por: u.name };
      if (k) Object.assign(k, dato); else contactos.push(dato);
    });
    s.contactos = contactos.slice(-30);
    // Apoderado: si se indicó, se actualiza el contacto principal de la ficha
    const apod = participantes.filter(function (p) { return /apoderad/i.test(p.tipo); })[0];
    if (apod && req.actualizarApoderado) s.contacto = Object.assign({}, s.contacto || {}, { apoderado: apod.nombre.toUpperCase(), parentesco: apod.relacion || (s.contacto || {}).parentesco || '', telefono: apod.telefono || (s.contacto || {}).telefono || '', email: apod.correo || (s.contacto || {}).email || '' });
    // Redes de apoyo del estudiante
    if (red) {
      const redes = (s.redes || []).slice();
      const r = redes.filter(function (x) { return N(x.institucion) === N(red.institucion); })[0];
      const miembros = participantes.filter(function (p) { return p.tipo === 'Red de apoyo'; }).map(function (p) { return { nombre: p.nombre, cargo: p.relacion, correo: p.correo, telefono: p.telefono }; });
      const dato = Object.assign({}, red, { actualizado: fecha, contactos: miembros.length ? miembros : (r && r.contactos) || [] });
      if (r) Object.assign(r, dato); else redes.push(dato);
      s.redes = redes.slice(-20);
    }
    putDoc_('students', String(s.id), s);
    AUDIT = { accion: previa ? 'Modificación' : 'Registro de entrevista', seccion: 'interventions', registro: id, detalle: tipo + ' de ' + s.name + ' (' + fecha + ')' + (red ? ', red: ' + red.institucion : '') + (req.seguimiento ? ', solicita seguimiento' : '') };
    return { ok: true, id: id, intervention: doc, contacto: s.contacto || {}, contactos: s.contactos, redes: s.redes || [] };
  });
}

function puedeCertificados_(u) { return tiene_(u, 'registro_rapido') || tiene_(u, 'agregar_entrevistas') || tiene_(u, 'editar_fichas') || tiene_(u, 'ver_fichas'); }

function puedeSuspender_(u) { return esAdminT_(u) || tiene_(u, 'gestionar_protocolos') || /convivencia|inspector|direct|administra/i.test(String(u.role || '') + ' ' + String(u.customRole || '')); }

function carpetaPendientes_() {
  const root = rootFolder_();
  const it = root.getFoldersByName('Certificados por asignar');
  return it.hasNext() ? it.next() : root.createFolder('Certificados por asignar');
}

/** Texto de un PDF escaneado o una foto, con el reconocimiento de texto de Google Drive. */
function textoOcr_(file) {
  try {
    const id = copiarComoGdoc_(file);
    try { return exportarDrive_(id, 'text/plain').getDataAsString('UTF-8'); }
    finally { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* no crítico */ } }
  } catch (e) { return ''; }
}

/**
 * Recibe un certificado (archivo o enlace de Drive) y lo deja "por asignar".
 * Devuelve el texto reconocido para que la página identifique al estudiante y los días de reposo.
 */
function subirCertificado_(req, u) {
  exigirEspacio_();
  if (!puedeCertificados_(u)) fail_('No tiene permiso para subir certificados');
  let file, vinculado = false;
  if (req.base64) {
    const blob = Utilities.newBlob(Utilities.base64Decode(req.base64), req.mimeType || 'application/octet-stream', String(req.fileName || 'certificado'));
    file = carpetaPendientes_().createFile(blob);
  } else {
    const url = String(req.driveUrl || '');
    const m = url.match(/\/d\/([-\w]{20,})/) || url.match(/[?&]id=([-\w]{20,})/) || url.match(/[-\w]{25,}/);
    if (!m) fail_('Pegue el enlace de un archivo de Google Drive.');
    try { file = DriveApp.getFileById(m[1] || m[0]); } catch (e) { fail_('La cuenta del sistema no tiene acceso a ese archivo. Compártalo con ella (lector) y vuelva a intentarlo.', 'SIN_ACCESO'); }
    vinculado = true;
  }
  const texto = req.ocr ? textoOcr_(file).slice(0, 8000) : '';
  const ev = {
    id: 'cert_' + file.getId(), studentId: '', studentName: '', pendiente: true, categoria: 'certificado',
    type: String(req.tipo || 'Certificado médico').slice(0, 60), fileName: file.getName(), mimeType: file.getMimeType(),
    date: Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd'), uploaderId: String(u.id), uploadedBy: u.name,
    storage: 'drive', driveId: file.getId(), url: file.getUrl(), archivado: !vinculado
  };
  putDoc_('evidences', ev.id, ev);
  AUDIT = { accion: 'Subida de certificado', seccion: 'evidences', registro: ev.id, detalle: ev.fileName + ' (por asignar)' };
  return { evidence: ev, texto: texto };
}

/** Asigna un certificado a un estudiante: queda en su ficha y sus días hábiles justifican inasistencias. */
function asignarCertificado_(req, u) {
  if (!puedeCertificados_(u)) fail_('No tiene permiso para asignar certificados');
  return conLock_(function () {
    const ev = evidenciaVisible_(u, req.id);
    if (!ev || ev.categoria !== 'certificado') fail_('Certificado no encontrado');
    bloqueoArchivo_('evidences', ev, null);
    const s = estudianteEnAlcance_(u, req.studentId);
    if (!s) fail_('Estudiante no encontrado');
    if (!cursoPermitido_(u, s.curso)) fail_('El estudiante no pertenece a sus cursos asignados');
    const inicio = String(req.inicio || '').slice(0, 10), termino = String(req.termino || req.inicio || '').slice(0, 10);
    if (!inicio) fail_('Indique el día de inicio del reposo');
    if (termino < inicio) fail_('El término del reposo no puede ser anterior al inicio');
    const habiles = Math.max(0, parseInt(req.diasHabiles, 10) || 0);
    // Si se reasigna, se quita la justificación del estudiante anterior
    if (ev.studentId && String(ev.studentId) !== String(s.id)) {
      const prev = estudiantePorId_(ev.studentId);
      if (prev) { prev.justificativos = (prev.justificativos || []).filter(function (j) { return j.evidenceId !== ev.id; }); putDoc_('students', String(prev.id), prev); }
    }
    // El archivo subido pasa de "por asignar" a la carpeta del estudiante (los vinculados desde Drive no se mueven)
    if (ev.archivado) { try { DriveApp.getFileById(ev.driveId).moveTo(carpetaEstudiante_({ course: s.curso, studentName: s.name })); } catch (e) { /* queda donde está */ } }
    Object.assign(ev, { studentId: s.id, studentName: s.name, course: s.curso, pendiente: false, inicio: inicio, termino: termino,
      diasReposo: Math.max(1, parseInt(req.diasReposo, 10) || 1), diasHabiles: habiles, type: String(req.tipo || ev.type || 'Certificado médico').slice(0, 60),
      description: 'Reposo del ' + inicio + ' al ' + termino, asignadoPor: u.name, observacion: String(req.observacion || '').slice(0, 300) });
    putDoc_('evidences', ev.id, ev);
    s.justificativos = (s.justificativos || []).filter(function (j) { return j.evidenceId !== ev.id; });
    s.justificativos.push({ fecha: inicio, inicio: inicio, termino: termino, tipo: ev.type, dias: habiles, evidenceId: ev.id, por: u.name });
    putDoc_('students', String(s.id), s);
    AUDIT = { accion: 'Certificado médico', seccion: 'students', registro: s.id, detalle: ev.type + ' de ' + s.name + ': ' + inicio + ' al ' + termino + ' (' + habiles + ' días hábiles)' };
    return { evidence: ev, justificativos: s.justificativos };
  });
}

/** Registra, modifica o anula una suspensión con fecha de inicio y término. */
function registrarSuspension_(req, u) {
  if (!puedeSuspender_(u)) fail_('Solo convivencia escolar, inspectoría o el equipo directivo pueden registrar suspensiones');
  return conLock_(function () {
    const s = estudianteEnAlcance_(u, req.studentId);
    if (!s) fail_('Estudiante no encontrado');
    const lista = (s.suspensiones || []).slice();
    const i = req.id ? lista.map(function (x) { return String(x.id); }).indexOf(String(req.id)) : -1;
    if (req.anular) {
      if (i < 0) fail_('Suspensión no encontrada');
      Object.assign(lista[i], { estado: 'anulada', anuladaPor: u.name, motivoAnulacion: String(req.motivoAnulacion || '').slice(0, 300) });
    } else {
      const inicio = String(req.inicio || '').slice(0, 10), termino = String(req.termino || req.inicio || '').slice(0, 10);
      if (!inicio) fail_('Indique el día de inicio de la suspensión');
      if (termino < inicio) fail_('El término no puede ser anterior al inicio');
      const dato = { id: i >= 0 ? lista[i].id : String(Date.now()), inicio: inicio, termino: termino, dias: Math.max(0, parseInt(req.dias, 10) || 0),
        tipo: String(req.tipo || 'Suspensión de clases').slice(0, 80), motivo: String(req.motivo || '').slice(0, 1500), interventionId: String(req.interventionId || ''),
        estado: 'vigente', por: i >= 0 ? lista[i].por : u.name, porId: i >= 0 ? lista[i].porId : String(u.id), fecha: i >= 0 ? lista[i].fecha : Utilities.formatDate(new Date(), 'America/Santiago', 'yyyy-MM-dd'), modificadaPor: i >= 0 ? u.name : '' };
      if (i >= 0) lista[i] = dato; else lista.push(dato);
    }
    s.suspensiones = lista;
    putDoc_('students', String(s.id), s);
    AUDIT = { accion: req.anular ? 'Anulación de suspensión' : 'Suspensión', seccion: 'students', registro: s.id, detalle: s.name + (req.anular ? '' : ': ' + req.inicio + ' al ' + (req.termino || req.inicio)) };
    return { suspensiones: lista };
  });
}

/** Correo formal al apoderado sobre una entrevista no realizada o reagendada. Siempre lleva la insignia del colegio. */
function enviarEntrevistaCorreo_(req, u) {
  if (!(tiene_(u, 'agregar_entrevistas') || tiene_(u, 'editar_fichas') || tiene_(u, 'registro_rapido'))) fail_('No tiene permiso para enviar correos');
  if (req.studentId) estudianteEnAlcance_(u, req.studentId);
  const to = String(req.to || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) fail_('El apoderado no tiene un correo válido en la ficha del estudiante');
  if (MailApp.getRemainingDailyQuota() < 1) fail_('Se alcanzó el límite diario de correos. Intente mañana.');
  const texto = String(req.texto || '').trim();
  if (!texto) fail_('El correo no tiene texto');
  const images = {};
  const logo = imageBlob_(req.logoUrl || logoCorreo_(), 'logo');
  if (logo) images.logo = logo;
  const html = emailHtml_(texto, { pageUrl: '', appName: 'Trayectoria Escolar', tagline: 'Colegio Marina de Chile', subtitulo: 'Información sobre su entrevista', nombre: String(req.nombre || ''), logo: !!logo, slep: false, noResponder: true });
  const plano = texto.replace(/\[\[cita\|(.*?)\|(.*?)\]\]/g, 'Fecha: $1 - Hora: $2 h').replace(/\*\*/g, '') + '\n\n--\nNO RESPONDA ESTE CORREO: es un mensaje automático, solo de información. Para comunicarse, hágalo directamente con el colegio.';
  const opciones = { to: to, subject: String(req.asunto || 'Entrevista con el colegio').slice(0, 200), htmlBody: html, inlineImages: images, body: plano, name: nombreRemitente_() };
  try { opciones.noReply = true; MailApp.sendEmail(opciones); }   // remitente «no-reply» (cuentas de Google Workspace)
  catch (e) { delete opciones.noReply; MailApp.sendEmail(opciones); } // si la cuenta no lo permite, igual va con el aviso de no responder
  AUDIT = { accion: 'Correo de entrevista al apoderado', seccion: 'entrevistas', registro: String(req.studentId || ''), detalle: String(req.asunto || '') };
  return { enviado: true, quedan: MailApp.getRemainingDailyQuota() };
}

/** Imagen para incrustar en el correo: dirección web pública o imagen subida (data:...). */
function imageBlob_(src, name) {
  try {
    src = String(src || '');
    if (!src) return null;
    if (src.indexOf('data:') === 0) {
      const m = src.match(/^data:([^;]+);base64,(.+)$/);
      return m ? Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], name) : null;
    }
    const res = UrlFetchApp.fetch(src, { muteHttpExceptions: true, followRedirects: true });
    if (res.getResponseCode() !== 200) return null;
    const blob = res.getBlob().setName(name);
    return /^image\//.test(blob.getContentType()) ? blob : null;
  } catch (e) { return null; }
}

/**
 * Correo con el diseño del sistema: encabezado azul marino con el escudo, botón dorado de ingreso,
 * recuadro de confidencialidad y pie con el logo del SLEP. El texto que escribió el administrador
 * se respeta: los títulos van entre **asteriscos**, las listas con "1." y los enlaces se activan solos.
 */
function emailHtml_(texto, o) {
  const NAVY = '#172f57', GOLD = '#e3b341', INK = '#1d2a44', MUTED = '#5b6478', PAPER = '#f6f3ec';
  const esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  const inline = function (s) {
    return esc(s)
      .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:' + NAVY + ';font-weight:bold">$1</a>')
      .replace(/\*\*(.+?)\*\*/g, '<strong style="background:#fff3cf;color:' + INK + ';padding:1px 6px;border-radius:4px">$1</strong>');
  };
  const bloques = String(texto).replace(/\r/g, '').split(/\n\s*\n/);
  let cuerpo = '';
  bloques.forEach(function (b) {
    const lineas = b.split('\n').filter(function (l) { return l.trim() !== ''; });
    if (!lineas.length) return;
    const titulo = lineas[0].match(/^\*\*(.+)\*\*$/);
    const resto = titulo ? lineas.slice(1) : lineas;
    const esConfidencial = titulo && /confidencial/i.test(titulo[1]);
    let html = '';
    if (titulo) html += '<h2 style="margin:0 0 10px;font-size:17px;line-height:1.3;color:' + NAVY + '">' + esc(titulo[1]) + '</h2>';
    const items = resto.filter(function (l) { return /^\s*\d+\.\s/.test(l); });
    const texto2 = resto.filter(function (l) { return !/^\s*\d+\.\s/.test(l); });
    texto2.forEach(function (l) {
      // Tarjeta destacada de fecha y hora: [[cita|martes 22 de diciembre de 2026|09:30]]
      const c = l.match(/^\s*\[\[cita\|(.*?)\|(.*?)\]\]\s*$/);
      if (c) {
        html += '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:6px 0 16px"><tr><td align="center" style="background:' + NAVY + ';border-radius:14px;padding:20px 22px;border-bottom:5px solid ' + GOLD + '">' +
          '<div style="font-size:12px;letter-spacing:1.5px;color:' + GOLD + ';font-weight:bold">FECHA Y HORA</div>' +
          '<div style="font-size:26px;line-height:1.25;font-weight:bold;color:#ffffff;margin-top:8px">' + esc(c[1]) + '</div>' +
          '<div style="margin-top:12px"><span style="display:inline-block;background:' + GOLD + ';color:' + NAVY + ';font-size:24px;font-weight:bold;padding:6px 22px;border-radius:999px">' + esc(c[2]) + ' h</span></div></td></tr></table>';
        return;
      }
      html += '<p style="margin:0 0 10px;font-size:15px;line-height:1.6;color:' + INK + '">' + inline(l) + '</p>';
    });
    if (items.length) {
      html += '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:4px 0 6px">';
      items.forEach(function (l) {
        const m = l.match(/^\s*(\d+)\.\s+(.*)$/);
        html += '<tr><td valign="top" style="width:30px;padding:4px 0"><span style="display:inline-block;width:22px;height:22px;line-height:22px;text-align:center;border-radius:11px;background:' + NAVY + ';color:#fff;font-size:12px;font-weight:bold">' + m[1] + '</span></td><td style="padding:4px 0;font-size:15px;line-height:1.55;color:' + INK + '">' + inline(m[2]) + '</td></tr>';
      });
      html += '</table>';
    }
    cuerpo += esConfidencial
      ? '<div style="margin:22px 0;padding:18px 20px;background:' + PAPER + ';border-left:4px solid ' + GOLD + ';border-radius:8px">' + html + '</div>'
      : '<div style="margin:0 0 14px">' + html + '</div>';
  });
  const boton = o.pageUrl ? '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td style="background:' + GOLD + ';border-radius:10px"><a href="' + esc(o.pageUrl) + '" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:bold;color:' + NAVY + ';text-decoration:none">Ingresar a ' + esc(o.appName) + ' &rarr;</a></td></tr></table>' : '';
  const escudo = o.logo ? '<img src="cid:logo" width="72" height="72" alt="" style="display:block;width:72px;height:72px;border-radius:36px;background:#fff;border:3px solid ' + GOLD + '">' : '';
  return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#e9edf3">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e9edf3;padding:24px 12px;font-family:Arial,Helvetica,sans-serif"><tr><td align="center">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden">' +
      '<tr><td style="background:' + NAVY + ';padding:26px 30px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>' +
        (escudo ? '<td style="padding-right:16px">' + escudo + '</td>' : '') +
        '<td><div style="font-size:13px;color:' + GOLD + ';font-weight:bold">' + esc(o.tagline) + '</div><div style="font-size:24px;line-height:1.2;color:#ffffff;font-weight:bold">' + esc(o.appName) + '</div><div style="font-size:13px;color:#c9d3e6">' + esc(o.subtitulo || 'Su cuenta está lista') + '</div></td>' +
      '</tr></table></td></tr>' +
      '<tr><td style="height:5px;background:' + GOLD + ';font-size:0;line-height:0">&nbsp;</td></tr>' +
      '<tr><td style="padding:30px 30px 10px">' + cuerpo + boton + '</td></tr>' +
      '<tr><td style="padding:18px 30px 26px;border-top:1px solid #e6e9ef"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>' +
        (o.noResponder
          ? '<td style="font-size:12px;line-height:1.55;color:' + MUTED + '"><div style="display:inline-block;background:#fdecea;color:#8a1c1c;font-weight:bold;font-size:12px;padding:6px 12px;border-radius:8px;margin-bottom:8px">NO RESPONDA ESTE CORREO</div><br>Este es un correo automático, solo de envío de información: no se revisa ni se responde. Si necesita comunicarse, hágalo directamente con el colegio.<br>Contiene información personal y es solo para su destinatario.</td>'
          : '<td style="font-size:12px;line-height:1.5;color:' + MUTED + '">Consultas sobre su cuenta o sobre el tratamiento de datos: <a href="mailto:' + correoContacto_() + '" style="color:' + NAVY + '">' + correoContacto_() + '</a><br>Este correo contiene información personal y es solo para su destinatario.</td>') +
        (o.slep ? '<td align="right" style="padding-left:12px"><img src="cid:slep" height="38" alt="SLEP Andalién Sur" style="display:block;height:38px;width:auto"></td>' : '') +
      '</tr></table></td></tr>' +
    '</table></td></tr></table></body></html>';
}

function indexarCarpeta_(req, u) {
  if (!(tiene_(u, 'gestionar_usuarios') || tiene_(u, 'editar_fichas') || tiene_(u, 'configurar_sistema') || u.role === 'Equipo PIE')) fail_('No tiene permiso para vincular carpetas');
  const url = String(req.carpeta || '').trim();
  const m = url.match(/folders\/([-\w]{20,})/) || url.match(/[?&]id=([-\w]{20,})/) || url.match(/[-\w]{25,}/);
  if (!m) fail_('Pegue el enlace de la carpeta de Google Drive (por ejemplo, https://drive.google.com/drive/folders/...).');
  const rootId = m[1] || m[0];
  const rk = (url.match(/resourcekey=([-\w]+)/i) || [])[1] || '';
  const headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  if (rk) headers['X-Goog-Drive-Resource-Keys'] = rootId + '/' + rk;
  const api = function (path) {
    const res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/' + path + (path.indexOf('?') < 0 ? '?' : '&') + 'supportsAllDrives=true', { headers: headers, muteHttpExceptions: true });
    return { code: res.getResponseCode(), data: JSON.parse(res.getContentText() || '{}') };
  };
  // Continuación de una lectura anterior: se siguen leyendo las carpetas pendientes
  if (Array.isArray(req.cola) && req.cola.length) return leerCola_(api, req.cola.slice(0, 5000), String(req.nombre || ''));
  // 1) ¿La cuenta del sistema puede ver la carpeta?
  const meta = api('files/' + rootId + '?fields=id,name,mimeType,shortcutDetails');
  if (meta.code === 404 || meta.code === 403) {
    let cuenta = '';
    try { cuenta = DriveApp.getRootFolder().getOwner().getEmail(); } catch (e) { /* sin correo */ }
    fail_('La cuenta del sistema' + (cuenta ? ' (' + cuenta + ')' : '') + ' no tiene acceso a esa carpeta. En Google Drive, abra la carpeta, presione "Compartir" y agregue esa cuenta como lector. Si la carpeta es de una cuenta @' + dominio_() + ', revise que no esté limitada solo al dominio.', 'SIN_ACCESO');
  }
  if (meta.code >= 300) fail_('No se pudo abrir la carpeta (error ' + meta.code + ').');
  let carpeta = meta.data;
  if (carpeta.mimeType === 'application/vnd.google-apps.shortcut' && carpeta.shortcutDetails) carpeta = { id: carpeta.shortcutDetails.targetId, name: carpeta.name, mimeType: carpeta.shortcutDetails.targetMimeType };
  if (carpeta.mimeType !== 'application/vnd.google-apps.folder') fail_('El enlace no corresponde a una carpeta. Copie el enlace de la carpeta (no de un archivo).');
  AUDIT = { accion: 'Vinculación de carpeta', seccion: 'evidences', detalle: 'Lectura de ' + carpeta.name };
  return leerCola_(api, [{ id: carpeta.id, path: [] }], carpeta.name);
}

/**
 * Lee carpetas de Drive por tandas de hasta ~4 minutos. Si quedan carpetas por leer,
 * las devuelve en "cola" y la página vuelve a llamar para continuar, sin importar el tamaño.
 */
function leerCola_(api, cola, nombre) {
  const files = [], inicio = Date.now();
  let carpetas = 0;
  while (cola.length) {
    if (Date.now() - inicio > 240000) break;
    const actual = cola.shift();
    carpetas++;
    let token = '';
    do {
      const q = encodeURIComponent("'" + actual.id + "' in parents and trashed = false");
      const r = api('files?q=' + q + '&pageSize=1000&includeItemsFromAllDrives=true&fields=' + encodeURIComponent('nextPageToken,files(id,name,mimeType,size,webViewLink,modifiedTime,shortcutDetails)') + (token ? '&pageToken=' + token : ''));
      if (r.code >= 300) break;
      (r.data.files || []).forEach(function (f) {
        const esAcceso = f.mimeType === 'application/vnd.google-apps.shortcut' && f.shortcutDetails;
        const tipo = esAcceso ? f.shortcutDetails.targetMimeType : f.mimeType;
        const id = esAcceso ? f.shortcutDetails.targetId : f.id;
        if (tipo === 'application/vnd.google-apps.folder') cola.push({ id: id, path: actual.path.concat([f.name]) });
        else files.push({ id: id, name: f.name, path: actual.path.join('/'), mimeType: tipo, size: Number(f.size || 0), url: f.webViewLink || ('https://drive.google.com/file/d/' + id + '/view'), updated: String(f.modifiedTime || '').slice(0, 10) });
      });
      token = r.data.nextPageToken || '';
    } while (token);
  }
  if (!AUDIT) AUDIT = { accion: 'Vinculación de carpeta', seccion: 'evidences', detalle: 'Continuación de lectura de ' + nombre };
  AUDIT.detalle += ': ' + files.length + ' archivos en ' + carpetas + ' carpetas' + (cola.length ? ' (continúa)' : '');
  return { carpeta: nombre, files: files, carpetas: carpetas, cola: cola, incompleto: cola.length > 0, pendientes: cola.length };
}

function notificarAsignacion_(req, u) {
  if (!(tiene_(u, 'gestionar_usuarios') || tiene_(u, 'editar_fichas'))) fail_('No tiene permiso para asignar secciones');
  const target = getDoc_('users', req.userId);
  if (!target) fail_('Funcionario no encontrado');
  const email = String(target.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail_('El funcionario ' + target.name + ' no tiene correo registrado. La tarea quedó asignada, pero no se envió aviso.');
  const images = {};
  const logo = imageBlob_(req.logoUrl || logoCorreo_(), 'logo'), slep = imageBlob_(req.slepUrl, 'slep');
  if (logo) images.logo = logo;
  if (slep) images.slep = slep;
  const html = emailHtml_(String(req.mensaje || ''), { pageUrl: req.pageUrl, appName: req.appName || 'Trayectoria Escolar', tagline: req.tagline || 'Colegio Marina de Chile', logo: !!logo, slep: !!slep, subtitulo: 'Tiene una tarea pendiente' });
  MailApp.sendEmail({ to: email, replyTo: correoContacto_(), subject: String(req.asunto || 'Tarea pendiente: ficha de traspaso'), htmlBody: html, inlineImages: images, body: String(req.mensaje || '').replace(/\*\*/g, ''), name: nombreRemitente_() });
  AUDIT = { accion: 'Asignación de tarea', seccion: 'traspasos', registro: req.traspasoId, detalle: (req.seccion || '') + ' asignada a ' + target.name };
  return { enviado: email };
}

/** Ejecutar una vez desde el editor para autorizar el envío de correos. */
function autorizarCorreo() {
  Logger.log('Correos disponibles hoy: ' + MailApp.getRemainingDailyQuota());
}

const FICHAS_HOJA = 'Fichas';

/** Nombre que usa la plataforma → posibles títulos de columna en la hoja (el primero que exista). */
const FICHAS_CAMPOS = {
  est_nombres: ['est_nombres'], est_apellido_pat: ['est_apellido_pat', 'est_apellido_paterno'], est_apellido_mat: ['est_apellido_mat', 'est_apellido_materno'],
  est_nombre_social: ['est_nombre_social'], est_fecha_nacim: ['est_fecha_nacim', 'est_fecha_nacimiento'], est_sexo: ['est_sexo'],
  est_direccion: ['est_direccion'], est_comuna: ['est_comuna'], est_vive_con: ['est_vive_con'],
  mad_nombre: ['mad_nombre'], mad_rut: ['mad_rut'], mad_celular: ['mad_celular', 'mad_telefono'], mad_email: ['mad_email', 'mad_correo'],
  pad_nombre: ['pad_nombre'], pad_rut: ['pad_rut'], pad_celular: ['pad_celular', 'pad_telefono'], pad_email: ['pad_email', 'pad_correo'],
  apo_es: ['apo_es'], apo_parentesco: ['apo_parentesco'], apo_nombre: ['apo_nombre', 'apo_nombres', 'otr_apo_nombre'], apo_rut: ['apo_rut'],
  apo_celular: ['apo_celular', 'apo_telefono'], apo_email: ['apo_email', 'apo_correo'], apo_direccion: ['apo_direccion'], apo_comuna: ['apo_comuna'],
  sup_es: ['sup_es'], sup_nombre: ['sup_nombre', 'sup_nombres'], sup_celular: ['sup_celular', 'sup_telefono'], sup_email: ['sup_email', 'sup_correo']
};

/** Columnas que se copian completas a la ficha del estudiante (datos del estudiante, familia, retiro, emergencia, salud administrativa). */
const FICHAS_TODO = /^(est|mad|pad|apo|sup|ret\d?|otr|sal)_|emergencia|^idioma$/;

const FICHAS_NO_TODO = /clave|hash|aceptaci|token|video/i;

const FICHAS_ESCRIBIBLES = /^(est_(nombres|apellido_pat|apellido_mat|fecha_nacim|sexo|direccion|comuna)|(mad|pad|apo|sup)_(nombre|rut|celular|email|direccion|comuna))$/;

function runKey_(v) { return String(v == null ? '' : v).replace(/[^0-9kK]/g, '').toUpperCase(); }

/** Lee el encabezado y devuelve {sh, cab (títulos), col (campo→n° de columna), rutCol}. */
function fichasEstructura_() {
  const sh = fichasHoja_(), ult = sh.getLastColumn(), cab = ult ? sh.getRange(1, 1, 1, ult).getValues()[0].map(function (x) { return String(x).trim(); }) : [];
  const col = {}; Object.keys(FICHAS_CAMPOS).forEach(function (k) { for (let i = 0; i < FICHAS_CAMPOS[k].length; i++) { const n = cab.indexOf(FICHAS_CAMPOS[k][i]); if (n >= 0) { col[k] = n + 1; break; } } });
  const rutCol = cab.indexOf('rut') + 1; if (!rutCol) fail_('La hoja «Fichas» no tiene la columna «rut».');
  return { sh: sh, cab: cab, col: col, rutCol: rutCol };
}

function fichasValor_(v) { if (v instanceof Date) return Utilities.formatDate(v, 'America/Santiago', 'yyyy-MM-dd'); return v == null ? '' : String(v).trim(); }

// =====================================================================
// TABLA DE ACCIONES (las lee doPost en Code.gs)
// =====================================================================
var ACCIONES_EXTRA = {
  accesosUsuarios: accesosUsuarios_, enviarInforme: enviarInforme_, enviarEntrevistaCorreo: enviarEntrevistaCorreo_,
  fichasTraer: fichasTraer_, fichasGuardar: fichasGuardar_, fichasEstado: fichasEstado_,
  ai: ai_, iaClaves: iaClaves_, iaClaveAgregar: iaClaveAgregar_, iaClaveQuitar: iaClaveQuitar_,
  setSecret: function (req, u) {
    if (!esAdminT_(u)) fail_('No tiene permiso para configurar el sistema');
    if (req.key !== 'GROQ_API_KEY') fail_('Clave no permitida');
    return String(req.value || '').trim() ? iaClaveAgregar_({ key: req.value, label: '' }, u) : { configured: groqKeys_().length > 0 };
  },
  changePassword: function () { fail_('El ingreso es solo con la cuenta de Google @' + dominio_() + ': no hay claves que cambiar.'); },
  upload: upload_, file: file_, import: import_, registrarEvento: registrarEvento_, registrarInasistencias: registrarInasistencias_,
  notificarAcceso: notificarAcceso_, notificarAsignacion: notificarAsignacion_, indexarCarpeta: indexarCarpeta_,
  guardarDocumento: guardarDocumento_, archivarDocumentos: archivarDocumentos_, convertirWord: convertirWord_,
  exportarDocumento: exportarDocumento_, crearDocumento: crearDocumento_,
  subirCertificado: subirCertificado_, asignarCertificado: asignarCertificado_, registrarSuspension: registrarSuspension_,
  ocrPagina: ocrPagina_, cerrarAnio: cerrarAnio_, subirFoto: subirFoto_, foto: foto_, quitarFoto: quitarFoto_,
  reunionPin: reunionPin_, reunionesActivas: reunionesActivas_, solicitarEliminarReunion: solicitarEliminarReunion_,
  resolverEliminarReunion: resolverEliminarReunion_, exportarTodo: exportarTodo_, restaurarTodo: restaurarTodo_,
  reiniciarTraspaso: reiniciarTraspaso_, espacio: espacio_
};

/** Sin sesión, protegidas con CLAVE_PLANIFICACION: solo datos agregados por curso, nunca de estudiantes. */
var PUBLICAS_EXTRA = { contextoPlanificacion: contextoPlanificacion_, diaPlanificacion: diaPlanificacion_ };
