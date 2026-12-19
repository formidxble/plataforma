// =====================================================================
// ADMINISTRACIÓN → ASIGNAR CURSOS, «POR PERSONA»
// En vez de recorrer una tabla enorme, se elige a la persona en una lista y se marcan sus cursos, agrupados
// por ciclo (con un botón para asignarle un ciclo completo). La tabla de todos sigue disponible.
// Usa los mismos borradores y el mismo botón «Guardar cambios» de siempre.
// =====================================================================
Object.assign(app, {
  asgPersonaHtml(sw) {
    const a = this.asgState(), us = this.asgVisibles(), pend = Object.keys(a.draft).filter(k => k.startsWith(a.modo + '|')).length;
    if (!a.sel || !us.some(u => sameId(u.id, a.sel))) a.sel = us[0] ? String(us[0].id) : '';
    const u = us.find(x => sameId(x.id, a.sel)), l = u ? this.asgLista(u) : [], fijo = u ? this.asgFijo(u) : false, roles = State.variables.roles || [];
    const lista = us.map(x => { const n = this.asgLista(x).length, cambio = !!a.draft[this.asgKey(x)];
      return `<button type="button" class="asgp-item ${sameId(x.id, a.sel) ? 'is-sel' : ''}" onclick="State.asg.sel=${jsq(String(x.id))}; app.asgRefresh()"><strong>${esc(x.name)}</strong><span class="muted small">${esc(x.customRole || x.role)} · ${this.asgFijo(x) ? 'acceso total' : n + ' curso(s)'}${cambio ? ' · <em>cambios sin guardar</em>' : ''}</span></button>`; }).join('');
    const ciclos = Object.entries(CYCLES).map(([k, v]) => { const cs = v.courses.filter(c => ALL_COURSES.includes(c)), n = cs.filter(c => l.includes(c)).length;
      return `<fieldset class="asgp-ciclo"><legend>${esc(k)} <span class="muted small">${n} de ${cs.length}</span></legend>
        ${fijo ? '' : `<div class="row-actions"><button type="button" class="btn btn--sm" onclick="app.asgCiclo(${jsq(String(u.id))}, ${jsq(k)})">${ico(n === cs.length ? 'square' : 'check-square')}${n === cs.length ? 'Quitar el ciclo completo' : 'Asignar el ciclo completo'}</button></div>`}
        <div class="asgp-cursos">${cs.map(c => `<label class="check"><input type="checkbox" ${l.includes(c) ? 'checked' : ''} ${fijo ? 'disabled' : ''} onchange="app.asgToggle(${jsq(String(u.id))}, ${jsq(c)})"><span>${esc(c)}</span></label>`).join('')}</div></fieldset>`; }).join('');
    const derecha = !u ? empty('search-x', 'Ningún funcionario coincide.') : `<div class="asgp-card">
        <div class="asgp-head"><div><h3>${esc(u.name)}</h3><span class="muted small">${esc(u.customRole || u.role)}</span></div>
          ${fijo ? '' : `<div class="row-actions">${a.modo === 'atiende' ? `<button type="button" class="btn btn--sm" onclick="app.asgJefePersona(${jsq(String(u.id))})">${ico('wand-sparkles')}Según profesor jefe</button>` : ''}<button type="button" class="btn btn--sm" onclick="app.asgLimpiar(${jsq(String(u.id))})">${ico('eraser')}Quitar todos</button></div>`}</div>
        ${fijo ? `<p class="note">${ico('info')}<span>Tiene <strong>acceso total</strong>: ve todos los cursos, no hace falta asignarle.</span></p>` : `<p class="small"><strong>${l.length}</strong> curso(s) marcado(s)${l.length ? ': ' + esc(l.join(', ')) : ' (si no tiene ninguno, ' + (a.modo === 'acceso' ? 've todos los que su perfil permite' : 'no tiene meta de entrevistas') + ')'}</p>`}
        ${ciclos}</div>`;
    return `<section class="panel"><div class="panel__head"><h2>${ico('user-round-check')}Asignar cursos a los funcionarios</h2><div class="row-actions">
        <button class="btn" ${pend ? '' : 'disabled'} onclick="app.asgDescartar()">${ico('undo-2')}Descartar</button>
        <button class="btn btn--primary" ${pend ? '' : 'disabled'} onclick="app.asgGuardar()">${ico('save')}Guardar cambios${pend ? ` (${pend})` : ''}</button></div></div>
      ${sw}
      <div class="segs" role="group" aria-label="Qué asignar">
        <button type="button" class="seg" aria-pressed="${a.modo === 'atiende'}" onclick="State.asg.modo='atiende'; app.asgRefresh()">${ico('messages-square')}Cursos que atiende (meta de entrevistas)</button>
        <button type="button" class="seg" aria-pressed="${a.modo === 'acceso'}" onclick="State.asg.modo='acceso'; app.asgRefresh()">${ico('lock-keyhole')}Cursos a los que tiene acceso</button></div>
      <p class="muted small">${a.modo === 'atiende' ? 'Los cursos que la persona debe entrevistar: de ahí sale su logro. No cambia lo que puede ver.' : 'Con cursos marcados, la persona solo ve esos cursos. Sin ninguno, ve todos los que su perfil permite.'} <strong>1)</strong> Elija a la persona en la lista. <strong>2)</strong> Marque sus cursos o un ciclo completo. <strong>3)</strong> Presione «Guardar cambios» (puede preparar varias personas antes de guardar).</p>
      <div class="filters">${fieldHtml('Buscar funcionario', `<input type="search" class="input" value="${esc(a.q)}" placeholder="Nombre, cargo o perfil" oninput="State.asg.q=this.value; clearTimeout(app._asgT); app._asgT=setTimeout(() => { app.asgRefresh(); const i = document.querySelector('#admin-content input[type=search]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250)">`)}
        ${fieldHtml('Perfil', `<select class="input" onchange="State.asg.perfil=this.value; app.asgRefresh()">${options([['', 'Todos los perfiles'], ...roles], a.perfil)}</select>`)}
        <span class="muted small field-end">${us.length} funcionario(s)</span></div>
      <div class="asgp"><div class="asgp-lista" role="listbox" aria-label="Funcionarios">${lista || '<p class="muted small">Ninguno coincide.</p>'}</div><div>${derecha}</div></div></section>`;
  },
  /** Marca los cursos en que la persona es profesor(a) jefe. */
  asgJefePersona(uid) {
    const u = State.users.find(x => sameId(x.id, uid)); if (!u) return;
    const j = this.asgJefeDe(u); if (!j.length) return toast('No encontré cursos en que sea profesor(a) jefe', 'error');
    const l = new Set(this.asgLista(u)); j.forEach(c => l.add(c)); this.asgPon(u, [...l]); this.asgRefresh();
  }
});
(() => {
  const orig = app.admin_asignar;
  app.admin_asignar = function () {
    const a = this.asgState(); if (!a.vista) a.vista = 'persona';
    const sw = `<div class="segs asgv" role="group" aria-label="Forma de asignar"><button type="button" class="seg" aria-pressed="${a.vista === 'persona'}" onclick="State.asg.vista='persona'; app.asgRefresh()">${ico('user-round-check')}Por persona (más fácil)</button><button type="button" class="seg" aria-pressed="${a.vista === 'tabla'}" onclick="State.asg.vista='tabla'; app.asgRefresh()">${ico('table-properties')}Tabla de todos</button></div>`;
    return a.vista === 'tabla' ? `<section class="panel">${sw}</section>` + orig.apply(this, arguments) : this.asgPersonaHtml(sw);
  };
})();
