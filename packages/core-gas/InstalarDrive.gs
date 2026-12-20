/**
 * InstalarDrive.gs — Provisionador automático de toda la base de datos shardeada en Google Drive.
 *
 * Cómo usar (UNA sola vez):
 * 1. Entra a https://script.google.com con tu cuenta institucional (@andaliensur.cl) y crea un proyecto "MCH-Instalador-BD".
 * 2. Pega este archivo y guarda.
 * 3. Ejecuta la función `instalarPlataformaCompleta` (acepta permisos de Drive y Hojas de cálculo).
 * 4. En "Registro de ejecución" aparecerán todos los enlaces e IDs creados (también quedan guardados en 00_Variables de Base_Maestra).
 *
 * Es 100% idempotente: si alguna carpeta o planilla ya existe con el mismo nombre, la reutiliza sin duplicar.
 */

var ANIO_ACTUAL = '2026';
var CARPETA_RAIZ_NOMBRE = 'MCH-Plataforma';
var CARPETA_MATERIAL_ARCHIVOS_ID = '1xw20x9I5jbkHiRSrDEIB1PMBI3KTL_tu'; // mch-material/archivos existente
var GESTION_BD_ACTUAL_ID = '18G7XKc5rfJYTVpZD4AOObVcXYrkpp-P_UabbJlSv1AE'; // Gestión-BD actual (referencia migración)

var ESQUEMA_MAESTRA = {
  '00_Variables': ['clave', 'valor', '_rev', '_del', '_por'],
  '00_Permisos': ['email', 'func_id', 'rol_material', 'rol_gestion', 'rol_trayectoria', 'cursos_asignados', 'funciones_extra', 'activo', 'perfil_trayectoria_json', '_rev', '_del', '_por'],
  '04_Funcionarios': ['id', 'nombres', 'apellidos', 'estamento', 'departamento', 'cargo', 'horas_contrato', 'horas_lectivas', 'horas_no_lectivas', 'cumpleanos', 'email', 'cubre_ciclos', 'ciclo', '_rev', '_del', '_por'],
  '06_Cursos': ['id', 'orden', 'ciclo', 'jornada', 'sala_id', 'profesor_jefe_id', 'profesor_pie_id', 'equipo_pie_ids', '_rev', '_del', '_por'],
  '00_Estudiantes': ['id', 'rut', 'nombres', 'apellidos', 'curso_id', 'curso', 'estado', 'correo_apoderado', 'telefono_apoderado', '_rev', '_del', '_por']
};

var ESQUEMA_MATERIAL = {
  '01_Planificaciones': ['id', 'email', 'titulo', 'curso', 'asignatura', 'unidad', 'fechas', 'notas', 'items_json', '_rev', '_del', '_por'],
  '02_Reubicaciones': ['id', 'material_id', 'drive_file_id', 'destino_curso', 'destino_asig', 'destino_unidad', 'motivo', 'estado', '_rev', '_del', '_por']
};

var ESQUEMA_GESTION = {
  '01_Semanas_Clases': ['id', 'inicio', 'fin', 'tipo', 'semestre', 'etiqueta', '_rev', '_del', '_por'],
  '02_Eventos_Calendario': ['id', 'fecha', 'titulo', 'hora', 'mensual', 'seccion', 'detalle', 'cursos', 'espacio_id', 'origen', 'web', '_rev', '_del', '_por'],
  '03_Ausencias_Reemplazos': ['id', 'fecha', 'hasta', 'func_id', 'nombre', 'tipo', 'jornada', 'nota', 'cobertura', '_rev', '_del', '_por'],
  '05_Espacios_Edificios': ['id', 'nombre', 'edificio', 'tipo', 'capacidad', 'encargado_id', 'reservable', 'orden', 'ubicacion', '_rev', '_del', '_por'],
  '07_Matriz_Fija_Semanal': ['id', 'categoria', 'dia', 'ini', 'fin', 'titulo', 'grupo', 'sala_id', 'participantes_ids', 'desde', 'hasta', 'sin', '_rev', '_del', '_por'],
  '08_Bloques_Docentes': ['id', 'func_id', 'dia', 'ini', 'fin', 'tipo', 'curso_id', 'detalle', 'sala_id', '_rev', '_del', '_por'],
  '10_Proyectos': ['id', 'area', 'nombre', 'responsable_id', 'estado', 'doc_url', 'orden', '_rev', '_del', '_por'],
  '11_Tareas': ['id', 'proyecto_id', 'titulo', 'responsable_id', 'inicio', 'fin', 'hito', 'estado', 'duracion_min', 'agendada', 'evento_id', 'nota', '_rev', '_del', '_por'],
  '12_Reservas': ['id', 'fecha', 'ini', 'fin', 'espacio_id', 'curso_id', 'grupo', 'func_id', 'responsable', 'asignatura', 'actividad', 'recursos', 'lugar_original', 'origen', '_rev', '_del', '_por'],
  '13_Cursos_Sin_Clases': ['id', 'fecha', 'hasta', 'cursos', 'jornada', 'motivo', '_rev', '_del', '_por'],
  '14_Solicitudes': ['id', 'func_id', 'nombre', 'tipo', 'fecha', 'hasta', 'jornada', 'motivo', 'materiales', 'estado', 'respuesta', 'aus_id', 'creado', 'resuelto', '_rev', '_del', '_por'],
  'usuarios': ['email', 'rol', 'nombre', 'func_id'],
  'accesos': ['fecha', 'email', 'rol', 'via']
};

var ESQUEMA_TRAYECTORIA_REGISTROS = {
  'fichas': ['id', 'updatedAt', 'datos_json'],
  'variables': ['id', 'updatedAt', 'datos_json'],
  'interventions': ['id', 'studentId', 'course', 'date', 'type', 'isPrivate', 'professionalId', 'updatedAt', 'datos_json'],
  'nursings': ['id', 'studentId', 'course', 'date', 'updatedAt', 'datos_json'],
  'observations': ['id', 'studentId', 'course', 'date', 'updatedAt', 'datos_json'],
  'evidences': ['id', 'studentId', 'course', 'date', 'categoria', 'updatedAt', 'datos_json'],
  'reports': ['id', 'studentId', 'course', 'date', 'updatedAt', 'datos_json'],
  'bitacora': ['Fecha y hora', 'Funcionario', 'Perfil', 'Acción', 'Sección', 'Registro', 'Detalle', 'ID funcionario']
};

var ESQUEMA_TRAYECTORIA_PLANES = {
  'coursePlans': ['id', 'course', 'updatedAt', 'datos_json'],
  'studentPlans': ['id', 'studentId', 'course', 'updatedAt', 'datos_json'],
  'traspasos': ['id', 'course', 'anio', 'updatedAt', 'datos_json'],
  'riesgos': ['id', 'course', 'anio', 'updatedAt', 'datos_json'],
  'dia': ['id', 'course', 'anio', 'updatedAt', 'datos_json'],
  'reuniones': ['id', 'anio', 'updatedAt', 'datos_json'],
  'knowledgeDocs': ['id', 'title', 'updatedAt', 'datos_json']
};

function instalarPlataformaCompleta() {
  var root = obtenerOCrearCarpeta_(DriveApp.getRootFolder(), CARPETA_RAIZ_NOMBRE);
  var dirMaestra = obtenerOCrearCarpeta_(root, '00_Maestra');
  var dirMaterial = obtenerOCrearCarpeta_(root, '01_Material');
  var dirGestion = obtenerOCrearCarpeta_(root, '02_Gestion');
  var dirTray = obtenerOCrearCarpeta_(root, '03_Trayectoria');
  var dirDotacion = obtenerOCrearCarpeta_(root, '04_Dotacion');
  var dirEvidencias = obtenerOCrearCarpeta_(dirTray, 'Evidencias_' + ANIO_ACTUAL);

  var ssMaestra = obtenerOCrearSheet_(dirMaestra, 'Base_Maestra', ESQUEMA_MAESTRA);
  var ssMaterial = obtenerOCrearSheet_(dirMaterial, 'Planificaciones_' + ANIO_ACTUAL, ESQUEMA_MATERIAL);
  var ssGestion = obtenerOCrearSheet_(dirGestion, 'Gestion_' + ANIO_ACTUAL, ESQUEMA_GESTION);
  var ssRegistros = obtenerOCrearSheet_(dirTray, 'Registros_' + ANIO_ACTUAL, ESQUEMA_TRAYECTORIA_REGISTROS);
  var ssPlanes = obtenerOCrearSheet_(dirTray, 'Planes_' + ANIO_ACTUAL, ESQUEMA_TRAYECTORIA_PLANES);
  var ssDotacion = obtenerOCrearSheet_(dirDotacion, 'Dotacion_UTP', { '00_Info': ['clave', 'valor'] });

  // Registrar dueño como administrador total en 00_Permisos si está vacío
  var owner = Session.getEffectiveUser().getEmail().toLowerCase();
  var shPerm = ssMaestra.getSheetByName('00_Permisos');
  if (shPerm.getLastRow() < 2) {
    // func_id queda vacío: los backends vinculan la ficha por el correo de la nómina
    shPerm.appendRow([owner, '', 'admin', 'admin', 'admin', '', 'acceso_total', 'SI', '', '1', '', 'instalar']);
  }

  // Guardar todos los IDs generados en 00_Variables de Base_Maestra
  var vars = {
    ANIO_ACTIVO: ANIO_ACTUAL,
    CARPETA_RAIZ_ID: root.getId(),
    MAESTRA_SHEET_ID: ssMaestra.getId(),
    MATERIAL_SHEET_ID: ssMaterial.getId(),
    MATERIAL_ARCHIVOS_FOLDER_ID: CARPETA_MATERIAL_ARCHIVOS_ID,
    GESTION_SHEET_ID: ssGestion.getId(),
    TRAY_REGISTROS_SHEET_ID: ssRegistros.getId(),
    TRAY_PLANES_SHEET_ID: ssPlanes.getId(),
    TRAY_EVIDENCIAS_FOLDER_ID: dirEvidencias.getId(),
    DOTACION_SHEET_ID: ssDotacion.getId(),
    GOOGLE_CLIENT_ID: '869577008731-caerolmm4ch1gj1sprhmibkifljajll1.apps.googleusercontent.com',
    DOMINIO: 'andaliensur.cl'
  };
  guardarVariablesMaestra_(ssMaestra, vars, owner);
  PropertiesService.getScriptProperties().setProperties(vars);

  Logger.log('=======================================================');
  Logger.log('PLATAFORMA MCH INSTALADA EN GOOGLE DRIVE');
  Logger.log('Carpeta raíz:       ' + root.getUrl());
  Logger.log('MAESTRA_SHEET_ID:   ' + ssMaestra.getId() + ' -> ' + ssMaestra.getUrl());
  Logger.log('MATERIAL_SHEET_ID:  ' + ssMaterial.getId() + ' -> ' + ssMaterial.getUrl());
  Logger.log('GESTION_SHEET_ID:   ' + ssGestion.getId() + ' -> ' + ssGestion.getUrl());
  Logger.log('TRAY_REGISTROS_ID:  ' + ssRegistros.getId() + ' -> ' + ssRegistros.getUrl());
  Logger.log('TRAY_PLANES_ID:     ' + ssPlanes.getId() + ' -> ' + ssPlanes.getUrl());
  Logger.log('TRAY_EVIDENCIAS_ID: ' + dirEvidencias.getId() + ' -> ' + dirEvidencias.getUrl());
  Logger.log('DOTACION_SHEET_ID:  ' + ssDotacion.getId() + ' -> ' + ssDotacion.getUrl());
  Logger.log('=======================================================');
  return vars;
}

/**
 * Opcional: copia 04_Funcionarios, 06_Cursos y todas las tablas operativas desde la Gestión-BD actual
 * hacia Base_Maestra y Gestion_2026 sin modificar la planilla original.
 */
function migrarDesdeGestionBDActual() {
  var props = PropertiesService.getScriptProperties();
  var maestraId = props.getProperty('MAESTRA_SHEET_ID');
  var gestionId = props.getProperty('GESTION_SHEET_ID');
  if (!maestraId || !gestionId) throw new Error('Ejecuta primero instalarPlataformaCompleta().');

  var origen = SpreadsheetApp.openById(GESTION_BD_ACTUAL_ID);
  var ssMaestra = SpreadsheetApp.openById(maestraId);
  var ssGestion = SpreadsheetApp.openById(gestionId);

  copiarHojaSiVacia_(origen, ssMaestra, '04_Funcionarios');
  copiarHojaSiVacia_(origen, ssMaestra, '06_Cursos');

  Object.keys(ESQUEMA_GESTION).forEach(function (nombre) {
    copiarHojaSiVacia_(origen, ssGestion, nombre);
  });

  Logger.log('Migración desde Gestión-BD completada (sin modificar el archivo original).');
}

function obtenerOCrearCarpeta_(padre, nombre) {
  var it = padre.getFoldersByName(nombre);
  return it.hasNext() ? it.next() : padre.createFolder(nombre);
}

function obtenerOCrearSheet_(carpeta, nombre, esquema) {
  var it = carpeta.getFilesByName(nombre);
  var ss = it.hasNext() ? SpreadsheetApp.openById(it.next().getId()) : crearSheetEnCarpeta_(carpeta, nombre);
  Object.keys(esquema).forEach(function (hoja) {
    var cols = esquema[hoja];
    var sh = ss.getSheetByName(hoja) || ss.insertSheet(hoja);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  // Eliminar "Hoja 1" / "Sheet1" por defecto si quedaron vacías
  ['Hoja 1', 'Sheet1'].forEach(function (def) {
    var d = ss.getSheetByName(def);
    if (d && ss.getSheets().length > 1 && d.getLastRow() === 0) ss.deleteSheet(d);
  });
  return ss;
}

function crearSheetEnCarpeta_(carpeta, nombre) {
  var ss = SpreadsheetApp.create(nombre);
  var file = DriveApp.getFileById(ss.getId());
  carpeta.addFile(file);
  DriveApp.getRootFolder().removeFile(file);
  return ss;
}

function guardarVariablesMaestra_(ssMaestra, vars, autor) {
  var sh = ssMaestra.getSheetByName('00_Variables');
  var existing = {};
  if (sh.getLastRow() >= 2) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues().forEach(function (v, i) {
      if (v[0]) existing[v[0]] = i + 2;
    });
  }
  Object.keys(vars).forEach(function (k) {
    var fila = [k, String(vars[k]), '1', '', autor];
    if (existing[k]) sh.getRange(existing[k], 1, 1, 5).setNumberFormat('@').setValues([fila]);
    else sh.appendRow(fila);
  });
}

function copiarHojaSiVacia_(ssOrigen, ssDestino, nombreHoja) {
  var src = ssOrigen.getSheetByName(nombreHoja);
  var dst = ssDestino.getSheetByName(nombreHoja);
  if (!src || !dst || src.getLastRow() < 2 || dst.getLastRow() >= 2) return;
  var vals = src.getDataRange().getDisplayValues();
  if (dst.getMaxColumns() < vals[0].length) {
    dst.insertColumnsAfter(dst.getMaxColumns(), vals[0].length - dst.getMaxColumns());
  }
  dst.getRange(1, 1, vals.length, vals[0].length).setNumberFormat('@').setValues(vals);
}
