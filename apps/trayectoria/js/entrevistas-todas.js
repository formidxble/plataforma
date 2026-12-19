// =====================================================================
// TODAS LAS ENTREVISTAS (PAPEL + PLATAFORMA), POR CURSO Y POR TIPO DE PROFESIONAL
// - «Profesores jefes: entrevistas del año» muestra todo lo realizado (papel y plataforma). Al pinchar un curso se
//   abre su reporte de inmediato, con gráficos: cuántas intervenciones se hicieron en total y cuántas veces se
//   atendió a cada estudiante.
// - Informe «Todas las entrevistas: papel y plataforma» en Imprimir y reportes: el del profesor jefe y el de los
//   demás profesionales van separados.
// - Lo cargado en papel se acredita al profesional que lo hizo (profesor jefe, inspectoría, UTP...), nunca a
//   quien subió el archivo.
// =====================================================================
const ENT_ROLES = [['pj', 'Profesor jefe'], ['ig', 'Inspectoría general'], ['utp', 'UTP'], ['conv', 'Convivencia escolar'], ['pie', 'PIE'], ['psi', 'Psicóloga'], ['otros', 'Otros (solo plataforma)']];
Object.assign(app, {
  /** Tipo de profesional que hizo una entrevista registrada en la plataforma. */
  entRolDe(h, curso) {
    const u = State.users.find(x => String(x.id) === String(h.professionalId)), t = u ? (u.customRole || u.role || '') : '';
    if (this.jefeCoincide(this.profJefeOf(curso), u ? u.name : (h.professional || ''))) return 'pj';
    if (/inspector/i.test(t)) return 'ig'; if (/\butp\b|t[eé]cnic/i.test(t)) return 'utp'; if (/convivencia/i.test(t)) return 'conv';
    if (/psic[oó]log/i.test(t) && !/psicopedag/i.test(t)) return 'psi'; if (/\bpie\b|inclusi|diferencial|psicopedag|especialista/i.test(t)) return 'pie';
    return 'otros';
  },
  /** Todas las entrevistas de un curso (papel + plataforma), por estudiante y por tipo de profesional. */
  entDatosCurso(curso, per) {
    const est = State.rawStudents.filter(s => s.status !== 'blocked' && this.courseNameOf(s) === curso).sort((a, b) => this.clean(a.name).localeCompare(this.clean(b.name), 'es')), ids = new Set(est.map(s => String(s.id)));
    const filas = new Map(est.map(s => [String(s.id), { s, papel: this.epPapelDe(s), plat: { pj: 0, ig: 0, utp: 0, conv: 0, pie: 0, psi: 0, otros: 0 } }]));
    State.rawInterventions.filter(h => this.esEntrevista(h) && ids.has(String(h.studentId)) && this.gsEnPeriodo(h.date, per)).forEach(h => { filas.get(String(h.studentId)).plat[this.entRolDe(h, curso)]++; });
    const suma = o => Object.values(o).reduce((t, n) => t + (n || 0), 0);
    const lista = [...filas.values()].map(f => { const papelTot = suma(f.papel), platTot = suma(f.plat), pj = f.papel.pj + f.plat.pj, otros = (papelTot - f.papel.pj) + (platTot - f.plat.pj); return { ...f, papelTot, platTot, pj, otros, total: pj + otros }; });
    const porRol = ENT_ROLES.map(([k, n]) => ({ k, n, papel: lista.reduce((t, f) => t + (f.papel[k] || 0), 0), plat: lista.reduce((t, f) => t + f.plat[k], 0) }));
    const tot = lista.reduce((t, f) => t + f.total, 0), pjTot = lista.reduce((t, f) => t + f.pj, 0);
    return { curso, jefe: this.profJefeOf(curso) || '', lista, porRol, total: tot, pjTot, otrosTot: tot - pjTot, papel: lista.reduce((t, f) => t + f.papelTot, 0), plat: lista.reduce((t, f) => t + f.platTot, 0), sin: lista.filter(f => !f.total).length, con: lista.filter(f => f.total).length };
  },

  // ---------------- gráficos sencillos (barras) ----------------
  entGrafRoles(d) {
    const max = Math.max(1, ...d.porRol.map(r => r.papel + r.plat));
    return `<div class="ent-g">${d.porRol.map(r => { const t = r.papel + r.plat; return `<div class="ent-g__f"><span class="ent-g__l">${esc(r.n)}</span><span class="ent-g__b" title="${esc(r.n)}: ${t}"><i class="ent-p" style="width:${r.papel / max * 100}%"></i><i class="ent-w" style="width:${r.plat / max * 100}%"></i></span><span class="ent-g__v"><strong>${t}</strong>${t ? ` <span class="muted small">(papel ${r.papel} · plataforma ${r.plat})</span>` : ''}</span></div>`; }).join('')}
      <div class="ent-g__lg"><span><i class="ent-p"></i>En papel</span><span><i class="ent-w"></i>En la plataforma</span></div></div>`;
  },
  entGrafVeces(d, campo, nombre) {
    const cubos = [0, 1, 2, 3, 4].map(n => ({ n, c: d.lista.filter(f => (n === 4 ? f[campo] >= 4 : f[campo] === n)).length })), max = Math.max(1, ...cubos.map(c => c.c)), N = d.lista.length || 1;
    return `<div class="ent-g">${cubos.map(c => `<div class="ent-g__f"><span class="ent-g__l">${c.n === 0 ? 'Ninguna vez' : c.n === 4 ? '4 o más veces' : c.n + (c.n === 1 ? ' vez' : ' veces')}</span><span class="ent-g__b"><i class="${c.n === 0 ? 'ent-0' : 'ent-p'}" style="width:${c.c / max * 100}%"></i></span><span class="ent-g__v"><strong>${c.c}</strong> <span class="muted small">estudiante${c.c === 1 ? '' : 's'} (${Math.round(c.c / N * 100)} %)</span></span></div>`).join('')}</div>`;
  },
  /** Reporte del curso (en pantalla, sin ir a Imprimir y reportes). */
  entCursoModal(curso) {
    State.reabrir = () => this.entCursoModal(curso); // para volver aquí después de ver una ficha
    const per = { anio: this.gsPeriodo().anio, mes: '' }, d = this.entDatosCurso(curso, per), N = d.lista.length, maxF = Math.max(1, ...d.lista.map(f => f.total));
    ui.modal({ title: `Entrevistas del curso ${curso}`, icon: 'bar-chart-3', tone: 'conv', size: 'xl', hideOk: true, cancelText: 'Cerrar',
      body: `<div class="stack"><p class="muted small">Año ${esc(per.anio)} · Profesor(a) jefe: <strong>${esc(d.jefe || 'sin registrar')}</strong> · incluye lo realizado en papel y en la plataforma.</p>
        <div class="stats stats--4"><div class="stat" data-tone="conv"><span class="stat__num num">${d.total}</span><span class="stat__label">Intervenciones en total</span></div>
          <div class="stat"><span class="stat__num num">${d.pjTot}</span><span class="stat__label">Del profesor(a) jefe</span></div>
          <div class="stat"><span class="stat__num num">${d.otrosTot}</span><span class="stat__label">De otros profesionales</span></div>
          <div class="stat" data-tone="${d.sin ? 'warn' : 'conv'}"><span class="stat__num num">${d.sin}</span><span class="stat__label">Estudiantes sin ninguna entrevista (de ${N})</span></div></div>
        <div class="row-actions"><button type="button" class="btn btn--primary" onclick="app.entSalidaCurso(${jsq(curso)}, 'imprimir')">${ico('printer')}Imprimir</button><button type="button" class="btn" onclick="app.entSalidaCurso(${jsq(curso)}, 'descargar')">${ico('file-down')}Descargar PDF o Word</button><button type="button" class="btn" onclick="app.entSalidaCurso(${jsq(curso)}, 'ppt')">${ico('presentation')}Crear presentación</button></div>
        <div class="grid-2"><section class="subpanel"><h4>¿Cuántas intervenciones se hicieron, y quién las hizo?</h4>${this.entGrafRoles(d)}</section>
          <section class="subpanel"><h4>¿Cuántas veces atendió el profesor(a) jefe a cada estudiante?</h4>${this.entGrafVeces(d, 'pj')}<h4>Entre todos los profesionales</h4>${this.entGrafVeces(d, 'total')}</section></div>
        <div class="table-wrap"><table class="table table--dense"><thead><tr><th>N°</th><th>Estudiante</th><th class="t-num">Profesor jefe (papel + plat.)</th><th class="t-num">Otros</th><th class="t-num">Total</th><th class="ent-col">Gráfico</th></tr></thead><tbody>
          ${d.lista.map((f, i) => `<tr><td class="num small">${i + 1}</td><td><button type="button" class="link-btn" onclick="app.irAFicha(${jsq(String(f.s.id))})">${esc(this.formatStudentName(this.clean(f.s.name)))}</button></td><td class="t-num num">${f.pj || '-'}${f.papel.pj ? `<span class="muted small"> (papel ${f.papel.pj})</span>` : ''}</td><td class="t-num num">${f.otros || '-'}</td><td class="t-num num"><strong>${f.total}</strong></td><td class="ent-col"><span class="ent-g__b"><i class="ent-p" style="width:${f.pj / maxF * 100}%"></i><i class="ent-w" style="width:${f.otros / maxF * 100}%"></i></span></td></tr>`).join('')}</tbody></table></div>
        <p class="muted small">Barra azul: profesor(a) jefe · barra dorada: otros profesionales. Lo cargado en papel se acredita a quien lo hizo, nunca a quien subió la planilla.</p></div>` });
    icons();
  },
  entInformeCurso(curso, modo) {
    State.rpt = { tipo: 'ent_total', alcance: 'curso', curso, ciclo: '', solo: 'todos', rol: 'todos', tAnio: this.gsPeriodo().anio, tMes: '' };
    ui.close(); if (modo === 'ppt') return this.rptPresentacion(); this.navigate('reportes');
  },

  // ---------------- Registro de entrevistas: «Profesores jefes: entrevistas del año» con todo lo realizado ----------------
  jcSeccionRegistro() {
    const anio = this.gsPeriodo().anio, per = { anio, mes: '' }, idx = this.gsIndice(), cursos = ALL_COURSES.filter(c => (idx.por[c] || []).length);
    const datos = cursos.map(c => this.entDatosCurso(c, per)), total = datos.reduce((t, d) => t + d.total, 0);
    const roles = ENT_ROLES.map(([k, n]) => ({ n, papel: datos.reduce((t, d) => t + d.porRol.find(r => r.k === k).papel, 0), plat: datos.reduce((t, d) => t + d.porRol.find(r => r.k === k).plat, 0) }));
    const filas = datos.map(d => { const u = d.jefe ? State.users.find(x => this.jefeCoincide(d.jefe, x.name)) : null, n = d.lista.length, meta = (u && this.metaExento && !this.metaExento(u)) ? n * this.metaPorAlumno(u) * 2 : 0;
      return `<tr><td><button type="button" class="link-btn" title="Ver el reporte de este curso" onclick="app.entCursoModal(${jsq(d.curso)})"><strong>${esc(d.curso)}</strong></button></td><td class="small">${esc(d.jefe || 'Sin registrar')}</td><td class="t-num num">${n}</td><td class="t-num num">${d.con} <span class="muted small">(${n ? Math.round(d.con / n * 100) : 0} %)</span></td><td class="t-num num">${d.pjTot}</td><td class="t-num num">${d.otrosTot}</td><td class="t-num num"><strong>${d.total}</strong></td><td class="gs-col">${meta ? this.gsBarra(Math.min(100, Math.round(d.pjTot / meta * 100)), `${d.pjTot} de ${meta}`) : '<span class="muted small">Sin meta</span>'}</td><td class="t-actions"><button type="button" class="btn btn--sm" onclick="app.entCursoModal(${jsq(d.curso)})">${ico('bar-chart-3')}Ver curso</button></td></tr>`; }).join('');
    const sum = k => datos.reduce((t, d) => t + d[k], 0);
    return `<section class="panel"><div class="panel__head"><h2>${ico('user-check')}Entrevistas del año ${esc(anio)}: todo lo realizado</h2><span class="chip">${total} entrevistas en total (papel + plataforma)</span></div>
      <p class="muted small">Suma <strong>todas</strong> las entrevistas: lo realizado en papel (conteo cargado o ingresado en Administración) y lo registrado en la plataforma, de todos los profesionales. <strong>Pinche un curso</strong> para ver su reporte con gráficos, sin salir de esta página. Año completo, sin importar el período elegido arriba.</p>
      <div class="chips">${roles.map(r => `<span class="dia-pct" data-level="medio">${esc(r.n)}: <strong>${r.papel + r.plat}</strong> <span class="muted small">(papel ${r.papel} · plataforma ${r.plat})</span></span>`).join(' ')}</div>
      <div class="table-wrap"><table class="table table--dense"><thead><tr><th>Curso</th><th>Profesor(a) jefe</th><th class="t-num">Estudiantes</th><th class="t-num">Con alguna entrevista</th><th class="t-num">Del profesor jefe</th><th class="t-num">De otros</th><th class="t-num">Total</th><th class="gs-col">Meta del profesor jefe</th><th class="t-actions"></th></tr></thead><tbody>${filas}
      <tr class="ep2-tot"><td colspan="4"><strong>Total</strong></td><td class="t-num num"><strong>${sum('pjTot')}</strong></td><td class="t-num num"><strong>${sum('otrosTot')}</strong></td><td class="t-num num"><strong>${total}</strong></td><td colspan="2"></td></tr></tbody></table></div></section>`;
  },

  // ---------------- Informe «Todas las entrevistas: papel y plataforma» ----------------
  rptEntTotal() {
    const f = State.rpt, per = { anio: f.tAnio || today().slice(0, 4), mes: f.tMes || '' }, rol = f.rol || 'todos';
    const datos = this.rptCursos().map(c => this.entDatosCurso(c, per)).filter(d => d.lista.length), nombre = s => esc(this.formatStudentName(s.name));
    const barra = (a, b, max) => `<span style="display:flex;height:9px;min-width:90px;background:#eef1f6;border-radius:5px;overflow:hidden"><span style="width:${a / max * 100}%;background:#16285a"></span><span style="width:${b / max * 100}%;background:#e0b341"></span></span>`;
    const cuando = this.regPeriodoTxt(per), sec = [];
    datos.forEach(d => {
      sec.push({ titulo: '', head: [], rows: [], html: this.entGraficosHtml(d) }); // la misma información que se ve en pantalla: cifras y gráficos del curso
      if (rol === 'todos' || rol === 'pj') { const max = Math.max(1, ...d.lista.map(r => r.pj));
        sec.push({ titulo: `PROFESOR(A) JEFE · ${d.curso} · ${esc(d.jefe || 'sin registrar')}: ${d.pjTot} entrevista(s)`, head: ['N°', 'Estudiante', 'En papel', 'En la plataforma', 'Total', 'Gráfico'], rows: d.lista.map((r, i) => [i + 1, nombre(r.s), r.papel.pj || '-', r.plat.pj || '-', `<strong>${r.pj}</strong>`, barra(r.pj, 0, max)]) }); }
      if (rol === 'todos' || rol === 'otros') { const max = Math.max(1, ...d.lista.map(r => r.otros)), c = (r, k) => (r.papel[k] || 0) + r.plat[k];
        sec.push({ titulo: `OTROS PROFESIONALES · ${d.curso}: ${d.otrosTot} entrevista(s)`, head: ['N°', 'Estudiante', 'Insp. general', 'UTP', 'Convivencia', 'PIE', 'Psicóloga', 'Otros', 'Total', 'Gráfico'], rows: d.lista.map((r, i) => [i + 1, nombre(r.s), c(r, 'ig') || '-', c(r, 'utp') || '-', c(r, 'conv') || '-', c(r, 'pie') || '-', c(r, 'psi') || '-', r.plat.otros || '-', `<strong>${r.otros}</strong>`, barra(0, r.otros, max)]) }); }
    });    const sum = k => datos.reduce((t, d) => t + d[k], 0);
    return { titulo: `Todas las entrevistas: papel y plataforma (${cuando})`,
      resumen: [['Cursos', datos.length], ['Entrevistas en total', sum('total')], ['Del profesor jefe', sum('pjTot')], ['De otros profesionales', sum('otrosTot')], ['En papel', sum('papel')], ['En la plataforma', sum('plat')], ['Estudiantes sin entrevistas', sum('sin')]],
      nota: 'Incluye TODAS las entrevistas: las hechas en papel antes de usar la plataforma y las registradas en ella. Se separan las del profesor jefe y las de los demás profesionales. Lo cargado en papel se acredita a quien lo realizó, no a quien subió el archivo. Barra azul: profesor jefe; barra dorada: otros profesionales. La entrevista a la que el apoderado no asistió cuenta como realizada.',
      secciones: sec };
  }
});
(() => {
  if (typeof RPT_TIPOS !== 'undefined' && !RPT_TIPOS.some(t => t.id === 'ent_total')) RPT_TIPOS.push({ id: 'ent_total', icon: 'bar-chart-3', t: 'Todas las entrevistas: papel y plataforma', d: 'Todo lo realizado por curso y por estudiante, con el profesor jefe y los demás profesionales por separado y gráficos.', opts: [] });
  const d0 = app.rptDatos;
  app.rptDatos = function (id) { return id === 'ent_total' ? this.rptEntTotal() : d0.apply(this, arguments); };
  const r0 = app.renderReportes;
  app.renderReportes = function () {
    const t = typeof RPT_TIPOS !== 'undefined' ? RPT_TIPOS.find(x => x.id === 'ent_total') : null;
    if (t) {
      const anios = [...new Set([today().slice(0, 4), ...State.rawInterventions.map(h => String(h.date || '').slice(0, 4)).filter(a => /^20\d\d$/.test(a))])].sort().reverse();
      t.opts = [['rol', 'Quién entrevistó', [['todos', 'Todos, separados: profesor jefe y los demás'], ['pj', 'Solo el profesor jefe'], ['otros', 'Solo los demás profesionales']]], ['tAnio', 'Año', anios.map(a => [a, a])], ['tMes', 'Período', [['', 'Todo el año'], ['S1', '1° semestre (marzo a julio)'], ['S2', '2° semestre (agosto a diciembre)'], ...GS_MESES.map((m, i) => [String(i + 1).padStart(2, '0'), m])]]];
    }
    return r0.apply(this, arguments);
  };
})();

Object.assign(app, {
  /** Cifras y gráficos del curso para el informe impreso o descargado (barras con estilos en línea, para que salgan en PDF y Word). */
  entGraficosHtml(d) {
    const barra = (a, b, max, rojo) => `<div style="display:flex;height:10px;background:#eef1f6;border-radius:5px;overflow:hidden"><div style="width:${a / max * 100}%;background:${rojo ? '#c9423a' : '#16285a'}"></div><div style="width:${b / max * 100}%;background:#e0b341"></div></div>`;
    const td = 'border:0;padding:2px 4px;font-size:10px;vertical-align:middle';
    const maxR = Math.max(1, ...d.porRol.map(r => r.papel + r.plat)), N = d.lista.length || 1;
    const roles = d.porRol.map(r => `<tr><td style="${td};width:30%">${esc(r.n)}</td><td style="${td}">${barra(r.papel, r.plat, maxR)}</td><td style="${td};width:30%"><strong>${r.papel + r.plat}</strong> <span style="color:#555">(papel ${r.papel} · plataforma ${r.plat})</span></td></tr>`).join('');
    const veces = campo => { const c = [0, 1, 2, 3, 4].map(n => ({ n, c: d.lista.filter(f => (n === 4 ? f[campo] >= 4 : f[campo] === n)).length })), mx = Math.max(1, ...c.map(x => x.c));
      return c.map(x => `<tr><td style="${td};width:30%">${x.n === 0 ? 'Ninguna vez' : x.n === 4 ? '4 o más veces' : x.n + (x.n === 1 ? ' vez' : ' veces')}</td><td style="${td}">${barra(x.c, 0, mx, x.n === 0)}</td><td style="${td};width:30%"><strong>${x.c}</strong> <span style="color:#555">estudiante${x.c === 1 ? '' : 's'} (${Math.round(x.c / N * 100)} %)</span></td></tr>`).join(''); };
    const tit = t => `<p style="font-size:11px;margin:10px 0 2px"><strong>${t}</strong></p>`;
    return `<div class="doc-avoid">${docH(`${esc(d.curso)}: cifras y gráficos`)}<p style="font-size:10px;margin:0 0 4px">Profesor(a) jefe: <strong>${esc(d.jefe || 'sin registrar')}</strong></p>
      ${docKv([[['Intervenciones en total', `<strong>${d.total}</strong>`], ['Del profesor(a) jefe', d.pjTot], ['De otros profesionales', d.otrosTot], ['Estudiantes sin entrevista', `${d.sin} de ${d.lista.length}`]]])}
      ${tit('¿Cuántas intervenciones se hicieron y quién las hizo?')}<table style="width:100%;border-collapse:collapse">${roles}</table><p style="font-size:9px;color:#555;margin:2px 0">Azul: en papel · dorado: en la plataforma</p>
      ${tit('¿Cuántas veces atendió el profesor(a) jefe a cada estudiante?')}<table style="width:100%;border-collapse:collapse">${veces('pj')}</table>
      ${tit('Entre todos los profesionales')}<table style="width:100%;border-collapse:collapse">${veces('total')}</table></div>`;
  },
  /** Imprimir, descargar o crear la presentación del curso, enseguida y sin salir de la pantalla. */
  entSalidaCurso(curso, modo) {
    State.rpt = { tipo: 'ent_total', alcance: 'curso', curso, ciclo: '', solo: 'todos', rol: 'todos', tAnio: this.gsPeriodo().anio, tMes: '' };
    if (modo === 'imprimir') return this.rptImprimir();
    ui.close();
    if (modo === 'ppt') return this.rptPresentacion();
    State.export.tempRpt = true; this.openExportModal('centro_reporte');
  },
  /** Abre la ficha y deja anotado cómo volver exactamente a esta ventana. */
  irAFicha(id) {
    if (State.__snap && State.reabrir) State.__snap.reabrir = State.reabrir;
    ui.close(); this.openStudent(id);
  }
});
(() => {
  // «Volver» regresa a la pantalla anterior y vuelve a abrir la ventana desde la que se salió
  const v0 = app.volver;
  if (v0) app.volver = function () {
    const ant = (State.navHist || [])[(State.navHist || []).length - 1], fn = ant && ant.reabrir;
    const r = v0.apply(this, arguments);
    if (fn) setTimeout(() => { try { fn(); } catch (e) { /* sin ventana */ } }, 500);
    return r;
  };
  // Informes de entrevistas: siempre en vertical y con letra compacta
  const c0 = app.REPORTS && app.REPORTS.centro_reporte;
  if (c0) app.REPORTS.centro_reporte = function () {
    const r = c0.apply(this, arguments);
    if (['ent_total', 'entrev_func', 'entprev'].includes(State.rpt && State.rpt.tipo)) { r.wide = false; r.body = `<div class="ent-compacto">${r.body}</div>`; }
    return r;
  };
})();