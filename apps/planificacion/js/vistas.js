/*!
 * Planificación UTP · módulo de la Plataforma del Colegio Marina de Chile.
 */
'use strict';
// =====================================================================
// VISTAS: menú, resumen, importar, docentes, asignación (SR), cursos/espacios, actividades y configuración
// =====================================================================
const VISTAS = [
  ['inicio', 'Resumen', 'layout-dashboard'], ['importar', 'Importar planillas', 'upload'], ['docentes', 'Docentes y carga', 'users-round'],
  ['asignacion', 'Asignación (SR)', 'table-2'], ['pie', 'PIE (decreto 170)', 'puzzle'], ['cursos', 'Cursos, sedes y bloques', 'school'], ['eventos', 'Actividades no lectivas', 'calendar-clock'],
  ['parametros', 'Parámetros y FET', 'sliders-horizontal'], ['horarios', 'Horarios por curso', 'calendar-range'], ['docente', 'Horario del docente', 'contact'], ['espacios', 'Ocupación de espacios', 'door-open'],
  ['entrega', 'Entrega de carga', 'file-signature'], ['config', 'Año, respaldo y plataforma', 'database']
];

// Oferta oficial de electivos (currículum MINEDUC · 3° y 4° medio, sin datos personales)
const ELECTIVOS_2027_OFERTA = [
  {
    franja: 'Electivo 1', horas: 6, opciones: [
      { nombre: 'Ciencias de la salud', aliases: ['ciencias de la salud', 'salud'], areas: ['biol'] },
      { nombre: 'Economía y sociedad', aliases: ['economia y sociedad', 'economia'], areas: ['hist'] },
      { nombre: 'Física', aliases: ['fisica'], areas: ['fis', 'biol'] },
      { nombre: 'Límites y derivadas', aliases: ['limites', 'derivadas', 'integrales', 'calculo'], areas: ['mat'] },
      { nombre: 'Probabilidad y estadística', aliases: ['probabil', 'estadist'], areas: ['mat'] },
      { nombre: 'Taller de literatura', aliases: ['taller de literatura', 'literatura'], areas: ['leng'] },
      { nombre: 'Filosofía política', aliases: ['filosofia politica', 'politica'], areas: ['fil', 'hist'] }
    ]
  },
  {
    franja: 'Electivo 2', horas: 6, opciones: [
      { nombre: 'Artes visuales, audiovisuales y multimediales', aliases: ['audiovisual', 'multimed', 'aav', 'artes visuales'], areas: ['art'] },
      { nombre: 'Ciencias del ejercicio físico', aliases: ['ejercicio fisico', 'ejercicio'], areas: ['efis'] },
      { nombre: 'Diseño y arquitectura', aliases: ['diseno y arquitectura', 'arquitectura', 'diseno'], areas: ['tec', 'art'] },
      { nombre: 'Expresión corporal', aliases: ['expresion corporal', 'corporal'], areas: ['efis', 'art'] },
      { nombre: 'Interpretación musical', aliases: ['interpretacion musical', 'interpretacion'], areas: ['mus'] },
      { nombre: 'Teatro', aliases: ['teatro'], areas: ['art', 'leng', 'efis', 'mus'] },
      { nombre: 'Composición musical', aliases: ['composicion musical', 'composicion'], areas: ['mus'] }
    ]
  },
  {
    franja: 'Electivo 3', horas: 6, opciones: [
      { nombre: 'Biología molecular y celular', aliases: ['molecular', 'celular'], areas: ['biol'] },
      { nombre: 'Biología de los ecosistemas', aliases: ['ecosistema', 'ecosistemas'], areas: ['biol'] },
      { nombre: 'Danza', aliases: ['danza'], areas: ['efis', 'art'] },
      { nombre: 'Estética', aliases: ['estetica'], areas: ['fil', 'art'] },
      { nombre: 'Lectura y escritura especializada', aliases: ['lectura y escritura', 'especializada', 'lee'], areas: ['leng'] },
      { nombre: 'Pensamiento computacional', aliases: ['pensamiento computacional', 'computacional', 'programacion'], areas: ['mat', 'tec'] },
      { nombre: 'Diseño y arquitectura', aliases: ['diseno y arquitectura', 'arquitectura', 'diseno'], areas: ['tec', 'art'] }
    ]
  },
  {
    franja: 'Electivo 4', horas: 2, opcional: true, opciones: [
      { nombre: 'Artes visuales', aliases: ['artes visuales'], areas: ['art'] },
      { nombre: 'Música', aliases: ['musica'], areas: ['mus'] },
      { nombre: 'Historia', aliases: ['historia'], areas: ['hist'] },
      { nombre: 'Educación física', aliases: ['educacion fisica'], areas: ['efis'] }
    ]
  }
];

Object.assign(P, {
  render() {
    const nav = el('p-nav');
    if (nav) nav.innerHTML = VISTAS.map(([id, t, i]) => `<button type="button" class="nav__item" ${S.vista === id ? 'aria-current="page"' : ''} onclick="P.ir('${id}')">${ico(i)}<span>${esc(t)}</span></button>`).join('');
    const fn = this['vista_' + S.vista] || this.vista_inicio;
    let html;
    try { html = fn.call(this); } catch (e) { console.error(e); html = `<section class="panel">${empty('alert-triangle', 'No se pudo mostrar esta sección: ' + e.message)}</section>`; }
    el('p-main').innerHTML = `<div class="page">${html}</div>`;
    document.title = `${(VISTAS.find(v => v[0] === S.vista) || VISTAS[0])[1]} · Mantenimiento ${DB.cfg().anio}`;
    this.marcarEstado(); icons();
  },
  ir(v) { this.cerrarPopupHoras?.(); S.vista = v; S.hsel = null; S.hmask = false; try { sessionStorage.setItem('plan2027:vista', v); } catch (e) { /* bloqueado */ } document.body.classList.remove('nav-open'); this.render(); window.scrollTo(0, 0); },
  marcarEstado() {
    const b = el('p-estado'); if (!b) return;
    const pend = S.dirty.size + S.borrados.length;
    const nube = Nube.activa();
    const est = S.nube.estado || '';
    const txt = nube ? (est.startsWith('error') ? 'Error al guardar en la plataforma' : est === 'guardando' ? 'Guardando en la plataforma…' : pend ? `${pend} cambios por subir` : 'Guardado en la plataforma')
      : est === 'sin permiso' ? 'Sin permiso en la plataforma: solo en este navegador' : est === 'sin sesión' ? 'Sesión vencida: solo en este navegador' : 'Guardado en este navegador';
    b.innerHTML = `${ico(nube ? (est.startsWith('error') ? 'cloud-off' : est === 'guardando' ? 'refresh-cw' : 'cloud') : 'hard-drive')}<span>${esc(txt)} · ${esc(S.anio)}</span>`;
    b.title = est.startsWith('error') ? est : (S.nube.ultima ? 'Última sincronización: ' + new Date(S.nube.ultima).toLocaleString('es-CL') : '');
  },

  // ===================================================================
  // RESUMEN
  // ===================================================================
  vista_inicio() {
    const an = this.analizar(); const pend = this.pendientes(an);
    const horasAsig = S.asignaciones.reduce((t, a) => t + (a.franja && this.cursosDe(a).length > 1 ? 0 : num(a.horas)), 0);
    const reqGrilla = this.unidades().reduce((t, u) => t + u.horas, 0); const ub = [...an.horasUnidad.values()].reduce((a, b) => a + b, 0);
    const docs = S.docentes.filter(d => !d.vacante);
    const cargas = S.docentes.map(d => ({ d, c: this.cargaDocente(d.id) }));
    const sobre = cargas.filter(x => x.c.contrato && x.c.aula > x.c.max), bajo = cargas.filter(x => x.c.contrato && x.c.aula < x.c.max - 2 && !x.d.vacante);
    const diag = this.diagnostico();
    const pasos = [
      ['Importar DOTACIÓN 2027 (hojas SR y Carga 2027)', S.asignaciones.length > 0, 'importar'],
      ['Revisar docentes, horas de contrato y vacantes', S.docentes.length > 0 && !S.docentes.some(d => d.vacante && this.cargaDocente(d.id).aula), 'docentes'],
      ['Asignar sala, jornada y jefatura a cada curso', S.cursos.every(c => c.sala && Q.jefeCurso(c)), 'cursos'],
      ['Ordenar electivos y franjas (3° y 4° medio, artes/música)', S.asignaciones.some(a => a.franja), 'asignacion'],
      ['Registrar actividades no lectivas fijas (consejo, reuniones, colaborativo)', S.eventos.length > 0, 'eventos'],
      ['Generar y ajustar los horarios por curso', reqGrilla > 0 && ub >= reqGrilla && !an.choques.length, 'horarios'],
      ['Revisar el horario de cada docente', false, 'docente'],
      ['Imprimir o exportar la entrega de carga', false, 'entrega']
    ];
    return `<header class="page__head"><div><h1>Mantenimiento ${esc(DB.cfg().anio)}</h1><p class="lede">${esc(DB.cfg().colegio)} · base de datos de dotación, sedes, asignación docente, horarios y entrega de carga (solo administración/UTP).</p></div>
      <div class="row-actions"><button class="btn" onclick="P.vincularConPlataforma()">${ico('link-2')}Vincular IDs</button><button class="btn btn--primary" onclick="P.abrirPublicarPlataforma()">${ico('send')}Configurar plataforma…</button></div></header>
      <div class="stats stats--6">
        <div class="stat" data-tone="obs"><span class="stat__num num">${docs.length}</span><span class="stat__label">docentes${S.docentes.length - docs.length ? ` (+${S.docentes.length - docs.length} vacantes)` : ''}</span></div>
        <div class="stat" data-tone="conv"><span class="stat__num num">${S.cursos.length}</span><span class="stat__label">cursos</span></div>
        <div class="stat" data-tone="plan"><span class="stat__num num">${fmtN(horasAsig, 0)}</span><span class="stat__label">horas de aula asignadas</span></div>
        <div class="stat" data-tone="${ub >= reqGrilla && reqGrilla ? 'conv' : 'warn'}"><span class="stat__num num">${ub}/${reqGrilla}</span><span class="stat__label">horas ubicadas en horarios</span></div>
        <div class="stat" data-tone="${an.choques.length ? 'proto' : 'conv'}"><span class="stat__num num">${an.choques.length}</span><span class="stat__label">choques de horario</span></div>
        <div class="stat" data-tone="${sobre.length ? 'proto' : 'conv'}"><span class="stat__num num">${sobre.length}</span><span class="stat__label">docentes sobre el máximo 65/35</span></div></div>
      <div class="grid-2">
        <section class="panel"><h2>${ico('list-checks')}Pasos sugeridos</h2><ol class="pl-pasos">${pasos.map(([t, ok, v]) => `<li class="${ok ? 'is-ok' : ''}">${ico(ok ? 'check-circle-2' : 'circle')}<button class="link-btn" onclick="P.ir('${v}')">${esc(t)}</button></li>`).join('')}</ol></section>
        <section class="panel"><h2>${ico('alert-circle')}Para revisar (${diag.length})</h2>${diag.length ? `<ul class="pl-lista pl-scroll">${diag.slice(0, 80).map(d => `<li>${chip(d.nivel === 'proto' ? 'Importante' : d.nivel === 'warn' ? 'Revisar' : 'Dato', d.nivel)} ${esc(d.txt)}</li>`).join('')}</ul>` : empty('check-circle-2', 'Sin observaciones.')}</section></div>
      <section class="panel"><h2>${ico('bar-chart-3')}Horas por asignatura y ciclo</h2>${this.tablaAsignaturas()}</section>
      <div class="grid-2">
        <section class="panel"><h2>${ico('trending-up')}Sobre el máximo de aula (65/35)</h2>${sobre.length ? this.tablaCargaMini(sobre) : empty('check-circle-2', 'Ningún docente supera el máximo de horas de aula de su contrato.')}</section>
        <section class="panel"><h2>${ico('trending-down')}Con horas de aula disponibles</h2>${bajo.length ? this.tablaCargaMini(bajo) : empty('check-circle-2', 'No hay docentes con más de 2 h de aula disponibles.')}</section></div>
      ${pend.length ? `<section class="panel"><h2>${ico('calendar-x')}Pendiente en horarios (${pend.length})</h2><div class="table-wrap"><table class="table table--dense"><thead><tr><th>Cursos</th><th>Asignatura / franja</th><th>Docentes</th><th class="t-num">Horas</th><th class="t-num">Ubicadas</th></tr></thead><tbody>${pend.slice(0, 60).map(x => `<tr><td>${esc(this.resumirCursos(x.u.cursos))}</td><td>${esc(x.u.etiqueta)}</td><td class="small">${esc(x.u.docentes.map(d => Q.codDoc(d)).join(', ') || 'sin docente')}</td><td class="t-num num">${x.u.horas}</td><td class="t-num num">${x.ubicadas}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
  },
  tablaAsignaturas() {
    const rs = this.resumenAsignaturas(); if (!rs.length) return empty('table-2', 'Importe la dotación o agregue asignaciones para ver el resumen.');
    const ciclos = [...new Set(S.cursos.map(c => c.ciclo))];
    const tot = rs.reduce((t, r) => t + r.horas, 0);
    return `<div class="table-wrap"><table class="table table--dense"><thead><tr><th>Asignatura</th>${ciclos.map(c => `<th class="t-num">${esc(c)}</th>`).join('')}<th class="t-num">Total</th><th class="t-num">Sin docente / vacante</th><th class="t-num">Contrato requerido*</th></tr></thead><tbody>
      ${rs.map(r => `<tr><td>${esc(Q.asig(r.asig)?.nombre || r.asig)}</td>${ciclos.map(c => `<td class="t-num num">${r.porCiclo[c] ? fmtN(r.porCiclo[c]) : ''}</td>`).join('')}<td class="t-num num"><strong>${fmtN(r.horas)}</strong></td><td class="t-num num" ${r.sinDocente ? 'data-level="high"' : ''}>${r.sinDocente ? fmtN(r.sinDocente) : ''}</td><td class="t-num num">${fmtN(cronoDeAula(r.horas))}</td></tr>`).join('')}
      <tr class="is-muted"><td><strong>Total</strong></td>${ciclos.map(c => `<td class="t-num num">${fmtN(rs.reduce((t, r) => t + (r.porCiclo[c] || 0), 0))}</td>`).join('')}<td class="t-num num"><strong>${fmtN(tot)}</strong></td><td class="t-num num">${fmtN(rs.reduce((t, r) => t + r.sinDocente, 0))}</td><td class="t-num num">${fmtN(cronoDeAula(tot))}</td></tr></tbody></table></div>
      <p class="note small">${ico('info')}*Horas de contrato que requieren esas horas de aula: (horas × 45 ÷ 0,65) ÷ 60, como en la hoja "Carga 2027". Las franjas compartidas (electivos) se cuentan una vez por asignación.</p>`;
  },
  tablaCargaMini(lista) {
    return `<div class="table-wrap"><table class="table table--dense"><thead><tr><th>Docente</th><th class="t-num">Contrato</th><th class="t-num">Máx. aula</th><th class="t-num">Asignadas</th><th class="t-num">Dif.</th></tr></thead><tbody>${lista.map(({ d, c }) => `<tr><td><button class="link-btn" onclick="P.editarDocente('${esc(d.id)}')">${esc(d.nombre || d.codigo)}</button></td><td class="t-num num">${fmtN(c.contrato)}</td><td class="t-num num">${c.max}</td><td class="t-num num">${fmtN(c.aula)}</td><td class="t-num num" ${c.dif < 0 ? 'data-level="high"' : ''}>${fmtN(c.dif)}</td></tr>`).join('')}</tbody></table></div>`;
  },

  // ===================================================================
  // IMPORTAR
  // ===================================================================
  vista_importar() {
    return `<header class="page__head"><div><h1>Importar planillas</h1><p class="lede">Cargue las planillas que ya usa el colegio. Todo se revisa antes de guardar y puede volver a cargarse cuando cambien.</p></div></header>
      <div class="grid-2">
        <section class="panel"><h2>${ico('file-spreadsheet')}DOTACIÓN ${esc(DB.cfg().anio)}</h2>
          <p>Lee la DOTACIÓN completa: <strong>SR</strong> (curso × asignatura → docente y horas, talleres, plan diferenciado y electivos), <strong>Carga ${esc(S.anio)}</strong> (datos, jefaturas, horas SEP, contrato del año anterior y horas de contrato SR/SEP/PIE), <strong>PIE ${esc(S.anio)}</strong> (NEET, NEEP y docente PIE por curso), <strong>Carga PIE</strong> y la tabla <strong>6535</strong>.</p>
          <ul class="bullets"><li>Los códigos que están en SR pero no en Carga (por ejemplo "Profe Artes") quedan como <strong>vacantes</strong>.</li><li>Los electivos se reparten en franjas sin repetir docente; luego puede ajustarlas.</li><li>Los horarios ya armados se conservan.</li><li>También acepta la DOTACIÓN exportada por esta utilidad (usa su hoja "Asignaciones").</li></ul>
          <div class="row-actions"><label class="btn btn--primary">${ico('upload')}Elegir DOTACIÓN.xlsx<input type="file" accept=".xlsx,.xls" hidden onchange="P.abrirImportarDotacion(this.files[0]); this.value=''"></label>
          <button class="btn" onclick="P.exportarDotacion()">${ico('file-down')}Exportar DOTACIÓN ${esc(S.anio)}</button></div></section>
        <section class="panel"><h2>${ico('calendar-range')}Horarios por curso</h2>
          <p>Lee archivos con el formato <strong>"COLEGIO … HORARIO DE CLASES"</strong> (por ejemplo, <em>Horarios 2026 FINAL</em> o <em>Horarios JEC 2027</em>): un bloque por curso con profesor jefe, sala y la grilla Lu a Vi.</p>
          <ul class="bullets"><li>Cada clase se vincula con la asignación del curso (misma asignatura) y así ocupa al docente.</li><li>"Electivo 1, 2…" se vincula con la franja del mismo nombre.</li><li>Sirve para partir desde el horario del año anterior o para traer lo que armó en otro programa.</li></ul>
          <label class="btn btn--primary">${ico('upload')}Elegir archivo de horarios<input type="file" accept=".xlsx,.xls" hidden onchange="P.abrirImportarHorarios(this.files[0]); this.value=''"></label></section></div>
      <section class="panel"><h2>${ico('arrow-right-left')}Trabajar con otro programa de horarios</h2>
        <p>Si distribuye los horarios en otro programa, use esta utilidad para preparar los datos y para revisar el resultado:</p>
        <ol class="steps"><li><strong>FET</strong> (libre): en <strong>Parámetros y FET</strong> exporte el archivo <code>.fet</code>, ábralo y genere en FET, e importe aquí el resultado.</li><li>Otro programa: exporte la lista de clases (curso, asignatura, docente, horas, sala y franja) desde <strong>Entrega de carga → Exportar planilla</strong> (hoja "Detalle por asignación"), arme los horarios y exporte el resultado con el formato de horario por curso del colegio para importarlo aquí.</li><li>La utilidad genera los horarios de cada docente, revisa choques y calcula la ocupación de salas.</li></ol></section>`;
  },

  // ===================================================================
  // DOCENTES
  // ===================================================================
  ordenarDocentesPor(col) {
    const f = S.filtro.doc = S.filtro.doc || { q: '', est: '', ord: 'apellido', dir: 1 };
    const esNum = ['ped', 'req', 'sr', 'sep', 'pie', 'total'].includes(col);
    if (f.ord === col) f.dir = -(f.dir || 1);
    else { f.ord = col; f.dir = esNum ? -1 : 1; }
    this.render();
  },
  docentesFiltradosYOrdenados() {
    const f = S.filtro.doc = S.filtro.doc || { q: '', est: '', ord: 'apellido', dir: 1 };
    if (!f.ord) f.ord = 'apellido';
    if (!f.dir) f.dir = 1;
    const q = norm(f.q);
    let lista = Q.docentes().map(d => {
      const c = this.cargaDocente(d.id);
      const req = c.aula ? contratoDeAula(c.aula) : 0;
      const excede = c.aula > 0 && req === null;
      const sobreSr = (c.sr > 0 || c.porTipo.SR > 0) && c.difSr < 0;
      const sobrePie = c.pie > 0 && c.difPie < 0;
      return {
        d, c,
        req: excede ? Math.ceil(c.crono) : (req || 0),
        excede,
        sr: c.sr,
        sep: c.sep,
        pie: c.pie,
        sobreSr,
        sobrePie,
        dispSr: c.sr > 0 && c.difSr > 0 ? c.difSr : 0,
        dispSep: c.dispSep,
        jef: Q.jefatura(d.id),
        depto: [d.depto, d.ciclo].filter(Boolean).join(' · ')
      };
    });
    if (q) lista = lista.filter(x => norm(`${x.d.nombre} ${x.d.codigo} ${x.d.depto} ${x.d.ciclo}`).includes(q));
    if (f.est === 'sobre') lista = lista.filter(x => !x.d.vacante && x.c.contrato && (x.sobreSr || x.sobrePie));
    if (f.est === 'dispSr' || f.est === 'bajo') lista = lista.filter(x => !x.d.vacante && x.dispSr > 0);
    if (f.est === 'dispSep') lista = lista.filter(x => !x.d.vacante && x.dispSep > 0);
    if (f.est === 'vacante') lista = lista.filter(x => x.d.vacante);
    if (f.est === 'sin') lista = lista.filter(x => !x.c.aula);
    const dir = f.dir, ord = f.ord;
    const cmpTxt = (a, b) => String(a || '').localeCompare(String(b || ''), 'es');
    const tie = (a, b) => cmpTxt(Q.apellidoDoc(a.d), Q.apellidoDoc(b.d)) || cmpTxt(Q.nombreCorto(a.d), Q.nombreCorto(b.d));
    const estPeso = x => x.d.vacante ? 6 : !x.c.contrato ? 5 : (x.sobreSr || x.sobrePie) ? 0 : x.dispSr > 0 ? 1 : x.dispSep > 0 ? 2 : 3;
    lista.sort((a, b) => {
      let r = 0;
      if (ord === 'apellido') r = cmpTxt(Q.apellidoDoc(a.d), Q.apellidoDoc(b.d));
      else if (ord === 'nombre') r = cmpTxt(Q.nombreCorto(a.d), Q.nombreCorto(b.d));
      else if (ord === 'ped') r = a.c.aula - b.c.aula;
      else if (ord === 'req') r = a.req - b.req;
      else if (ord === 'sr') r = a.sr - b.sr;
      else if (ord === 'sep') r = a.sep - b.sep;
      else if (ord === 'pie') r = a.pie - b.pie;
      else if (ord === 'total') r = a.c.contrato - b.c.contrato;
      else if (ord === 'depto') r = cmpTxt(a.depto, b.depto);
      else if (ord === 'jef') r = cmpTxt(a.jef || 'zzz', b.jef || 'zzz');
      else if (ord === 'estado') r = estPeso(a) - estPeso(b) || (a.c.difSr - b.c.difSr) || (b.dispSep - a.dispSep);
      return (r * dir) || tie(a, b);
    });
    return { lista, f };
  },
  estadoDocenteHtml(x) {
    if (x.d.vacante) return chip('Vacante', 'warn');
    if (!x.c.contrato) return chip('Sin contrato', 'warn');
    const partes = [];
    const tieneSr = x.sr > 0 || x.c.porTipo.SR > 0;
    if (tieneSr) {
      if (x.c.difSr < 0) partes.push(`<span class="chip" data-tone="proto" title="SR: ${fmtN(x.c.porTipo.SR)} asignadas vs máx. ${x.c.maxSr} según tabla 65/35 (${fmtN(x.sr)} h SR)"><span class="pl-dot pl-dot--sr"></span>+${fmtN(-x.c.difSr)} SR sobre</span>`);
      else if (x.c.difSr > 0) partes.push(`<span class="chip pl-est-sr" title="SR disponibles según tabla 65/35: ${fmtN(x.c.difSr)} h (${fmtN(x.c.porTipo.SR)}/${x.c.maxSr} para ${fmtN(x.sr)} h SR)"><span class="pl-dot pl-dot--sr"></span>${fmtN(x.c.difSr)} SR disp.</span>`);
      else partes.push(`<span class="chip" data-tone="conv" title="SR completo según tabla 65/35 (${fmtN(x.c.porTipo.SR)}/${x.c.maxSr})"><span class="pl-dot pl-dot--sr"></span>SR OK</span>`);
    }
    if (x.dispSep > 0) {
      partes.push(`<span class="chip pl-est-sep" title="SEP disponibles: todas las ${fmtN(x.dispSep)} h SEP están disponibles"><span class="pl-dot pl-dot--sep"></span>${fmtN(x.dispSep)} SEP disp.</span>`);
    }
    if (x.pie > 0 && (!tieneSr && !x.dispSep || x.sobrePie)) {
      if (x.c.difPie < 0) partes.push(`<span class="chip" data-tone="proto" title="PIE: ${fmtN(x.c.porTipo.PIE)} asignadas vs máx. ${x.c.maxPie}"><span class="pl-dot pl-dot--pie"></span>+${fmtN(-x.c.difPie)} PIE sobre</span>`);
      else if (x.c.difPie > 0) partes.push(`<span class="chip pl-est-pie" title="PIE disponibles según tabla 65/35: ${fmtN(x.c.difPie)} h"><span class="pl-dot pl-dot--pie"></span>${fmtN(x.c.difPie)} PIE disp.</span>`);
      else partes.push(`<span class="chip" data-tone="conv" title="PIE completo (${fmtN(x.c.porTipo.PIE)}/${x.c.maxPie})"><span class="pl-dot pl-dot--pie"></span>PIE OK</span>`);
    }
    return partes.length ? `<span class="pl-est-wrap">${partes.join('')}</span>` : chip('OK', 'conv');
  },
  estadoDocenteTexto(x) {
    if (x.d.vacante) return 'Vacante';
    if (!x.c.contrato) return 'Sin contrato';
    const partes = [];
    const tieneSr = x.sr > 0 || x.c.porTipo.SR > 0;
    if (tieneSr) {
      if (x.c.difSr < 0) partes.push(`+${fmtN(-x.c.difSr)} SR sobre`);
      else if (x.c.difSr > 0) partes.push(`${fmtN(x.c.difSr)} SR disp.`);
      else partes.push('SR OK');
    }
    if (x.dispSep > 0) partes.push(`${fmtN(x.dispSep)} SEP disp.`);
    if (x.pie > 0 && (!tieneSr && !x.dispSep || x.sobrePie)) {
      if (x.c.difPie < 0) partes.push(`+${fmtN(-x.c.difPie)} PIE sobre`);
      else if (x.c.difPie > 0) partes.push(`${fmtN(x.c.difPie)} PIE disp.`);
      else partes.push('PIE OK');
    }
    return partes.length ? partes.join(' · ') : 'OK';
  },
  vista_docentes() {
    const { lista, f } = this.docentesFiltradosYOrdenados();
    const sum = fn => lista.reduce((t, x) => t + num(fn(x)), 0);
    const totDispSr = sum(x => !x.d.vacante ? x.dispSr : 0);
    const totDispSep = sum(x => !x.d.vacante ? x.dispSep : 0);
    const flecha = col => f.ord === col ? (f.dir > 0 ? ' ▲' : ' ▼') : '';
    const thOrd = (col, label, cls = '', tit = '') => `<th class="${cls} pl-cell-click" onclick="P.ordenarDocentesPor('${col}')" title="${esc(tit || 'Clic para ordenar')}">${label}${flecha(col)}</th>`;
    return `<header class="page__head"><div><h1>Docentes y carga</h1><p class="lede">Haga clic en cualquier encabezado para ordenar, o en <strong>Hrs. Ped.</strong> / <strong>Req. SR</strong> para ver las asignaturas. En <strong>Estado</strong>, SR usa la tabla 65/35 y las horas SEP son siempre disponibles.</p></div>
      <div class="row-actions"><button class="btn" onclick="P.imprimirDocentesCarga()">${ico('printer')}Imprimir</button><button class="btn btn--primary" onclick="P.editarDocente('')">${ico('user-plus')}Nuevo docente</button></div></header>
      <section class="panel"><div class="filters pl-filtros">${field('Buscar', `<input type="search" class="input input--sm" value="${esc(f.q)}" placeholder="Nombre, departamento, ciclo" oninput="S.filtro.doc.q=this.value; clearTimeout(P._qt); P._qt=setTimeout(()=>{P.render(); const i=document.querySelector('.pl-filtros input'); i.focus(); i.setSelectionRange(i.value.length,i.value.length)},300)">`)}
        <div class="segs" role="group" aria-label="Filtro">${[['', 'Todos'], ['sobre', 'Sobre máx. SR'], ['dispSr', 'Con disp. SR'], ['dispSep', 'Con disp. SEP'], ['sin', 'Sin horas de aula'], ['vacante', 'Vacantes']].map(([v, t]) => `<button class="seg" aria-pressed="${f.est === v || (v === 'dispSr' && f.est === 'bajo')}" onclick="S.filtro.doc.est='${v}'; P.render()">${t}</button>`).join('')}</div>
        <div class="segs" role="group" aria-label="Orden nombre/apellido">${[['apellido', 'Por apellido'], ['nombre', 'Por nombre']].map(([v, t]) => `<button class="seg" aria-pressed="${f.ord === v}" onclick="P.ordenarDocentesPor('${v}')">${t}${f.ord === v ? (f.dir > 0 ? ' ▲' : ' ▼') : ''}</button>`).join('')}</div></div>
      ${lista.length ? `<div class="table-wrap pl-sticky-wrap"><table class="table table--dense pl-dense pl-sheet pl-tabla-doc"><thead><tr>
        ${thOrd(f.ord === 'nombre' ? 'nombre' : 'apellido', 'Docente', '', 'Clic para ordenar por apellido o nombre')}
        ${thOrd('ped', 'Hrs. Ped.', 't-num pl-col-ped', 'Ordenar por horas pedagógicas')}
        ${thOrd('req', 'Req. SR', 't-num pl-col-req', 'Ordenar por horas requeridas SR')}
        ${thOrd('sr', '<span class="pl-dot pl-dot--sr" aria-hidden="true"></span>SR', 't-num pl-col-sr', 'Ordenar por contrato SR')}
        ${thOrd('sep', '<span class="pl-dot pl-dot--sep" aria-hidden="true"></span>SEP', 't-num pl-col-sep', 'Ordenar por contrato SEP')}
        ${thOrd('pie', '<span class="pl-dot pl-dot--pie" aria-hidden="true"></span>PIE', 't-num pl-col-pie', 'Ordenar por contrato PIE')}
        ${thOrd('total', 'Total', 't-num', 'Ordenar por contrato total')}
        ${thOrd('depto', 'Depto. · ciclo', '', 'Ordenar por departamento y ciclo')}
        ${thOrd('jef', `Jef. ${esc(String(DB.cfg().anio).slice(2))}`, '', 'Ordenar por jefatura (según Orientación)')}
        ${thOrd('estado', 'Estado', '', 'Ordenar por estado SR / SEP')}
      </tr></thead><tbody>
        ${lista.map(x => `<tr class="${x.d.vacante ? 'is-muted' : ''}">
            <td class="pl-sheet-nom"><button class="link-btn pl-doc-nom" title="${esc(x.d.nombre || x.d.codigo)}" onclick="P.editarDocente('${esc(x.d.id)}')">${esc(Q.nombreCorto(x.d))}</button></td>
            <td class="t-num num pl-col-ped pl-cell-click" onclick="P.abrirPopupHoras('${esc(x.d.id)}', event)" title="Clic para ver asignaturas">${x.c.aula ? `<strong>${fmtN(x.c.aula)}</strong>` : '<span class="muted">0</span>'}</td>
            <td class="t-num num pl-col-req pl-cell-click" ${x.excede ? 'data-level="high"' : ''} onclick="P.abrirPopupHoras('${esc(x.d.id)}', event)" title="Clic para ver asignaturas">${x.req ? (x.excede ? `>${fmtN(x.req)}` : fmtN(x.req)) : '<span class="muted">0</span>'}</td>
            <td class="t-num num pl-col-sr">${x.sr ? fmtN(x.sr) : ''}</td>
            <td class="t-num num pl-col-sep">${x.sep ? fmtN(x.sep) : ''}</td>
            <td class="t-num num pl-col-pie">${x.pie ? fmtN(x.pie) : ''}</td>
            <td class="t-num num"><strong>${x.c.contrato ? fmtN(x.c.contrato) : ''}</strong></td>
            <td class="small">${esc(x.depto)}</td>
            <td class="small">${esc(x.jef)}</td>
            <td>${this.estadoDocenteHtml(x)}</td>
          </tr>`).join('')}
        </tbody><tfoot><tr class="pl-sheet-tot">
          <th>Total (${lista.length})</th>
          <th class="t-num num pl-col-ped">${fmtN(sum(x => x.c.aula))}</th>
          <th class="t-num num pl-col-req">${fmtN(sum(x => x.req))}</th>
          <th class="t-num num pl-col-sr">${fmtN(sum(x => x.sr))}</th>
          <th class="t-num num pl-col-sep">${fmtN(sum(x => x.sep))}</th>
          <th class="t-num num pl-col-pie">${fmtN(sum(x => x.pie))}</th>
          <th class="t-num num">${fmtN(sum(x => x.c.contrato))}</th>
          <th colspan="2"></th>
          <th class="small"><span class="pl-est-wrap">${totDispSr ? `<span class="chip pl-est-sr"><span class="pl-dot pl-dot--sr"></span>${fmtN(totDispSr)} SR</span>` : ''}${totDispSep ? `<span class="chip pl-est-sep"><span class="pl-dot pl-dot--sep"></span>${fmtN(totDispSep)} SEP</span>` : ''}</span></th>
        </tr></tfoot></table></div>` : empty('users-round', S.docentes.length ? 'Ningún docente coincide con el filtro.' : 'Importe la DOTACIÓN o agregue docentes.')}
      </section>`;
  },

  abrirPopupHoras(docId, ev) {
    ev?.stopPropagation?.();
    this.cerrarPopupHoras();
    const d = Q.docente(docId); if (!d) return;
    const c = this.cargaDocente(docId);
    const req = c.aula ? (contratoDeAula(c.aula) ?? `>${Math.ceil(c.crono)}`) : 0;
    const filas = [...c.lista].sort((a, b) => (Q.curso(this.cursosDe(a)[0])?.orden ?? 99) - (Q.curso(this.cursosDe(b)[0])?.orden ?? 99) || (Q.asig(a.asignatura)?.orden ?? 99) - (Q.asig(b.asignatura)?.orden ?? 99));
    const pop = document.createElement('div');
    pop.id = 'pl-pop-horas';
    pop.className = 'pl-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', `Asignaturas de ${Q.nombreCorto(d)}`);
    const cursosTxt = a => { const cs = this.cursosDe(a); return cs.length > 2 ? this.resumirCursos(cs) : cs.map(x => Q.nombreCurso(x)).join(', '); };
    const dotCls = t => t === 'SEP' ? 'pl-dot--sep' : t === 'PIE' ? 'pl-dot--pie' : 'pl-dot--sr';
    pop.innerHTML = `<div class="pl-pop__head">
        <div><strong>${esc(Q.nombreCorto(d))}</strong><div class="small muted">${fmtN(c.aula)} h ped. · ${esc(req)} h req. SR</div></div>
        <button type="button" class="icon-btn icon-btn--sm" aria-label="Cerrar" onclick="P.cerrarPopupHoras()">${ico('x')}</button>
      </div>
      ${filas.length ? `<table class="pl-pop__tbl"><thead><tr><th>Curso</th><th>Asignatura</th><th class="t-num">Hrs</th></tr></thead><tbody>
        ${filas.map(a => `<tr onclick="P.cerrarPopupHoras(); P.editarAsignacion('${esc(a.id)}')" title="Clic para editar asignación">
          <td>${esc(cursosTxt(a))}</td>
          <td><span class="pl-dot ${dotCls(a.tipo || 'SR')}" title="${esc(a.tipo || 'SR')}"></span>${esc(Q.asig(a.asignatura)?.corto || Q.asig(a.asignatura)?.nombre || a.asignatura)}${a.nombre ? ` · ${esc(a.nombre)}` : ''}</td>
          <td class="t-num num"><strong>${fmtN(a.horas)}</strong></td></tr>`).join('')}
      </tbody></table>` : '<p class="small muted" style="margin:0.4rem 0">Sin asignaturas asignadas.</p>'}
      <div class="pl-pop__foot">
        <button type="button" class="link-btn" onclick="P.cerrarPopupHoras(); P.editarDocente('${esc(d.id)}')">Editar ficha</button>
        <button type="button" class="link-btn" onclick="P.cerrarPopupHoras(); S.sel.docente='${esc(d.id)}'; P.ir('docente')">Ver horario</button>
        <button type="button" class="link-btn" onclick="P.cerrarPopupHoras(); S.sel.docente='${esc(d.id)}'; P.ir('entrega')">Entrega de carga</button>
      </div>`;
    document.body.appendChild(pop);
    icons();
    // Posicionar junto a la celda clicada sin salirse de la pantalla
    const rect = ev?.currentTarget?.getBoundingClientRect?.();
    if (rect && typeof window !== 'undefined' && window.innerWidth) {
      const pw = Math.min(360, window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - pw - 8));
      const spaceBelow = window.innerHeight - rect.bottom;
      pop.style.left = left + 'px';
      if (spaceBelow < 220 && rect.top > spaceBelow) {
        pop.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
      } else {
        pop.style.top = (rect.bottom + 4) + 'px';
      }
    }
    this._popOut = e => { if (!pop.contains(e.target)) this.cerrarPopupHoras(); };
    this._popKey = e => { if (e.key === 'Escape') this.cerrarPopupHoras(); };
    setTimeout(() => {
      document.addEventListener('click', this._popOut);
      document.addEventListener('keydown', this._popKey);
    }, 0);
  },
  cerrarPopupHoras() {
    el('pl-pop-horas')?.remove();
    if (this._popOut) { document.removeEventListener('click', this._popOut); this._popOut = null; }
    if (this._popKey) { document.removeEventListener('keydown', this._popKey); this._popKey = null; }
  },

  editarDocente(id) {
    const d = id ? Q.docente(id) : { id: '', horas: {}, bloqueos: [] };
    if (!d) return;
    const h = d.horas || {};
    const n = (k, l) => field(l, `<input type="number" step="1" min="0" max="44" class="input num" id="dd-${k}" value="${esc(h[k] ?? '')}">`);
    const bloq = (d.bloqueos || []).map((b, i) => this.filaBloqueo(b, i)).join('');
    ui.modal({ title: id ? `Editar: ${d.nombre || d.codigo}` : 'Nuevo docente', size: 'lg',
      extra: id ? `<button type="button" class="btn btn--danger" onclick="P.borrarDocente('${esc(id)}')">${ico('trash-2')}Eliminar</button><button type="button" class="btn" onclick="ui.close(); S.sel.docente='${esc(id)}'; P.ir('docente')">${ico('calendar')}Horario</button><button type="button" class="btn" onclick="ui.close(); S.sel.docente='${esc(id)}'; P.ir('entrega')">${ico('file-signature')}Entrega de carga</button>` : '',
      body: `<div class="grid-2">
        ${field('Nombre completo', `<input class="input" id="dd-nombre" value="${esc(d.nombre || '')}">`)}${field('Código (como en la hoja SR)', `<input class="input num" id="dd-codigo" value="${esc(d.codigo || '')}" placeholder="APELLIDO-I">`)}
        ${field('RUT', `<input class="input num" id="dd-rut" value="${esc(d.rut || '')}">`)}${field('Correo', `<input class="input" type="email" id="dd-correo" value="${esc(d.correo || '')}">`)}
        ${field('Departamento', `<input class="input" id="dd-depto" value="${esc(d.depto || '')}" list="dl-deptos">`)}${field('Ciclo', `<input class="input" id="dd-ciclo" value="${esc(d.ciclo || '')}" list="dl-ciclos">`)}
        ${field('Otras funciones (horas no lectivas asignadas)', `<input class="input" id="dd-otras" value="${esc(d.otras || '')}" placeholder="Ej.: DEPTO, 3 Taller Teatro">`, 'span-2')}
        ${field('Observaciones', `<input class="input" id="dd-obs" value="${esc(d.obs || '')}">`, 'span-2')}</div>
        <datalist id="dl-deptos">${[...new Set(S.docentes.map(x => x.depto).filter(Boolean))].map(x => `<option value="${esc(x)}">`).join('')}</datalist><datalist id="dl-ciclos">${[...new Set(S.docentes.map(x => x.ciclo).filter(Boolean))].map(x => `<option value="${esc(x)}">`).join('')}</datalist>
        <fieldset class="subpanel"><legend>Horas de contrato ${esc(DB.cfg().anio)}</legend><div class="pl-grid6">${n('srTit', 'SR titular')}${n('sepTit', 'SEP titular')}${n('pieTit', 'PIE titular')}${n('srCta', 'SR contrata')}${n('sepCta', 'SEP contrata')}${n('pieCta', 'PIE contrata')}</div>
          <div class="grid-2">${field('Horas SEP (columna "Horas SEP" de la dotación)', `<input type="number" step="1" min="0" max="44" class="input num" id="dd-sepF" value="${esc(d.sepFunciones ?? '')}">`)}${field(`Contrato ${esc(S.anio - 1)} (para comparar)`, `<input type="number" step="1" min="0" max="44" class="input num" id="dd-ant" value="${esc(d.contratoAnterior ?? '')}">`)}</div>
          ${d.jefHist ? `<p class="small">Jefaturas anteriores: ${esc(Object.entries(d.jefHist).map(([a, j]) => a + ': ' + j).join(' · '))}</p>` : ''}</fieldset>
        ${id ? (() => { const c = this.cargaDocente(id); return `<fieldset class="subpanel"><legend>Cursos y horas asignadas actualmente (${fmtN(c.aula)} h aula · ${fmtN(c.crono)} h crono${c.porTipo.SEP || c.porTipo.PIE ? ` · SR ${fmtN(c.porTipo.SR)} / SEP ${fmtN(c.porTipo.SEP)} / PIE ${fmtN(c.porTipo.PIE)}` : ''})</legend>${c.lista.length ? `<ul class="pl-lista pl-lista--sm">${c.lista.map(a => `<li><button type="button" class="link-btn" onclick="P.editarAsignacion('${esc(a.id)}')">${esc(this.textoAsignacion(a))}</button></li>`).join('')}</ul>` : '<p class="small muted">Sin cursos asignados todavía.</p>'}</fieldset>`; })() : ''}
        <label class="check"><input type="checkbox" id="dd-vac" ${d.vacante ? 'checked' : ''}><span>Vacante / por contratar (no recibe actividades generales)</span></label>
        <fieldset class="subpanel"><legend>No disponible (el generador no ubicará clases aquí)</legend><div id="dd-bloq" class="stack">${bloq}</div>
          <div class="row-actions"><button type="button" class="btn btn--sm" onclick="P.agregarBloqueo()">${ico('plus')}Agregar bloque</button><button type="button" class="btn btn--sm" onclick="P.agregarBloqueo({dia:'todos', ini:'14:00', fin:'19:45', motivo:'No disponible en la tarde'})">No disponible en la tarde</button><button type="button" class="btn btn--sm" onclick="P.agregarBloqueo({dia:'todos', ini:'08:00', fin:'13:45', motivo:'No disponible en la mañana'})">No disponible en la mañana</button></div></fieldset>`,
      onOk: () => {
        const v = k => el('dd-' + k).value.trim();
        if (!v('nombre') && !v('codigo')) throw new Error('Escriba al menos el nombre o el código.');
        const horas = {}; ['srTit', 'sepTit', 'pieTit', 'srCta', 'sepCta', 'pieCta'].forEach(k => { horas[k] = num(v(k)); });
        const bloqueos = [];
        document.querySelectorAll('#dd-bloq .pl-bloq').forEach(row => { const dia = row.querySelector('[data-k=dia]').value; const b = { ini: row.querySelector('[data-k=ini]').value, fin: row.querySelector('[data-k=fin]').value, motivo: row.querySelector('[data-k=motivo]').value.trim() }; if (!b.ini || !b.fin || toMin(b.fin) <= toMin(b.ini)) return; (dia === 'todos' ? [0, 1, 2, 3, 4] : [+dia]).forEach(x => bloqueos.push({ ...b, dia: x })); });
        const doc = { ...d, nombre: v('nombre'), codigo: v('codigo'), rut: v('rut'), correo: v('correo'), depto: v('depto'), ciclo: v('ciclo'), otras: v('otras'), obs: v('obs'), horas, bloqueos, vacante: el('dd-vac').checked, sepFunciones: v('sepF') === '' ? undefined : num(v('sepF')), contratoAnterior: v('ant') === '' ? undefined : num(v('ant')) };
        if (!doc.id) doc.id = v('codigo') ? 'D-' + norm(v('codigo')).replace(/[^a-z0-9]/g, '') : newId('D');
        if (!id && Q.docente(doc.id)) doc.id = newId('D');
        DB.put('docentes', doc); toast('Docente guardado.'); this.render();
      } });
  },
  filaBloqueo(b = {}, i = 0) {
    return `<div class="pl-bloq"><select class="input" data-k="dia" aria-label="Día"><option value="todos">Todos los días</option>${DIAS.map((x, k) => `<option value="${k}" ${String(b.dia) === String(k) ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <input type="time" class="input" data-k="ini" value="${esc(b.ini || '08:00')}" aria-label="Desde"><input type="time" class="input" data-k="fin" value="${esc(b.fin || '09:30')}" aria-label="Hasta">
      <input class="input" data-k="motivo" value="${esc(b.motivo || '')}" placeholder="Motivo (opcional)" aria-label="Motivo"><button type="button" class="icon-btn icon-btn--sm" aria-label="Quitar" onclick="this.parentElement.remove()">${ico('x')}</button></div>`;
  },
  agregarBloqueo(b) { const box = el('dd-bloq'); box.insertAdjacentHTML('beforeend', this.filaBloqueo(b || {})); if (b && b.dia === 'todos') box.lastElementChild.querySelector('[data-k=dia]').value = 'todos'; icons(); },
  borrarDocente(id) {
    const n = S.asignaciones.filter(a => same(a.docente, id)).length;
    ui.confirm(`¿Eliminar a ${Q.nombreDoc(id)}? ${n ? `Sus ${n} asignaciones quedarán sin docente.` : ''}`, () => {
      S.asignaciones.filter(a => same(a.docente, id)).forEach(a => DB.put('asignaciones', { ...a, docente: '' }));
      S.cursos.filter(c => same(c.jefe, id)).forEach(c => DB.put('cursos', { ...c, jefe: '' }));
      DB.remove('docentes', id); toast('Docente eliminado.'); this.render();
    }, 'Eliminar');
  },

  // ===================================================================
  // ASIGNACIÓN (reemplaza la hoja SR)
  // ===================================================================
  vista_asignacion() {
    const ciclos = [...new Set(Q.cursos().map(c => c.ciclo))];
    const f = S.filtro.asig = S.filtro.asig || { ciclo: ciclos[1] || ciclos[0] };
    const tabs = `<div class="tabs" role="tablist">${[...ciclos, 'Franjas y electivos'].map(c => `<button class="tab" role="tab" aria-selected="${f.ciclo === c}" onclick="S.filtro.asig.ciclo=${jsq(c)}; P.render()">${esc(c)}</button>`).join('')}</div>`;
    const head = `<header class="page__head"><div><h1>Asignación de profesores</h1><p class="lede">Reemplaza la hoja SR: cada celda es una asignatura del curso con su docente y horas. Haga clic para editar; use "+" para dividir entre dos docentes o agregar horas SEP/PIE.</p></div>
      <div class="row-actions"><button class="btn" onclick="P.imprimirAsignacionCiclo(${jsq(f.ciclo)})">${ico('printer')}Imprimir ${f.ciclo === 'Franjas y electivos' ? 'franjas' : 'ciclo'} (Oficio)</button><button class="btn" onclick="P.imprimirAsignacionTodos()">${ico('printer')}Imprimir todos los ciclos</button><button class="btn btn--primary" onclick="P.editarAsignacion('', {})">${ico('plus')}Nueva asignación</button></div></header>`;
    if (f.ciclo === 'Franjas y electivos') return head + tabs + this.vistaFranjas();
    const cursos = Q.cursos().filter(c => c.ciclo === f.ciclo);
    const ids = new Set(cursos.map(c => String(c.id)));
    const delCiclo = S.asignaciones.filter(a => a.asignatura !== 'pie' && !a.franja && this.cursosDe(a).some(cid => ids.has(cid)));
    const usadas = new Set(delCiclo.map(a => a.asignatura));
    const cols = Q.asignaturas().filter(a => usadas.has(a.id));
    const extra = Q.asignaturas().filter(a => !usadas.has(a.id));
    const franjasCurso = c => S.asignaciones.filter(a => a.franja && this.cursosDe(a).includes(String(c)));
    return head + tabs + `<section class="panel"><div class="table-wrap pl-sticky-wrap pl-sr-wrap"><table class="table table--dense pl-dense pl-sr"><thead><tr><th>Curso</th>${cols.map(a => `<th>${esc(a.corto || a.nombre)}</th>`).join('')}<th>Franjas</th><th class="t-num">Total</th><th class="t-num">Plan</th></tr></thead><tbody>
      ${cursos.map(c => {
        const mis = delCiclo.filter(a => this.cursosDe(a).includes(String(c.id)));
        const fr = franjasCurso(c.id); const frH = [...new Set(fr.map(a => a.franja))].reduce((s, f) => s + (this.unidad('F:' + f)?.horas || 0), 0);
        const tot = mis.reduce((s, a) => s + num(a.horas), 0) + frH;
        return `<tr><th class="pl-sr__curso">${esc(c.nombre)}</th>${cols.map(col => {
          const xs = mis.filter(a => a.asignatura === col.id);
          return `<td class="pl-sr__c">${xs.map(a => { const comp = this.cursosDe(a).length > 1; return `<button class="pl-sr__a ${!a.docente ? 'is-sin' : ''} ${a.docente && Q.docente(a.docente)?.vacante ? 'is-vac' : ''}" onclick="P.editarAsignacion('${esc(a.id)}')" title="${esc(this.textoAsignacion(a))}"><span>${esc(Q.codDoc(a.docente) || 'Sin doc.')}</span><span class="num">${fmtN(a.horas)}${a.tipo && a.tipo !== 'SR' ? ' ' + a.tipo : ''}</span>${a.nombre || comp ? `<span class="pl-sr__n">${esc([comp ? 'comp.' : '', a.nombre].filter(Boolean).join(' · '))}</span>` : ''}</button>`; }).join('')}<button class="pl-sr__mas" aria-label="Agregar" title="Agregar ${esc(col.nombre)} en ${esc(c.nombre)}" onclick="P.editarAsignacion('', {cursos:['${esc(c.id)}'], asignatura:'${esc(col.id)}'})">+</button></td>`;
        }).join('')}<td class="small">${[...new Set(fr.map(a => a.franja))].map(x => chip(x, 'plan')).join(' ')}</td><td class="t-num num"><strong>${fmtN(tot)}</strong></td><td class="t-num num" ${c.horasPlan && tot !== num(c.horasPlan) ? 'data-level="high"' : ''}>${fmtN(c.horasPlan || 0)}</td></tr>`;
      }).join('')}
      <tr class="is-muted"><th>Total</th>${cols.map(col => `<td class="t-num num">${fmtN(delCiclo.filter(a => a.asignatura === col.id).reduce((s, a) => s + num(a.horas), 0))}</td>`).join('')}<td></td><td class="t-num num"><strong>${fmtN(delCiclo.reduce((s, a) => s + num(a.horas), 0))}</strong></td><td></td></tr></tbody></table></div>
      ${extra.length ? `<div class="row-actions"><span class="small muted">Agregar otra asignatura a este ciclo:</span>${extra.slice(0, 12).map(a => `<button class="chip chip--btn" onclick="P.editarAsignacion('', {cursos:['${esc(cursos[0]?.id)}'], asignatura:'${esc(a.id)}'})">${esc(a.corto || a.nombre)}</button>`).join('')}</div>` : ''}
      <p class="note small">${ico('info')}Rojo en "Plan": el total no coincide con las horas del plan de estudio del curso (se editan en Cursos). Celdas amarillas: sin docente; grises: docente vacante.</p></section>`;
  },

  vistaFranjas() {
    const fr = new Map(); S.asignaciones.filter(a => a.franja).forEach(a => { if (!fr.has(a.franja)) fr.set(a.franja, []); fr.get(a.franja).push(a); });
    const multi = S.asignaciones.filter(a => !a.franja && this.cursosDe(a).length > 1);
    return `<section class="panel"><p class="note">${ico('info')}Una <strong>franja</strong> agrupa asignaciones que ocurren a la misma hora para un grupo de cursos (electivos de 3° y 4° medio, Artes/Música, Religión/Taller). En el horario es un solo bloque que ocupa a todos sus docentes y cursos.</p>
      <div class="row-actions"><button class="btn btn--sm btn--primary" onclick="P.abrirElectivos2027()">${ico('layout-grid')}Reorganizar Electivos 2027 (7 + 7 + 7)</button>
      <button class="btn btn--sm" onclick="P.editarAsignacion('', {asignatura:'ele', cursos:['3MA','3MB','3MC','4MA','4MB','4MC'], franja:'Electivo 1', horas:6})">${ico('plus')}Agregar electivo</button>
      <button class="btn btn--sm" onclick="P.reagruparElectivos()">${ico('shuffle')}Repartir electivos automáticamente</button></div></section>
      ${fr.size ? [...fr.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true })).map(([nombre, xs]) => {
        const docs = xs.map(a => a.docente).filter(Boolean); const rep = docs.filter((d, i) => docs.indexOf(d) !== i);
        const hs = [...new Set(xs.map(a => num(a.horas)))];
        return `<section class="panel"><div class="panel__head"><h2>${ico('layers')}${esc(nombre)}</h2><div class="chips">${chip(`${xs.length} ${xs.length === 1 ? 'opción' : 'opciones'}`, 'neutral')}${chip(this.resumirCursos([...new Set(xs.flatMap(a => this.cursosDe(a)))]), 'ink')}${chip(hs.join(' / ') + ' h c/u', hs.length > 1 && !xs.some(a => a.horasFranja) ? 'proto' : 'neutral')}${chip((this.unidad('F:' + nombre)?.horas ?? 0) + ' h en el horario', 'plan')}${rep.length ? chip('Docente repetido: ' + [...new Set(rep)].map(d => Q.codDoc(d)).join(', '), 'proto') : ''}<button class="btn btn--sm btn--ghost" onclick="P.renombrarFranja(${jsq(nombre)})">${ico('pencil')}Renombrar</button></div></div>
          <div class="table-wrap"><table class="table table--dense"><thead><tr><th>Electivo / asignatura</th><th>Docente</th><th class="t-num">Horas</th><th>Sala</th><th>Cursos</th><th>Mover a</th><th></th></tr></thead><tbody>${xs.map(a => `<tr><td>${esc(a.nombre || Q.asig(a.asignatura)?.nombre)}</td><td>${esc(Q.nombreDoc(a.docente))}</td><td class="t-num num">${fmtN(a.horas)}</td><td class="small">${esc(Q.espacio(a.espacio)?.nombre || '')}</td><td class="small">${esc(this.resumirCursos(this.cursosDe(a)))}</td>
            <td><select class="input input--sm" onchange="P.moverAFranja('${esc(a.id)}', this.value)">${options([['', '—'], ...[...fr.keys()].filter(k => k !== nombre).map(k => [k, k]), ['__nueva', 'Nueva franja…'], ['__sin', 'Sin franja']], '')}</select></td>
            <td><button class="icon-btn icon-btn--sm" aria-label="Editar" onclick="P.editarAsignacion('${esc(a.id)}')">${ico('pencil')}</button></td></tr>`).join('')}</tbody></table></div></section>`;
      }).join('') : `<section class="panel">${empty('layers', 'No hay franjas todavía. Al importar la DOTACIÓN, los electivos se reparten en franjas automáticamente.')}</section>`}
      ${multi.length ? `<section class="panel"><h2>Asignaciones de varios cursos sin franja</h2><ul class="pl-lista">${multi.map(a => `<li><button class="link-btn" onclick="P.editarAsignacion('${esc(a.id)}')">${esc(this.textoAsignacion(a))}</button></li>`).join('')}</ul></section>` : ''}`;
  },
  _areaDeElectivo(a) {
    const txt = norm(a.nombre || '');
    const dep = norm(Q.docente(a.docente)?.depto || '');
    const detectar = s => {
      if (!s) return '';
      if (/\be\.?\s*fis|\befis\b|educacion\s+fisica|ed\.?\s*fis|ejercicio|deporte|corporal|danza/.test(s)) return 'efis';
      if (/\bfisica\b|\(fis\)|\bfis\b/.test(s)) return 'fis';
      if (/biol|cienc|cnat|salud|quim/.test(s)) return 'biol';
      if (/mat|calcul|probab|estadist|limit/.test(s)) return 'mat';
      if (/leng|lit|lectura|comunic|\blee\b/.test(s)) return 'leng';
      if (/hist|geog|econom|ciud|socied/.test(s)) return 'hist';
      if (/fil|estet/.test(s)) return 'fil';
      if (/e\.?\s*tec|\betec\b|tecnol|inform|comput|diseno|arquit/.test(s)) return 'tec';
      if (/a\.?\s*vis|\bavis\b|\baav\b|artes|visual|multimed|audiov|teatro/.test(s)) return 'art';
      if (/mus|interpret|composic/.test(s)) return 'mus';
      return '';
    };
    return detectar(txt) || detectar(dep);
  },
  _puntajeElectivo(slot, franja, a) {
    const txt = norm(a.nombre || '');
    const nomSlot = norm(slot.nombre);
    const esEfis = /\be\.?\s*fis|\befis\b|educacion\s+fisica|ed\.?\s*fis|ejercicio/.test(txt);
    let sc = 0;
    if (txt && txt === nomSlot) sc = 120;
    else if (txt && txt.includes(nomSlot) && !(nomSlot === 'fisica' && esEfis)) sc = 105;
    else if (txt && (slot.aliases || []).some(al => {
      if (al === 'fisica' && esEfis) return false;
      return al.length <= 3 ? new RegExp(`\\b${al}\\b`).test(txt) : txt.includes(al);
    })) sc = 95;
    else {
      const ar = this._areaDeElectivo(a);
      const idx = (slot.areas || []).indexOf(ar);
      if (idx === 0) sc = 60;
      else if (idx > 0) sc = Math.max(30, 52 - idx * 8);
    }
    if (sc > 0 && norm(a.franja) === norm(franja)) sc += 6;
    return sc;
  },
  _prellenarElectivos2027(pool, bloques) {
    const slots = [];
    bloques.forEach((b, bi) => b.opciones.forEach((op, oi) => slots.push({ bi, oi, franja: b.franja, horas: b.horas, ...op, match: null })));
    const usadosPool = new Set();
    const docsPorFranja = new Map(bloques.map(b => [b.franja, new Set()]));
    const elegirMejor = (minScore) => {
      while (true) {
        // Calcular candidatos válidos por cada slot libre; priorizar mayor puntaje y menor cantidad de opciones
        let best = null;
        slots.forEach(sl => {
          if (sl.match) return;
          const cands = [];
          pool.forEach((a, pi) => {
            if (usadosPool.has(pi)) return;
            if (a.docente && docsPorFranja.get(sl.franja)?.has(String(a.docente))) return;
            const sc = this._puntajeElectivo(sl, sl.franja, a);
            if (sc >= minScore) cands.push({ pi, a, sc });
          });
          if (!cands.length) return;
          cands.sort((x, y) => y.sc - x.sc);
          const top = cands[0];
          const clave = { sl, ...top, scarcity: cands.length };
          if (!best || clave.sc > best.sc || (clave.sc === best.sc && clave.scarcity < best.scarcity)) best = clave;
        });
        if (!best) break;
        best.sl.match = best.a;
        usadosPool.add(best.pi);
        if (best.a.docente) docsPorFranja.get(best.sl.franja)?.add(String(best.a.docente));
      }
    };
    elegirMejor(90); // 1° coincidencias por nombre/alias exacto
    elegirMejor(55); // 2° coincidencias por área principal
    elegirMejor(25); // 3° coincidencias por área secundaria
    const sobrantes = pool.filter((_, i) => !usadosPool.has(i));
    return { slots, sobrantes };
  },
  _validarModalElectivos() {
    const inc4 = !!el('el27-inc4')?.checked;
    const sec4 = el('el27-sec-3');
    if (sec4) sec4.hidden = !inc4;
    const sels = [...document.querySelectorAll('.el27-doc')];
    const porFranja = new Map();
    sels.forEach(s => {
      const bi = +s.dataset.bi;
      if (bi === 3 && !inc4) return;
      if (!porFranja.has(bi)) porFranja.set(bi, []);
      porFranja.get(bi).push(s);
    });
    let hayRep = false;
    porFranja.forEach((lista, bi) => {
      const conteo = new Map();
      let conDoc = 0;
      lista.forEach(s => { if (s.value) { conDoc++; conteo.set(s.value, (conteo.get(s.value) || 0) + 1); } });
      const reps = [];
      lista.forEach(s => {
        const rep = s.value && (conteo.get(s.value) || 0) > 1;
        s.closest('tr')?.classList.toggle('is-warn-row', !!rep);
        if (rep && !reps.includes(s.value)) reps.push(s.value);
      });
      if (reps.length) hayRep = true;
      const badge = el(`el27-st-${bi}`);
      if (badge) {
        badge.innerHTML = reps.length
          ? chip(`Docente repetido: ${reps.map(d => Q.nombreCorto(Q.docente(d) || { nombre: d })).join(', ')}`, 'proto')
          : chip(`${conDoc}/${lista.length} con docente`, conDoc === lista.length ? 'conv' : 'neutral');
      }
    });
    return !hayRep;
  },
  abrirElectivos2027() {
    const pool2 = S.asignaciones.filter(a => /^electivo\s*4\b/i.test(a.franja || '') || (a.asignatura === 'ele' && num(a.horas) > 0 && num(a.horas) <= 3));
    const pool2Set = new Set(pool2);
    const pool6 = S.asignaciones.filter(a => !pool2Set.has(a) && (a.asignatura === 'ele' || (/^electivo\s*[123]\b/i.test(a.franja || '') && num(a.horas) >= 4)));
    const bloques6 = ELECTIVOS_2027_OFERTA.filter(b => !b.opcional);
    const bloque4 = ELECTIVOS_2027_OFERTA.find(b => b.opcional);
    const m6 = this._prellenarElectivos2027(pool6, bloques6);
    const m4 = this._prellenarElectivos2027(pool2, bloque4 ? [bloque4] : []);
    const allSlots = [...m6.slots, ...m4.slots.map(x => ({ ...x, bi: 3 }))];
    const docsOrd = [...Q.docentes()].sort((a, b) => Q.apellidoDoc(a).localeCompare(Q.apellidoDoc(b), 'es') || Q.nombreCorto(a).localeCompare(Q.nombreCorto(b), 'es'));
    const optsDoc = sel => `<option value="">— Sin docente —</option>${docsOrd.map(d => `<option value="${esc(d.id)}" ${same(d.id, sel) ? 'selected' : ''}>${esc(Q.nombreCorto(d))}${d.depto ? ` · ${esc(d.depto)}` : ''}${d.vacante ? ' (vacante)' : ''}</option>`).join('')}`;
    const renderBloque = (b, bi) => {
      const xs = allSlots.filter(s => s.bi === bi);
      return `<div id="el27-sec-${bi}" ${b.opcional && !pool2.length ? 'hidden' : ''} style="margin-bottom:0.8rem">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin:0.35rem 0">
          <strong>${esc(b.franja)} · ${xs.length} opciones · ${b.horas} h c/u</strong>
          <span id="el27-st-${bi}"></span>
        </div>
        <div class="table-wrap"><table class="table table--dense pl-dense"><thead><tr><th style="width:2rem">#</th><th>Electivo (Afiche 2027)</th><th>Docente</th></tr></thead><tbody>
          ${xs.map((sl, i) => `<tr><td class="num muted">${i + 1}</td><td><strong>${esc(sl.nombre)}</strong>${sl.match?.nombre && norm(sl.match.nombre) !== norm(sl.nombre) ? `<div class="small muted">Antes: ${esc(sl.match.nombre)}</div>` : ''}</td>
            <td><select class="input input--sm el27-doc" data-bi="${bi}" data-oi="${sl.oi}" data-esp="${esc(sl.match?.espacio || '')}" onchange="P._validarModalElectivos()">${optsDoc(sl.match?.docente || '')}</select></td></tr>`).join('')}
        </tbody></table></div></div>`;
    };
    const sobTxt = m6.sobrantes.length ? `<p class="note">${ico('alert-triangle')}<strong>${m6.sobrantes.length} electivo(s) actual(es) no coincidieron automáticamente:</strong> ${m6.sobrantes.map(a => `${esc(a.nombre || 'Electivo')} (${esc(Q.nombreCorto(Q.docente(a.docente) || { nombre: 'Sin docente' }))})`).join(' · ')}. Puede asignarlos manualmente arriba antes de aplicar.</p>` : '';
    const mediaCursos = Q.cursos().filter(c => /^[34]M/i.test(c.id)).map(c => c.id);
    const cursos34 = mediaCursos.length ? mediaCursos : ['3MA', '3MB', '3MC', '4MA', '4MB', '4MC'];
    ui.modal({
      title: 'Reorganizar Electivos 2027 (7 + 7 + 7)',
      size: 'lg',
      okText: 'Aplicar Electivos 2027',
      body: `<p class="note">${ico('info')}Restaura los 21 electivos de 6 h según el afiche oficial (3 franjas de 7 opciones para 3° y 4° medio), prellenando docentes desde los ${pool6.length} electivos actuales. Reemplace o ajuste cualquier docente antes de aplicar.</p>
        ${sobTxt}
        ${bloques6.map((b, bi) => renderBloque(b, bi)).join('')}
        <label class="check" style="margin:0.5rem 0"><input type="checkbox" id="el27-inc4" ${pool2.length ? 'checked' : ''} onchange="P._validarModalElectivos()"><span>Incluir también <strong>Electivo 4</strong> (4 opciones · 2 h: Artes visuales, Música, Historia, Educación física)</span></label>
        ${bloque4 ? renderBloque(bloque4, 3) : ''}`,
      onOk: () => {
        if (!this._validarModalElectivos()) throw new Error('Hay un docente repetido dentro de una misma franja. Corríjalo antes de guardar.');
        const inc4 = !!el('el27-inc4')?.checked;
        const quitarIds = new Set(pool6.map(a => String(a.id)));
        const quitarFranjas = new Set(['Electivo 1', 'Electivo 2', 'Electivo 3', ...pool6.map(a => a.franja).filter(Boolean)]);
        if (inc4) {
          pool2.forEach(a => quitarIds.add(String(a.id)));
          quitarFranjas.add('Electivo 4');
        }
        quitarIds.forEach(id => DB.remove('asignaciones', id));
        const franjasRestantes = new Set(S.asignaciones.map(a => a.franja).filter(Boolean));
        DB.removeWhere('sesiones', s => (s.u?.startsWith('A:') && quitarIds.has(s.u.slice(2))) || (s.u?.startsWith('F:') && quitarFranjas.has(s.u.slice(2)) && !franjasRestantes.has(s.u.slice(2))));
        const nuevas = [];
        const bloquesAplicar = inc4 ? ELECTIVOS_2027_OFERTA : bloques6;
        bloquesAplicar.forEach((b, bi) => {
          b.opciones.forEach((op, oi) => {
            const sel = document.querySelector(`.el27-doc[data-bi="${bi}"][data-oi="${oi}"]`);
            nuevas.push({
              id: newId('A'),
              cursos: [...cursos34],
              asignatura: 'ele',
              franja: b.franja,
              nombre: op.nombre,
              docente: sel?.value || '',
              horas: b.horas,
              tipo: 'SR',
              espacio: sel?.dataset?.esp || ''
            });
          });
        });
        DB.putMany('asignaciones', nuevas);
        toast(inc4 ? 'Electivos 2027 restaurados (7 + 7 + 7 + 4).' : 'Electivos 2027 restaurados (7 + 7 + 7).');
        this.render();
      }
    });
    this._validarModalElectivos();
  },
  reagruparElectivos() {
    const els = S.asignaciones.filter(a => a.asignatura === 'ele');
    if (!els.length) return toast('No hay electivos (asignatura "Electivo").', 'error');
    ui.modal({ title: 'Repartir electivos', body: `${field('Cantidad de franjas', '<input type="number" min="1" max="8" value="3" id="re-n" class="input num">')}<p class="note">${ico('info')}Se reparten ${els.length} electivos sin repetir docente en una misma franja. Los bloques ya ubicados de esos electivos se quitan.</p>`, okText: 'Repartir',
      onOk: () => { const copia = els.map(a => ({ ...a })); this.agruparElectivos(copia, Math.max(1, +el('re-n').value || 3)); DB.removeWhere('sesiones', s => s.u?.startsWith('F:Electivo')); DB.putMany('asignaciones', copia); this.render(); } });
  },
  renombrarFranja(nombre) {
    ui.modal({ title: 'Renombrar franja', body: field('Nombre', `<input class="input" id="rf-n" value="${esc(nombre)}">`), onOk: () => {
      const n = el('rf-n').value.trim(); if (!n || n === nombre) return;
      S.asignaciones.filter(a => a.franja === nombre).forEach(a => DB.put('asignaciones', { ...a, franja: n }));
      S.sesiones.filter(s => s.u === 'F:' + nombre).forEach(s => DB.put('sesiones', { ...s, u: 'F:' + n }));
      this.render();
    } });
  },
  moverAFranja(id, destino) {
    const a = DB.get('asignaciones', id); if (!a || !destino) return;
    if (destino === '__nueva') { const n = prompt('Nombre de la nueva franja', 'Electivo ' + (new Set(S.asignaciones.map(x => x.franja).filter(Boolean)).size + 1)); if (!n) return this.render(); destino = n.trim(); }
    DB.put('asignaciones', { ...a, franja: destino === '__sin' ? '' : destino }); this.render();
  },

  editarAsignacion(id, pre = {}) {
    const a = id ? DB.get('asignaciones', id) : { tipo: 'SR', horas: 2, ...pre };
    if (!a) return;
    const cursos = this.cursosDe(a);
    const franjas = [...new Set(S.asignaciones.map(x => x.franja).filter(Boolean))];
    ui.modal({ title: id ? 'Editar asignación' : 'Nueva asignación', size: 'lg',
      extra: id ? `<button type="button" class="btn btn--danger" onclick="P.borrarAsignacion('${esc(id)}')">${ico('trash-2')}Eliminar</button>` : '',
      body: `<div class="grid-2">
        ${field('Asignatura', `<select class="input" id="ea-asig">${options(Q.asignaturas().map(x => [x.id, x.nombre]), a.asignatura)}</select>`)}
        ${field('Docente', `<select class="input" id="ea-doc"><option value="">Sin docente</option>${Q.docentes().map(d => { const c = this.cargaDocente(d.id); return `<option value="${esc(d.id)}" ${same(d.id, a.docente) ? 'selected' : ''}>${esc(d.nombre || d.codigo)} · ${fmtN(c.aula)}/${c.max} h${d.vacante ? ' (vacante)' : ''}</option>`; }).join('')}</select>`)}
        ${field('Horas semanales (pedagógicas)', `<input type="number" min="0" max="40" step="0.5" class="input num" id="ea-h" value="${esc(a.horas ?? '')}">`)}
        ${field('Tipo de horas', `<select class="input" id="ea-tipo">${options(TIPOS_HORA, a.tipo || 'SR')}</select>`)}
        ${field('Nombre (taller, electivo o detalle)', `<input class="input" id="ea-nom" value="${esc(a.nombre || '')}" placeholder="Ej.: Taller de Literatura">`)}
        ${field('Franja (bloque compartido)', `<input class="input" id="ea-fr" value="${esc(a.franja || '')}" list="dl-franjas" placeholder="Ej.: Electivo 1">`)}
        ${field('Sala (si no es la del curso)', `<select class="input" id="ea-sala"><option value="">Automática</option>${Q.espacios().map(e => `<option value="${esc(e.id)}" ${same(e.id, a.espacio) ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')}</select>`)}
        ${field('Largo de bloque', `<select class="input" id="ea-bl">${options([['', 'Según la asignatura'], ['1', '1 hora'], ['2', '2 horas (bloque doble)'], ['3', '3 horas']], a.bloque ?? '')}</select>`)}</div>
        <datalist id="dl-franjas">${franjas.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
        <fieldset class="subpanel"><legend>Cursos</legend><div class="pl-cursos-chk">${Q.cursos().map(c => `<label class="check"><input type="checkbox" class="ea-cur" value="${esc(c.id)}" ${cursos.includes(String(c.id)) ? 'checked' : ''}><span>${esc(c.nombre)}</span></label>`).join('')}</div>
        <p class="note small">${ico('info')}Marque varios cursos <strong>solo</strong> para clases compartidas que ocurren a la misma hora (cuentan una sola vez en la carga del docente). Para asignar horas separadas a otro curso, use "+" en la celda de ese curso.</p></fieldset>`,
      onOk: () => {
        const cs = [...document.querySelectorAll('.ea-cur:checked')].map(x => x.value);
        if (!cs.length) throw new Error('Elija al menos un curso.');
        const doc = { ...a, id: a.id || newId('A'), asignatura: el('ea-asig').value, docente: el('ea-doc').value, horas: num(el('ea-h').value), tipo: el('ea-tipo').value, nombre: el('ea-nom').value.trim(), franja: el('ea-fr').value.trim(), espacio: el('ea-sala').value, cursos: cs };
        const bl = el('ea-bl').value; if (bl) doc.bloque = +bl; else delete doc.bloque;
        delete doc.curso;
        if (a.id && (a.franja || '') !== doc.franja) DB.removeWhere('sesiones', s => s.u === 'A:' + a.id); // cambió de franja: sus bloques sueltos ya no corresponden
        DB.put('asignaciones', doc); toast('Asignación guardada.'); this.render();
      } });
  },
  borrarAsignacion(id) {
    ui.confirm('¿Eliminar esta asignación? Sus bloques de horario también se quitan.', () => { DB.removeWhere('sesiones', s => s.u === 'A:' + id); DB.remove('asignaciones', id); this.render(); }, 'Eliminar');
  },

  // ===================================================================
  // CURSOS, SEDES, SALAS, ASIGNATURAS Y JORNADAS (BLOQUES DE HORAS)
  // ===================================================================
  vista_cursos() {
    const t = S.filtro.cur = S.filtro.cur || 'cursos';
    const tabs = `<div class="tabs" role="tablist">${[['cursos', 'Cursos'], ['sedes', 'Sedes'], ['espacios', 'Espacios físicos'], ['asignaturas', 'Asignaturas'], ['jornadas', 'Bloques de horas']].map(([k, l]) => `<button class="tab" role="tab" aria-selected="${t === k}" onclick="S.filtro.cur='${k}'; P.render()">${l}</button>`).join('')}</div>`;
    const head = `<header class="page__head"><div><h1>Cursos, sedes, espacios y bloques</h1><p class="lede">Jornada, sala propia y profesor/a jefe de cada curso; sedes del establecimiento, sus espacios físicos y los bloques horarios de cada jornada.</p></div></header>`;
    let body = '';
    const sedes = Q.sedes();
    if (t === 'cursos') {
      const horas = c => this.unidades().filter(u => u.cursos.includes(String(c))).reduce((s, u) => s + u.horas, 0);
      const espOpts = Q.espacios().map(e => [e.id, sedes.length > 1 ? `${e.nombre} (${Q.nombreSede(e.sede)})` : e.nombre]);
      body = `<section class="panel"><div class="table-wrap pl-sticky-wrap"><table class="table table--dense pl-dense"><thead><tr><th>Curso</th><th>Jornada</th><th>Sala</th><th>Sede</th><th>Profesor/a jefe</th><th class="t-num">Plan</th><th class="t-num">En horario</th><th class="t-num">Capacidad</th></tr></thead><tbody>
        ${Q.cursos().map(c => { const cap = this.periodosCurso(c.id).length * 5 - (c.mascara || []).length; const h = horas(c.id); const sp = Q.espacio(c.sala); return `<tr><td><input class="input" value="${esc(c.nombre)}" onchange="P.campoCurso('${esc(c.id)}','nombre',this.value)" aria-label="Nombre"></td>
          <td><select class="input" onchange="P.campoCurso('${esc(c.id)}','jornada',this.value)" aria-label="Jornada">${options(S.jornadas.map(j => [j.id, j.nombre]), c.jornada)}</select></td>
          <td><select class="input" onchange="P.campoCurso('${esc(c.id)}','sala',this.value)" aria-label="Sala"><option value="">—</option>${options(espOpts, c.sala)}</select></td>
          <td class="small">${sp ? chip(Q.nombreSede(sp.sede), 'neutral') : '—'}</td>
          <td><select class="input" onchange="P.campoCurso('${esc(c.id)}','jefe',this.value)" aria-label="Profesor jefe"><option value="">—</option>${options(Q.docentes().filter(d => !d.vacante).map(d => [d.id, d.nombre || d.codigo]), Q.jefeCurso(c))}</select></td>
          <td class="t-num"><input type="number" class="input input--num num" value="${esc(c.horasPlan || '')}" onchange="P.campoCurso('${esc(c.id)}','horasPlan',+this.value)" aria-label="Horas plan"></td>
          <td class="t-num num">${h}</td><td class="t-num num" ${h > cap ? 'data-level="high"' : ''}>${cap}</td></tr>`; }).join('')}</tbody></table></div>
        <div class="row-actions"><button class="btn btn--sm" onclick="P.nuevoCurso()">${ico('plus')}Agregar curso</button></div>
        <p class="note small">${ico('info')}"Capacidad" son los bloques de la jornada menos los marcados sin clases. Si "En horario" la supera, no caben todas las horas.</p></section>`;
    } else if (t === 'sedes') {
      body = `<section class="panel"><div class="table-wrap"><table class="table table--dense"><thead><tr><th>Nombre de la sede</th><th>Dirección / referencia</th><th class="t-num" title="Minutos mínimos de traslado al cambiar desde o hacia otra sede (para FET)">Traslado (min)</th><th class="t-num">Espacios</th><th>Cursos asignados</th><th></th></tr></thead><tbody>
        ${sedes.map(sd => {
          const esps = Q.espaciosDeSede(sd.id);
          const espIds = new Set(esps.map(e => String(e.id)));
          const curs = S.cursos.filter(c => espIds.has(String(c.sala)));
          const esMatriz = same(sd.id, SEDE_MATRIZ_ID);
          return `<tr><td><input class="input" value="${esc(sd.nombre)}" onchange="P.campo('sedes','${esc(sd.id)}','nombre',this.value)" aria-label="Nombre de sede">${esMatriz ? ' ' + chip('Predeterminada', 'conv') : ''}</td>
            <td><input class="input" value="${esc(sd.direccion || '')}" placeholder="Ej.: Av. Principal 123" onchange="P.campo('sedes','${esc(sd.id)}','direccion',this.value)" aria-label="Dirección"></td>
            <td class="t-num"><input type="number" min="0" max="120" step="5" class="input input--num num" value="${esc(sd.trasladoMin ?? 15)}" onchange="P.campo('sedes','${esc(sd.id)}','trasladoMin',+this.value)" aria-label="Minutos de traslado"></td>
            <td class="t-num num"><button class="link-btn" onclick="S.filtro.sedeEsp='${esc(sd.id)}'; S.filtro.cur='espacios'; P.render()">${esps.length} espacios</button></td>
            <td class="small">${esc(curs.map(c => c.nombre).join(', ') || '—')}</td>
            <td>${esMatriz ? '' : `<button class="icon-btn icon-btn--sm" aria-label="Eliminar sede" onclick="P.borrarSede('${esc(sd.id)}')">${ico('trash-2')}</button>`}</td></tr>`;
        }).join('')}</tbody></table></div>
        <div class="row-actions"><button class="btn btn--sm btn--primary" onclick="P.nuevaSede()">${ico('plus')}Agregar sede</button></div>
        <p class="note small">${ico('info')}Todos los espacios físicos actuales pertenecen por defecto a <strong>Sede Matriz</strong>. Al agregar nuevas sedes, puede asignar salas a cada sede y FET respetará el tiempo de traslado y límite de cambios de sede por docente.</p></section>`;
    } else if (t === 'espacios') {
      const fSede = S.filtro.sedeEsp || '';
      const lista = fSede ? Q.espacios().filter(e => same(e.sede || SEDE_MATRIZ_ID, fSede)) : Q.espacios();
      const sedeOpts = sedes.map(sd => [sd.id, sd.nombre]);
      body = `<section class="panel"><div class="toolbar"><div class="segs" role="group" aria-label="Filtrar por sede"><button class="seg" aria-pressed="${!fSede}" onclick="S.filtro.sedeEsp=''; P.render()">Todas las sedes (${S.espacios.length})</button>${sedes.map(sd => `<button class="seg" aria-pressed="${same(fSede, sd.id)}" onclick="S.filtro.sedeEsp='${esc(sd.id)}'; P.render()">${esc(sd.nombre)} (${Q.espaciosDeSede(sd.id).length})</button>`).join('')}</div>
        <button class="btn btn--sm btn--primary" onclick="P.nuevoEspacio('${esc(fSede || SEDE_MATRIZ_ID)}')">${ico('plus')}Agregar espacio</button></div>
        <div class="table-wrap pl-sticky-wrap"><table class="table table--dense pl-dense"><thead><tr><th>Nombre</th><th>Sede</th><th>Tipo</th><th>Ubicación / piso</th><th class="t-num">Cursos a la vez</th><th>Reservable</th><th>Cursos asignados</th><th></th></tr></thead><tbody>
        ${lista.map(e => `<tr><td><input class="input" value="${esc(e.nombre)}" onchange="P.campo('espacios','${esc(e.id)}','nombre',this.value)" aria-label="Nombre"></td>
          <td><select class="input" onchange="P.campo('espacios','${esc(e.id)}','sede',this.value)" aria-label="Sede">${options(sedeOpts, e.sede || SEDE_MATRIZ_ID)}</select></td>
          <td><select class="input" onchange="P.campo('espacios','${esc(e.id)}','tipo',this.value)" aria-label="Tipo">${options(TIPOS_SALA, e.tipo)}</select></td>
          <td><input class="input" value="${esc(e.ubicacion || '')}" placeholder="Ej.: Piso 1, Ala Norte" onchange="P.campo('espacios','${esc(e.id)}','ubicacion',this.value)" aria-label="Ubicación"></td>
          <td class="t-num"><input type="number" min="1" max="6" class="input input--num num" value="${esc(e.capacidad || 1)}" onchange="P.campo('espacios','${esc(e.id)}','capacidad',+this.value)" aria-label="Capacidad"></td>
          <td style="text-align:center"><input type="checkbox" ${e.reservable ? 'checked' : ''} onchange="P.campo('espacios','${esc(e.id)}','reservable',this.checked)" aria-label="Reservable en Gestión"></td>
          <td class="small">${esc(S.cursos.filter(c => same(c.sala, e.id)).map(c => c.nombre).join(', '))}</td>
          <td><button class="icon-btn icon-btn--sm" aria-label="Eliminar" onclick="P.borrarEspacio('${esc(e.id)}')">${ico('trash-2')}</button></td></tr>`).join('')}</tbody></table></div>
        <p class="note small">${ico('info')}Todos los espacios comienzan en <strong>Sede Matriz</strong>. Al publicar a la plataforma, cada espacio sincroniza su sede en <code>05_Espacios_Edificios</code>. Las asignaturas con recinto especial (ej. Ed. Física → Gimnasio) usan automáticamente el recinto del mismo tipo.</p></section>`;
    } else if (t === 'asignaturas') {
      body = `<section class="panel"><div class="table-wrap"><table class="table table--dense"><thead><tr><th>Nombre</th><th>Abreviatura</th><th>Tipo de sala</th><th>Bloque preferido</th><th></th></tr></thead><tbody>
        ${Q.asignaturas().map(a => `<tr><td><input class="input" value="${esc(a.nombre)}" onchange="P.campo('asignaturas','${esc(a.id)}','nombre',this.value)" aria-label="Nombre"></td><td><input class="input" value="${esc(a.corto || '')}" onchange="P.campo('asignaturas','${esc(a.id)}','corto',this.value)" aria-label="Abreviatura"></td>
          <td><select class="input" onchange="P.campo('asignaturas','${esc(a.id)}','sala',this.value)" aria-label="Tipo de sala">${options(TIPOS_SALA, a.sala || 'aula')}</select></td>
          <td><select class="input" onchange="P.campo('asignaturas','${esc(a.id)}','bloque',+this.value)" aria-label="Bloque">${options([[1, '1 hora'], [2, '2 horas'], [3, '3 horas'], [0, 'No va en la grilla (jornada completa)']], a.bloque ?? 2)}</select></td>
          <td>${S.asignaciones.some(x => x.asignatura === a.id) ? '' : `<button class="icon-btn icon-btn--sm" aria-label="Eliminar" onclick="DB.remove('asignaturas','${esc(a.id)}'); P.render()">${ico('trash-2')}</button>`}</td></tr>`).join('')}</tbody></table></div>
        <div class="row-actions"><button class="btn btn--sm" onclick="DB.put('asignaturas',{id:newId('X'), nombre:'Nueva asignatura', corto:'Nueva', sala:'aula', bloque:2, orden:99}); P.render()">${ico('plus')}Agregar asignatura</button></div></section>`;
    } else {
      body = [...S.jornadas].sort(byOrden).map(j => {
        const pers = j.periodos || [];
        const enUso = S.cursos.filter(c => c.jornada === j.id).length;
        const filas = pers.map(([ini, fin], idx) => {
          const dur = Math.max(0, toMin(fin) - toMin(ini));
          const pausa = idx > 0 ? Math.max(0, toMin(ini) - toMin(pers[idx - 1][1])) : 0;
          const sep = pausa > 0 ? `<tr class="pl-grid__sep"><td colspan="5">${pausa >= 25 ? 'Colación / almuerzo' : 'Recreo'} · ${pausa} min (${esc(pers[idx - 1][1])}–${esc(ini)})</td></tr>` : '';
          return `${sep}<tr><td class="num"><strong>${idx + 1}°</strong></td>
            <td><input type="time" class="input input--sm num" value="${esc(ini)}" onchange="P.editarBloqueJornada('${esc(j.id)}', ${idx}, 0, this.value)" aria-label="Inicio bloque ${idx + 1}"></td>
            <td><input type="time" class="input input--sm num" value="${esc(fin)}" onchange="P.editarBloqueJornada('${esc(j.id)}', ${idx}, 1, this.value)" aria-label="Término bloque ${idx + 1}"></td>
            <td class="num small">${dur} min</td>
            <td><button class="icon-btn icon-btn--sm" aria-label="Quitar bloque" onclick="P.quitarBloqueJornada('${esc(j.id)}', ${idx})">${ico('x')}</button></td></tr>`;
        }).join('');
        return `<section class="panel"><div class="panel__head"><h2>${ico('clock')}<input class="input" value="${esc(j.nombre)}" onchange="P.campo('jornadas','${esc(j.id)}','nombre',this.value)" aria-label="Nombre de la jornada"></h2>
          <div class="row-actions">${chip(pers.length + ' bloques', 'ink')}${chip(enUso + ' cursos', enUso ? 'conv' : 'neutral')}${enUso ? '' : `<button class="icon-btn icon-btn--sm" aria-label="Eliminar jornada" onclick="P.borrarJornada('${esc(j.id)}')">${ico('trash-2')}</button>`}</div></div>
          <div class="table-wrap"><table class="table table--dense"><thead><tr><th style="width:4rem">Bloque</th><th style="width:9rem">Inicio</th><th style="width:9rem">Término</th><th style="width:6rem">Duración</th><th style="width:3rem"></th></tr></thead><tbody>${filas || '<tr><td colspan="5" class="small">Sin bloques configurados.</td></tr>'}</tbody></table></div>
          <div class="row-actions" style="margin-top:0.5rem"><button class="btn btn--sm" onclick="P.agregarBloqueJornada('${esc(j.id)}', 0)">${ico('plus')}Agregar bloque seguido (+45 min)</button>
            <button class="btn btn--sm" onclick="P.agregarBloqueJornada('${esc(j.id)}', 15)">${ico('plus')}Agregar tras recreo (+15 min)</button>
            <button class="btn btn--sm btn--ghost" onclick="P.editarJornadaTexto('${esc(j.id)}')">${ico('file-text')}Editar como texto</button></div>
          <p class="note small">${ico('info')}Los recreos y la colación se detectan automáticamente de los espacios entre bloques. Los bloques dobles se forman con pares contiguos (sin recreo en medio).</p></section>`;
      }).join('') +
        `<div class="row-actions"><button class="btn btn--sm btn--primary" onclick="DB.put('jornadas',{id:newId('J'), nombre:'Nueva jornada', orden:S.jornadas.length + 1, periodos:[['08:00','08:45'],['08:45','09:30']]}); P.render()">${ico('plus')}Agregar jornada</button></div>`;
    }
    return head + tabs + body;
  },
  campo(col, id, k, v) { const d = DB.get(col, id); if (d) { DB.put(col, { ...d, [k]: v }); this.render(); } },
  campoCurso(id, k, v) {
    if (k === 'jefe') {
      const ori = S.asignaciones.find(a => a.asignatura === 'ori' && this.cursosDe(a).length === 1 && same(this.cursosDe(a)[0], id));
      if (ori) DB.put('asignaciones', { ...ori, docente: v });
    }
    this.campo('cursos', id, k, v);
  },
  nuevaSede() {
    ui.modal({ title: 'Nueva sede', body: `<div class="stack">${field('Nombre', '<input class="input" id="ns-n" placeholder="Ej.: Sede Anexo / Ciclo Menor">')}${field('Dirección o referencia', '<input class="input" id="ns-d" placeholder="Opcional">')}${field('Minutos mínimos de traslado entre sedes', '<input type="number" min="0" max="120" step="5" value="15" class="input num" id="ns-t">')}</div>`,
      onOk: () => {
        const n = el('ns-n').value.trim(); if (!n) throw new Error('Escriba el nombre de la sede.');
        const id = 'SEDE-' + (norm(n).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').toUpperCase().slice(0, 14) || newId('S'));
        DB.put('sedes', { id: Q.sedes().some(s => same(s.id, id)) ? newId('SEDE-') : id, nombre: n, direccion: el('ns-d').value.trim(), trasladoMin: num(el('ns-t').value), orden: S.sedes.length + 1 });
        toast('Sede creada.'); this.render();
      } });
  },
  borrarSede(id) {
    if (same(id, SEDE_MATRIZ_ID)) return toast('La Sede Matriz no se puede eliminar.', 'error');
    const n = Q.espaciosDeSede(id).length;
    ui.confirm(`¿Eliminar la sede ${Q.nombreSede(id)}?${n ? ` Sus ${n} espacios pasarán a Sede Matriz.` : ''}`, () => {
      Q.espaciosDeSede(id).forEach(e => DB.put('espacios', { ...e, sede: SEDE_MATRIZ_ID }));
      DB.remove('sedes', id);
      if (same(S.filtro.sedeEsp, id)) S.filtro.sedeEsp = '';
      toast('Sede eliminada.'); this.render();
    }, 'Eliminar');
  },
  nuevoEspacio(sedeId = SEDE_MATRIZ_ID) {
    const id = newId('E');
    DB.put('espacios', { id, nombre: 'Nuevo espacio', sede: sedeId || SEDE_MATRIZ_ID, tipo: 'aula', capacidad: 1, ubicacion: '', reservable: false, orden: S.espacios.length + 1 });
    this.render();
  },
  editarBloqueJornada(jid, idx, pos, val) {
    const j = DB.get('jornadas', jid); if (!j || !val) return;
    const pers = (j.periodos || []).map(p => [...p]);
    if (!pers[idx]) return;
    pers[idx][pos] = fmtMin(toMin(val));
    if (toMin(pers[idx][1]) <= toMin(pers[idx][0])) return toast('La hora de término debe ser posterior al inicio.', 'error');
    pers.sort((a, b) => toMin(a[0]) - toMin(b[0]));
    DB.put('jornadas', { ...j, periodos: pers }); this.render();
  },
  agregarBloqueJornada(jid, pausa = 0) {
    const j = DB.get('jornadas', jid); if (!j) return;
    const pers = (j.periodos || []).map(p => [...p]);
    const ult = pers[pers.length - 1];
    const ini = ult ? toMin(ult[1]) + pausa : 8 * 60;
    const dur = ult ? Math.max(30, toMin(ult[1]) - toMin(ult[0])) : 45;
    pers.push([fmtMin(ini), fmtMin(ini + dur)]);
    DB.put('jornadas', { ...j, periodos: pers }); this.render();
  },
  quitarBloqueJornada(jid, idx) {
    const j = DB.get('jornadas', jid); if (!j) return;
    const pers = (j.periodos || []).filter((_, i) => i !== idx);
    if (!pers.length) return toast('La jornada debe tener al menos un bloque.', 'error');
    DB.put('jornadas', { ...j, periodos: pers }); this.render();
  },
  borrarJornada(jid) {
    ui.confirm('¿Eliminar esta jornada?', () => { DB.remove('jornadas', jid); this.render(); }, 'Eliminar');
  },
  editarJornadaTexto(jid) {
    const j = DB.get('jornadas', jid); if (!j) return;
    ui.modal({ title: `Bloques de ${j.nombre}`, body: field('Un bloque por línea (inicio-fin)', `<textarea class="input num" id="ej-txt" rows="10">${esc((j.periodos || []).map(p => p.join('-')).join('\n'))}</textarea>`),
      onOk: () => { this.guardarPeriodos(jid, el('ej-txt').value); } });
  },
  nuevoCurso() { ui.modal({ title: 'Agregar curso', body: `<div class="grid-2">${field('Nombre', '<input class="input" id="nc-n" placeholder="Ej.: 1° Medio D">')}${field('Ciclo', `<select class="input" id="nc-c">${options([...new Set(S.cursos.map(c => c.ciclo))], 'Media')}</select>`)}</div>`, onOk: () => { const n = el('nc-n').value.trim(); if (!n) throw new Error('Escriba el nombre.'); DB.put('cursos', { id: newId('C'), nombre: n, ciclo: el('nc-c').value, jornada: 'manana', orden: 90, horasPlan: 0 }); this.render(); } }); },
  borrarEspacio(id) { ui.confirm('¿Eliminar este espacio?', () => { S.cursos.filter(c => same(c.sala, id)).forEach(c => DB.put('cursos', { ...c, sala: '' })); DB.remove('espacios', id); this.render(); }, 'Eliminar'); },
  guardarPeriodos(id, txt) {
    const per = txt.split(/\n+/).map(l => l.match(/(\d{1,2}:\d{2})\s*[-–a]+\s*(\d{1,2}:\d{2})/)).filter(Boolean).map(m => [fmtMin(toMin(m[1])), fmtMin(toMin(m[2]))]);
    if (!per.length) return toast('No se reconocieron bloques (use el formato 08:00-08:45).', 'error');
    const j = DB.get('jornadas', id); DB.put('jornadas', { ...j, periodos: per }); toast(`Jornada actualizada: ${per.length} bloques.`); this.render();
  },

  // ===================================================================
  // ACTIVIDADES NO LECTIVAS
  // ===================================================================
  vista_eventos() {
    const dest = e => { const d = e.destino || 'todos'; return d === 'todos' ? 'Todos los docentes' : d === 'lista' ? (e.docentes || []).map(x => Q.codDoc(x)).join(', ') : d.replace('depto:', 'Departamento: ').replace('ciclo:', 'Ciclo: '); };
    return `<header class="page__head"><div><h1>Actividades no lectivas</h1><p class="lede">Consejo de profesores, reuniones de departamento o ciclo, trabajo colaborativo PIE, atención de apoderados… Aparecen en el horario de cada docente y el generador no ubica clases encima.</p></div>
      <div class="row-actions"><button class="btn btn--primary" onclick="P.editarEvento('')">${ico('plus')}Nueva actividad</button></div></header>
      <section class="panel">${S.eventos.length ? `<div class="table-wrap"><table class="table table--dense"><thead><tr><th>Actividad</th><th>Tipo</th><th>Días</th><th>Horario</th><th>Para</th><th></th></tr></thead><tbody>
        ${[...S.eventos].sort((a, b) => (a.dias?.[0] ?? a.dia) - (b.dias?.[0] ?? b.dia) || toMin(a.ini) - toMin(b.ini)).map(e => `<tr><td><strong>${esc(e.titulo)}</strong></td><td class="small">${esc((TIPOS_EVENTO.find(t => t[0] === e.tipo) || ['', e.tipo])[1])}</td><td>${esc((e.dias?.length ? e.dias : [e.dia]).map(d => DIAS_C[d]).join(', '))}</td><td class="num">${esc(e.ini)}–${esc(e.fin)}</td><td class="small">${esc(dest(e))}</td>
          <td><div class="row-actions"><button class="icon-btn icon-btn--sm" aria-label="Editar" onclick="P.editarEvento('${esc(e.id)}')">${ico('pencil')}</button><button class="icon-btn icon-btn--sm" aria-label="Eliminar" onclick="DB.remove('eventos','${esc(e.id)}'); P.render()">${ico('trash-2')}</button></div></td></tr>`).join('')}</tbody></table></div>` : empty('calendar-clock', 'Todavía no hay actividades. Agregue, por ejemplo, el consejo de profesores.')}</section>`;
  },
  editarEvento(id) {
    const e = id ? DB.get('eventos', id) : { titulo: 'Consejo de profesores', tipo: 'consejo', dias: [0], ini: '15:15', fin: '16:30', destino: 'todos' };
    const deptos = [...new Set(S.docentes.map(d => d.depto).filter(Boolean))], ciclos = [...new Set(S.docentes.map(d => d.ciclo).filter(Boolean))];
    const dias = e.dias?.length ? e.dias.map(Number) : [Number(e.dia ?? 0)];
    ui.modal({ title: id ? 'Editar actividad' : 'Nueva actividad', size: 'lg',
      body: `<div class="grid-2">${field('Nombre', `<input class="input" id="ev-t" value="${esc(e.titulo)}">`)}${field('Tipo', `<select class="input" id="ev-tipo">${options(TIPOS_EVENTO, e.tipo)}</select>`)}
        ${field('Desde', `<input type="time" class="input" id="ev-i" value="${esc(e.ini)}">`)}${field('Hasta', `<input type="time" class="input" id="ev-f" value="${esc(e.fin)}">`)}</div>
        <div><span class="field__label">Días</span><div class="segs">${DIAS.map((d, i) => `<label class="check"><input type="checkbox" class="ev-d" value="${i}" ${dias.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div></div>
        ${field('Participan', `<select class="input" id="ev-dest" onchange="el('ev-lista').hidden=this.value!=='lista'"><option value="todos">Todos los docentes</option>${deptos.map(d => `<option value="depto:${esc(d)}" ${e.destino === 'depto:' + d ? 'selected' : ''}>Departamento: ${esc(d)}</option>`).join('')}${ciclos.map(d => `<option value="ciclo:${esc(d)}" ${e.destino === 'ciclo:' + d ? 'selected' : ''}>Ciclo: ${esc(d)}</option>`).join('')}<option value="lista" ${e.destino === 'lista' ? 'selected' : ''}>Docentes específicos…</option></select>`)}
        <div id="ev-lista" class="pl-cursos-chk" ${e.destino === 'lista' ? '' : 'hidden'}>${Q.docentes().map(d => `<label class="check"><input type="checkbox" class="ev-doc" value="${esc(d.id)}" ${(e.docentes || []).map(String).includes(String(d.id)) ? 'checked' : ''}><span>${esc(d.nombre || d.codigo)}</span></label>`).join('')}</div>`,
      onOk: () => {
        const ds = [...document.querySelectorAll('.ev-d:checked')].map(x => +x.value); if (!ds.length) throw new Error('Elija al menos un día.');
        const ini = el('ev-i').value, fin = el('ev-f').value; if (toMin(fin) <= toMin(ini)) throw new Error('La hora de término debe ser posterior al inicio.');
        DB.put('eventos', { ...e, id: e.id || newId('V'), titulo: el('ev-t').value.trim() || 'Actividad', tipo: el('ev-tipo').value, dias: ds, dia: ds[0], ini, fin, destino: el('ev-dest').value, docentes: [...document.querySelectorAll('.ev-doc:checked')].map(x => x.value) });
        this.render();
      } });
  },

  // ===================================================================
  // CONFIGURACIÓN, RESPALDO Y NUBE
  // ===================================================================
  vista_config() {
    const c = DB.cfg();
    const inp = (k, l, t = 'text') => field(l, `<input class="input" type="${t}" value="${esc(c[k] ?? '')}" onchange="P.cfg('${k}', ${t === 'number' ? '+this.value' : 'this.value'})">`);
    const anios = [...new Set([...DB.aniosLocales(), ...(S.nube.anios || []), S.anio, S.anio + 1])].sort();
    const conectado = Nube.activa();
    const t65 = tabla6535(); const filas65 = Object.keys(t65).map(Number).sort((a, b) => b - a).map(k => `${k} = ${t65[k]}`).join('\n');
    return `<header class="page__head"><div><h1>Año, respaldo y plataforma</h1><p class="lede">Año de trabajo ${esc(S.anio)}. Con su sesión de la plataforma los datos se guardan en la base de la plataforma (solo usuarios autorizados por UTP); además quedan en este navegador y puede descargar respaldos.</p></div></header>
      <div class="grid-2">
        <section class="panel"><h2>${ico(conectado ? 'cloud' : 'cloud-off')}Base de la plataforma</h2>
          ${conectado ? `<p>Conectado como <strong>${esc(S.nube.usuario)}</strong>. Almacenamiento: <strong>${S.nube.tieneDotacionPropia ? 'libro dedicado de Dotación (04_Dotacion)' : `pestañas ocultas plan${esc(S.anio)}_… en Gestión`}</strong>${S.nube.tieneMaestra ? ' · conectado a Base_Maestra' : ''}.</p>
            <div class="row-actions"><button class="btn" onclick="P.nubeAccion('subir')">${ico('cloud-upload')}Subir todo ${esc(S.anio)}</button><button class="btn" onclick="P.nubeAccion('bajar')">${ico('cloud-download')}Traer ${esc(S.anio)} de la plataforma</button></div>
            <div class="option-block"><h3>${ico('send')}Configurar la plataforma desde esta base</h3><p class="small">Vincula los IDs canónicos (<code>F01…</code>, cursos, salas) y publica nómina, sedes/espacios, cursos, reuniones y horarios hacia <code>Base_Maestra</code> y <code>Gestión</code> con simulación previa.</p>
            <div class="row-actions"><button class="btn btn--sm" onclick="P.vincularConPlataforma()">${ico('link-2')}Vincular IDs con la plataforma</button><button class="btn btn--sm btn--primary" onclick="P.abrirPublicarPlataforma()">${ico('send')}Simular y publicar…</button></div></div>`
            : `<p>${S.nube.estado === 'sin permiso' ? `<strong>Su usuario no tiene acceso a Planificación.</strong> El acceso se otorga solo en el Apps Script (propiedad PLANIFICACION_CORREOS), no desde Administración.` : `Para guardar en la plataforma, ingrese a la plataforma con su cuenta del colegio y abra <strong>Planificación</strong> desde Gestión (ícono de calendario), en la misma pestaña.`}</p>
            ${S.nube.estado.startsWith('error') ? `<p class="note small">${ico('alert-triangle')}${esc(S.nube.estado)}</p>` : ''}
            <div class="row-actions"><a class="btn btn--primary" href="../#gestion">${ico('log-in')}Ir a la plataforma</a><button class="btn" onclick="P.reconectar()">${ico('refresh-cw')}Reintentar</button></div>`}
          <p class="small muted">Última sincronización: ${S.nube.ultima ? esc(new Date(S.nube.ultima).toLocaleString('es-CL')) : '—'}</p></section>
        <section class="panel"><h2>${ico('calendar')}Año de trabajo</h2>
          <div class="row-actions">${field('Año', `<select class="input" id="cf-anio">${options(anios.map(a => [a, a + (a === S.anio ? ' (actual)' : '')]), S.anio)}</select>`)}<button class="btn" onclick="P.cambiarAnio(+el('cf-anio').value)">${ico('arrow-right-left')}Cambiar de año</button></div>
          <p class="small">Cada año tiene su propia dotación, horarios y entrega de carga.</p>
          <button class="btn btn--sm" onclick="P.copiarAnio()">${ico('copy')}Copiar ${esc(S.anio)} como punto de partida de otro año…</button></section></div>
      <div class="grid-2">
        <section class="panel"><h2>${ico('hard-drive-download')}Respaldo (archivo)</h2>
          <p class="small">El archivo contiene nombres y correos de funcionarios: guárdelo en una carpeta institucional, no lo comparta ni lo suba al repositorio.</p>
          <div class="row-actions"><button class="btn btn--primary" onclick="P.descargarRespaldo()">${ico('download')}Descargar respaldo</button>
          <label class="btn">${ico('upload')}Restaurar respaldo<input type="file" accept=".json" hidden onchange="P.restaurarRespaldo(this.files[0]); this.value=''"></label></div>
          <div class="option-block"><h3>${ico('trash-2')}Empezar de cero</h3><p class="small">Borra el año ${esc(S.anio)} de este navegador${conectado ? ' y de la plataforma' : ''}.</p><button class="btn btn--danger btn--sm" onclick="P.borrarTodo()">Borrar todo</button></div></section>
        <section class="panel"><h2>${ico('percent')}Tabla 65/35 (hoja "6535")</h2>
          ${field('Horas de contrato = máximo de horas pedagógicas de aula (una por línea)', `<textarea class="input num" rows="8" id="cf-6535">${esc(filas65)}</textarea>`)}
          <div class="row-actions"><button class="btn btn--sm" onclick="P.guardar6535()">${ico('save')}Guardar tabla</button><button class="btn btn--sm btn--ghost" onclick="P.cfg('tabla6535', null); P.render()">Volver a la tabla original</button></div>
          <p class="note small">${ico('info')}Se usa para el máximo de aula de cada docente y, al revés, para las horas de contrato que requiere el PIE.</p></section></div>
      <section class="panel"><h2>${ico('settings')}Datos del establecimiento y cálculos</h2><div class="grid-2">
        ${inp('colegio', 'Establecimiento')}${inp('rbd', 'RBD')}${inp('comuna', 'Comuna')}
        ${field('Base para no lectivas (horario del docente)', `<select class="input" onchange="P.cfg('baseNoLectivas', this.value)">${options([['SR', 'Horas de contrato SR (como la planilla actual)'], ['total', 'Total del contrato (SR + SEP + PIE)']], c.baseNoLectivas)}</select>`)}
        ${inp('recreoMin', 'Minutos de recreo por hora de clase', 'number')}${inp('prepPct', '% de las no lectivas para preparación', 'number')}
        ${inp('firmaUtp', 'Firma 1 (entrega de carga)')}${inp('firmaDir', 'Firma 2 (entrega de carga)')}
        ${field('Texto de la entrega de carga ({anio} se reemplaza por el año)', `<textarea class="input" rows="3" onchange="P.cfg('textoEntrega', this.value)">${esc(c.textoEntrega)}</textarea>`, 'span-2')}</div>
        <h3>PIE (decreto 170)</h3><div class="pl-grid6">${inp('pieBaseJec', 'Base con JEC', 'number')}${inp('pieBaseSinJec', 'Base sin JEC', 'number')}${inp('piePorNeep', 'Horas por NEEP', 'number')}${inp('pieNeetJec', 'Prof. PIE NEET con JEC', 'number')}${inp('pieNeetSinJec', 'Prof. PIE NEET sin JEC', 'number')}</div>
        <p class="note small">${ico('info')}Horario del docente: clases = horas pedagógicas × 45 min; recreo = horas × ${esc(c.recreoMin)} min; el resto de la base se divide en preparación (${esc(c.prepPct)} %) y colaboración.</p></section>`;
  },
  cfg(k, v, aviso = true) { DB.put('config', { ...DB.cfg(), [k]: v }); if (aviso) toast('Configuración guardada.'); },
  guardar6535() {
    const t = {}; el('cf-6535').value.split(/\n+/).forEach(l => { const m = l.match(/(\d+)\s*[=:;,\t ]\s*(\d+)/); if (m) t[+m[1]] = +m[2]; });
    if (Object.keys(t).length < 10) return toast('La tabla debe tener al menos 10 filas con el formato "44 = 38".', 'error');
    this.cfg('tabla6535', t); this.render();
  },
  async reconectar() { const r = await Nube.sincronizarInicio(); toast(r === 'local' ? 'No se pudo conectar con la plataforma.' : 'Conectado con la plataforma.', r === 'local' ? 'error' : 'ok'); this.render(); },
  async cambiarAnio(a) {
    if (!a || a === S.anio) return;
    if (Nube.activa()) await Nube.push();
    DB.load(a);
    if (Nube.activa() && (S.nube.anios || []).includes(a)) { const pr = this.progreso(`Trayendo ${a} de la plataforma…`); try { await Nube.bajarTodo(); } catch (e) { toast(e.message, 'error'); } finally { pr(null); } }
    toast(`Año de trabajo: ${a}.`); this.render();
  },
  copiarAnio() {
    ui.modal({ title: `Copiar ${S.anio} como punto de partida`, size: 'md', okText: 'Copiar y abrir',
      body: `${field('Año de destino', `<input type="number" class="input num" id="ca-anio" value="${S.anio + 1}">`)}
        <label class="check"><input type="checkbox" id="ca-asig" checked><span>Asignación de profesores (SR) y franjas</span></label>
        <label class="check"><input type="checkbox" id="ca-pie" checked><span>PIE por curso (luego actualice la matrícula NEET/NEEP)</span></label>
        <label class="check"><input type="checkbox" id="ca-hor"><span>Horarios (bloques ubicados)</span></label>
        <label class="check"><input type="checkbox" id="ca-jef"><span>Jefaturas</span></label>
        <p class="note small">${ico('info')}Docentes, cursos, salas, jornadas, actividades y parámetros se copian siempre. El contrato de ${esc(S.anio)} queda como "contrato anterior" de cada docente.</p>`,
      onOk: async () => {
        const origen = S.anio; const destino = +el('ca-anio').value; if (!(destino >= 2020 && destino <= 2100) || destino === S.anio) throw new Error('Elija otro año válido.');
        if ([...DB.aniosLocales(), ...(S.nube.anios || [])].includes(destino) && !confirm(`Ya hay datos de ${destino}. ¿Reemplazarlos?`)) return false;
        const snap = JSON.parse(JSON.stringify(DB.snapshot()));
        snap.config = snap.config.map(c => c.id === 'main' ? { ...c, anio: destino } : c);
        snap.docentes = snap.docentes.map(d => ({ ...d, contratoAnterior: Q.contrato(d) }));
        if (!el('ca-asig').checked) snap.asignaciones = [];
        if (!el('ca-pie').checked) snap.pie = [];
        if (!el('ca-hor').checked || !el('ca-asig').checked) snap.sesiones = [];
        if (!el('ca-jef').checked) snap.cursos = snap.cursos.map(c => ({ ...c, jefe: '' }));
        if (Nube.activa()) await Nube.push();
        S.anio = destino; COLS.forEach(c => { S[c] = snap[c] || []; }); S.dirty = new Set(); S.borrados = [];
        COLS.forEach(c => S[c].forEach(x => S.dirty.add(`${c}|${x.id}`)));
        DB.asegurarBase(); try { localStorage.setItem(LS_ANIO, String(destino)); } catch (e) { /* bloqueado */ }
        DB.guardarLocal();
        if (Nube.activa()) { const pr = this.progreso(`Guardando ${destino} en la plataforma…`); try { await Nube.subirTodo(); } catch (e) { toast(e.message, 'error'); } finally { pr(null); } }
        toast(`Planificación ${destino} creada a partir de ${origen}.`); this.render();
      } });
  },
  descargarRespaldo() { const b = new Blob([JSON.stringify(DB.snapshot(), null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `planificacion-${S.anio}-${hoy()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); },
  restaurarRespaldo(file) {
    if (!file) return;
    file.text().then(t => { const d = JSON.parse(t); ui.modal({ title: 'Restaurar respaldo', body: `<p>Respaldo${d._anio ? ' del año ' + esc(d._anio) : ''} del ${esc(new Date(d._exportado || Date.now()).toLocaleString('es-CL'))}: ${COLS.map(c => `${(d[c] || []).length} ${COL_LABEL[c].toLowerCase()}`).join(', ')}.</p><p>Se carga en el año de trabajo actual (${esc(S.anio)}).</p>${field('Cómo', '<select class="input" id="rr-m"><option value="reemplazar">Reemplazar todo lo del año</option><option value="combinar">Combinar (agrega y actualiza)</option></select>')}`, okText: 'Restaurar', onOk: () => { DB.importarSnapshot(d, el('rr-m').value); toast('Respaldo restaurado.'); this.render(); } }); }).catch(e => toast('No se pudo leer el archivo: ' + e.message, 'error'));
  },
  borrarTodo() { ui.modal({ title: 'Borrar todo', body: `<p>Se borrarán docentes, asignaciones, horarios y configuración del año ${esc(S.anio)}${Nube.activa() ? ', también en la plataforma' : ''}. Escriba <strong>BORRAR</strong> para confirmar.</p><input class="input" id="bt-c">`, okText: 'Borrar todo', onOk: () => { if (el('bt-c').value.trim().toUpperCase() !== 'BORRAR') throw new Error('Escriba BORRAR para confirmar.'); DB.borrarTodo(); this.render(); } }); },
  async nubeAccion(t) {
    const go = async () => { const pr = this.progreso(t === 'subir' ? 'Subiendo todo a la plataforma…' : 'Trayendo datos de la plataforma…'); try { t === 'subir' ? await Nube.subirTodo() : await Nube.bajarTodo(); toast(t === 'subir' ? 'Todo quedó guardado en la plataforma.' : 'Datos traídos de la plataforma.'); } catch (e) { toast(e.message, 'error'); } finally { pr(null); this.render(); } };
    ui.confirm(t === 'subir' ? `Esto reemplaza lo que hay en la plataforma para ${S.anio} con lo de este navegador. ¿Continuar?` : `Esto reemplaza lo de este navegador con lo que hay en la plataforma para ${S.anio}. ¿Continuar?`, () => { go(); }, t === 'subir' ? 'Subir todo' : 'Traer');
  }
});
