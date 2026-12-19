// =====================================================================
// CALENDARIO DE ENTREVISTAS EN EL MENÚ LATERAL (debajo de «Mis acciones»)
// - Muestra sus entrevistas agendadas, feriados y días libres.
// - Al elegir un día: sus entrevistas (con el nombre para abrir la ficha) y botón para agendar.
// - El administrador indica los feriados y días libres: los ven todos.
// =====================================================================
const CAL_MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
Object.assign(app, {
  calDias() { return (State.variables && State.variables.diasNoLectivos) || {}; },
  calMias() { return (State.rawInterventions || []).filter(h => h.agenda && h.agenda.estado === 'agendada' && sameId(h.professionalId, State.currentUser.id)); },
  calMes() { if (!State.calMes) { const d = new Date(); State.calMes = { y: d.getFullYear(), m: d.getMonth() }; } return State.calMes; },
  calPuedeFeriados() { return hasAccess('acceso_total') || hasAccess('configurar_sistema'); },
  calHtml() {
    const { y, m } = this.calMes(), dias = new Date(y, m + 1, 0).getDate(), off = (new Date(y, m, 1).getDay() + 6) % 7;
    const hoy = today(), mias = this.calMias(), nol = this.calDias();
    const key = d => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    let celdas = ''; for (let i = 0; i < off; i++) celdas += '<span class="cal-d cal-d--vacio" aria-hidden="true"></span>';
    for (let d = 1; d <= dias; d++) {
      const k = key(d), n = nol[k], cnt = mias.filter(h => h.agenda.fecha === k).length;
      const clases = ['cal-d', k === hoy ? 'is-hoy' : '', n ? 'is-' + (n.tipo === 'libre' ? 'libre' : 'feriado') : '', cnt ? 'has-ag' : '', State.calSel === k ? 'is-sel' : ''].join(' ');
      celdas += `<button type="button" class="${clases}" onclick="app.calSeleccionar('${k}')" aria-label="${d} de ${CAL_MESES[m]}${n ? ', ' + esc(n.nombre || n.tipo) : ''}${cnt ? ', ' + cnt + ' entrevista(s)' : ''}"><span>${d}</span>${cnt ? `<i>${cnt}</i>` : ''}</button>`;
    }
    return `<section class="cal" data-cal>
      <header class="cal__h"><button type="button" class="icon-btn" aria-label="Mes anterior" onclick="app.calMover(-1)">${ico('chevron-left')}</button><strong>${CAL_MESES[m]} ${y}</strong><button type="button" class="icon-btn" aria-label="Mes siguiente" onclick="app.calMover(1)">${ico('chevron-right')}</button></header>
      <div class="cal__dow"><span>L</span><span>M</span><span>X</span><span>J</span><span>V</span><span>S</span><span>D</span></div>
      <div class="cal__g">${celdas}</div>
      <div class="cal__leyenda"><span><i class="lg-ag"></i>Entrevista</span><span><i class="lg-fer"></i>Feriado</span><span><i class="lg-lib"></i>Libre</span></div>
      ${this.calDetalle()}
      ${this.calPuedeFeriados() ? '<button type="button" class="btn btn--sm cal__adm" onclick="app.calFeriadosModal()">' + ico('calendar-x') + 'Feriados y días libres</button>' : ''}
    </section>`;
  },
  calDetalle() {
    const k = State.calSel; if (!k) return '<p class="cal__ayuda">Elija un día para ver sus entrevistas o agendar una.</p>';
    const n = this.calDias()[k], lista = this.calMias().filter(h => h.agenda.fecha === k).sort((a, b) => String(a.agenda.hora).localeCompare(String(b.agenda.hora)));
    return `<div class="cal__dia"><strong>${fmtDate(k)}</strong>
      ${n ? `<p class="cal__nol" data-tipo="${n.tipo === 'libre' ? 'libre' : 'feriado'}">${ico(n.tipo === 'libre' ? 'coffee' : 'flag')}${esc(n.nombre || (n.tipo === 'libre' ? 'Día libre' : 'Feriado'))}${n.tipo === 'libre' ? '' : ' · no hay clases'}</p>` : ''}
      ${lista.length ? `<ul class="cal__lista">${lista.map(h => { const s = State.rawStudents.find(x => sameId(x.id, h.studentId));
        return `<li><span class="cal__hora">${esc(h.agenda.hora || '')}</span><div><button type="button" class="link-btn" onclick="app.irAFicha(${jsq(String(h.studentId))})">${esc(s ? this.formatStudentName(this.clean(s.name)) : (h.studentName || 'Estudiante'))}</button><span class="cell-sub">Apoderado(a): ${esc(h.agenda.apoderado || 'sin registrar')}</span></div><button type="button" class="btn btn--sm" onclick="app.agendaAbrir(${jsq(h.id)})">Abrir</button></li>`; }).join('')}</ul>` : '<p class="cal__ayuda">No tiene entrevistas agendadas este día.</p>'}
      <button type="button" class="btn btn--sm btn--primary" onclick="app.calAgendar(${jsq(k)})">${ico('calendar-plus')}Agendar entrevista este día</button></div>`;
  },
  /** Abre el calendario de entrevistas (desde el menú lateral). */
  calAbrir() {
    State.reabrir = () => this.calAbrir(); // para volver aquí después de ver una ficha
    ui.modal({ title: 'Calendario de entrevistas', icon: 'calendar-days', tone: 'conv', size: 'md', hideOk: true, cancelText: 'Cerrar', body: this.calHtml() });
    icons();
  },
  calRefrescar() { const c = document.querySelector('[data-cal]'); if (c) { c.outerHTML = this.calHtml(); icons(); } },
  calMover(delta) { const c = this.calMes(); let m = c.m + delta, y = c.y; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } State.calMes = { y, m }; State.calSel = null; this.calRefrescar(); },
  calSeleccionar(k) { State.calSel = State.calSel === k ? null : k; this.calRefrescar(); },
  /** Elegir el estudiante para la entrevista del día. */
  calAgendar(fecha) {
    ui.modal({ title: 'Agendar entrevista', icon: 'calendar-plus', tone: 'conv', size: 'sm', okText: 'Continuar',
      body: `<div class="stack"><p class="modal__msg">Día: <strong>${fmtDate(fecha)}</strong></p>${this.studentDatalist('cal-est')}${fieldHtml('Estudiante', '<input id="cal-est-in" class="input" list="cal-est" placeholder="Escriba el nombre o RUN">')}</div>`,
      onOk: () => {
        const s = this.studentByLabel(el('cal-est-in').value);
        if (!s) { toast('Elija un estudiante de la lista', 'error'); return false; }
        setTimeout(() => this.agendarEntrevista(s.id, { fecha }), 0);
      } });
  },
  calFeriadosModal() {
    const nol = this.calDias(), filas = Object.keys(nol).sort().map(k => `<li><strong>${fmtDate(k)}</strong> · ${esc(nol[k].nombre || '')} <span class="chip">${nol[k].tipo === 'libre' ? 'Libre' : 'Feriado'}</span><button type="button" class="icon-btn icon-btn--danger" aria-label="Quitar" onclick="app.calFeriadoQuitar(${jsq(k)})">${ico('trash-2')}</button></li>`).join('');
    ui.modal({ title: 'Feriados y días libres', icon: 'calendar-x', tone: 'warn', size: 'md', hideOk: true, cancelText: 'Cerrar',
      body: `<div class="stack"><p class="muted small">Lo que indique aquí lo ven todos en el calendario de entrevistas.</p>
        <div class="grid-3">${fieldHtml('Fecha', '<input id="fer-f" type="date" class="input">')}${fieldHtml('Tipo', '<select id="fer-t" class="input"><option value="feriado">Feriado</option><option value="libre">Día libre</option></select>')}${fieldHtml('Nombre', '<input id="fer-n" class="input" placeholder="Ej: Día de la Inmaculada">')}</div>
        <div class="row-actions"><button type="button" class="btn btn--primary btn--sm" onclick="app.calFeriadoAgregar()">${ico('plus')}Agregar</button></div>
        ${filas ? `<ul class="cal__lista">${filas}</ul>` : '<p class="muted small">Aún no hay feriados ni días libres indicados.</p>'}</div>` });
    icons();
  },
  async calFeriadoAgregar() {
    const f = el('fer-f').value; if (!f) return toast('Indique la fecha', 'error');
    const map = { ...this.calDias(), [f]: { tipo: el('fer-t').value, nombre: el('fer-n').value.trim() } };
    try { await DB.saveVars({ diasNoLectivos: map }); toast('Día guardado'); this.calFeriadosModal(); this.calRefrescar(); }
    catch (e) { toast(e.message, 'error'); }
  },
  async calFeriadoQuitar(k) {
    const map = { ...this.calDias() }; delete map[k];
    try { await DB.saveVars({ diasNoLectivos: map }); toast('Día quitado'); this.calFeriadosModal(); this.calRefrescar(); }
    catch (e) { toast(e.message, 'error'); }
  }
});
(() => {
  const r0 = app.renderNav;
  app.renderNav = function () {
    r0.apply(this, arguments);
    const nav = el('nav-menu'); if (!nav) return;
    nav.querySelectorAll('[data-cal-nav]').forEach(x => x.remove());
    const b = [...nav.querySelectorAll('button.nav__item')].find(x => /navigate\('mine'\)/.test(x.getAttribute('onclick') || ''));
    if (b) { b.insertAdjacentHTML('afterend', `<button type="button" class="nav__item" data-cal-nav onclick="app.calAbrir()">${ico('calendar-days')}<span>Calendario de entrevistas</span></button>`); icons(); }
  };
})();
