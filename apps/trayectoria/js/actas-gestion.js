// =====================================================================
// ACTAS FIRMADAS: CAMBIAR DE ESTUDIANTE Y ACTAS TRANSVERSALES
// - Un acta guardada en el estudiante equivocado se puede pasar al que corresponde (y a su carta).
// - Un estudiante puede tener varias actas a la vez: las «transversales» (p. ej. de asistencia) no dependen de una carta.
// - La página Cartas lista todas las actas guardadas, para encontrar y corregir las que están mal.
// =====================================================================
const ACTA_TIPO_G = 'Acta o Compromiso Firmado';
Object.assign(app, {
  esActa(e) { return !!(e && (e.cartaId || e.transversal || e.type === ACTA_TIPO_G)); },
  actaPuedeCambiar(e) { return !!e && ((this.canUploadActas && this.canUploadActas()) || sameId(e.uploaderId, State.currentUser.id) || !!(this.esAutorPlataforma && this.esAutorPlataforma())); },
  actaCambiarBtn(e) { return this.actaPuedeCambiar(e) ? `<button class="icon-btn" aria-label="Cambiar esta acta a otro estudiante" title="Cambiar esta acta a otro estudiante" onclick="app.actaReasignar(${jsq(e.id)})">${ico('repeat')}</button>` : ''; },
  /** ¿La carta de esta acta se registró junto con ella (escaneada) y no tiene otra acta? Entonces se mueve con el acta. */
  actaCartaPropia(e) {
    const old = e.cartaId && (State.rawInterventions || []).find(h => sameId(h.id, e.cartaId));
    return old && old.cartaEscaneada && !(State.rawEvidences || []).some(x => x.cartaId && sameId(x.cartaId, old.id) && !sameId(x.id, e.id)) ? old : null;
  },
  /** Las cartas del estudiante elegido, para vincular el acta a la que corresponde. */
  actaCartasOpciones(studentId, actual) {
    const e = (State.rawEvidences || []).find(x => sameId(x.id, State.ar.id)) || {}, cartas = studentId ? this.cartasOf(studentId) : [], propia = this.actaCartaPropia(e);
    return options([...(propia ? [['__keep', 'Pasar también su carta (se registró junto con el acta)']] : []), ['__new', 'Registrar como carta nueva en la ficha'], ...cartas.map(c => [String(c.id), `${fmtDate(c.date)} · ${c.type}${(State.rawEvidences || []).some(x => x.cartaId && sameId(x.cartaId, c.id) && !sameId(x.id, State.ar.id)) ? ' (ya tiene otra acta)' : ''}`]), ['', 'Acta transversal (sin carta; el estudiante puede tener varias)']], actual || '');
  },
  /** Opción automática: la carta que viaja con el acta; si era transversal sigue siéndolo; si no, la primera carta libre del estudiante. */
  actaCartaAuto(studentId, e) {
    if (!e.cartaId) return '';
    // Si el estudiante ya tiene una carta pendiente de firma, el acta se adjunta a esa (y deja de estar pendiente)
    const libres = this.cartasOf(studentId).filter(c => !(State.rawEvidences || []).some(x => x.cartaId && sameId(x.cartaId, c.id) && !sameId(x.id, e.id)));
    if (libres.length) return String(libres[0].id);
    return this.actaCartaPropia(e) ? '__keep' : '__new';
  },
  actaElegirEstudiante(valor) {
    const s = this.studentByLabel(valor); State.ar.studentId = s ? String(s.id) : '';
    const e = (State.rawEvidences || []).find(x => sameId(x.id, State.ar.id)), sel = el('ar-carta'); if (!sel || !e) return;
    State.ar.cartaId = State.ar.studentId ? this.actaCartaAuto(State.ar.studentId, e) : '';
    sel.innerHTML = this.actaCartasOpciones(State.ar.studentId, State.ar.cartaId); sel.disabled = !State.ar.studentId;
  },
  actaReasignar(id) {
    const e = (State.rawEvidences || []).find(x => sameId(x.id, id)); if (!e) return;
    if (!this.actaPuedeCambiar(e)) return toast('No tiene permiso para cambiar esta acta', 'error');
    const s0 = State.rawStudents.find(x => sameId(x.id, e.studentId));
    State.ar = { id: e.id, studentId: '', cartaId: '' };
    ui.modal({ title: 'Cambiar el acta a otro estudiante', icon: 'repeat', size: 'md', okText: 'Guardar el cambio',
      body: `<div class="stack">
        <p class="note">${ico('info')}<span>El acta <strong>${esc(e.fileName || e.description || '')}</strong> está en la ficha de <strong>${esc(s0 ? this.formatStudentName(this.clean(s0.name)) : e.studentName || 'otro estudiante')}</strong>. Elija a quién corresponde en realidad: la carta se pasa sola y desaparece de la lista del estudiante equivocado.</span></p>
        ${this.studentDatalist('ar-est')}
        ${fieldHtml('Estudiante al que corresponde', `<input id="ar-est-in" class="input" list="ar-est" placeholder="Escriba el nombre o RUN" onchange="app.actaElegirEstudiante(this.value)">`)}
        ${fieldHtml('Carta a la que corresponde', `<select id="ar-carta" class="input" disabled onchange="State.ar.cartaId=this.value">${this.actaCartasOpciones('', '')}</select>`)}
        <p class="muted small">El PDF no se vuelve a subir: solo cambia la ficha a la que pertenece.</p></div>`,
      onOk: async () => {
        const st = State.ar.studentId ? State.rawStudents.find(x => sameId(x.id, State.ar.studentId)) : this.studentByLabel(el('ar-est-in').value);
        if (!st) { toast('Elija un estudiante de la lista', 'error'); return false; }
        let nueva = el('ar-carta').value || '';
        const old = e.cartaId ? (State.rawInterventions || []).find(h => sameId(h.id, e.cartaId)) : null, propia = this.actaCartaPropia(e), antes = e.cartaId;
        let c = null;
        if (nueva === '__keep' && propia) { await DB.patch('interventions', propia.id, { studentId: String(st.id), studentName: st.name }); nueva = String(propia.id); c = propia; }
        else if (nueva === '__new') { c = { id: Date.now(), studentId: String(st.id), studentName: st.name, date: (old && old.date) || e.date || today(), type: (old && old.type) || 'Carta Compromiso', professional: State.currentUser.name, professionalId: State.currentUser.id, background: `**DOCUMENTO OFICIAL:**\n\n${(old && old.type) || 'Carta Compromiso'} firmada en papel. El documento escaneado está guardado como acta firmada.`, isPrivate: false, sharedWith: [], agreements: [], cartaEscaneada: true }; await DB.save('interventions', c); nueva = String(c.id); }
        else if (nueva) c = (State.rawInterventions || []).find(h => sameId(h.id, nueva)) || null;
        await DB.patch('evidences', e.id, { studentId: String(st.id), studentName: st.name, course: this.courseNameOf(st), cartaId: nueva, transversal: !nueva, description: c ? `Acta firmada de ${c.type} del ${fmtDate(c.date)}` : 'Acta transversal firmada', reasignadaDe: String(e.studentId || ''), reasignadaFecha: today() });
        try {
          // La carta que se registró solo por este acta y ya no se usa desaparece de la lista del estudiante equivocado
          if (propia && String(propia.id) !== nueva) await DB.remove('interventions', propia.id);
          else if (antes && String(antes) !== nueva && !(State.rawEvidences || []).some(x => x.cartaId && sameId(x.cartaId, antes))) { if (old && old.cartaMeta) await DB.patch('interventions', old.id, { estadoCarta: 'pendiente' }); }
          if (c && c.cartaMeta) await DB.patch('interventions', c.id, { estadoCarta: 'firmada', fechaFirma: today() });
        } catch (er) { /* el acta ya quedó cambiada */ }
        toast(`Acta cambiada a ${this.formatStudentName(this.clean(st.name))}`);
        if (State.currentView === 'cartas_fmt') this.renderCartasFmt(); else this.render();
      } });
  },  /** Actas ya cambiadas de estudiante (con la versión anterior) que quedaron sueltas o con una carta duplicada, mientras el estudiante tiene una carta pendiente. */
  actasPorReparar() {
    const out = [], usadas = new Set();
    (State.rawEvidences || []).filter(e => e.reasignadaDe || e.reasignadaFecha).forEach(e => {
      const cartas = this.cartasOf(e.studentId), propia = e.cartaId && cartas.find(c => sameId(c.id, e.cartaId));
      if (propia && !propia.cartaEscaneada) return; // ya está en una carta real
      const libre = cartas.find(c => !sameId(c.id, e.cartaId) && !usadas.has(String(c.id)) && !(State.rawEvidences || []).some(x => x.cartaId && sameId(x.cartaId, c.id)));
      if (libre) { usadas.add(String(libre.id)); out.push({ e, libre, vieja: propia || null }); }
    });
    return out;
  },
  actasReparar() {
    const lista = this.actasPorReparar(); if (!lista.length) return toast('No hay actas por reparar');
    ui.confirm({ title: 'Unir actas con la carta pendiente', icon: 'link', okText: 'Sí, unir', msg: `Se adjuntarán <strong>${lista.length}</strong> acta(s) a la carta que su estudiante tiene pendiente de firma, que pasará a «Firmada y guardada». La carta «firmada en papel» duplicada se elimina.`,
      action: async () => {
        for (const { e, libre, vieja } of lista) {
          await DB.patch('evidences', e.id, { cartaId: String(libre.id), transversal: false, description: `Acta firmada de ${libre.type} del ${fmtDate(libre.date)}` });
          if (libre.cartaMeta) await DB.patch('interventions', libre.id, { estadoCarta: 'firmada', fechaFirma: today() });
          if (vieja && vieja.cartaEscaneada && !(State.rawEvidences || []).some(x => x.cartaId && sameId(x.cartaId, vieja.id))) await DB.remove('interventions', vieja.id);
        }
        toast(`${lista.length} acta(s) unidas a su carta`); if (State.currentView === 'cartas_fmt') this.renderCartasFmt(); else this.render();
      } });
  },
  /** Datos de la carta editables al elegir al estudiante: se completan solos y se pueden corregir aquí (solo para esta carta). */
  cfEditarDatosHtml(s) {
    if (!s) return '';
    const D = Object.assign(this.cfDatos(s), (State.cf && State.cf.ov) || {});
    const campos = [['CURSO', 'Curso'], ['PROFESOR_JEFE', 'Profesor(a) jefe'], ['APODERADO', 'Apoderado(a)'], ['RUN_APODERADO', 'RUN del apoderado(a)'], ['PARENTESCO', 'Parentesco'], ['TELEFONO', 'Teléfono'], ['CORREO', 'Correo electrónico'], ['INASISTENCIAS', 'Días de inasistencia'], ['ATRASOS', 'Atrasos'], ['NIVEL_LENGUAJE', 'Nivel DIA Lenguaje (reforzamiento)'], ['NIVEL_MATEMATICA', 'Nivel DIA Matemática (reforzamiento)'], ['DIA_LENGUAJE', 'Día del taller de Lenguaje'], ['DIA_MATEMATICA', 'Día del taller de Matemática'], ['DOCENTE_LENGUAJE', 'Docente de Lenguaje'], ['DOCENTE_MATEMATICA', 'Docente de Matemática']];
    return `<div class="subpanel cf-ed-datos"><h4>${ico('user-check')}Datos de la carta: se completan solos y puede corregirlos</h4><div class="grid-2">${campos.map(([k, l]) => fieldHtml(l, `<input class="input" value="${esc(D[k] || '')}" placeholder="No cargado en la ficha" oninput="State.cf.ov=State.cf.ov||{}; State.cf.ov['${k}']=this.value">`)).join('')}</div><label class="check"><input type="checkbox" id="cf-guardar-ficha" checked><span><strong>Guardar los datos de contacto en la ficha del estudiante</strong> (apoderado, RUN, parentesco, teléfono y correo): así no hay que volver a escribirlos. Los días de inasistencia, atrasos y los datos del reforzamiento valen solo para esta carta.</span></label></div>`;
  },
  /** Fila de una carta (con sus acciones en iconos: ver, subir carta firmada, acta, editar, eliminar). */
  cfFilaCarta(p) {
    const acta = this.actaOf(p.h.id), motivo = this.cfMotivo(p.h);
    return `<tr><td><button type="button" class="link-btn" onclick="app.openStudent(${jsq(p.s.id)})">${esc(this.formatStudentName(this.clean(p.s.name)))}</button></td><td class="small">${esc(p.h.type)}${motivo ? `<span class="cell-sub">Motivo: ${esc(motivo)}</span>` : ''}</td><td class="num small">${fmtDate(p.h.date)}</td><td>${acta ? chip('Firmada', 'conv', 'file-check') : chip('Pendiente', 'warn', 'clock')}<span class="cell-sub">${esc(p.h.professional || '')}</span></td><td class="t-actions"><div class="row-actions">
      <button class="icon-btn" title="Ver / imprimir" aria-label="Ver / imprimir" onclick="app.cfVerCarta(${jsq(p.h.id)})">${ico('eye')}</button>${acta ? `<button class="icon-btn" title="Ver acta firmada" aria-label="Ver acta firmada" onclick="app.openEvidence(${jsq(acta.id)})">${ico('file-check')}</button>${this.actaCambiarBtn(acta)}` : (this.canUploadActas && this.canUploadActas() ? `<button class="icon-btn icon-btn--accent" title="Subir la carta firmada (PDF)" aria-label="Subir la carta firmada" onclick="app.openActasImport({ studentId: ${jsq(p.s.id)}, cartaId: ${jsq(p.h.id)} })">${ico('upload')}</button>` : '')}${this.cfPuedeEliminar(p.h) ? `<button class="icon-btn" title="Editar" aria-label="Editar" onclick="app.cfEditar(${jsq(p.h.id)})">${ico('pencil')}</button><button class="icon-btn icon-btn--danger" title="Eliminar" aria-label="Eliminar" onclick="app.cfEliminar(${jsq(p.h.id)})">${ico('trash-2')}</button>` : ''}</div></td></tr>`;
  },
  cfFilaTrans(e, s) {
    return `<tr><td>${s ? `<button type="button" class="link-btn" onclick="app.openStudent(${jsq(s.id)})">${esc(this.formatStudentName(this.clean(s.name)))}</button>` : esc(e.studentName || '')}</td><td class="small">Acta de asistencia<span class="cell-sub">Transversal</span></td><td class="num small">${fmtDate(e.date)}</td><td>${chip('Transversal', 'conv')}</td><td class="t-actions"><div class="row-actions"><button class="icon-btn" title="Ver acta firmada" aria-label="Ver acta firmada" onclick="app.openEvidence(${jsq(e.id)})">${ico('file-check')}</button>${this.actaCambiarBtn(e)}</div></td></tr>`;
  },
  /** Nómina única de cartas y actas firmadas, separada por curso (se abre y cierra por curso) y con filtro por curso. */
  cfListaHtml() {
    const pend = this.cfPendientes();
    const trans = (State.rawEvidences || []).filter(e => this.esActa(e) && !e.cartaId).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const reparar = this.actasPorReparar ? this.actasPorReparar().length : 0;
    const cursoDe = s => (s ? this.courseNameOf(s) : '') || 'Sin curso';
    const items = [
      ...pend.slice(0, 600).map(p => ({ curso: cursoDe(p.s), firmada: !!this.actaOf(p.h.id), nombre: p.s.name, html: this.cfFilaCarta(p) })),
      ...trans.slice(0, 300).map(e => { const s = State.rawStudents.find(x => sameId(x.id, e.studentId)); return { curso: cursoDe(s), firmada: true, nombre: s ? s.name : (e.studentName || ''), html: this.cfFilaTrans(e, s) }; })
    ];
    const orden = [...ALL_COURSES, 'Sin curso'], cursos = [...new Set(items.map(i => i.curso))].sort((a, b) => (orden.indexOf(a) < 0 ? 999 : orden.indexOf(a)) - (orden.indexOf(b) < 0 ? 999 : orden.indexOf(b)));
    const filtro = cursos.includes(State.cfFiltroCurso) ? State.cfFiltroCurso : '';
    const visibles = cursos.filter(c => !filtro || c === filtro);
    const grupos = visibles.map(c => {
      const its = items.filter(i => i.curso === c).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
      const pn = its.filter(i => !i.firmada).length;
      return `<details class="subpanel cf-curso" open><summary><strong>${esc(c)}</strong> <span class="chip">${pn} pendiente(s) · ${its.length - pn} firmada(s)</span></summary><div class="table-wrap"><table class="table table--dense cf-tabla"><thead><tr><th>Estudiante</th><th>Formato y motivo</th><th>Fecha</th><th>Estado</th><th class="t-actions">Acciones</th></tr></thead><tbody>${its.map(i => i.html).join('')}</tbody></table></div></details>`;
    }).join('');
    const pendTot = items.filter(i => !i.firmada).length;
    return `<section class="panel" data-lista-cartas><div class="panel__head"><h2><span class="rpt-n">3</span>Cartas y actas firmadas, por curso</h2><span class="chip">${pendTot} pendientes · ${items.length - pendTot} firmadas</span></div>
      <p class="muted small">Todas las cartas generadas y las actas firmadas, separadas por curso. <strong>Ojo</strong>: ver o imprimir · <strong>flecha hacia arriba</strong>: subir la carta firmada · <strong>hoja</strong>: ver el acta firmada · <strong>⇄</strong>: pasarla a otro estudiante · <strong>lápiz</strong>: editar · <strong>basura</strong>: eliminar.</p>
      <div class="row-actions cf-filtro">${fieldHtml('Mostrar', `<select class="input" onchange="State.cfFiltroCurso=this.value; app.renderCartasFmt()"><option value="">Todos los cursos</option>${cursos.map(c => `<option value="${esc(c)}" ${c === filtro ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`, 'field--inline')}
        <button type="button" class="btn btn--sm" onclick="document.querySelectorAll('[data-lista-cartas] details').forEach(d => d.open = true)">${ico('chevrons-down')}Abrir todos</button><button type="button" class="btn btn--sm" onclick="document.querySelectorAll('[data-lista-cartas] details').forEach(d => d.open = false)">${ico('chevrons-up')}Cerrar todos</button></div>
      ${reparar ? `<div class="note" data-tone="warn">${ico('alert-triangle')}<span><strong>${reparar} acta(s)</strong> quedaron sin unir a la carta pendiente de su estudiante.</span><button type="button" class="btn btn--primary btn--sm" onclick="app.actasReparar()">${ico('link')}Unir con su carta</button></div>` : ''}
      ${grupos || '<p class="muted small">Aún no hay cartas ni actas firmadas.</p>'}</section>`;
  },
  /** Estudiantes sugeridos para cada tipo de carta: asistencia bajo 85 % o notas bajo 5 (en riesgo). */
  cfSugeridos(fid) {
    const cumple = s => fid === 'asistencia'
      ? !!(s.asistencia && s.asistencia.real < 85)
      : (((this.conCalc ? this.conCalc(s).asig : []) || []).some(a => a.nota < 5) || !!(s.riesgoRepitencia && s.riesgoRepitencia.activo));
    const cursos = ALL_COURSES.filter(k => State.rawStudents.some(s => s.status !== 'blocked' && this.courseNameOf(s) === k));
    const todos = this.getStudents().filter(s => s.status !== 'blocked');
    return cursos.map(k => ({ curso: k, lista: todos.filter(s => s.curso === k && cumple(s)).sort((a, b) => a.name.localeCompare(b.name, 'es')) })).filter(g => g.lista.length);
  },
  cfSugDetalle(s, fid) {
    if (fid === 'asistencia') return `Asistencia ${s.asistencia.real} %`;
    const c = this.conCalc ? this.conCalc(s) : { asig: [] };
    const bajas = (c.asig || []).filter(a => a.nota < 5).map(a => `${a.n} ${String(a.nota).replace('.', ',')}`);
    return bajas.length ? `Notas bajo 5: ${bajas.join(', ')}` : 'En riesgo de repitencia';
  },
  cfYaTiene(s, fid) { return (State.rawInterventions || []).some(h => sameId(h.studentId, s.id) && h.cartaMeta && h.cartaMeta.formato === fid); },
  cfSugeridosHtml(fid) {
    const grupos = this.cfSugeridos(fid);
    if (!grupos.length) return '<p class="muted small">No hay estudiantes sugeridos para este tipo de carta.</p>';
    return grupos.map(g => `<details class="subpanel cf-sug"><summary><strong>${esc(g.curso)}</strong> <span class="chip">${g.lista.length} sugerido(s)</span></summary>
      <div class="row-actions"><label class="check"><input type="checkbox" onchange="app.cfSugTodos(this, ${jsq(g.curso)})"><span>Seleccionar todos del curso</span></label><button type="button" class="btn btn--primary btn--sm" onclick="app.cfSugGenerar(${jsq(fid)}, ${jsq(g.curso)})">${ico('wand-sparkles')}Generar las marcadas de este curso</button></div>
      <ul class="cf-sug-lista">${g.lista.map(s => { const ya = this.cfYaTiene(s, fid); return `<li><label class="check"><input type="checkbox" class="cf-sug-chk" data-curso="${esc(g.curso)}" value="${esc(String(s.id))}" ${ya ? '' : 'checked'}><span><strong>${esc(this.formatStudentName(this.clean(s.name)))}</strong> <span class="cell-sub">${esc(this.cfSugDetalle(s, fid))}</span></span></label>${ya ? chip('Ya tiene esta carta', 'neutral') : ''}</li>`; }).join('')}</ul></details>`).join('')
      + `<div class="row-actions"><button type="button" class="btn btn--primary" onclick="app.cfSugGenerarTodos(${jsq(fid)})">${ico('files')}Generar todas las marcadas (todos los cursos)</button></div>`;
  },
  cfSugRender() { const fid = (el('cf-sug-fmt') || {}).value || 'asistencia'; el('cf-sug-box').innerHTML = this.cfSugeridosHtml(fid); icons(); },
  cfSugSeccion() {
    const tipos = [['asistencia', 'Carta de compromiso de asistencia'], ['academico', 'Carta de compromiso académico'], ['reforzamiento', 'Carta de reforzamiento académico']];
    return `<section class="panel" data-sugeridos><details class="cf-sug-main"><summary class="cf-sug-main__h"><h2><span class="rpt-n">★</span>Estudiantes que requieren carta, por curso</h2><span class="muted small">Pinche para abrir o cerrar</span></summary>
      <p class="muted small">Sugerencias automáticas: <strong>asistencia bajo 85 %</strong> para la carta de asistencia, y <strong>notas bajo 5</strong> para la académica o de reforzamiento. Abra el curso, marque a quienes corresponda y genere todas juntas.</p>
      ${fieldHtml('Tipo de carta', `<select id="cf-sug-fmt" class="input" onchange="app.cfSugRender()">${options(tipos, 'asistencia')}</select>`)}
      <div id="cf-sug-box">${this.cfSugeridosHtml('asistencia')}</div></details></section>`;
  },
  cfSugTodos(input, curso) { document.querySelectorAll('.cf-sug-chk').forEach(c => { if (c.dataset.curso === curso) c.checked = input.checked; }); },
  cfSugGenerar(fid, curso) { return this.cfSugLanzar(fid, [...document.querySelectorAll('.cf-sug-chk')].filter(c => c.checked && c.dataset.curso === curso).map(c => c.value), curso); },
  cfSugGenerarTodos(fid) { return this.cfSugLanzar(fid, [...document.querySelectorAll('.cf-sug-chk')].filter(c => c.checked).map(c => c.value), ''); },
  cfSugLanzar(fid, ids, curso) {
    if (!ids.length) return toast('Marque al menos un estudiante', 'error');
    State.cf = { id: fid, modo: 'curso', studentId: '', curso, solo: true, sel: new Set(ids), registrar: true };
    this.cfGenerar();
  },
  /** Guarda en la ficha del estudiante los datos de contacto corregidos (apoderado, RUN del apoderado, parentesco, teléfono y correo). */
  async cfGuardarFicha(s, v) {
    const raw = State.rawStudents.find(x => sameId(x.id, s.id)) || s, c = raw.contacto || {};
    if (v.CORREO && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.CORREO)) { toast('El correo electrónico no es válido', 'error'); return false; }
    const map = { APODERADO: 'apoderado', RUN_APODERADO: 'runApoderado', PARENTESCO: 'parentesco', TELEFONO: 'telefono', CORREO: 'email' }, contacto = { ...c };
    let cambio = false;
    Object.entries(map).forEach(([k, f]) => { if (v[k] !== undefined && String(v[k]) !== String(c[f] || '')) { contacto[f] = k === 'APODERADO' ? String(v[k]).toUpperCase() : v[k]; cambio = true; } });
    if (!cambio) return true;
    contacto.actualizado = today(); contacto.actualizadoPor = State.currentUser.name;
    try { await DB.patch('students', raw.id, { contacto }); return true; }
    catch (e) { toast('No se pudo guardar en la ficha: ' + e.message, 'error'); return false; }
  },
  /** «Datos usados en la carta» de la vista: se pueden corregir y se guardan en la ficha. */
  cfVistaDatosHtml(o) {
    const S = State.cfSalida, D = Object.assign(this.cfDatos(o.s), o.ov || {});
    const campos = [['APODERADO', 'Apoderado(a)', 1], ['RUN_APODERADO', 'RUN del apoderado(a)', 1], ['PARENTESCO', 'Parentesco', 1], ['TELEFONO', 'Teléfono', 1], ['CORREO', 'Correo electrónico', 1], ['INASISTENCIAS', 'Días de inasistencia (solo esta carta)', 0], ['ATRASOS', 'Atrasos (solo esta carta)', 0]];
    if (S && S.f && S.f.id === 'reforzamiento') campos.push(['NIVEL_LENGUAJE', 'Nivel DIA Lenguaje (solo esta carta)', 0], ['NIVEL_MATEMATICA', 'Nivel DIA Matemática (solo esta carta)', 0], ['DIA_LENGUAJE', 'Día del taller de Lenguaje', 0], ['DIA_MATEMATICA', 'Día del taller de Matemática', 0], ['DOCENTE_LENGUAJE', 'Docente de Lenguaje', 0], ['DOCENTE_MATEMATICA', 'Docente de Matemática', 0]);
    return `<div class="cf-vd"><p class="small"><strong>${esc(D.ESTUDIANTE)}</strong> · RUN ${esc(D.RUT || 'no cargado')} · ${esc(D.CURSO)} · Profesor(a) jefe: ${esc(D.PROFESOR_JEFE || 'no cargado')}</p>
      <div class="grid-2">${campos.map(([k, l, p]) => fieldHtml(l, `<input class="input" data-k="${k}" data-p="${p}" value="${esc(D[k] || '')}" placeholder="No cargado en la ficha">`)).join('')}</div>
      <p class="muted small">Apoderado, RUN, parentesco, teléfono y correo se guardan en la <strong>ficha del estudiante</strong> y quedan para las próximas cartas y entrevistas: no hay que volver a escribirlos.</p>
      <div class="row-actions"><button type="button" class="btn btn--primary btn--sm" onclick="app.cfVistaGuardar()">${ico('save')}Guardar en la ficha y actualizar la carta</button></div></div>`;
  },
  async cfVistaGuardar() {
    const S = State.cfSalida; if (!S) return; const o = S.salida[S.actual]; if (!o) return;
    const per = {}, loc = {};
    document.querySelectorAll('.cf-vd input').forEach(i => { (i.dataset.p === '1' ? per : loc)[i.dataset.k] = i.value.trim(); });
    if ((await this.cfGuardarFicha(o.s, per)) === false) return;
    const done = ui.busy('Actualizando la carta', '');
    try {
      const s = State.rawStudents.find(x => sameId(x.id, o.s.id)) || o.s; o.ov = loc;
      this._cfCambios = 0; const bytes = await this.cfRellenar(await this.cfBytes(S.f), s, loc);
      o.s = s; o.bytes = bytes; o.cambios = this._cfCambios; o.faltan = this.cfFaltantes(s); o.texto = await this.cfTextoPlano(bytes); o.html = '';
      if (o.recId) {
        const h = (State.rawInterventions || []).find(x => sameId(x.id, o.recId));
        if (h) await DB.patch('interventions', h.id, { background: `**DOCUMENTO OFICIAL:**\n\n${o.texto}\n\n(${S.f.tipoCarta} generada desde el formato «${S.f.t}».${this.actaOf && this.actaOf(h.id) ? ' Firmada y guardada.' : ' Pendiente de firma y de subir el documento firmado.'})`, cartaMeta: { ...(h.cartaMeta || {}), apoderado: this.cfDatos(s).APODERADO || '', editada: today() } });
      }
      done(); toast('Datos guardados en la ficha y carta actualizada'); await this.cfMostrarVista();
    } catch (e) { done(); notice({ type: 'error', title: 'No se pudo actualizar la carta', msg: e.message }); }
  },
  /** Todas las actas guardadas (para encontrar las que están en el estudiante equivocado). */
  actasGuardadasHtml() {
    const lista = (State.rawEvidences || []).filter(e => this.esActa(e)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const filas = lista.slice(0, 300).map(e => { const s = State.rawStudents.find(x => sameId(x.id, e.studentId)), c = e.cartaId && (State.rawInterventions || []).find(h => sameId(h.id, e.cartaId));
      return `<tr><td>${s ? `<button type="button" class="link-btn" onclick="app.openStudent(${jsq(s.id)})">${esc(this.formatStudentName(this.clean(s.name)))}</button>` : esc(e.studentName || '—')}</td><td class="small">${s ? esc(this.courseNameOf(s)) : ''}</td><td class="small">${c ? esc(c.type) : chip('Transversal', 'conv')}</td><td class="num small">${fmtDate(e.date)}</td><td class="t-actions"><div class="row-actions"><button class="btn btn--sm" onclick="app.openEvidence(${jsq(e.id)})">${ico('eye')}Ver acta</button>${this.actaCambiarBtn(e)}</div></td></tr>`; }).join('');
    return `<section class="panel" data-actas-guardadas><div class="panel__head"><h2><span class="rpt-n">5</span>Actas firmadas guardadas</h2><span class="chip">${lista.length} acta(s)</span></div>
      <p class="muted small">Un estudiante puede tener varias actas a la vez. Si un acta quedó en el estudiante equivocado, use el botón ${ico('repeat')} para pasarla al que corresponde.</p>
      ${this.actasPorReparar().length ? `<div class="note" data-tone="warn">${ico('alert-triangle')}<span><strong>${this.actasPorReparar().length} acta(s) cambiadas antes</strong> no quedaron unidas a la carta pendiente de su estudiante.</span><button type="button" class="btn btn--primary btn--sm" onclick="app.actasReparar()">${ico('link')}Unir con su carta</button></div>` : ''}
      ${lista.length ? `<div class="table-wrap"><table class="table table--dense"><thead><tr><th>Estudiante</th><th>Curso</th><th>Carta</th><th>Fecha</th><th class="t-actions">Acta</th></tr></thead><tbody>${filas}</tbody></table></div>` : '<p class="muted small">Aún no hay actas firmadas guardadas.</p>'}</section>`;
  }
});
(() => {
  const rc = app.renderCartasFmt;
  if (rc) app.renderCartasFmt = function () {
    const r = rc.apply(this, arguments), cont = document.querySelector('[data-view="cartas_fmt"] .stack');
    // Sugeridos: al final de la página
    if (cont && !cont.querySelector('[data-sugeridos]')) { cont.insertAdjacentHTML('beforeend', this.cfSugSeccion()); icons(); }
    return r;
  };
  // Página Asistencia: acta transversal
  const ra = app.renderAsistenciaRapida;
  if (ra) app.renderAsistenciaRapida = function () {
    const r = ra.apply(this, arguments);
    const base = el('asm-panel') || (el('asr-lista') && el('asr-lista').closest('section'));
    if (base && this.canUploadActas && this.canUploadActas() && !document.querySelector('[data-acta-trans]')) {
      const sec = base.closest('.stack') || base.parentNode;
      sec.insertAdjacentHTML('afterbegin', `<section class="panel" data-acta-trans><div class="panel__head"><h2>${ico('file-check')}Actas de asistencia (transversales)</h2></div><p class="muted small">Suba el PDF con actas o compromisos de asistencia firmados. No dependen de una carta: un estudiante puede tener varias actas a la vez. Se reconoce al estudiante y se guarda en su ficha.</p><div class="row-actions"><button class="btn btn--primary" onclick="app.openActasImport({ transversal: true })">${ico('upload')}Subir acta transversal (PDF)</button></div></section>`); icons();
    }
    return r;
  };
})();
