// =====================================================================
// REGISTRO DE ENTREVISTAS: PROFESORES JEFES, «A QUIÉNES ENTREVISTÓ» E INFORME
// - Filtro «Profesores jefes» y reconocimiento más flexible del nombre (basta con nombre y apellido en común).
// - Panel «Profesores jefes por curso»: donde un curso no tiene profesor jefe, se elige el nombre y queda
//   guardado en todos los documentos y pestañas (es el mismo dato que usa la ficha, la nómina y el traspaso).
// - Al pinchar a la persona: a qué estudiantes entrevistó y cuántas veces; se puede imprimir, descargar
//   en PDF o Word, o convertir en presentación.
// - El mismo informe está en «Imprimir y reportes».
// =====================================================================
Object.assign(app, {
  // ---------------- PROFESORES JEFES ----------------
  jefeCoincide(jefe, nombre) {
    const t = x => GS_TOK(x).filter(w => !GS_PART.has(w)), a = t(jefe), b = t(nombre);
    if (a.length < 2 || b.length < 2) return false;
    return a.filter(w => b.includes(w)).length >= 2;
  },
  regCursosJefe(u) { return u ? ALL_COURSES.filter(c => this.jefeCoincide(this.profJefeOf(c), u.name)) : []; },
  regEsJefe(u) { return this.regCursosJefe(u).length > 0; },
  asgJefeDe(u) { return this.regCursosJefe(u); },
  cursosAtiende(u) { if (!u) return []; if ((u.cursosAtiende || []).length) return [...u.cursosAtiende]; return this.regCursosJefe(u); },
  regPuedeAsignarJefe() { return hasAccess('gestionar_usuarios') || hasAccess('configurar_sistema') || hasAccess('editar_fichas') || hasAccess('acceso_total'); },
  regJefesHtml() {
    const us = State.users.filter(u => !u.eliminado && u.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name), 'es')), edit = this.regPuedeAsignarJefe(), idx = this.gsIndice();
    const cursos = ALL_COURSES.filter(c => (idx.por[c] || []).length || this.profJefeOf(c));
    const sin = cursos.filter(c => !this.profJefeOf(c)).length;
    const filas = cursos.map(c => {
      const j = this.profJefeOf(c), u = j ? us.find(x => this.jefeCoincide(j, x.name)) : null;
      const opciones = `<option value="">Elegir profesor(a) jefe…</option>${j && !u ? `<option value="${esc(j)}" selected>${esc(j)} (sin funcionario con ese nombre)</option>` : ''}${us.map(x => `<option value="${esc(x.name)}" ${u && sameId(u.id, x.id) ? 'selected' : ''}>${esc(x.name)}${x.customRole ? ' · ' + esc(x.customRole) : ''}</option>`).join('')}`;
      return `<tr><td><strong>${esc(c)}</strong></td><td>${edit ? `<select class="input" onchange="app.regAsignarJefe(${jsq(c)}, this.value)">${opciones}</select>` : esc(j || 'Sin asignar')}</td><td class="small">${u ? esc(u.customRole || u.role) : j ? '<span class="muted">Sin funcionario ligado: no aparece como profesor jefe en los reportes</span>' : chip('Sin asignar', 'warn', 'alert-triangle')}</td></tr>`;
    }).join('');
    return `<section class="panel" data-rge-jefes><div class="panel__head"><h2>${ico('user-check')}Profesores jefes por curso</h2><span class="chip">${sin ? sin + ' curso(s) sin asignar' : 'Todos los cursos tienen profesor(a) jefe'}</span></div>
      <p class="muted small">${edit ? 'Si un curso no tiene profesor(a) jefe, elíjalo aquí: queda guardado para todo (ficha del curso, nóminas, documentos, traspaso, metas y este registro). No hay que volver a marcarlo.' : 'Profesor(a) jefe de cada curso.'}</p>
      <div class="table-wrap"><table class="table table--dense"><thead><tr><th>Curso</th><th>Profesor(a) jefe</th><th>Funcionario</th></tr></thead><tbody>${filas || `<tr><td colspan="3">${empty('school', 'Sin cursos.')}</td></tr>`}</tbody></table></div></section>`;
  },
  async regAsignarJefe(curso, nombre) {
    if (!nombre) return;
    await this.updateProfJefe(curso, nombre);
    if (State.currentView === 'entrevistas_reg') this.renderRegistroEntrevistas(); else this.render();
  },

  // ---------------- A QUIÉNES ENTREVISTÓ ----------------
  /** Entrevistas en papel del profesor jefe (planilla cargada): por estudiante de sus cursos. Nunca se atribuyen a quien subió el archivo. */
  entPapelDe(u) {
    const out = new Map(); if (!u) return out;
    State.rawStudents.forEach(s => {
      const e = s.entrevistasPrevias; if (!e || !this.epPapelDe) return; const n = this.epPapelDe(s).pj; if (!n) return;
      const curso = this.courseNameOf(s), es = e.docente ? this.jefeCoincide(e.docente, u.name) : this.jefeCoincide(this.profJefeOf(curso), u.name);
      if (es) out.set(String(s.id), { s, curso, n });
    });
    return out;
  },
  /** Por estudiante: cuántas veces lo entrevistó la persona (plataforma y, si es profesor jefe, papel). */
  regAlumnosDe(id, per) {
    const est = new Map(State.rawStudents.map(s => [String(s.id), s])), m = new Map(), u = State.users.find(x => sameId(x.id, id)); let total = 0, no = 0, plat = 0, papel = 0;
    const fila = (sid, s, h) => { let o = m.get(sid); if (!o) { o = { sid, s, curso: s ? this.courseNameOf(s) : ((h && h.course) || 'Sin curso'), nombre: s ? s.name : ((h && h.studentName) || ''), n: 0, papel: 0, no: 0, ultima: '', tipos: new Set() }; m.set(sid, o); } return o; };
    State.rawInterventions.filter(h => this.esEntrevista(h) && this.gsEnPeriodo(h.date, per) && (String(h.professionalId) === String(id) || (h.entrevista?.apoyo || []).some(p => String(p.id) === String(id)))).forEach(h => {
      const sid = String(h.studentId), o = fila(sid, est.get(sid), h); o.n++; plat++;
      if (h.agenda && h.agenda.estado === 'no_asistio') { o.no++; no++; }
      if (String(h.date) > o.ultima) o.ultima = String(h.date); if (h.type) o.tipos.add(h.type);
    });
    this.entPapelDe(u).forEach((p, sid) => { const o = fila(sid, p.s); o.papel = p.n; papel += p.n; });
    total = plat + papel;
    const filas = [...m.values()].sort((a, b) => ALL_COURSES.indexOf(a.curso) - ALL_COURSES.indexOf(b.curso) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
    return { filas, total, no, plat, papel };
  },
  regPeriodoTxt(per) { return `${per.anio} · ${per.mes ? (per.mes === 'S1' ? '1° semestre' : per.mes === 'S2' ? '2° semestre' : GS_MESES[parseInt(per.mes) - 1]) : 'todo el año'}`; },
  regVerPersona(id) {
    State.reabrir = () => this.regVerPersona(id); // para volver aquí después de ver una ficha
    if (!this.regVeTodos() && !sameId(id, State.currentUser.id)) return;
    const per = this.gsPeriodo(), u = State.users.find(x => sameId(x.id, id)), d = this.regAlumnosDe(id, per), nombre = u ? u.name : 'Funcionario';
    ui.modal({ title: `A quiénes entrevistó · ${nombre}`, icon: 'users', tone: 'conv', size: 'xl', hideOk: true, cancelText: 'Cerrar',
      body: `<div class="stack"><p class="muted small">${esc(u ? (u.customRole || u.role) : '')} · Período: ${esc(this.regPeriodoTxt(per))}${d.papel ? ' · incluye las entrevistas en papel como profesor(a) jefe' : ''}</p>
        <div class="stats stats--4"><div class="stat" data-tone="conv"><span class="stat__num num">${d.total}</span><span class="stat__label">Entrevistas en total${d.papel ? ` (${d.plat} en la plataforma + ${d.papel} en papel)` : ''}</span></div><div class="stat"><span class="stat__num num">${d.filas.length}</span><span class="stat__label">Estudiantes distintos</span></div><div class="stat" data-tone="warn"><span class="stat__num num">${d.no}</span><span class="stat__label">Apoderado no asistió</span></div><div class="stat"><span class="stat__num num">${d.filas.length ? String(Math.round(d.total / d.filas.length * 10) / 10).replace('.', ',') : '-'}</span><span class="stat__label">Entrevistas por estudiante</span></div></div>
        <div class="row-actions"><button type="button" class="btn btn--primary" onclick="app.regInformePersona(${jsq(String(id))}, 'imprimir')">${ico('printer')}Imprimir</button><button type="button" class="btn" onclick="app.regInformePersona(${jsq(String(id))}, 'descargar')">${ico('file-down')}Descargar PDF o Word</button><button type="button" class="btn" onclick="app.regInformePersona(${jsq(String(id))}, 'ppt')">${ico('presentation')}Crear presentación</button></div>
        ${d.filas.length ? `<div class="table-wrap"><table class="table table--dense"><thead><tr><th>N°</th><th>Estudiante</th><th>Curso</th><th class="t-num">En la plataforma</th><th class="t-num">En papel</th><th class="t-num">Total</th><th>Última</th><th class="t-num">No asistió</th></tr></thead><tbody>${d.filas.map((x, i) => `<tr><td class="num small">${i + 1}</td><td>${x.s ? `<button type="button" class="link-btn" onclick="app.irAFicha(${jsq(String(x.s.id))})">${esc(this.formatStudentName(this.clean(x.s.name)))}</button>` : esc(x.nombre)}</td><td class="small">${esc(x.curso)}</td><td class="t-num num">${x.n || '-'}</td><td class="t-num num">${x.papel || '-'}</td><td class="t-num num"><strong>${x.n + x.papel}</strong></td><td class="num small">${x.ultima ? fmtDate(x.ultima) : '-'}</td><td class="t-num num">${x.no || '-'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No tiene entrevistas en este período.</p>'}
        <p class="muted small">La entrevista a la que el apoderado no asistió cuenta como realizada por la persona. Lo cargado en papel se acredita al profesor(a) jefe de la planilla, <strong>nunca a quien subió el archivo</strong>.</p></div>` });
    icons();
  },  /** Imprime, descarga o crea la presentación del informe de la persona, enseguida y sin salir de la pantalla. */
  regInformePersona(id, modo) {
    const per = this.gsPeriodo();
    State.rpt = { tipo: 'entrev_func', alcance: 'todos', curso: '', ciclo: '', solo: 'todos', func: String(id), eAnio: per.anio, eMes: per.mes || '' };
    if (modo === 'imprimir') return this.rptImprimir();
    ui.close();
    if (modo === 'ppt') return this.rptPresentacion();
    State.export.tempRpt = true; this.openExportModal('centro_reporte');
  },
  // ---------------- INFORME «ENTREVISTAS POR FUNCIONARIO» (Imprimir y reportes) ----------------
  rptEntrevFunc() {
    const f = State.rpt, per = { anio: f.eAnio || today().slice(0, 4), mes: f.eMes || '' }, cs = new Set(this.rptCursos()), todos = this.regVeTodos(), yo = String(State.currentUser.id);
    const est = new Map(State.rawStudents.map(s => [String(s.id), s])), grupos = new Map(), nombre = s => esc(this.formatStudentName(s.name));
    const permitido = id => { if (!todos) return id === yo; if (f.func === '__jefes') return this.regEsJefe(State.users.find(x => String(x.id) === id)); return !f.func || id === String(f.func); };
    State.rawInterventions.filter(h => this.esEntrevista(h) && this.gsEnPeriodo(h.date, per)).forEach(h => {
      const s = est.get(String(h.studentId)), curso = s ? this.courseNameOf(s) : (h.course || 'Sin curso'); if (s && !cs.has(curso)) return;
      const ids = new Set([String(h.professionalId || '')]); (h.entrevista?.apoyo || []).forEach(p => p.id && ids.add(String(p.id)));
      ids.forEach(id => { if (!id || !permitido(id)) return; let g = grupos.get(id); if (!g) { const u = State.users.find(x => String(x.id) === id); g = { id, u, nombre: u ? u.name : (h.professional || 'Sin registrar'), est: new Map() }; grupos.set(id, g); }
        const sid = String(h.studentId); let o = g.est.get(sid); if (!o) { o = { s, curso, nombre: s ? s.name : (h.studentName || ''), n: 0, no: 0, ultima: '', tipos: new Set() }; g.est.set(sid, o); }
        o.n++; if (h.agenda && h.agenda.estado === 'no_asistio') o.no++; if (String(h.date) > o.ultima) o.ultima = String(h.date); if (h.type) o.tipos.add(h.type); });
    });
    // Lo cargado en papel se acredita al profesor(a) jefe de la planilla (nunca a quien subió el archivo)
    const tot = g => [...g.est.values()].reduce((t, o) => t + o.n + (o.papel || 0), 0), totNo = lista.reduce((t, g) => t + [...g.est.values()].reduce((x, o) => x + o.no, 0), 0);
    const distintos = new Set(lista.flatMap(g => [...g.est.keys()])).size, entrevistas = lista.reduce((t, g) => t + tot(g), 0);
    return { titulo: `Entrevistas por funcionario: a quiénes entrevistó (${this.regPeriodoTxt(per)})`,
      resumen: [['Funcionarios', lista.length], ['Entrevistas', entrevistas], ['Estudiantes distintos', distintos], ['Apoderado no asistió', totNo]],
      nota: 'Cuenta cada entrevista de la que la persona fue responsable o apoyo. La entrevista a la que el apoderado no asistió cuenta como realizada por el funcionario.',
      secciones: lista.map(g => { const fs = [...g.est.values()].sort((a, b) => ALL_COURSES.indexOf(a.curso) - ALL_COURSES.indexOf(b.curso) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
        return { titulo: `${esc(g.nombre)}${g.u && (g.u.customRole || g.u.role) ? ' · ' + esc(g.u.customRole || g.u.role) : ''}: ${tot(g)} entrevista(s) a ${fs.length} estudiante(s)`,
          head: ['N°', 'Estudiante', 'Curso', 'En la plataforma', 'En papel', 'Total', 'Última entrevista', 'No asistió', 'Tipos'],
          rows: fs.map((o, i) => [i + 1, o.s ? nombre(o.s) : esc(o.nombre), esc(o.curso), o.n || '-', o.papel || '-', `<strong>${o.n + (o.papel || 0)}</strong>`, o.ultima ? fmtDate(o.ultima) : '-', o.no || '-', esc([...o.tipos].join(', '))]) }; }) };
  }
});
(() => {
  // El informe aparece en «Imprimir y reportes» (con impresión, PDF/Word y presentación)
  if (typeof RPT_TIPOS !== 'undefined' && !RPT_TIPOS.some(t => t.id === 'entrev_func')) RPT_TIPOS.push({ id: 'entrev_func', icon: 'users', t: 'Entrevistas por funcionario', d: 'A quiénes entrevistó cada funcionario y cuántas veces, por curso. Se puede elegir una persona o todos los profesores jefes.', opts: [] });
  const d0 = app.rptDatos;
  app.rptDatos = function (id) { return id === 'entrev_func' ? this.rptEntrevFunc() : d0.apply(this, arguments); };
  const r0 = app.renderReportes;
  app.renderReportes = function () {
    const t = typeof RPT_TIPOS !== 'undefined' ? RPT_TIPOS.find(x => x.id === 'entrev_func') : null;
    if (t) {
      const todos = this.regVeTodos(), us = State.users.filter(u => !u.eliminado && (todos || sameId(u.id, State.currentUser.id))).sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
      const anios = [...new Set([today().slice(0, 4), ...State.rawInterventions.map(h => String(h.date || '').slice(0, 4)).filter(a => /^20\d\d$/.test(a))])].sort().reverse();
      t.opts = [['func', 'Funcionario', [...(todos ? [['', 'Todos los que veo'], ['__jefes', 'Todos los profesores jefes']] : []), ...us.map(u => [String(u.id), `${u.name}${u.customRole ? ' · ' + u.customRole : ''}`])]], ['eAnio', 'Año', anios.map(a => [a, a])], ['eMes', 'Período', [['', 'Todo el año'], ['S1', '1° semestre (marzo a julio)'], ['S2', '2° semestre (agosto a diciembre)'], ...GS_MESES.map((m, i) => [String(i + 1).padStart(2, '0'), m])]]];
    }
    return r0.apply(this, arguments);
  };
  // Registro de entrevistas: panel de profesores jefes por curso
  const rg = app.renderRegistroEntrevistas;
  if (rg) app.renderRegistroEntrevistas = function () {
    const r = rg.apply(this, arguments), body = el('rge-body');
    if (body && this.regVeTodos() && !body.querySelector('[data-rge-jefes]')) {
      const avance = [...body.querySelectorAll('section.panel')].find(s => /Avance por curso/.test(s.innerText));
      const html = this.regJefesHtml(); body.insertAdjacentHTML('beforeend', html); icons(); // al final de la página
    }
    return r;
  };
})();
