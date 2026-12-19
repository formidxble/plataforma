// =====================================================================
// FICHAS SIN CURSO (menú lateral, bajo «Directorio escolar»)
// Fichas de matrícula (planilla) y estudiantes de la plataforma que no tienen curso: pueden ser
// estudiantes del año en curso o en proceso de matrícula para el año siguiente. Aquí se decide:
//   · asignar curso en el MISMO año (queda en el directorio),
//   · asignar curso para el AÑO SIGUIENTE (queda registrado, sin mezclarse con el directorio actual),
//   · vincular con un estudiante que ya existe cuando el RUN cambió por temas de migración,
//   · o marcar que no corresponde.
// Nunca se borra nada.
// =====================================================================
const FSC_SIN = /sin curso/i;
Object.assign(app, {
  fscPuede() { return hasAccess('editar_fichas') || hasAccess('gestionar_usuarios') || hasAccess('configurar_sistema'); },
  fscTieneCurso(s) { const c = this.courseNameOf(s); return !!c && !FSC_SIN.test(c); },
  fscDecisiones() { return (State.variables && State.variables.fichasDecisiones) || {}; },
  /** Reparte las fichas y estudiantes sin curso en: por decidir, posible cambio de RUN, año siguiente e ignoradas. */
  fscCalcular() {
    const filas = State.fmFilas || [], dec = this.fscDecisiones(), mapa = this.fmEstudiantes();
    const pend = [], pos = [], sig = [], ign = [], conFicha = new Set();
    const ocupados = new Set(filas.map(f => mapa.get(f.key)).filter(Boolean).map(s => String(s.id)));
    filas.forEach(f => {
      const s = mapa.get(f.key) || null, d = dec[f.key]; if (s) conFicha.add(String(s.id));
      if (/retirad/i.test(f.estado || '') && !d) return; // fichas retiradas no se ofrecen
      if (s && this.fscTieneCurso(s) && !d) return;
      const it = { key: f.key, f, s, d, cands: [] };
      if (d && d.tipo === 'ignorar') return ign.push(it);
      if (d && d.tipo === 'siguiente') return sig.push(it);
      if (s && s.cursoSiguiente) return sig.push({ ...it, d: { tipo: 'siguiente', curso: s.cursoSiguiente } });
      if (!s) { if (!d || d.tipo !== 'otra') it.cands = this.fmCandidatos(f, ocupados); return (it.cands.length ? pos : pend).push(it); }
      pend.push(it);
    });
    (State.rawStudents || []).forEach(s => { if (s.status === 'blocked' || s.eliminado || conFicha.has(String(s.id)) || this.fscTieneCurso(s)) return; (s.cursoSiguiente ? sig : pend).push({ key: 's' + fmKey(s.id), f: null, s, d: s.cursoSiguiente ? { tipo: 'siguiente', curso: s.cursoSiguiente } : null, cands: [] }); });
    return { pend, pos, sig, ign };
  },
  fscCuenta() { try { if (!State.fmFilas) return 0; const g = this.fscCalcular(); return g.pend.length + g.pos.length; } catch (e) { return 0; } },
  fscNombre(it) { return it.f ? this.fmNombreFicha(it.f.v) || (it.s ? this.clean(it.s.name) : '') : this.clean(it.s.name); },

  renderFichasSinCurso() {
    const body = el('fsc-body'); if (!body) return;
    if (!this.fscPuede()) { body.innerHTML = `<section class="panel">${empty('lock', 'Esta sección es para quienes editan fichas o administran.')}</section>`; return icons(); }
    const S = State.fscUI = State.fscUI || { tab: 'pend', q: '', max: 60 };
    if (!State.fmFilas && !API.demo && !State.fscCargando) { State.fscCargando = true; this.fscCargar().finally(() => { State.fscCargando = false; }); }
    const g = State.fmFilas || API.demo ? this.fscCalcular() : { pend: [], pos: [], sig: [], ign: [] };
    const tabs = [['pend', 'Por decidir', g.pend.length], ['pos', 'Posible cambio de RUN', g.pos.length], ['sig', 'Año siguiente', g.sig.length], ['ign', 'No corresponde', g.ign.length]];
    const q = fmSinTilde(S.q), lista = (g[S.tab] || []).filter(it => !q || fmSinTilde(this.fscNombre(it) + ' ' + (it.f ? it.f.rut : (it.s.rut || ''))).includes(q));
    body.innerHTML = `<header class="page__head"><div><h1>Fichas sin curso</h1><p class="lede">Fichas de matrícula y estudiantes que aún no tienen curso. Pueden ser estudiantes de este año o estar en proceso de matrícula para el año siguiente: usted decide dónde va cada uno.</p></div><div class="page__actions"><button type="button" class="btn" onclick="app.fscCargar(true)">${ico('refresh-cw')}Actualizar desde la planilla</button></div></header>
      <section class="panel">
        <div class="segs segs--wrap" role="tablist">${tabs.map(([k, l, n]) => `<button type="button" role="tab" class="seg" aria-pressed="${S.tab === k}" onclick="State.fscUI.tab='${k}'; State.fscUI.max=60; app.renderFichasSinCurso()">${l} (${n})</button>`).join('')}</div>
        <div class="row-field" style="margin:12px 0"><input type="search" class="input input--grow" placeholder="Buscar por nombre o RUN" value="${esc(S.q)}" oninput="State.fscUI.q=this.value; clearTimeout(app._fscT); app._fscT=setTimeout(() => { app.renderFichasSinCurso(); const i = document.querySelector('#fsc-body input[type=search]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250)"></div>
        ${S.tab === 'pend' ? `<p class="note">${ico('info')}<span><strong>Este año</strong>: el estudiante queda en el curso elegido dentro del directorio. <strong>Año siguiente</strong>: se registra su curso 2027 sin mezclarlo con las listas actuales. Si el estudiante ya existe con otro RUN, use «Posible cambio de RUN».</span></p>` : ''}
        ${!State.fmFilas && !API.demo ? `<p class="muted">${ico('loader')}Leyendo la planilla de fichas…</p>` : API.demo ? `<p class="note">${ico('info')}En modo de demostración no hay conexión con la planilla de fichas; solo se ven los estudiantes sin curso de la plataforma.</p>` : ''}
        ${lista.length ? `<div class="stack">${lista.slice(0, S.max).map(it => this.fscFila(it, S.tab)).join('')}</div>${lista.length > S.max ? `<div class="row-actions"><button type="button" class="btn" onclick="State.fscUI.max+=60; app.renderFichasSinCurso()">Mostrar más (${lista.length - S.max} restantes)</button></div>` : ''}` : empty('check-circle-2', State.fmFilas || API.demo ? 'No hay nada en esta lista.' : 'Cargando…')}
      </section>`;
    icons();
  },
  fscCursoPorDefecto(it) { const N = x => fmSinTilde(x); const c = it.d && it.d.curso || (it.f && it.f.curso) || it.s && it.s.cursoSiguiente || ''; return ALL_COURSES.find(x => N(x) === N(c)) || ''; },
  fscFila(it, tab) {
    const f = it.f, v = (f && f.v) || {}, rut = f ? f.rut : (it.s.rut || ''), k = esc(it.key);
    const apo = v.mad_nombre || v.pad_nombre || v.apo_nombre || (it.s && it.s.contacto && it.s.contacto.apoderado) || '', correo = v.mad_email || v.pad_email || v.apo_email || (it.s && it.s.contacto && it.s.contacto.email) || '';
    const chips = [f && f.estado ? chip(f.estado, /matricul/i.test(f.estado) ? 'conv' : 'neutral') : '', f && f.curso ? chip('Ficha: ' + f.curso, 'warn', 'graduation-cap') : '', f && f.cursoAnterior ? chip('Antes: ' + f.cursoAnterior, 'neutral') : '', it.s ? chip(it.s.curso && !FSC_SIN.test(it.s.curso) ? it.s.curso : 'En la plataforma, sin curso', 'obs', 'user-check') : chip('No está en la plataforma', 'neutral', 'user-x'), it.d && it.d.tipo === 'siguiente' ? chip('Año siguiente: ' + (it.d.curso || ''), 'conv', 'calendar-plus') : ''].join(' ');
    const sel = `<select id="fsc-c-${k}" class="input input--sm" aria-label="Curso"><option value="">Elija el curso...</option>${ALL_COURSES.map(c => `<option value="${esc(c)}" ${this.fscCursoPorDefecto(it) === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`;
    let acciones;
    if (tab === 'pos') acciones = it.cands.map(c => `<div class="fsc-cand"><span><strong>${esc(this.formatStudentName(this.clean(c.s.name)))}</strong> · ${esc(this.courseNameOf(c.s))} · RUN en la plataforma: <span class="num">${esc(c.s.rut || c.s.id)}</span>${c.mismaFecha ? ' · <em>misma fecha de nacimiento</em>' : ''}</span><button type="button" class="btn btn--sm btn--primary" onclick="app.fscVincular(${jsq(it.key)}, ${jsq(String(c.s.id))})">${ico('link')}Es la misma persona: actualizar RUN</button></div>`).join('') + `<div class="fsc-act"><button type="button" class="btn btn--sm" onclick="app.fscDecidir(${jsq(it.key)}, 'otra')">${ico('user-x')}Es otra persona</button></div>`;
    else if (tab === 'sig') acciones = `<div class="fsc-act">${sel}<button type="button" class="btn btn--sm" onclick="app.fscAsignar(${jsq(it.key)}, 'actual')">${ico('check')}Cursa este año</button><button type="button" class="btn btn--sm" onclick="app.fscAsignar(${jsq(it.key)}, 'siguiente')">${ico('calendar-plus')}Cambiar curso del año siguiente</button><button type="button" class="btn btn--sm btn--ghost" onclick="app.fscDecidir(${jsq(it.key)}, null)">${ico('rotate-ccw')}Devolver a «Por decidir»</button></div>`;
    else if (tab === 'ign') acciones = `<div class="fsc-act"><button type="button" class="btn btn--sm" onclick="app.fscDecidir(${jsq(it.key)}, null)">${ico('rotate-ccw')}Volver a «Por decidir»</button></div>`;
    else acciones = `<div class="fsc-act">${sel}<button type="button" class="btn btn--sm btn--primary" onclick="app.fscAsignar(${jsq(it.key)}, 'actual')" title="Queda en ese curso dentro del directorio actual">${ico('check')}Asignar en este año</button><button type="button" class="btn btn--sm" onclick="app.fscAsignar(${jsq(it.key)}, 'siguiente')" title="Se registra su curso para el año siguiente">${ico('calendar-plus')}Asignar para el año siguiente</button><button type="button" class="btn btn--sm btn--ghost" onclick="app.fscDecidir(${jsq(it.key)}, 'ignorar')">${ico('ban')}No corresponde</button></div>`;
    return `<article class="fsc-row"><div class="fsc-main"><strong>${esc(this.fscNombre(it) || 'Sin nombre')}</strong> <span class="num muted">${esc(rut)}</span><div class="chips">${chips}</div>${apo || correo ? `<span class="cell-sub">${apo ? 'Apoderado(a): ' + esc(apo) : ''}${apo && correo ? ' · ' : ''}${esc(correo)}</span>` : ''}</div>${acciones}</article>`;
  },
  async fscCargar(forzar = false) {
    if (API.demo) return this.renderFichasSinCurso();
    if (State.fmFilas && !forzar) return;
    try { const r = await API.call('fichasTraer'); State.fmFilas = r.filas || []; }
    catch (e) { notice({ type: 'error', title: 'No se pudo leer la planilla de fichas', msg: e.message }); State.fmFilas = State.fmFilas || []; }
    if (State.currentView === 'fichas_sin_curso') this.renderFichasSinCurso();
    this.renderNav && this.renderNav();
  },
  fscItem(key) { return this.fscItemsTodos().find(x => x.key === key); },
  fscItemsTodos() { const g = this.fscCalcular(); return [...g.pend, ...g.pos, ...g.sig, ...g.ign]; },
  async fscGuardarDecision(key, d) {
    const dec = { ...this.fscDecisiones() }; if (d) dec[key] = d; else delete dec[key];
    await DB.saveVars({ fichasDecisiones: dec });
  },
  /** Marca «no corresponde», «es otra persona» o devuelve a «Por decidir» (decision = null). */
  async fscDecidir(key, tipo) {
    const it = this.fscItem(key); if (!it) return;
    try {
      await this.fscGuardarDecision(it.key, tipo ? { tipo, fecha: today(), por: State.currentUser.name } : null);
      if (!tipo && it.s && it.s.cursoSiguiente) await DB.patch('students', String(it.s.id), { cursoSiguiente: '' });
      this.renderFichasSinCurso(); this.renderNav && this.renderNav();
    } catch (e) { toast(e.message, 'error'); }
  },
  /** Misma persona con otro RUN: se actualiza el RUN y los datos desde la ficha; el RUN anterior queda guardado. */
  async fscVincular(key, studentId) {
    const it = this.fscItem(key), s = State.rawStudents.find(x => sameId(x.id, studentId)); if (!it || !it.f || !s) return;
    try {
      await DB.patch('students', String(s.id), { ...this.fmCambios(it.f, s), ...this.fmCambiosRut(it.f, s) });
      toast('RUN actualizado. El RUN anterior quedó guardado.'); this.renderFichasSinCurso(); this.renderNav && this.renderNav();
    } catch (e) { toast(e.message, 'error'); }
  },
  /** Asigna curso: «actual» = este año (directorio); «siguiente» = año siguiente (solo se registra). */
  async fscAsignar(key, tipo) {
    const it = this.fscItem(key); if (!it) return;
    const curso = (el('fsc-c-' + it.key) || {}).value || this.fscCursoPorDefecto(it);
    if (!curso) return toast('Elija el curso', 'error');
    const f = it.f, s = it.s, done = ui.busy('Guardando', '');
    try {
      if (tipo === 'actual') {
        if (s) await DB.patch('students', String(s.id), { ...(f ? { ...this.fmCambios(f, s), ...this.fmCambiosRut(f, s) } : {}), curso, courseId: curso, cursoSiguiente: '' });
        else {
          const base = { id: fmKey(f.rut), rut: f.rut, name: this.fmNombreFicha(f.v).toUpperCase(), curso, courseId: curso, status: 'active', fechaIngreso: today() };
          const nuevo = { ...base, ...this.fmCambios(f, base) }; await DB.save('students', nuevo);
        }
        if (this.fscDecisiones()[it.key]) await this.fscGuardarDecision(it.key, null);
        toast(`Asignado a ${curso} en este año`);
      } else {
        if (s) await DB.patch('students', String(s.id), { cursoSiguiente: curso });
        await this.fscGuardarDecision(it.key, { tipo: 'siguiente', curso, fecha: today(), por: State.currentUser.name, rut: f ? f.rut : (s.rut || ''), nombre: this.fscNombre(it) });
        toast(`Registrado para el año siguiente: ${curso}`);
      }
    } catch (e) { toast(e.message, 'error'); }
    finally { done(); this.renderFichasSinCurso(); this.renderNav && this.renderNav(); }
  }
});

(() => {
  app.RENDERERS.fichas_sin_curso = 'renderFichasSinCurso';
  // Opción del menú lateral, justo bajo «Directorio escolar»
  const n0 = app.renderNav;
  app.renderNav = function () {
    const r = n0.apply(this, arguments);
    const nav = el('nav-menu'); if (!nav) return r;
    nav.querySelectorAll('[data-fsc-nav]').forEach(x => x.remove());
    if (!app.fscPuede()) return r;
    if (!State.fscAuto && !State.fmFilas && !API.demo) { State.fscAuto = true; setTimeout(() => app.fscCargar(), 6000); } // carga silenciosa para mostrar la cantidad pendiente
    const b = [...nav.querySelectorAll('button.nav__item')].find(x => /navigate\('courses'\)/.test(x.getAttribute('onclick') || '')); if (!b) return r;
    const n = app.fscCuenta();
    b.insertAdjacentHTML('afterend', `<button type="button" class="nav__item" data-fsc-nav ${State.currentView === 'fichas_sin_curso' ? 'aria-current="page"' : ''} onclick="app.navigate('fichas_sin_curso')">${ico('user-round-search')}<span>Fichas sin curso</span>${n ? `<span class="agr-badge" aria-label="${n} por decidir">${n}</span>` : ''}</button>`);
    icons(); return r;
  };
})();
