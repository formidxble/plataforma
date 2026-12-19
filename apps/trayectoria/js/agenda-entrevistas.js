// =====================================================================
// ENTREVISTAS AGENDADAS (fase A)
// - Agendar una entrevista para un estudiante (fecha, hora, tema).
// - Abrir una entrevista agendada y registrar que el apoderado NO asistió (motivo opcional).
// - Si la entrevista se reagenda, queda agendada la nueva fecha y hora.
// - Correo formal al apoderado con la insignia del colegio.
// - La entrevista sin asistencia cuenta como entrevista realizada por el funcionario.
// =====================================================================
const AGENDA_TIPO = 'Entrevista Apoderado';
Object.assign(app, {
  agendaPendientes(studentId) {
    return (State.rawInterventions || []).filter(h => sameId(h.studentId, studentId) && h.agenda && h.agenda.estado === 'agendada')
      .sort((a, b) => String(a.agenda.fecha || '').localeCompare(String(b.agenda.fecha || '')));
  },
  agendaApoderado(s) { const c = s.contacto || {}; return { nombre: c.apoderado || '', email: c.email || '' }; },
  agendaRegistro(studentId, studentName, fecha, hora, tema, apoderado) {
    const id = String(Date.now() + Math.floor(Math.random() * 1000));
    return { id, studentId: String(studentId), studentName, date: fecha, type: AGENDA_TIPO, professional: State.currentUser.name, professionalId: State.currentUser.id,
      background: `Entrevista agendada para el ${fmtDate(fecha)} a las ${hora}.${tema ? ' Tema: ' + tema : ''}`,
      isPrivate: false, sharedWith: [], agreements: [], entrevista: { hora, lugar: '', motivo: tema || '', citado: 'si', apoyo: [], participantes: [], desarrollo: '' },
      agenda: { estado: 'agendada', fecha, hora, apoderado: apoderado || '' } };
  },
  /** Agendar una entrevista (fecha, hora, apoderado y tema). */
  agendarEntrevista(studentId, base = {}) {
    const s = State.rawStudents.find(x => sameId(x.id, studentId)); if (!s) return;
    const ap = this.agendaApoderado(s);
    ui.modal({ title: 'Agendar entrevista', icon: 'calendar-plus', tone: 'conv', size: 'md', okText: 'Agendar',
      body: `<div class="stack">
        <p class="modal__msg"><strong>${esc(this.formatStudentName(this.clean(s.name)))}</strong> · ${esc(s.curso || this.courseNameOf(s))}</p>
        <div class="grid-2">${fieldHtml('Fecha', `<input id="ag-fecha" type="date" class="input" min="${today()}" value="${esc(base.fecha || '')}">`)}${fieldHtml('Hora', `<input id="ag-hora" type="time" class="input" value="${esc(base.hora || '08:00')}">`)}</div>
        ${fieldHtml('Apoderado(a)', `<input id="ag-apo" class="input" value="${esc(ap.nombre)}">`)}
        ${fieldHtml('Motivo o tema', `<textarea id="ag-motivo" class="input" rows="3">${esc(base.motivo || '')}</textarea>`)}
        <p class="note">${ico('info')}<span>Queda como entrevista agendada. Cuando el apoderado asista, se registra la entrevista desde ese mismo aviso.</span></p></div>`,
      onOk: async () => {
        const fecha = el('ag-fecha').value, hora = el('ag-hora').value, tema = el('ag-motivo').value.trim();
        if (!fecha || !hora) { toast('Indique la fecha y la hora', 'error'); return false; }
        await DB.save('interventions', this.agendaRegistro(s.id, s.name, fecha, hora, tema, el('ag-apo').value.trim()));
        toast('Entrevista agendada'); this.render();
      } });
  },
  /** Abre una entrevista agendada: asistió, no asistió o ver. */
  agendaAbrir(id) {
    const h = (State.rawInterventions || []).find(x => sameId(x.id, id)); if (!h || !h.agenda) return;
    const s = State.rawStudents.find(x => sameId(x.id, h.studentId)); if (!s) return;
    const a = h.agenda;
    ui.modal({ title: 'Entrevista agendada', icon: 'calendar-check', tone: 'conv', size: 'md', hideOk: true, cancelText: 'Cerrar',
      body: `<div class="stack">
        <p class="modal__msg"><strong>${esc(this.formatStudentName(this.clean(s.name)))}</strong> · ${esc(s.curso || this.courseNameOf(s))}</p>
        <div class="agenda-ficha"><div><span>Fecha</span><strong>${fmtDate(a.fecha)}</strong></div><div><span>Hora</span><strong>${esc(a.hora || '-')}</strong></div><div><span>Apoderado(a)</span><strong>${esc(a.apoderado || 'sin registrar')}</strong></div></div>
        ${h.entrevista && h.entrevista.motivo ? `<p class="small"><strong>Tema:</strong> ${esc(h.entrevista.motivo)}</p>` : ''}
        <div class="row-actions"><button class="btn btn--primary" onclick="app.agendaAsistio(${jsq(h.id)})">${ico('check')}El apoderado asistió: registrar la entrevista</button><button class="btn" onclick="app.agendaNoAsistio(${jsq(h.id)})">${ico('x')}El apoderado no asistió</button></div>
      </div>` });
    icons();
  },
  async agendaAsistio(id) {
    const h = (State.rawInterventions || []).find(x => sameId(x.id, id)); if (!h) return;
    // El formulario se abre al instante; el estado de la agenda se guarda en segundo plano
    ui.close();
    this.openInterviewForm(h.studentId, {});
    DB.patch('interventions', h.id, { agenda: { ...h.agenda, estado: 'asistio', realizadaEl: today() } }).catch(e => toast('No se pudo actualizar la agenda: ' + e.message, 'error'));
  },
  agendaNoAsistio(id) {
    const h = (State.rawInterventions || []).find(x => sameId(x.id, id)); if (!h) return;
    const s = State.rawStudents.find(x => sameId(x.id, h.studentId)); if (!s) return;
    const a = h.agenda, ap = this.agendaApoderado(s);
    State.agNoAs = { a, s, ap };
    ui.modal({ title: 'El apoderado no asistió', icon: 'user-x', tone: 'warn', size: 'md', okText: 'Registrar',
      body: `<div class="stack">
        <p class="modal__msg">Entrevista de <strong>${esc(this.formatStudentName(this.clean(s.name)))}</strong> del ${fmtDate(a.fecha)} a las ${esc(a.hora || '-')}.</p>
        ${fieldHtml('Motivo que informó el apoderado (si lo hay)', '<textarea id="na-motivo" class="input" rows="2" placeholder="Opcional"></textarea>')}
        <label class="check"><input type="checkbox" id="na-reag" onchange="el('na-reag-box').hidden=!this.checked"><span><strong>Se reagendó la entrevista</strong></span></label>
        <div id="na-reag-box" class="grid-2" hidden>${fieldHtml('Nueva fecha', `<input id="na-fecha" type="date" class="input" min="${today()}">`)}${fieldHtml('Nueva hora', '<input id="na-hora" type="time" class="input" value="08:00">')}</div>
        <label class="check"><input type="checkbox" id="na-mail" ${ap.email ? 'checked' : 'disabled'}><span>Enviar correo al apoderado${ap.email ? ` (${esc(ap.email)})` : ' · no hay correo registrado en la ficha'}</span></label>
        ${(() => { const fu = this.agendaFuncionario(h); return `<label class="check"><input type="checkbox" id="na-copia" ${fu && fu.email ? 'checked' : 'disabled'}><span>Enviar copia de respaldo al funcionario de la entrevista${fu ? ` (${esc(fu.name)}${fu.email ? ' · ' + esc(fu.email) : ' · no tiene correo registrado'})` : ''}</span></label>`; })()}
        <details class="subpanel"><summary><strong>Ver cómo se verá el correo y corregirlo</strong></summary><p class="muted small">Se arma con lo que escribió arriba. Puede cambiar el texto antes de enviarlo.</p><div class="row-actions"><button type="button" class="btn btn--sm" onclick="app.agendaCorreoVista()">${ico('refresh-cw')}Armar y ver el correo</button></div><textarea id="na-mail-txt" class="input" rows="9" oninput="app.agendaCorreoPrev()" placeholder="Pinche «Armar y ver el correo»"></textarea><div id="na-mail-prev"></div></details>
        <p class="note">${ico('info')}<span>Esta entrevista queda contada como realizada por usted, aunque el apoderado no haya asistido.</span></p></div>`,
      onOk: async () => {
        const motivo = el('na-motivo').value.trim(), reag = el('na-reag').checked, nf = el('na-fecha').value, nh = el('na-hora').value;
        if (reag && (!nf || !nh)) { toast('Indique la nueva fecha y hora', 'error'); return false; }
        const textoMail = el('na-mail-txt') && el('na-mail-txt').dataset.listo ? el('na-mail-txt').value : ''; // el correo corregido por quien envía
        await DB.patch('interventions', h.id, {
          agenda: { ...a, estado: 'no_asistio', motivo, registradaEl: today(), reagendadaA: reag ? { fecha: nf, hora: nh } : null },
          background: `Entrevista no realizada: el apoderado(a) no asistió.${motivo ? ' Motivo informado: ' + motivo + '.' : ''}${reag ? ` Reagendada para el ${fmtDate(nf)} a las ${nh}.` : ''}`
        });
        if (reag) await DB.save('interventions', this.agendaRegistro(s.id, s.name, nf, nh, (h.entrevista && h.entrevista.motivo) || '', ap.nombre));
        let correo = false;
        if (el('na-mail').checked && ap.email) {
          try { await this.agendaEnviarCorreo(s, { fecha: a.fecha, hora: a.hora, motivo, reag, nf, nh }, ap, textoMail); correo = true; }
          catch (e) { notice({ type: 'warn', title: 'Registro guardado, correo no enviado', msg: e.message }); }
        }
        // Copia de respaldo para el funcionario que tenía la entrevista
        let copia = false;
        if (el('na-copia') && el('na-copia').checked) {
          const envio = correo ? `Se envió un correo informativo al apoderado(a) (${ap.email}).` : !ap.email ? 'No se envió correo al apoderado(a): no hay correo registrado en la ficha.' : 'No se envió correo al apoderado(a).';
          try { await this.agendaCopiaFuncionario(h, s, ap, { fecha: a.fecha, hora: a.hora, motivo, reag, nf, nh, envio }); copia = true; }
          catch (e) { notice({ type: 'warn', title: 'Registro guardado, copia al funcionario no enviada', msg: e.message }); }
        }
        if (correo) toast(copia ? 'Registrado; correo enviado al apoderado y copia de respaldo al funcionario' : 'Registrado y correo enviado al apoderado');
        else if (copia) toast('No asistencia registrada y copia de respaldo enviada al funcionario');
        else if (!el('na-mail').checked || !ap.email) toast('No asistencia registrada');
        this.render();
      } });
    icons();
  },
  /** Texto del correo al apoderado, armado con la plantilla (la que se ve y se corrige en Administración → Correos). */
  agendaTextoCorreo(s, ev, ap) {
    const d = { APODERADO: ap.nombre || 'apoderado(a)', ESTUDIANTE: this.formatStudentName(this.clean(s.name)), CURSO: s.curso || this.courseNameOf(s), FECHA: fmtDate(ev.fecha), FECHA_LARGA: this.correoFechaLarga(ev.fecha), NUEVA_FECHA_LARGA: ev.reag ? this.correoFechaLarga(ev.nf) : '', HORA: ev.hora || '-',
      MOTIVO: ev.motivo ? `, según el motivo informado: ${ev.motivo}` : '', FUNCIONARIO: State.currentUser.name, NUEVA_FECHA: ev.reag ? fmtDate(ev.nf) : '', NUEVA_HORA: ev.nh || '' };
    d.REAGENDA = this.correoRellenar(this.correoTexto(ev.reag ? 'apoderadoReagenda' : 'apoderadoSinReagenda'), d);
    return this.correoRellenar(this.correoTexto('apoderadoNoAsistio'), d);
  },
  /** Ventana «No asistió»: arma el correo con lo escrito, lo muestra tal como se verá y permite corregirlo. */
  agendaCorreoVista() {
    const c = State.agNoAs; if (!c) return;
    const ev = { fecha: c.a.fecha, hora: c.a.hora, motivo: el('na-motivo').value.trim(), reag: el('na-reag').checked, nf: el('na-fecha').value, nh: el('na-hora').value };
    el('na-mail-txt').value = this.agendaTextoCorreo(c.s, ev, c.ap); el('na-mail-txt').dataset.listo = '1'; this.agendaCorreoPrev();
  },
  agendaCorreoPrev() { const t = el('na-mail-txt'), p = el('na-mail-prev'); if (t && p) p.innerHTML = this.correoPreviewHtml(t.value); },  async agendaEnviarCorreo(s, ev, ap, textoFinal) {
    if (API.demo) throw new Error('En modo demostración el correo no se envía.');
    const texto = textoFinal && textoFinal.trim() ? textoFinal : this.agendaTextoCorreo(s, ev, ap);
    const asunto = ev.reag ? 'Entrevista no realizada y reagendada' : 'Entrevista no realizada: registro del colegio';
    const logoUrl = new URL('img/logo-colegio.png', location.href).href;
    return API.call('enviarEntrevistaCorreo', { to: ap.email, nombre: ap.nombre, asunto, texto, logoUrl, pageUrl: '', studentId: s.id });
  },
  /** Funcionario que tenía la entrevista (si no se sabe, quien la registra). */
  agendaFuncionario(h) { return (State.users || []).find(u => h.professionalId && sameId(u.id, h.professionalId)) || (State.users || []).find(u => sameId(u.id, State.currentUser.id)) || State.currentUser; },
  /** Copia de respaldo del «no asistió» para el funcionario de la entrevista (con la insignia y sin respuesta). */
  async agendaCopiaFuncionario(h, s, ap, ev) {
    const fu = this.agendaFuncionario(h); if (!fu || !fu.email) throw new Error('El funcionario no tiene correo registrado.');
    if (API.demo) throw new Error('En modo demostración el correo no se envía.');
    const d = { FUNCIONARIO: fu.name, ESTUDIANTE: this.formatStudentName(this.clean(s.name)), CURSO: s.curso || this.courseNameOf(s), FECHA_LARGA: this.correoFechaLarga(ev.fecha), HORA: ev.hora || '-', APODERADO: ap.nombre || 'sin registrar', MOTIVO_TXT: ev.motivo || 'No se informó',
      REAGENDA_TXT: ev.reag ? `Reagendada para el ${fmtDate(ev.nf)} a las ${ev.nh}` : 'No se reagendó todavía', ENVIO_APODERADO: ev.envio, REGISTRADO_POR: State.currentUser.name };
    const texto = this.correoRellenar(this.correoTexto('docenteNoAsistio'), d), logoUrl = new URL('img/logo-colegio.png', location.href).href;
    return API.call('enviarEntrevistaCorreo', { to: fu.email, nombre: fu.name, asunto: `Respaldo: el apoderado no asistió a la entrevista (${d.ESTUDIANTE})`, texto, logoUrl, pageUrl: '', studentId: s.id });
  },
  /** Recuadro «Entrevistas agendadas» del resumen lateral, con el uso del tiempo del funcionario. */
  agendaPanelHtml(s) {
    const lista = this.agendaPendientes(s.id);
    return `<details class="iv-sec" open><summary>${ico('calendar-check')}<span>Entrevistas agendadas</span>${lista.length ? `<span class="iv-count">${lista.length}</span>` : ''}</summary>
      <div class="iv-body">${lista.length ? `<ul class="iv-list">${lista.map(h => `<li><strong>${fmtDate(h.agenda.fecha)} · ${esc(h.agenda.hora || '')}</strong><span>${esc((h.entrevista && h.entrevista.motivo) || 'Entrevista con apoderado')}</span><button type="button" class="btn btn--sm" onclick="app.agendaAbrir(${jsq(h.id)})">${ico('calendar-check')}Abrir</button></li>`).join('')}</ul>` : '<p class="muted small">No hay entrevistas agendadas.</p>'}
      <button type="button" class="btn btn--sm btn--primary" onclick="app.agendarEntrevista(${jsq(s.id)})">${ico('calendar-plus')}Agendar entrevista</button>
      ${(() => { const st = this.agendaNoAsistenciaStats(State.currentUser.id); return `<p class="small muted">Sus entrevistas: <strong>${st.total}</strong> · apoderado no asistió: <strong>${st.no}</strong> (${st.pct} %)</p>`; })()}</div></details>`;
  },
  /** Porcentaje de entrevistas en que el apoderado no asistió (del funcionario indicado). */
  agendaNoAsistenciaStats(profId) {
    const mias = (State.rawInterventions || []).filter(h => sameId(h.professionalId, profId) && this.esEntrevista(h));
    const no = mias.filter(h => h.agenda && h.agenda.estado === 'no_asistio').length;
    return { total: mias.length, no, pct: mias.length ? Math.round((no / mias.length) * 100) : 0 };
  }
});
(() => {
  const r0 = app.renderInterviewPanel;
  app.renderInterviewPanel = function () {
    r0.apply(this, arguments);
    const p = el('interview-panel'); if (!p || p.hidden) return;
    const s = this.getStudent(p.dataset.student), sc = p.querySelector('.iv-scroll');
    if (s && sc && !sc.querySelector('[data-agenda]')) { sc.insertAdjacentHTML('afterbegin', `<div data-agenda>${this.agendaPanelHtml(s)}</div>`); icons(); }
  };
})();

// ---------- Aviso en la portada: entrevistas de hoy (y las de mañana a primera hora) ----------
Object.assign(app, {
  agendaAvisoPortada() {
    if (State._agAviso || !State.currentUser) return;
    const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const hoy = ymd(new Date()), m = new Date(); m.setDate(m.getDate() + 1); const manana = ymd(m);
    const mias = (State.rawInterventions || []).filter(h => h.agenda && h.agenda.estado === 'agendada' && sameId(h.professionalId, State.currentUser.id));
    const deHoy = mias.filter(h => h.agenda.fecha === hoy).sort((a, b) => String(a.agenda.hora).localeCompare(String(b.agenda.hora)));
    const temprano = mias.filter(h => h.agenda.fecha === manana && String(h.agenda.hora || '99') <= '09:00').sort((a, b) => String(a.agenda.hora).localeCompare(String(b.agenda.hora)));
    if (!deHoy.length && !temprano.length) return;
    State._agAviso = true; State.reabrir = () => { State._agAviso = false; this.agendaAvisoPortada(); };
    const fila = h => { const s = State.rawStudents.find(x => sameId(x.id, h.studentId)); return `<li><span class="cal__hora">${esc(h.agenda.hora || '')}</span><div><button type="button" class="link-btn" onclick="app.irAFicha(${jsq(String(h.studentId))})">${esc(s ? this.formatStudentName(this.clean(s.name)) : (h.studentName || 'Estudiante'))}</button><span class="cell-sub">Apoderado(a): ${esc(h.agenda.apoderado || 'sin registrar')}</span></div><button type="button" class="btn btn--sm" onclick="app.agendaAbrir(${jsq(h.id)})">Abrir</button></li>`; };
    ui.modal({ title: 'Recordatorio de entrevistas', icon: 'bell-ring', tone: 'conv', size: 'sm', hideOk: true, cancelText: 'Cerrar',
      body: `<div class="stack">${deHoy.length ? `<p class="modal__msg"><strong>Hoy tiene ${deHoy.length} entrevista(s) agendada(s):</strong></p><ul class="cal__lista">${deHoy.map(fila).join('')}</ul>` : ''}
        ${temprano.length ? `<p class="modal__msg"><strong>Mañana a primera hora:</strong></p><ul class="cal__lista">${temprano.map(fila).join('')}</ul><p class="muted small">Para que pueda organizarse con tiempo.</p>` : ''}
        <div class="row-actions"><button type="button" class="btn btn--primary btn--sm" onclick="app.calAbrir()">${ico('calendar-days')}Abrir el calendario</button></div></div>` });
    icons();
  }
});
(() => {
  const s0 = app.startSession;
  if (s0) app.startSession = async function () { const r = await s0.apply(this, arguments); setTimeout(() => { try { this.agendaAvisoPortada(); } catch (e) { /* sin aviso */ } }, 1500); return r; };
})();