// =====================================================================
// CONSEJO DE PROMOCIÓN: MEJORAS
// - Participantes: se marcan solos quienes tienen registros en el curso (y el profesor jefe); luego se suman otras personas.
// - Brecha con el curso: se calcula con los resultados cargados del curso (promedios por asignatura) y se usa también en el borrador con IA.
// - Pre-básica (Pre-Kínder y Kínder): no tiene notas ni repitencia, no entra al consejo.
// - Presentación del consejo para mostrar a los docentes (entrevistas, acciones y más; lo privado solo se indica como acción).
// - Acta en PDF: columnas ajustadas para que nada se corte en el borde.
// =====================================================================
const CON_PRE = /pre\s*-?\s*k|k[ií]nder|transici[oó]n/i;
const conNota = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
const conFmt = n => n === null || n === undefined || isNaN(n) ? '-' : String(Number(n).toFixed(1)).replace('.', ',');

Object.assign(app, {
  conEsPre(curso) { return CON_PRE.test(String(curso || '')); },

  // ---------------- PARTICIPANTES ----------------
  /** Funcionarios con registros (entrevistas, observaciones, enfermería, documentos, planes) en estudiantes del curso este año. */
  conRegistrantes(course) {
    const anio = String(this.conAnio()), ids = new Set(State.rawStudents.filter(s => this.courseNameOf(s) === course && s.status !== 'blocked').map(s => String(s.id))), mapa = new Map();
    const en = d => String(d || '').startsWith(anio), mio = id => ids.has(String(id));
    const sumar = (uid, tipo) => { if (uid === undefined || uid === null || uid === '') return; const k = String(uid), o = mapa.get(k) || { n: 0, t: {} }; o.n++; o.t[tipo] = (o.t[tipo] || 0) + 1; mapa.set(k, o); };
    State.rawInterventions.forEach(h => { if (!mio(h.studentId) || !en(h.date)) return; const t = h.type === PROTOCOLO ? 'protocolos' : this.isCarta(h) ? 'cartas' : 'entrevistas'; sumar(h.professionalId, t); ((h.entrevista || {}).apoyo || []).forEach(p => sumar(p.id, t)); });
    State.rawObservations.forEach(o => { if (mio(o.studentId) && en(o.date)) sumar(o.professionalId, 'observaciones'); });
    State.rawNursings.forEach(o => { if (mio(o.studentId) && en(o.date)) sumar(o.professionalId, 'enfermería'); });
    State.rawEvidences.forEach(e => { if (mio(e.studentId) && en(e.date)) sumar(e.uploaderId, 'documentos'); });
    State.studentPlans.forEach(p => { if (mio(p.studentId) && en(p.date)) sumar(p.creatorId, 'planes'); });
    return mapa;
  },
  conGrupoCargo(u) {
    const t = `${u.role} ${u.customRole}`;
    if (/director|subdirector|inspector general/i.test(t)) return 'Directivos';
    if (/utp|t[eé]cnico|jefe t/i.test(t)) return 'UTP';
    if (/convivencia/i.test(t)) return 'Convivencia';
    if (/pie|inclusi|psicopedag|diferencial/i.test(t)) return 'Inclusión (PIE)';
    if (/psic|social|orienta/i.test(t)) return 'Psicosocial y orientación';
    return 'Docentes y otros';
  },
  conIniciar(course) {
    const cand = this.conCandidatos(course);
    if (this.conEsPre(course)) return notice({ type: 'info', title: 'Pre-básica no tiene consejo de promoción', msg: 'Pre-Kínder y Kínder no tienen notas ni repitencia. Revise su evolución en la evaluación de cada estudiante.' });
    if (!cand.length && !window.confirm('Este curso no tiene estudiantes en riesgo con los datos actuales. ¿Iniciar el consejo igualmente?')) return;
    const reg = this.conRegistrantes(course), staff = this.staffList(), jefe = this.profJefeOf(course);
    const conReg = staff.filter(u => reg.has(String(u.id)) || (jefe && this.jefeCoincide && this.jefeCoincide(jefe, u.name)) || sameId(u.id, State.currentUser.id));
    State.conNuevo = { course, sel: {}, reg, grupo: '' };
    conReg.forEach(u => { State.conNuevo.sel[u.id] = true; });
    ui.modal({
      title: `Consejo de promoción · ${course}`, icon: 'gavel', tone: 'conv', size: 'lg', okText: 'Comenzar el consejo',
      body: `<div class="stack"><p class="modal__msg">Se analizarán <strong>${cand.length}</strong> estudiante(s). Quien inicia el consejo dirige la sesión: entrega el PIN y registra la asistencia.</p>
        <div class="grid-3">${fieldHtml('Fecha', `<input type="date" id="con-n-fecha" class="input" value="${today()}">`)}${fieldHtml('Hora', `<input type="time" id="con-n-hora" class="input" value="${new Date().toTimeString().slice(0, 5)}">`)}${fieldHtml('Lugar', '<input id="con-n-lugar" class="input" placeholder="Sala de reuniones">')}</div>
        <div class="con-part"><p class="con-part__cuenta" id="con-n-cuenta"></p>
          <h4 class="hub-h">${ico('users')}Con registros en el curso <span class="muted small">(marcados solos: ${conReg.length})</span></h4>
          <p class="muted small">Funcionarios que registraron entrevistas, observaciones, enfermería, documentos o planes de estos estudiantes este año, y el profesor jefe. Desmarque a quien no vaya a participar.</p>
          <div class="row-actions"><button type="button" class="btn btn--sm" onclick="app.conMarcarGrupo('reg', true)">Marcar todos</button><button type="button" class="btn btn--sm" onclick="app.conMarcarGrupo('reg', false)">Desmarcar todos</button></div>
          <div id="con-n-reg" class="reu-staff">${conReg.map(u => this.conFilaPersona(u, true)).join('') || '<p class="muted small">Nadie tiene registros todavía en este curso.</p>'}</div>
          <details class="reu-part-pick"><summary><strong>${ico('user-plus')}Agregar otras personas</strong> <span class="muted small">(directivos, UTP, convivencia, PIE y quien quiera sumar)</span></summary>
            <div class="chips" id="con-n-chips">${['Directivos', 'UTP', 'Convivencia', 'Inclusión (PIE)', 'Psicosocial y orientación', 'Docentes y otros'].map(g => `<button type="button" class="btn btn--sm" data-g="${esc(g)}" onclick="app.conFiltroGrupo(${jsq(g)})">${esc(g)}</button>`).join('')}<button type="button" class="btn btn--sm btn--ghost" onclick="app.conFiltroGrupo('')">Ver todos</button></div>
            <input type="search" id="con-n-buscar" class="input" placeholder="Buscar funcionario..." oninput="app.conFiltroOtros()">
            <div class="row-actions"><button type="button" class="btn btn--sm" onclick="app.conMarcarGrupo('otros', true)">Marcar los que se ven</button><button type="button" class="btn btn--sm" onclick="app.conMarcarGrupo('otros', false)">Desmarcar los que se ven</button></div>
            <div id="con-n-otros" class="reu-staff">${staff.filter(u => !conReg.some(x => sameId(x.id, u.id))).map(u => this.conFilaPersona(u, false)).join('')}</div></details></div></div>`,
      onOk: () => this.conCrear()
    });
    this.conCuenta();
  },
  conFilaPersona(u, conRegistros) {
    const n = State.conNuevo.reg.get(String(u.id)), det = n ? Object.entries(n.t).map(([k, v]) => `${k}: ${v}`).join(', ') : '';
    return `<label class="check" data-g="${esc(this.conGrupoCargo(u))}" data-n="${esc(u.name.toLowerCase())}"><input type="checkbox" data-u="${esc(u.id)}" ${State.conNuevo.sel[u.id] ? 'checked' : ''} onchange="State.conNuevo.sel[${jsq(u.id)}]=this.checked; app.conCuenta()"><span>${esc(u.name)} <span class="muted small">${esc(this.cargoDe(u))}</span>${n ? ` <span class="chip" data-tone="conv">${n.n} registro${n.n === 1 ? '' : 's'}</span><span class="muted small"> ${esc(det)}</span>` : ''}</span></label>`;
  },
  conCuenta() { const n = Object.values(State.conNuevo.sel).filter(Boolean).length, e = el('con-n-cuenta'); if (e) e.innerHTML = `${ico('users')}<strong>${n}</strong> participante${n === 1 ? '' : 's'} invitado${n === 1 ? '' : 's'}`; },
  conFiltroGrupo(g) { State.conNuevo.grupo = g; this.conFiltroOtros(); document.querySelectorAll('#con-n-chips [data-g]').forEach(b => b.classList.toggle('btn--primary', b.dataset.g === g)); },
  conFiltroOtros() {
    const q = String(el('con-n-buscar')?.value || '').toLowerCase(), g = State.conNuevo.grupo;
    document.querySelectorAll('#con-n-otros label').forEach(l => { l.hidden = !((!g || l.dataset.g === g) && (!q || l.dataset.n.includes(q) || l.textContent.toLowerCase().includes(q))); });
  },
  conMarcarGrupo(cual, on) {
    document.querySelectorAll(cual === 'reg' ? '#con-n-reg label' : '#con-n-otros label').forEach(l => { if (l.hidden) return; const i = l.querySelector('input'); i.checked = on; State.conNuevo.sel[i.dataset.u] = on; });
    this.conCuenta();
  },

  // ---------------- RESULTADOS DEL CURSO Y BRECHA ----------------
  /** Promedios por asignatura del curso (notas finales cargadas) y promedio general del curso. */
  conResultadosCurso(course) {
    const anio = String(this.conAnio()), est = State.rawStudents.filter(s => this.courseNameOf(s) === course && s.status !== 'blocked');
    const por = {}, pgs = [];
    est.forEach(s => {
      const rec = (s.calificaciones || {})[anio]; if (!rec) return;
      let suma = 0, n = 0;
      (rec.asignaturas || []).forEach(a => { const v = conNota((a.valores || [])[(a.valores || []).length - 1]); if (v === null) return; const k = String(a.nombre || '').trim(); const o = por[k] = por[k] || { n: k, suma: 0, c: 0, bajo: 0 }; o.suma += v; o.c++; if (v < 4) o.bajo++; suma += v; n++; });
      const pg = conNota(rec.promedioGeneral) ?? (n ? suma / n : null); if (pg !== null) pgs.push(pg);
    });
    const asig = Object.values(por).map(o => ({ n: o.n, prom: o.suma / o.c, c: o.c, bajo: o.bajo, pctBajo: Math.round(o.bajo / o.c * 100) })).sort((a, b) => a.n.localeCompare(b.n, 'es'));
    const dia = (State.dia || []).filter(d => d.course === course && String(d.anio) === anio && d.tipo !== 'condiciones' && d.asignatura).map(d => `${d.asignatura} (${d.periodo})`);
    return { estudiantes: est.length, conNotas: pgs.length, pgCurso: pgs.length ? pgs.reduce((a, b) => a + b, 0) / pgs.length : null, asig, dia: [...new Set(dia)] };
  },
  /** Comparación del estudiante con el curso, asignatura por asignatura. */
  conComparar(s, course) {
    const rc = this.conResultadosCurso(course), c = this.conCalc(s), filas = c.asig.map(a => { const q = rc.asig.find(x => x.n === a.n); return { n: a.n, est: a.nota, curso: q ? q.prom : null, dif: q ? a.nota - q.prom : null, pctBajo: q ? q.pctBajo : null, c: q ? q.c : 0 }; });
    return { rc, c, filas };
  },
  /** Párrafo con datos para el punto b): brecha con los logros del curso. */
  conBrechaTexto(s, course) {
    const { rc, c, filas } = this.conComparar(s, course);
    if (!c.tieneNotas) return 'El estudiante no tiene notas finales cargadas este año, por lo que no es posible calcular su brecha con el curso. Se sugiere cargar las notas o complementar con la evaluación del profesor jefe y de los docentes de asignatura.';
    if (!rc.conNotas || rc.conNotas < 3) return `El curso tiene pocas notas cargadas (${rc.conNotas} estudiante(s)), por lo que no se puede comparar de forma confiable con el grupo curso. El estudiante tiene promedio general ${conFmt(c.pg)}.`;
    const partes = [`Con los resultados cargados del curso (${rc.conNotas} de ${rc.estudiantes} estudiantes con notas), el promedio general del curso es ${conFmt(rc.pgCurso)} y el del estudiante ${conFmt(c.pg)}${c.pg !== null && rc.pgCurso !== null ? ` (diferencia de ${conFmt(Math.abs(c.pg - rc.pgCurso))} punto(s) ${c.pg < rc.pgCurso ? 'por debajo del' : 'sobre el'} curso)` : ''}.`];
    const bajo = filas.filter(f => f.dif !== null && f.dif <= -0.5).sort((a, b) => a.dif - b.dif);
    if (bajo.length) partes.push('Las mayores distancias están en ' + bajo.slice(0, 4).map(f => `${f.n} (estudiante ${conFmt(f.est)}; curso ${conFmt(f.curso)}; brecha ${conFmt(Math.abs(f.dif))})`).join('; ') + '.');
    else partes.push('En ninguna asignatura el estudiante está 0,5 puntos o más por debajo del promedio del curso.');
    const rep = filas.filter(f => f.est < 4 && f.pctBajo !== null);
    if (rep.length) partes.push('Asignaturas bajo 4,0 del estudiante y proporción del curso en esa condición: ' + rep.map(f => `${f.n} (${f.pctBajo} % del curso también bajo 4,0)`).join('; ') + '.');
    if (rc.dia.length) partes.push(`Para contrastar, el curso tiene cargados resultados DIA en: ${rc.dia.join(', ')}.`);
    partes.push('Consecuencias para el curso superior: complete con el análisis del equipo sobre si podrá continuar sus aprendizajes con apoyos y qué ocurriría si repite.');
    return partes.join(' ');
  },
  conResultadosHtml(r, c) {
    const s = State.rawStudents.find(x => sameId(x.id, c.studentId)); if (!s) return '';
    const { rc, filas } = this.conComparar(this.getStudent(c.studentId) || s, r.course);
    if (!filas.length) return `<p class="muted small">${ico('info')}Sin notas finales cargadas de este estudiante: no se puede comparar con el curso.</p>`;
    return `<details class="con-res-curso" open><summary><strong>${ico('bar-chart-3')}Resultados del curso y brecha</strong> <span class="muted small">promedio general del curso: ${conFmt(rc.pgCurso)} (${rc.conNotas} estudiantes con notas)</span></summary>
      <div class="table-wrap"><table class="table table--dense"><thead><tr><th>Asignatura</th><th class="t-num">Estudiante</th><th class="t-num">Promedio del curso</th><th class="t-num">Brecha</th><th class="t-num">% del curso bajo 4,0</th></tr></thead><tbody>${filas.map(f => `<tr><td>${esc(f.n)}</td><td class="t-num num"><strong>${conFmt(f.est)}</strong></td><td class="t-num num">${conFmt(f.curso)}</td><td class="t-num num" style="color:${f.dif !== null && f.dif <= -0.5 ? '#b42318' : 'inherit'}">${f.dif === null ? '-' : (f.dif > 0 ? '+' : '') + conFmt(f.dif)}</td><td class="t-num num">${f.pctBajo === null ? '-' : f.pctBajo + ' %'}</td></tr>`).join('')}</tbody></table></div>
      ${r.estado === 'abierta' ? `<button type="button" class="btn btn--sm" onclick="app.conInsertarBrecha(${jsq(r.id)}, ${jsq(c.studentId)})">${ico('wand-sparkles')}Escribir el punto b) con estos resultados</button>` : ''}</details>`;
  },
  conInsertarBrecha(id, sid) {
    const r = this.reunion(id), s = this.getStudent(sid); if (!r || !s) return;
    const t = document.getElementById(`con-${sid}-brecha`), actual = (t?.value || '').trim(), nuevo = this.conBrechaTexto(s, r.course);
    const texto = actual ? `${actual}\n\n${nuevo}` : nuevo; if (t) t.value = texto; this.conSet(id, sid, 'brecha', texto); toast('Punto b) completado con los resultados del curso. Revíselo y complételo.');
  },
  /** Borrador con IA que usa también los resultados del curso (antes la IA no los conocía). */
  async conIABorrador(id, sid) {
    if (!AI.ready()) return;
    const r = this.reunion(id), c = (r.candidatos || []).find(x => sameId(x.studentId, sid)), s = this.getStudent(sid); if (!c || !s) return;
    const ok = await this.iaConsent('Datos del estudiante analizado (asistencia, notas por asignatura, cantidad de registros, tipos de intervención y descripción de planes) y resultados agregados del curso (promedios por asignatura), sin nombre, RUN ni datos de contacto.'); if (!ok) return;
    AI.run('Redactando el borrador del informe', 'La IA integra los datos del estudiante y los resultados del curso...', async () => {
      const anon = t => this.anonimizar(String(t || '').slice(0, 500), [s]), cmp = this.conComparar(s, r.course), calc = cmp.c;
      const datos = { curso: s.curso, asistencia_pct: calc.asist, promedio_general: calc.pg, notas_por_asignatura: calc.asig, motivos: c.motivos, pie: !!this.isPie?.(s), entrevistas: (s.history || []).filter(h => this.esEntrevista(h)).length, protocolos: (s.history || []).filter(h => h.type === PROTOCOLO).length, observaciones_docentes: (s.observations || []).slice(0, 4).map(o => anon(o.content)),
        planes: State.rawInclusionReports.filter(x => sameId(x.studentId, sid)).slice(0, 3).map(p => ({ tipo: p.type, estrategias: (p.estrategias || []).slice(0, 6).map(e => anon(e.descripcion)) })), planes_individuales: State.studentPlans.filter(x => sameId(x.studentId, sid)).slice(0, 2).map(p => anon(p.objective)),
        resultados_del_curso: { estudiantes_con_notas: cmp.rc.conNotas, promedio_general_curso: cmp.rc.pgCurso === null ? null : +cmp.rc.pgCurso.toFixed(2), comparacion_por_asignatura: cmp.filas.map(f => ({ asignatura: f.n, nota_estudiante: f.est, promedio_curso: f.curso === null ? null : +f.curso.toFixed(2), brecha: f.dif === null ? null : +f.dif.toFixed(2), pct_curso_bajo_4: f.pctBajo })), dia_cargado: cmp.rc.dia } };
      const res = await API.call('ai', { motivo: 'Borrador de informe del consejo de promoción', json: true, prompt: `Actúa como jefe técnico-pedagógico (UTP), psicopedagogo(a) y orientador(a) de un colegio público de Chile. Redacta un BORRADOR del informe individual para el consejo de promoción (Decreto 67/2018, art. 11) con estos criterios: a) progreso en el aprendizaje durante el año; b) magnitud de la brecha entre sus aprendizajes y los de su grupo curso, y consecuencias para la continuidad de aprendizajes en el curso superior; c) consideraciones socioemocionales que ayuden a decidir cuál de los dos cursos sería más adecuado para su bienestar y desarrollo integral.
Reglas: usa SOLO los datos entregados; para el punto b) usa obligatoriamente "resultados_del_curso" (promedios del curso por asignatura y brecha del estudiante) citando las cifras; no inventes hechos; si falta información, dilo y sugiere qué levantar (por ejemplo, entrevista con el apoderado); sin diagnósticos clínicos; no menciones nombres; no tomes la decisión (la toma el consejo); español de Chile, claro y profesional; 3 a 5 oraciones por criterio.
DATOS (JSON): ${JSON.stringify(datos).slice(0, 9000)}
Devuelve SOLO un JSON: {"progreso": "...", "brecha": "...", "socio": "..."}` });
      const j = res.json || {};
      ['progreso', 'brecha', 'socio'].forEach(k => { if (!j[k]) return; const t = document.getElementById(`con-${sid}-${k}`); const actual = (t?.value || '').trim(); const nuevo = actual ? `${actual}\n\n[Borrador IA] ${j[k]}` : j[k]; if (t) t.value = nuevo; this.conSet(id, sid, k, nuevo); });
      toast('Borrador listo. Revíselo y edítelo antes de usarlo en el consejo.');
    });
  },

  // ---------------- PRESENTACIÓN DEL CONSEJO ----------------
  conCorto(t, n = 150) { t = String(t || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; },
  /** Entrevistas, acciones y registros del año del estudiante. Lo privado o sensible solo indica la acción (sin detalle). */
  conTrayectoria(sid) {
    const s = this.getStudent(sid); if (!s) return [];
    const anio = String(this.conAnio()), en = d => String(d || '').startsWith(anio), filas = [];
    (s.history || []).filter(h => en(h.date)).forEach(h => {
      const priv = !!(h.isPrivate || h.type === PROTOCOLO), carta = this.isCarta(h), tipo = carta ? 'Carta de compromiso' : (h.type || 'Registro');
      filas.push({ f: h.date, cat: this.esEntrevista(h) ? 'Entrevista' : carta ? 'Carta' : h.type === PROTOCOLO ? 'Protocolo' : 'Acción', tipo, priv, det: priv ? '' : this.conCorto((h.entrevista && h.entrevista.motivo) || h.background, 140) });
      (h.agreements || []).filter(a => a.text && this.agreementOpen(a)).forEach(a => filas.push({ f: a.plazo || h.date, cat: 'Acuerdo pendiente', tipo: 'Acuerdo pendiente', priv, det: priv ? '' : this.conCorto(a.text, 130) + (a.responsable ? ` · ${a.responsable}` : '') }));
    });
    (s.observations || []).filter(o => en(o.date)).forEach(o => filas.push({ f: o.date, cat: 'Observación', tipo: 'Observación docente', priv: !!o.isPrivate, det: o.isPrivate ? '' : this.conCorto(o.content, 140) }));
    (s.nursing || []).filter(o => en(o.date)).forEach(o => filas.push({ f: o.date, cat: 'Enfermería', tipo: 'Atención de enfermería', priv: true, det: '' }));
    State.rawInclusionReports.filter(x => sameId(x.studentId, sid)).forEach(p => filas.push({ f: p.date || '', cat: 'Plan', tipo: p.type || 'Plan de apoyo', priv: false, det: this.planArea && this.planArea(p) === 'PIE' ? 'Programa PIE' : 'Riesgo de repitencia' }));
    State.studentPlans.filter(x => sameId(x.studentId, sid)).forEach(p => filas.push({ f: p.date || '', cat: 'Plan', tipo: p.type || 'Plan individual', priv: false, det: this.conCorto(p.objective, 120) }));
    return filas.sort((a, b) => String(b.f).localeCompare(String(a.f)));
  },
  async conPresentacion(id, curso) {
    const r = id ? this.reunion(id) : null, course = r ? r.course : curso; if (!course) return;
    const cand = r ? (r.candidatos || []).map(c => ({ sid: String(c.studentId), nombre: c.nombre, motivos: c.motivos || [], tipos: c.tipos || [], asist: c.asistencia, pg: c.promedio, rep: c.reprobadas || [], pie: !!c.pie, caso: r['caso_' + c.studentId] || {} }))
      : this.conCandidatos(course).map(x => ({ sid: String(x.s.id), nombre: this.formatStudentName(x.s.name), motivos: x.c.motivos, tipos: x.c.tipos, asist: x.c.asist, pg: x.c.pg, rep: x.c.reprobadas.map(a => ({ n: a.n, nota: a.nota })), pie: !!this.isPie?.(x.s), caso: {} }));
    const done = ui.busy('Preparando la presentación del consejo', 'Armando las diapositivas...');
    try {
      const titulo = `Consejo de promoción · ${course}`, k = await this.pptKit(titulo), E = k.E; k.pie = titulo;
      const rc = this.conResultadosCurso(course), anio = this.conAnio();
      k.portada({ kicker: 'CONSEJO DE PROMOCIÓN ESCOLAR', titulo: course, sub: `Año escolar ${anio}`, lineas: [['Fecha', fmtDate(r ? r.fecha : today())], ['Estudiantes a analizar', String(cand.length)], ['Profesor(a) jefe', this.profJefeOf(course) || 'sin registrar']] });
      k.kpis(k.base('Situación del curso', `${rc.estudiantes} estudiantes · criterios del Decreto 67/2018`), [['Estudiantes a analizar', String(cand.length)], ['Por asistencia (bajo 85 %)', String(cand.filter(c => c.tipos.includes('asistencia')).length)], ['Por notas (art. 10)', String(cand.filter(c => c.tipos.includes('notas')).length)], ['Promedio general del curso', conFmt(rc.pgCurso)], ['Estudiantes con notas', `${rc.conNotas} de ${rc.estudiantes}`], ['Con apoyo PIE', String(cand.filter(c => c.pie).length)]]);
      if (rc.asig.length) { const s = k.base('Resultados del curso por asignatura', 'Promedio final del curso (línea de aprobación: 4,0)'); k.chart(s, 'bar', [{ name: 'Promedio del curso', labels: rc.asig.map(a => a.n.length > 30 ? a.n.slice(0, 29) + '…' : a.n), values: rc.asig.map(a => +a.prom.toFixed(1)) }], k.chartOpts({ x: 0.5, y: 1.6, w: 12.3, h: 5.3, barDir: 'bar', chartColors: E.graf, showValue: true, showLegend: false })); }
      const cab = (t) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: E.primario }, align: 'center', valign: 'middle', fontSize: 11 } });
      const celda = (t, i, left) => ({ text: String(t), options: { color: E.texto, fill: { color: i % 2 ? E.fondo : E.suave }, align: left ? 'left' : 'center', valign: 'middle', fontSize: 10.5 } });
      const tabla = (s, head, filas, colW, y = 1.6, rowH = 0.42) => s.addTable([head.map(cab), ...filas.map((f, i) => f.map((c, j) => celda(c, i, j === 0 || j === 1 && head.length > 4)))], { x: 0.5, y, w: colW.reduce((a, b) => a + b, 0), colW, fontFace: E.cuerpo, border: { type: 'solid', color: E.acento, pt: 0.5 }, rowH, autoPage: false });
      for (let i = 0; i < cand.length; i += 9) { const s = k.base(i ? 'Estudiantes a analizar (continuación)' : 'Estudiantes a analizar', `${cand.length} estudiante(s) en riesgo de repetir`); tabla(s, ['N°', 'Estudiante', 'Motivo', 'Asist.', 'Promedio'], cand.slice(i, i + 9).map((c, j) => [i + j + 1, c.nombre, this.conCorto(c.motivos.join('; '), 85), `${c.asist ?? '-'} %`, conFmt(c.pg)]), [0.6, 3.6, 5.6, 1.2, 1.3], 1.6, 0.5); }
      for (const [n, c] of cand.entries()) {
        const st = this.getStudent(c.sid), cmp = st ? this.conComparar(st, course) : { filas: [] };
        const s1 = k.base(`${n + 1}. ${c.nombre}`, c.motivos.length ? this.conCorto(c.motivos[0], 120) : '');
        const kp = [['Asistencia', `${c.asist ?? '-'} %`], ['Promedio general', conFmt(c.pg)], ['Asignaturas bajo 4,0', String((c.rep || []).length)], ['Programa PIE', c.pie ? 'Sí' : 'No']];
        kp.forEach(([l, v], j) => { const x = 0.5 + j * 3.1; s1.addShape(k.p.ShapeType.roundRect, { x, y: 1.65, w: 2.9, h: 1.1, fill: { color: E.suave }, line: { color: E.acento, width: 1 }, rectRadius: 0.1 }); s1.addText(v, { x, y: 1.7, w: 2.9, h: 0.65, align: 'center', fontFace: E.titulo, fontSize: 28, bold: true, color: E.primario }); s1.addText(l, { x, y: 2.3, w: 2.9, h: 0.4, align: 'center', fontFace: E.cuerpo, fontSize: 12, color: E.texto }); });
        if (cmp.filas.length) tabla(s1, ['Asignatura', 'Estudiante', 'Promedio del curso', 'Brecha'], cmp.filas.slice(0, 8).map(f => [f.n, conFmt(f.est), conFmt(f.curso), f.dif === null ? '-' : (f.dif > 0 ? '+' : '') + conFmt(f.dif)]), [5.2, 2.2, 2.6, 2.3], 3.05, 0.4);
        else s1.addText('Sin notas finales cargadas de este estudiante.', { x: 0.5, y: 3.2, w: 12, h: 0.5, fontFace: E.cuerpo, fontSize: 16, color: E.texto });
        const tr = this.conTrayectoria(c.sid);
        const filas = tr.map(t => [fmtDate(t.f), t.cat, t.priv ? `${t.tipo} · registro reservado` : t.tipo + (t.det ? ` — ${t.det}` : '')]);
        if (!filas.length) { const s2 = k.base(`${c.nombre}: trayectoria del año`, 'Entrevistas y acciones registradas'); s2.addText('Sin entrevistas ni acciones registradas este año.', { x: 0.5, y: 1.9, w: 12, h: 0.6, fontFace: E.cuerpo, fontSize: 18, color: E.texto }); }
        for (let i = 0; i < filas.length && i < 24; i += 8) { const s2 = k.base(i ? `${c.nombre}: trayectoria (continuación)` : `${c.nombre}: trayectoria del año`, i ? '' : `${filas.length} registro(s): lo reservado solo indica la acción`); tabla(s2, ['Fecha', 'Tipo', 'Detalle'], filas.slice(i, i + 8), [1.6, 2.2, 8.5], 1.6, 0.55); if (i + 8 >= 24 && filas.length > 24) s2.addText(`… y ${filas.length - 24} registro(s) más en la ficha del estudiante.`, { x: 0.5, y: 6.6, w: 12, h: 0.4, fontFace: E.cuerpo, fontSize: 12, italic: true, color: E.texto }); }
        if (c.caso && c.caso.resolucion) { const s3 = k.base(`${c.nombre}: resolución del consejo`, CON_RES_TXT[c.caso.resolucion]); k.textoLargo && s3.addText([{ text: 'Fundamento: ', options: { bold: true } }, { text: c.caso.fundamento || 'Sin registro.', options: { breakLine: true } }, { text: 'Medidas de acompañamiento: ', options: { bold: true } }, { text: (c.caso.medidas || []).join('; ') || 'Ninguna indicada' }], { x: 0.5, y: 1.8, w: 12.2, h: 4.5, valign: 'top', fontFace: E.cuerpo, fontSize: 16, color: E.texto }); }
      }
      await k.p.writeFile({ fileName: `Presentacion_consejo_${course.replace(/\s+/g, '_')}_${today()}.pptx` });
      toast('Presentación creada');
    } catch (e) { console.error(e); notice({ type: 'error', title: 'No se pudo crear la presentación', msg: e.message }); }
    finally { done(); }
  }
});

(() => {
  // Pre-básica: sin notas ni repitencia → no aparece en el consejo
  const cc = app.conCandidatos; app.conCandidatos = function (course) { return this.conEsPre(course) ? [] : cc.apply(this, arguments); };
  const cu = app.conCursos; app.conCursos = function () { return cu.apply(this, arguments).filter(c => !this.conEsPre(c.curso)); };
  // Resultados del curso dentro de cada caso del acta en pantalla
  const ch = app.conCasoHtml;
  app.conCasoHtml = function (r, c, puede) {
    const h = ch.apply(this, arguments), marca = `${'Informe para el análisis (art. 11)'}</summary>`, i = h.indexOf(marca);
    return i < 0 ? h : h.slice(0, i + marca.length) + this.conResultadosHtml(r, c) + h.slice(i + marca.length);
  };
  // Botones de presentación: en el curso (antes de iniciar) y en el acta del consejo
  const rl = app.renderConsejoLista;
  app.renderConsejoLista = function () {
    const out = rl.apply(this, arguments);
    document.querySelectorAll('#con-body .con-curso').forEach(sec => {
      const b = sec.querySelector('button[onclick^="app.conIniciar("]'); if (!b || sec.querySelector('[data-con-ppt]')) return;
      const m = b.getAttribute('onclick').match(/app\.conIniciar\((.+)\)/); if (!m) return;
      b.insertAdjacentHTML('beforebegin', `<button type="button" class="btn" data-con-ppt onclick="app.conPresentacion(null, ${m[1]})">${ico('presentation')}Presentación para los docentes</button>`);
    }); icons(); return out;
  };
  const rc = app.renderConsejo;
  app.renderConsejo = function (r) {
    const out = rc.apply(this, arguments), tb = el('reu-toolbar');
    if (tb && !tb.querySelector('[data-con-ppt]')) { const a = tb.querySelector('.row-actions'); if (a) a.insertAdjacentHTML('afterbegin', `<button class="btn" data-con-ppt onclick="app.conPresentacion(${jsq(r.id)})">${ico('presentation')}Presentación para los docentes</button>`); icons(); }
    return out;
  };
  // Acta en PDF: tablas con columnas fijas para que nada se corte en el borde derecho
  const cp = app.REPORTS.consejo_promocion;
  app.REPORTS.consejo_promocion = function () { const o = cp.apply(this, arguments); o.body = `<div class="doc-consejo">${o.body}</div>`; return o; };
})();
