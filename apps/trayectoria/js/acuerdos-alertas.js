// =====================================================================
// ACUERDOS: AVISO EMERGENTE AL INGRESAR + CORREOS A RESPONSABLES Y APODERADOS
// - Al ingresar, una ventana emergente muestra los acuerdos que la persona debe cumplir
//   (vencidos primero), con «Ir» y «Ya lo hice». Si son muchos, se ven
//   ordenados por urgencia y la lista se desplaza dentro de la ventana, sin amontonarse.
// - El aviso aparece cada vez que ingresa, hasta que el acuerdo se marca como realizado; ahí no vuelve a aparecer.
// - El correo se envía una sola vez, cuando se establece el acuerdo (funcionarios y apoderado(a)); después el
//   recordatorio es solo esta ventana emergente.
// =====================================================================
const ACU_MAX_VISIBLES = 6;
const acuNorm = s => String(s || '').trim().toLowerCase();

Object.assign(app, {
  // ---------------- QUÉ ACUERDOS LE CORRESPONDEN A LA PERSONA ----------------
  /** ¿El acuerdo es de la persona que ingresó? Por identificador, por nombre exacto o por nombre parecido (dos palabras del nombre). */
  acuEsMio(a) {
    const me = State.currentUser; if (!me || !a || a.familia) return false;
    if (a.responsableId) return sameId(a.responsableId, me.id);
    const r = String(a.responsable || '').split(/\s[—–-]\s/)[0];
    if (!r.trim()) return false;
    return acuNorm(r) === acuNorm(me.name) || (this.jefeCoincide ? this.jefeCoincide(r, me.name) : false);
  },  acuClave(h, i) { return `${h.id}:${i}`; },
  /** Acuerdos abiertos de los que la persona es responsable (no familia), con su urgencia. */
  acuPendientes() {
    const me = State.currentUser; if (!me) return [];
    const hoy = today(), out = [];
    const dias = (x, y) => Math.round((new Date(x + 'T12:00') - new Date(y + 'T12:00')) / 86400000);
    (State.rawInterventions || []).forEach(h => {
      (h.agreements || []).forEach((a, i) => {
        if (!a || !a.text || a.familia || !this.agreementOpen(a)) return;
        if (!this.acuEsMio(a)) return;
        const key = this.acuClave(h, i);
        const lim = this.agreementDeadline(a), d = lim ? dias(lim, hoy) : null; // días que faltan (negativo = vencido)
        const s = State.rawStudents.find(x => sameId(x.id, h.studentId));
        out.push({ h, a, i, key, lim, d, nivel: d == null ? 3 : d < 0 ? 0 : d <= 7 ? 1 : 2, estudiante: s ? this.formatStudentName(this.clean(s.name)) : (h.studentName || ''), curso: s ? (s.curso || this.courseNameOf(s)) : '' });
      });
    });
    return out.sort((x, y) => (x.nivel - y.nivel) || ((x.d ?? 9999) - (y.d ?? 9999)));
  },

  // ---------------- VENTANA EMERGENTE ----------------
  acuChipPlazo(it) {
    if (it.d == null) return '<span class="acu-chip acu-chip--sin">Sin plazo</span>';
    if (it.d < 0) return `<span class="acu-chip acu-chip--late">Vencido hace ${-it.d} día${it.d === -1 ? '' : 's'}</span>`;
    if (it.d === 0) return '<span class="acu-chip acu-chip--hoy">Vence hoy</span>';
    return `<span class="acu-chip ${it.d <= 7 ? 'acu-chip--pronto' : 'acu-chip--ok'}">${it.d === 1 ? 'Vence mañana' : `Vence en ${it.d} días`}</span>`;
  },
  acuTarjeta(it) {
    return `<article class="acu-item acu-item--n${it.nivel}" data-acu="${esc(it.key)}">
      <div class="acu-item__top">${this.acuChipPlazo(it)}<span class="acu-item__who">${ico('user')}${esc(it.estudiante)}${it.curso ? ` · ${esc(it.curso)}` : ''}</span></div>
      <p class="acu-item__txt">${esc(it.a.text)}</p>
      <div class="acu-item__btns">
        <button type="button" class="btn btn--sm btn--primary" onclick="app.acuIr(${jsq(it.key)})">${ico('arrow-right')}Ir</button>
        <button type="button" class="btn btn--sm" onclick="app.acuCumplido(${jsq(it.key)})">${ico('check')}Ya lo hice</button>
      </div></article>`;
  },
  acuCuerpo(lista) {
    const venc = lista.filter(x => x.nivel === 0).length, sem = lista.filter(x => x.nivel === 1).length, otros = lista.length - venc - sem;
    const vis = lista.slice(0, ACU_MAX_VISIBLES), resto = lista.slice(ACU_MAX_VISIBLES);
    return `<div class="acu">
      <div class="acu__resumen">${venc ? `<span class="acu-chip acu-chip--late">${venc} vencido${venc === 1 ? '' : 's'}</span>` : ''}${sem ? `<span class="acu-chip acu-chip--pronto">${sem} esta semana</span>` : ''}${otros ? `<span class="acu-chip acu-chip--ok">${otros} más adelante o sin plazo</span>` : ''}</div>
      <div class="acu__lista">${vis.map(x => this.acuTarjeta(x)).join('')}
        ${resto.length ? `<details class="acu__mas"><summary>Ver ${resto.length} más</summary><div class="acu__lista">${resto.map(x => this.acuTarjeta(x)).join('')}</div></details>` : ''}</div>
      <p class="acu__pie">${ico('info')}<span>Este aviso aparece cada vez que ingresa hasta que marque el acuerdo como realizado. «Ir» lo lleva al lugar; «Cerrar por ahora» solo cierra la ventana.</span></p></div>`;
  },
  acuMostrar(forzar = false) {
    const lista = this.acuPendientes();
    if (!lista.length) { if (forzar) toast('No tiene acuerdos pendientes. ¡Todo al día!'); return; }
    ui.modal({ title: `Tiene ${lista.length} acuerdo${lista.length === 1 ? '' : 's'} por cumplir`, icon: 'list-checks', tone: 'warn', size: 'md', hideOk: true, cancelText: 'Cerrar por ahora', body: '<div id="acu-wrap"></div>' });
    this.acuRender(forzar);
  },
  acuRender(forzar = false) {
    const wrap = el('acu-wrap'); if (!wrap) return;
    const lista = this.acuPendientes();
    if (!lista.length) { wrap.innerHTML = `<div class="acu__listo">${ico('party-popper')}<strong>¡Todo al día!</strong><span>No le quedan acuerdos pendientes por avisar.</span><button type="button" class="btn btn--primary" onclick="ui.close()">Cerrar</button></div>`; icons(); return; }
    wrap.innerHTML = this.acuCuerpo(lista); State.acuForzado = forzar; icons();
    const t = document.querySelector('#modal .modal__title, #modal h2'); if (t) t.textContent = `Tiene ${lista.length} acuerdo${lista.length === 1 ? '' : 's'} por cumplir`;
  },
  acuItem(key) { return this.acuPendientes().find(x => x.key === key); },
  /** «Ir»: lleva a la entrevista del estudiante donde está el acuerdo y lo resalta. */
  acuIr(key) {
    const it = this.acuItem(key); if (!it) return;
    ui.close(); State.detailTab = 'entrevistas'; this.openStudent(it.h.studentId);
    setTimeout(() => { const n = document.querySelector(`[data-agr="${CSS.escape(String(it.h.id) + ':' + it.i)}"]`); if (n) { n.scrollIntoView({ block: 'center', behavior: 'smooth' }); n.classList.add('acu-resalta'); setTimeout(() => n.classList.remove('acu-resalta'), 4000); } }, 700);
  },
  async acuCumplido(key) {
    const it = this.acuItem(key); if (!it) return;
    const card = document.querySelector(`[data-acu="${CSS.escape(key)}"]`); if (card) card.classList.add('is-saving');
    try {
      await this.markAgreement(it.h.id, it.i, 'Logrado');
      const ok = this.agreementState((this.findIntervention(it.h.id).agreements || [])[it.i]) === 'si';
      if (ok) { toast('Acuerdo marcado como realizado'); this.acuQuitar(key); }
      else { if (card) card.classList.remove('is-saving'); toast('No se pudo marcar el acuerdo. Intente de nuevo.', 'error'); }
    } catch (e) { if (card) card.classList.remove('is-saving'); toast('No se pudo marcar: ' + e.message, 'error'); }
  },
  acuQuitar(key) {
    const card = document.querySelector(`[data-acu="${CSS.escape(key)}"]`);
    if (card) { card.classList.add('is-out'); setTimeout(() => this.acuRender(State.acuForzado), 220); } else this.acuRender(State.acuForzado);
  },

  // ---------------- CORREOS A RESPONSABLES Y APODERADOS ----------------
  /** Línea de un acuerdo para el correo: texto + plazo (+ estudiante cuando se envía a un funcionario). */
  acuLinea(n, h, a, conEstudiante) {
    const lim = this.agreementDeadline(a), plazo = lim ? `plazo: ${this.correoFechaLarga(lim)}` : 'sin plazo definido';
    return `${n}. ${String(a.text).replace(/\s+/g, ' ').trim()} · ${plazo}${conEstudiante ? ` · estudiante: ${this.formatStudentName(this.clean(h.studentName || ''))}` : ''}`;
  },
  async acuEnviar(to, nombre, asunto, texto, studentId) {
    const logoUrl = new URL('img/logo-colegio.png', location.href).href;
    return API.call('enviarEntrevistaCorreo', { to, nombre, asunto, texto, logoUrl, pageUrl: '', studentId });
  },
  /** Responsables con correo (funcionarios, incluida la persona que registra, y apoderado) de una lista de acuerdos; también los que no tienen correo. */
  acuGrupos(acuerdos, s, { saltarAvisados = true, incluirYo = true } = {}) {
    const me = State.currentUser, grupos = {}, sinCorreo = [];
    (acuerdos || []).forEach((a, i) => {
      if (!a || !String(a.text || '').trim() || (saltarAvisados && a.avisado) || !this.agreementOpen(a)) return;
      if (a.familia) {
        const c = (s && s.contacto) || {}, correo = a.correo || c.email;
        if (!correo) { if (!sinCorreo.includes('apoderado(a)')) sinCorreo.push('apoderado(a)'); return; }
        const k = 'A:' + correo; (grupos[k] = grupos[k] || { k, tipo: 'apo', correo, nombre: c.apoderado || 'apoderado(a)', idx: [] }).idx.push(i); return;
      }
      const r = String(a.responsable || '').split(/\s[—–-]\s/)[0];
      const u = (State.users || []).find(x => a.responsableId ? sameId(x.id, a.responsableId) : (r.trim() && (acuNorm(r) === acuNorm(x.name) || (this.jefeCoincide && this.jefeCoincide(r, x.name)))));
      if (!u || (!incluirYo && sameId(u.id, me.id))) return; // también se avisa a quien registra el acuerdo (es su respaldo)
      if (!u.email) { if (!sinCorreo.includes(u.name)) sinCorreo.push(u.name); return; }
      const k = 'F:' + u.id; (grupos[k] = grupos[k] || { k, tipo: 'fun', correo: u.email, nombre: u.name, idx: [] }).idx.push(i);
    });
    return { lista: Object.values(grupos), sinCorreo };
  },
  /** Asunto y texto del correo de un grupo (con la plantilla de Administración → Correos). */
  acuCorreoDe(g, acuerdos, s, fecha) {
    const lista = g.idx.map((i, n) => this.acuLinea(n + 1, { studentName: s.name }, acuerdos[i], false)).join('\n');
    const d = { FUNCIONARIO: g.tipo === 'fun' ? g.nombre : State.currentUser.name, APODERADO: g.nombre, ESTUDIANTE: this.formatStudentName(this.clean(s.name)), CURSO: s.curso || this.courseNameOf(s), FECHA: fmtDate(fecha), LISTA_ACUERDOS: lista };
    return { texto: this.correoRellenar(this.correoTexto(g.tipo === 'apo' ? 'acuerdoApoderadoNuevo' : 'acuerdoFuncionarioNuevo'), d), asunto: g.tipo === 'apo' ? `Acuerdos de la entrevista de ${d.ESTUDIANTE}` : `Tiene un acuerdo por cumplir (${d.ESTUDIANTE})` };
  },
  /** En el formulario de la entrevista: muestra cómo se verá cada correo de acuerdos y permite corregirlo antes de guardar. */
  acuCorreosFormHtml(f) {
    const s = State.rawStudents.find(x => sameId(x.id, f.studentId)); if (!s) return '';
    const g = this.acuGrupos(f.acuerdos, s, { saltarAvisados: false });
    if (!g.lista.length && !g.sinCorreo.length) return '';
    f.correoTextos = f.correoTextos || {};
    const cuerpo = g.lista.map(x => {
      const c = this.acuCorreoDe(x, f.acuerdos, s, f.date), txt = f.correoTextos[x.k] != null ? f.correoTextos[x.k] : c.texto;
      return `<div class="acu-mail"><p class="small"><strong>Para:</strong> ${esc(x.nombre)} · ${esc(x.correo)}<br><strong>Asunto:</strong> ${esc(c.asunto)}</p>
        <div id="acu-prev-${esc(x.k)}">${this.correoPreviewHtml(txt)}</div>
        <details class="subpanel"><summary class="small">Corregir el texto de este correo</summary><textarea class="input" rows="9" oninput="app.acuTextoCorreo(${jsq(x.k)}, this.value)">${esc(txt)}</textarea></details></div>`;
    }).join('');
    return `<details class="subpanel acu-mails" ${f.verCorreos ? 'open' : ''} ontoggle="State.ivForm.verCorreos=this.open"><summary><strong>${ico('mail')}Ver cómo se verán los correos de los acuerdos</strong> <span class="muted small">(${g.lista.length} correo${g.lista.length === 1 ? '' : 's'})</span></summary>
      ${cuerpo || '<p class="muted small">Ningún responsable tiene correo registrado: no se enviará ningún correo.</p>'}
      ${g.sinCorreo.length ? `<p class="note" data-tone="warn">${ico('alert-triangle')}<span>Sin correo registrado (no se les podrá avisar): <strong>${esc(g.sinCorreo.join(', '))}</strong>.</span></p>` : ''}
      <p class="muted small">El correo se envía <strong>una sola vez</strong>, al guardar la entrevista (también a usted, como respaldo). Después, el recordatorio es la ventana emergente al ingresar, hasta que el acuerdo se marque como realizado. El texto base se cambia en Administración → Correos.</p></details>`;
  },
  acuTextoCorreo(k, v) { const f = State.ivForm; f.correoTextos = f.correoTextos || {}; f.correoTextos[k] = v; const p = document.getElementById('acu-prev-' + k); if (p) p.innerHTML = this.correoPreviewHtml(v); },
  /** Cantidad de acuerdos pendientes de la persona (para la insignia del menú). */
  acuCuenta() { try { return this.acuPendientes().length; } catch (e) { return 0; } },  /**
   * Al guardar una entrevista: un correo por responsable con sus acuerdos (funcionarios, incluida la persona que
   * registra, y apoderado(a)). Se usa lo escrito en el formulario, aunque el servidor aún no guarde la marca de
   * apoderado. Siempre informa qué se envió y a quién no se pudo avisar. opts.forzar reenvía aunque ya se haya avisado.
   */
  async acuAvisarNuevos(iv, textos = {}, formAcuerdos = null, opts = {}) {
    if (!iv || !(iv.agreements || []).length) return;
    if (API.demo) { toast('Modo de demostración: los correos de acuerdos no se envían.'); return; }
    const s = State.rawStudents.find(x => sameId(x.id, iv.studentId)); if (!s) return;
    const h = State.rawInterventions.find(x => sameId(x.id, iv.id)) || iv, delForm = (formAcuerdos || []).filter(a => a && String(a.text || '').trim());
    // Lo escrito en el formulario manda para «familia», correo y responsable (el servidor puede no devolverlos)
    const ags = (h.agreements || []).map((a, i) => { const x = delForm[i] && String(delForm[i].text).trim() === String(a.text).trim() ? delForm[i] : (delForm.find(y => String(y.text).trim() === String(a.text).trim()) || {}); return { ...a, familia: x.familia != null ? !!x.familia : !!a.familia, correo: x.correo || a.correo || '', responsableId: a.responsableId || x.responsableId || '' }; });
    const { lista, sinCorreo } = this.acuGrupos(ags, s, { saltarAvisados: !opts.forzar });
    if (!lista.length) {
      if (sinCorreo.length) notice({ type: 'warn', title: 'No se envió correo de acuerdos', msg: `No hay correo registrado para: ${sinCorreo.join(', ')}. Agregue el correo en la ficha del estudiante (apoderado) o en Administración → Funcionarios y use «Reenviar correo de acuerdos».` });
      else if (ags.some(a => this.agreementOpen(a) && !a.avisado)) toast('No se envió correo de acuerdos: ningún acuerdo tiene un responsable con correo.');
      return;
    }
    const enviados = [], fallos = [], marcados = new Set();
    // Respuesta inmediata: aviso de «Enviando…» y envíos en paralelo (antes se esperaba correo por correo)
    const done = opts.forzar ? ui.busy('Enviando correos de acuerdos', `${lista.length} correo${lista.length === 1 ? '' : 's'}. Un momento…`) : (toast('Enviando los correos de acuerdos…'), () => {});
    try {
      await Promise.all(lista.map(async g => {
        const c = this.acuCorreoDe(g, ags, s, h.date), texto = textos && textos[g.k] ? textos[g.k] : c.texto;
        try { await this.acuEnviar(g.correo, g.nombre, c.asunto, texto, s.id); enviados.push(`${g.nombre} (${g.correo})`); g.idx.forEach(i => marcados.add(i)); }
        catch (e) { fallos.push(`${g.nombre}: ${e.message}`); }
      }));
    } finally { done(); }
    // Se guarda la marca de «avisado» y también «familia/correo», para que no se pierdan
    try { await DB.patch('interventions', h.id, { agreements: ags.map((a, i) => marcados.has(i) ? { ...a, avisado: today() } : a) }); } catch (e) { console.warn(e); }
    const items = [...enviados.map(x => 'Correo enviado a ' + x), ...sinCorreo.map(x => `Sin correo registrado, no se pudo avisar a ${x}`), ...fallos.map(x => 'No se envió: ' + x)];
    notice({ type: fallos.length || sinCorreo.length ? 'warn' : 'success', title: enviados.length ? 'Correos de acuerdos enviados' : 'No se envió ningún correo de acuerdos', items });
  },
  /** Botón de la tarjeta de la entrevista: vuelve a enviar los correos de los acuerdos pendientes. */
  acuReenviarBtn(r) {
    if (!(r.agreements || []).some(a => a && a.text && this.agreementOpen(a))) return '';
    if (!(hasAccess('editar_fichas') || hasAccess('agregar_entrevistas') || sameId(r.professionalId, State.currentUser.id))) return '';
    return ` <button type="button" class="btn btn--sm" title="Volver a enviar por correo los acuerdos pendientes a sus responsables" onclick="app.acuAvisarNuevos(app.findIntervention(${jsq(String(r.id))}), {}, null, { forzar: true })">${ico('mail')}Reenviar correo de acuerdos</button>`;
  }});

(() => {
  // Al ingresar: aviso emergente una vez por sesión (espera a que no haya otra ventana abierta)
  const n0 = app.renderNav;
  app.renderNav = function () {
    const r = n0.apply(this, arguments);
    if (!State.acuAvisado && State.currentUser) {
      State.acuAvisado = true;
      const intentar = (n) => { const m = el('modal'); if (!State.currentUser) return; if (m && !m.hidden) { if (n < 30) setTimeout(() => intentar(n + 1), 4000); return; } app.acuMostrar(); };
      setTimeout(() => intentar(0), 3500);
    }
    // Acceso permanente en el menú, con la cantidad de acuerdos por cumplir
    const nav = el('nav-menu');
    if (nav) {
      nav.querySelectorAll('[data-acu-nav]').forEach(x => x.remove());
      const b = [...nav.querySelectorAll('button.nav__item')].find(x => /navigate\('mine'\)/.test(x.getAttribute('onclick') || '')), n = app.acuCuenta();
      if (b) { b.insertAdjacentHTML('afterend', `<button type="button" class="nav__item" data-acu-nav onclick="app.acuMostrar(true)">${ico('list-checks')}<span>Acuerdos por cumplir</span>${n ? `<span class="agr-badge" aria-label="${n} pendientes">${n}</span>` : ''}</button>`); icons(); }
    }
    return r;
  };
  const lo = app.logout; app.logout = function () { State.acuAvisado = false; return lo.apply(this, arguments); };
})();
