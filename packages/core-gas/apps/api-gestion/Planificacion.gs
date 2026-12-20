/**
 * Planificación UTP (dotación, sedes, PIE, horarios y entrega de carga) · Plataforma del Colegio Marina de Chile.
 *
 * Archivo del proyecto api-gestion.
 * - Almacenamiento: si la propiedad del script DOTACION_SHEET_ID está configurada, guarda en ese libro dedicado
 *   (04_Dotacion/Dotacion.gsheet, solo accesible para administración). Si no, usa pestañas ocultas plan<año>_<colección>
 *   en la hoja de Gestión.
 * - Acceso: además de tener cuenta en Gestión, el correo debe estar en la propiedad del script PLANIFICACION_CORREOS
 *   (separados por coma). Solo quien administra el proyecto de Apps Script puede cambiarla.
 * - Configuración de la plataforma:
 *     - planLeerPlataforma: lee nómina (04_Funcionarios), cursos (06_Cursos), espacios (05_Espacios_Edificios),
 *       matriz (07_Matriz_Fija_Semanal), bloques (08_Bloques_Docentes) y permisos (00_Permisos) para vincular IDs canónicos.
 *     - planPublicar: simula (diff sin escribir) o publica cambios hacia Base_Maestra (04_Funcionarios, 06_Cursos,
 *       cursos_asignados en 00_Permisos) y Gestión (05_Espacios_Edificios, 07_Matriz_Fija_Semanal, 08_Bloques_Docentes).
 *
 * Acciones (doPost, después de autenticar_):
 *   planAnios, planGetAll, planBatch, planReplaceAll, planLeerPlataforma, planPublicar.
 * Respuesta: { ok: true, data } o { ok: false, code: 'PLAN', error }.
 */

var PLAN_COLS = [
  'config', 'sedes', 'docentes', 'cursos', 'asignaturas', 'asignaciones',
  'espacios', 'jornadas', 'sesiones', 'bloquesDoc', 'eventos', 'pie', 'restricciones'
];
var PLAN_TROZO = 45000;
var PLAN_MAX_OPS = 500;
var _PLAN_SS_CACHE = null;

function esAccionPlan_(action) {
  return action === 'planAnios' || action === 'planGetAll' || action === 'planBatch' ||
    action === 'planReplaceAll' || action === 'planLeerPlataforma' || action === 'planPublicar';
}

function planError_(msg) { var e = new Error(msg); e.planError = true; return e; }

function planPermitido_(email) {
  var lista = String(PropertiesService.getScriptProperties().getProperty('PLANIFICACION_CORREOS') || '')
    .toLowerCase().split(/[\s,;]+/).filter(String);
  return !!email && lista.indexOf(String(email).toLowerCase().trim()) >= 0;
}

/** Libro donde viven las colecciones de planificación (dedicado si existe DOTACION_SHEET_ID, o la hoja local). */
function planSs_() {
  var did = PropertiesService.getScriptProperties().getProperty('DOTACION_SHEET_ID');
  if (did) {
    if (!_PLAN_SS_CACHE || _PLAN_SS_CACHE.getId() !== did) _PLAN_SS_CACHE = SpreadsheetApp.openById(did);
    return _PLAN_SS_CACHE;
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

/** Punto de entrada desde doPost. u = resultado de autenticar_ (ok, email, role). */
function planificacion_(req, u) {
  try {
    if (!planPermitido_(u.email)) throw planError_('Su cuenta no tiene acceso a Planificación. Lo autoriza quien administra el Apps Script de Gestión.');
    var data;
    if (req.action === 'planAnios') data = planAnios_(u);
    else if (req.action === 'planGetAll') data = planGetAll_(planAnio_(req.anio));
    else if (req.action === 'planBatch') data = planConCandado_(function () { return planBatch_(planAnio_(req.anio), req.ops); });
    else if (req.action === 'planReplaceAll') data = planConCandado_(function () { return planReplaceAll_(planAnio_(req.anio), req.col, req.docs); });
    else if (req.action === 'planLeerPlataforma') data = planLeerPlataforma_(req);
    else if (req.action === 'planPublicar') data = req.simular ? planPublicar_(req, u) : planConCandado_(function () { return planPublicar_(req, u); });
    else throw planError_('Acción de planificación no reconocida: ' + req.action);
    return { ok: true, data: data };
  } catch (err) {
    if (err && err.planError) return { ok: false, code: 'PLAN', error: err.message };
    throw err;
  }
}

function planConCandado_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function planAnio_(v) {
  var a = Number(v);
  if (!(a >= 2020 && a <= 2100) || Math.floor(a) !== a) throw planError_('Año de planificación no válido.');
  return a;
}

function planColValida_(col) {
  if (PLAN_COLS.indexOf(col) < 0) throw planError_('Colección de planificación no válida: ' + col);
  return col;
}

function planHoja_(anio, col, crear) {
  var nombre = 'plan' + anio + '_' + planColValida_(col);
  var ss = planSs_();
  var sh = ss.getSheetByName(nombre);
  if (!sh && crear) {
    sh = ss.insertSheet(nombre);
    sh.getRange(1, 1, 1, 3).setValues([['id', 'actualizado', 'datos (JSON)']]);
    sh.setFrozenRows(1);
    if (!PropertiesService.getScriptProperties().getProperty('DOTACION_SHEET_ID')) {
      try { sh.hideSheet(); } catch (e) { /* queda visible */ }
    }
  }
  return sh;
}

function planLeer_(anio, col) {
  var sh = planHoja_(anio, col, false);
  if (!sh || sh.getLastRow() < 2) return [];
  var filas = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(3, sh.getLastColumn())).getValues();
  var docs = [];
  for (var i = 0; i < filas.length; i++) {
    var texto = filas[i].slice(2).join('');
    if (!texto) continue;
    try { docs.push(JSON.parse(texto)); } catch (e) { /* fila dañada: se omite */ }
  }
  return docs;
}

/** Crea o reemplaza registros por id. */
function planEscribir_(anio, col, docs) {
  var unicos = {}, orden = [];
  docs.forEach(function (d) { var id = String(d.id); if (!(id in unicos)) orden.push(id); unicos[id] = d; });
  if (!orden.length) return;
  var sh = planHoja_(anio, col, true);
  var filaDe = {};
  if (sh.getLastRow() >= 2) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (v, i) { filaDe[String(v[0])] = i + 2; });
  }
  var textos = {}, ancho = Math.max(3, sh.getLastColumn());
  orden.forEach(function (id) { textos[id] = JSON.stringify(unicos[id]); ancho = Math.max(ancho, 2 + Math.ceil(textos[id].length / PLAN_TROZO)); });
  if (sh.getMaxColumns() < ancho) sh.insertColumnsAfter(sh.getMaxColumns(), ancho - sh.getMaxColumns());
  var ahora = new Date(), nuevas = [];
  orden.forEach(function (id) {
    var fila = ["'" + id, ahora], t = textos[id];
    for (var i = 0; i < t.length; i += PLAN_TROZO) fila.push("'" + t.slice(i, i + PLAN_TROZO));
    while (fila.length < ancho) fila.push('');
    if (filaDe[id]) sh.getRange(filaDe[id], 1, 1, ancho).setValues([fila]);
    else nuevas.push(fila);
  });
  if (nuevas.length) sh.getRange(sh.getLastRow() + 1, 1, nuevas.length, ancho).setValues(nuevas);
}

function planBorrar_(anio, col, ids) {
  if (!ids.length) return;
  var sh = planHoja_(anio, col, false);
  if (!sh || sh.getLastRow() < 2) return;
  var quitar = {};
  ids.forEach(function (id) { quitar[String(id)] = true; });
  var filas = [];
  sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (v, i) { if (quitar[String(v[0])]) filas.push(i + 2); });
  for (var i = filas.length - 1; i >= 0; i--) sh.deleteRow(filas[i]);
}

function planAnios_(u) {
  var props = PropertiesService.getScriptProperties();
  var anios = {};
  planSs_().getSheets().forEach(function (sh) {
    var m = /^plan(\d{4})_/.exec(sh.getName());
    if (m) anios[m[1]] = true;
  });
  return {
    anios: Object.keys(anios).map(Number).sort(),
    nombre: u.email,
    tieneMaestra: !!props.getProperty('MAESTRA_SHEET_ID'),
    tieneDotacionPropia: !!props.getProperty('DOTACION_SHEET_ID')
  };
}

function planGetAll_(anio) {
  var out = {};
  PLAN_COLS.forEach(function (c) { out[c] = planLeer_(anio, c); });
  return out;
}

/** ops = [{ col, id, data } | { col, id, del: true }] */
function planBatch_(anio, ops) {
  ops = Array.isArray(ops) ? ops : [];
  if (ops.length > PLAN_MAX_OPS) throw planError_('Demasiados cambios en una sola solicitud.');
  var porCol = {};
  ops.forEach(function (o) {
    planColValida_(o && o.col);
    if (o.id === undefined || o.id === null || o.id === '') throw planError_('Cambio sin id.');
    var g = porCol[o.col] || (porCol[o.col] = { poner: [], borrar: [] });
    if (o.del) g.borrar.push(String(o.id));
    else g.poner.push(Object.assign({}, o.data || {}, { id: String(o.id) }));
  });
  Object.keys(porCol).forEach(function (col) {
    planEscribir_(anio, col, porCol[col].poner);
    planBorrar_(anio, col, porCol[col].borrar);
  });
  return { n: ops.length };
}

/** Reemplaza una colección completa del año (subir todo, copiar a otro año). */
function planReplaceAll_(anio, col, docs) {
  docs = Array.isArray(docs) ? docs : [];
  var sh = planHoja_(anio, col, true);
  if (sh.getLastRow() >= 2) sh.deleteRows(2, sh.getLastRow() - 1);
  planEscribir_(anio, col, docs.filter(function (d) { return d && d.id !== undefined && d.id !== null && d.id !== ''; }));
  return { n: docs.length };
}

// =====================================================================
// CONEXIÓN CON LA PLATAFORMA (Base_Maestra + Gestión)
// =====================================================================
function planLeerTabla_(ss, nombreHoja) {
  var sh = ss && ss.getSheetByName(nombreHoja);
  if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getDataRange().getDisplayValues();
  var head = vals[0].map(function (h) { return String(h || '').trim(); });
  var out = [];
  for (var r = 1; r < vals.length; r++) {
    if (!vals[r][0]) continue;
    var o = {};
    for (var c = 0; c < head.length; c++) {
      if (head[c]) {
        var v = String(vals[r][c] || '');
        o[head[c]] = v.charAt(0) === "'" ? v.slice(1) : v;
      }
    }
    if (!o._del || String(o._del).toUpperCase() === 'NO') out.push(o);
  }
  return out;
}

function planDestinoGestion_(req) {
  var id = req && req.destinoGestionId ? String(req.destinoGestionId).trim() : '';
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

/** Lee las tablas maestras y de Gestión para vincular IDs canónicos o inicializar un año nuevo. */
function planLeerPlataforma_(req) {
  var ssGest = planDestinoGestion_(req);
  var ssFunc = ssDeTabla_(ssGest, 'funcionarios');
  var ssCur = ssDeTabla_(ssGest, 'cursos');
  var props = PropertiesService.getScriptProperties();
  var mid = props.getProperty('MAESTRA_SHEET_ID');
  var ssMaestra = mid ? SpreadsheetApp.openById(mid) : null;
  return {
    tieneMaestra: !!mid,
    funcionarios: planLeerTabla_(ssFunc, HOJAS.funcionarios),
    cursos: planLeerTabla_(ssCur, HOJAS.cursos),
    espacios: planLeerTabla_(ssGest, HOJAS.espacios),
    matriz: planLeerTabla_(ssGest, HOJAS.matriz),
    bloques: planLeerTabla_(ssGest, HOJAS.bloques),
    permisos: ssMaestra ? planLeerTabla_(ssMaestra, '00_Permisos') : []
  };
}

/**
 * Simula o publica desde Dotación/Planificación hacia Base_Maestra y Gestión.
 * - simular = true: calcula el resumen de altas, cambios y bajas sin escribir nada.
 * - simular = false: escribe las tablas elegidas en `alcance`, actualiza REV / EXTERNO e invalida cachés.
 */
function planPublicar_(req, u) {
  var simular = req.simular !== false;
  var alcance = req.alcance || {};
  var datos = req.datos || {};
  var reemplazarHorarios = !!req.reemplazarHorarios;
  var ssGest = planDestinoGestion_(req);
  var props = PropertiesService.getScriptProperties();
  var mid = props.getProperty('MAESTRA_SHEET_ID');
  var autor = String(u.email || 'planificacion');
  var rev = (Number(props.getProperty('REV')) || 0) + 1;

  var resumen = {};
  var avisos = [];
  var tocadas = {};
  var revPorTabla = {};
  var totalCambios = 0;

  if (!mid && (alcance.funcionarios || alcance.cursos || alcance.permisos)) {
    avisos.push('MAESTRA_SHEET_ID no está configurado: nómina y cursos se escribirán en la hoja de Gestión local (Trayectoria y Material no los verán).');
  }

  function aplicarTabla_(t, rowsIn, opts) {
    opts = opts || {};
    var ssT = ssDeTabla_(ssGest, t);
    var nombreHoja = HOJAS[t];
    var colsTabla = TABLAS[t];
    var colsAll = colsTabla.concat(META);
    var sh = ssT.getSheetByName(nombreHoja);
    if (!simular) {
      var h0 = sh && sh.getLastRow() ? sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0] : [];
      if (!sh || colsAll.some(function (c) { return h0.indexOf(c) < 0; })) sh = hoja_(ssT, nombreHoja, colsAll);
    }
    var vals = sh && sh.getLastRow() ? sh.getDataRange().getDisplayValues() : [colsAll.slice()];
    var head = vals[0].map(function (h) { return String(h || '').trim(); });
    colsAll.forEach(function (c) { if (head.indexOf(c) < 0) head.push(c); });
    var col = {};
    head.forEach(function (h, i) { col[h] = i; });
    for (var r0 = 1; r0 < vals.length; r0++) { while (vals[r0].length < head.length) vals[r0].push(''); }

    var filaPorId = {}, filaPorCorreo = {};
    for (var r = 1; r < vals.length; r++) {
      var id0 = String(vals[r][col.id] || '').trim();
      if (!id0) continue;
      filaPorId[id0] = r;
      if (t === 'funcionarios' && col.email !== undefined) {
        var em0 = String(vals[r][col.email] || '').trim().toLowerCase();
        if (em0 && !vals[r][col._del]) filaPorCorreo[em0] = r;
      }
    }

    var cnt = { nuevas: 0, actualizadas: 0, eliminadas: 0, sinCambios: 0, muestra: [] };
    var vistos = {};
    var huboCambio = false;

    (rowsIn || []).forEach(function (src) {
      if (!src || !src.id) return;
      var id = String(src.id).trim();
      var rIdx = filaPorId[id];
      if (rIdx === undefined && t === 'funcionarios' && src.email) {
        var em = String(src.email).trim().toLowerCase();
        if (filaPorCorreo[em] !== undefined) {
          rIdx = filaPorCorreo[em];
          id = String(vals[rIdx][col.id]).trim();
        }
      }
      vistos[id] = true;

      if (rIdx === undefined) {
        var nueva = head.map(function () { return ''; });
        nueva[col.id] = id;
        colsTabla.forEach(function (c) {
          if (c !== 'id' && src[c] !== undefined) nueva[col[c]] = limpiar_(src[c]);
        });
        nueva[col._rev] = String(rev);
        nueva[col._del] = '';
        nueva[col._por] = autor;
        vals.push(nueva);
        filaPorId[id] = vals.length - 1;
        cnt.nuevas++;
        if (cnt.muestra.length < 12) cnt.muestra.push('+ ' + id + (opts.label ? ' · ' + opts.label(src) : ''));
        huboCambio = true;
      } else {
        var cambio = false;
        var camposCambiados = [];
        if (vals[rIdx][col._del]) { vals[rIdx][col._del] = ''; cambio = true; camposCambiados.push('reactivado'); }
        colsTabla.forEach(function (c) {
          if (c === 'id' || src[c] === undefined) return;
          if (opts.conservarSiVacio && opts.conservarSiVacio[c] && String(src[c]).trim() === '') return;
          var nv = limpiar_(src[c]);
          var av = String(vals[rIdx][col[c]] || '');
          if (av.charAt(0) === "'") av = av.slice(1);
          var nvComp = nv.charAt(0) === "'" ? nv.slice(1) : nv;
          if (nvComp !== av) {
            vals[rIdx][col[c]] = nv;
            cambio = true;
            camposCambiados.push(c);
          }
        });
        if (cambio) {
          vals[rIdx][col._rev] = String(rev);
          vals[rIdx][col._por] = autor;
          cnt.actualizadas++;
          if (cnt.muestra.length < 12) cnt.muestra.push('~ ' + id + ' (' + camposCambiados.slice(0, 4).join(', ') + ')');
          huboCambio = true;
        } else {
          cnt.sinCambios++;
        }
      }
    });

    if (opts.reemplazarFaltantes) {
      for (var k = 1; k < vals.length; k++) {
        var kid = String(vals[k][col.id] || '').trim();
        if (!kid || vals[k][col._del] || vistos[kid]) continue;
        if (opts.soloPrefijo && kid.indexOf(opts.soloPrefijo) !== 0) continue;
        vals[k][col._del] = '1';
        vals[k][col._rev] = String(rev);
        vals[k][col._por] = autor;
        cnt.eliminadas++;
        if (cnt.muestra.length < 12) cnt.muestra.push('- ' + kid);
        huboCambio = true;
      }
    }

    if (huboCambio) {
      totalCambios += cnt.nuevas + cnt.actualizadas + cnt.eliminadas;
      tocadas[t] = true;
      revPorTabla['REV_' + t] = String(rev);
      if (!simular) {
        if (sh.getMaxColumns() < head.length) sh.insertColumnsAfter(sh.getMaxColumns(), head.length - sh.getMaxColumns());
        if (sh.getMaxRows() < vals.length) sh.insertRowsAfter(sh.getMaxRows(), vals.length - sh.getMaxRows());
        sh.getRange(1, 1, vals.length, head.length).setNumberFormat('@').setValues(vals);
      }
    }
    resumen[t] = Object.assign({ destino: ssT.getId() === ssGest.getId() ? 'Gestion' : 'Base_Maestra', hoja: nombreHoja }, cnt);
  }

  if (alcance.funcionarios) {
    aplicarTabla_('funcionarios', datos.funcionarios || [], {
      conservarSiVacio: { cumpleanos: 1, cubre_ciclos: 1, estamento: 1, cargo: 1 },
      label: function (x) { return [x.nombres, x.apellidos].filter(Boolean).join(' '); }
    });
  }
  if (alcance.espacios) {
    aplicarTabla_('espacios', datos.espacios || [], {
      conservarSiVacio: { encargado_id: 1, ubicacion: 1 },
      label: function (x) { return (x.nombre || '') + (x.edificio ? ' (' + x.edificio + ')' : ''); }
    });
  }
  if (alcance.cursos) {
    aplicarTabla_('cursos', datos.cursos || [], {
      label: function (x) { return x.jornada + (x.sala_id ? ' · ' + x.sala_id : ''); }
    });
  }
  if (alcance.matriz) {
    aplicarTabla_('matriz', datos.matriz || [], {
      reemplazarFaltantes: reemplazarHorarios,
      soloPrefijo: 'PLAN-M-',
      label: function (x) { return x.titulo || ''; }
    });
  }
  if (alcance.bloques) {
    aplicarTabla_('bloques', datos.bloques || [], {
      reemplazarFaltantes: reemplazarHorarios,
      label: function (x) { return [x.tipo, x.curso_id || x.detalle].filter(Boolean).join(' '); }
    });
  }

  // Permisos (solo actualiza cursos_asignados y func_id en 00_Permisos de Base_Maestra; nunca otorga/revoca roles)
  if (alcance.permisos) {
    var cntP = { nuevas: 0, actualizadas: 0, eliminadas: 0, sinCambios: 0, muestra: [], destino: 'Base_Maestra', hoja: '00_Permisos' };
    if (!mid) {
      avisos.push('00_Permisos solo existe en Base_Maestra: omitido.');
    } else {
      var ssM = SpreadsheetApp.openById(mid);
      var shP = ssM.getSheetByName('00_Permisos');
      if (!shP || shP.getLastRow() < 1) {
        avisos.push('No se encontró la pestaña 00_Permisos en Base_Maestra.');
      } else {
        var vp = shP.getDataRange().getDisplayValues();
        var hp = vp[0].map(function (h) { return String(h || '').trim(); });
        var cp = {}; hp.forEach(function (h, i) { cp[h] = i; });
        var porEm = {};
        for (var rp = 1; rp < vp.length; rp++) {
          var emP = String(vp[rp][cp.email] || '').trim().toLowerCase();
          if (emP) porEm[emP] = rp;
        }
        var cambioP = false;
        (datos.permisos || []).forEach(function (p) {
          var em = String(p.email || '').trim().toLowerCase();
          if (!em) return;
          var idx = porEm[em];
          if (idx === undefined) {
            avisos.push('Sin ficha en 00_Permisos: ' + em + ' (agrégala desde Administración si requiere acceso).');
            return;
          }
          var ch = false;
          if (cp.cursos_asignados !== undefined && p.cursos_asignados !== undefined) {
            var nv = limpiar_(p.cursos_asignados);
            if (nv !== String(vp[idx][cp.cursos_asignados] || '')) { vp[idx][cp.cursos_asignados] = nv; ch = true; }
          }
          if (cp.func_id !== undefined && p.func_id && !String(vp[idx][cp.func_id] || '').trim()) {
            vp[idx][cp.func_id] = limpiar_(p.func_id); ch = true;
          }
          if (ch) {
            if (cp._rev !== undefined) vp[idx][cp._rev] = String(rev);
            if (cp._por !== undefined) vp[idx][cp._por] = autor;
            cntP.actualizadas++;
            if (cntP.muestra.length < 12) cntP.muestra.push('~ ' + em + ' → ' + p.cursos_asignados);
            cambioP = true;
          } else {
            cntP.sinCambios++;
          }
        });
        if (cambioP) {
          totalCambios += cntP.actualizadas;
          if (!simular) {
            shP.getRange(1, 1, vp.length, hp.length).setNumberFormat('@').setValues(vp);
            try { CacheService.getScriptCache().remove('mch_permisos_v2'); } catch (e) { /* sin caché */ }
          }
        }
      }
    }
    resumen.permisos = cntP;
  }

  if (!simular && totalCambios > 0) {
    SpreadsheetApp.flush();
    var pFin = Object.assign({
      REV: String(rev),
      EXTERNO: String((Number(props.getProperty('EXTERNO')) || 0) + 1),
      ULTIMA: String(Date.now())
    }, revPorTabla);
    props.setProperties(pFin);
    try { CacheService.getScriptCache().remove('huella_ok'); } catch (e) { /* sin caché */ }
  }

  return {
    simular: simular,
    totalCambios: totalCambios,
    rev: totalCambios > 0 ? rev : (Number(props.getProperty('REV')) || 0),
    resumen: resumen,
    avisos: avisos
  };
}
