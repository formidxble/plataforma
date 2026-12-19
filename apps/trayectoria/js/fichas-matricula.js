// =====================================================================
// FICHAS DE MATRÍCULA ⇄ TRAYECTORIA ESCOLAR
// - Los datos del estudiante, su domicilio, los apoderados y sus correos se toman de la planilla
//   «Fichas de Matrícula – Base de datos» (hoja «Fichas»), que es la fuente.
// - Lo que se corrige aquí (contacto del apoderado, domicilio) se escribe también en esa planilla.
// - Se actualiza solo al ingresar (cada 12 horas) y a mano en Administración → Fichas de matrícula.
// - Nunca borra: si una ficha trae un dato vacío, se conserva el que ya está en la plataforma.
// =====================================================================
const FM_COMUNAS = ['CONCEPCIÓN', 'CHIGUAYANTE', 'CORONEL', 'FLORIDA', 'HUALPÉN', 'HUALQUI', 'LOTA', 'PENCO', 'SAN PEDRO DE LA PAZ', 'SANTA JUANA', 'TALCAHUANO', 'TOMÉ'];
const fmKey = v => String(v == null ? '' : v).replace(/[^0-9kK]/g, '').toUpperCase();
const fmSinTilde = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();

Object.assign(app, {
  /** Une la comuna escrita en la ficha con una de la provincia (sin importar tildes o mayúsculas). */
  fmComuna(c) { const t = fmSinTilde(c); return FM_COMUNAS.find(x => fmSinTilde(x) === t) || String(c || '').trim().toUpperCase(); },
  fmFecha(v) {
    const t = String(v || '').trim(); if (!t) return '';
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = t.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
  },
  /** Qué debe cambiar en el estudiante según su ficha de matrícula (solo lo que la ficha trae con datos). */
  fmCambios(fila, s) {
    const v = fila.v || {}, up = x => String(x || '').trim().toUpperCase(), cambios = {};
    const poner = (campo, valor) => { if (valor !== '' && valor != null && JSON.stringify(s[campo] ?? '') !== JSON.stringify(valor)) cambios[campo] = valor; };
    poner('apellidoPaterno', up(v.est_apellido_pat)); poner('apellidoMaterno', up(v.est_apellido_mat)); poner('nombres', up(v.est_nombres));
    poner('fechaNacimiento', this.fmFecha(v.est_fecha_nacim)); poner('sexo', v.est_sexo || '');
    poner('direccion', up(v.est_direccion)); poner('comuna', v.est_comuna ? this.fmComuna(v.est_comuna) : '');
    // Apoderado: el que la ficha indica (madre, padre u otra persona)
    const es = fmSinTilde(v.apo_es);
    const bloque = /MADRE/.test(es) ? 'mad' : /PADRE/.test(es) ? 'pad' : es ? 'apo' : (v.mad_nombre ? 'mad' : v.pad_nombre ? 'pad' : 'apo');
    const g = c => v[`${bloque}_${c}`] || '';
    const otro = bloque === 'mad' ? 'pad' : 'mad';
    const c0 = s.contacto || {}, c = { ...c0 };
    const asigna = (k, x) => { if (x !== '' && x != null) c[k] = x; };
    asigna('apoderado', up(g('nombre'))); asigna('runApoderado', g('rut')); asigna('email', String(g('email')).trim().toLowerCase()); asigna('telefono', g('celular'));
    asigna('parentesco', bloque === 'mad' ? 'Madre' : bloque === 'pad' ? 'Padre' : (v.apo_parentesco || ''));
    asigna('telefono2', v.sup_celular || v[`${otro}_celular`] || '');
    if (v.apo_direccion || v.apo_comuna) { asigna('direccion', up(v.apo_direccion)); asigna('comuna', v.apo_comuna ? this.fmComuna(v.apo_comuna) : ''); }
    if (JSON.stringify(c) !== JSON.stringify(c0)) cambios.contacto = { ...c, actualizado: today(), actualizadoPor: 'Fichas de matrícula' };
    const mat0 = s.matricula || {}, mat = { ...mat0, fuente: 'fichas', rut: fila.rut, estado: fila.estado || mat0.estado || '', cursoFicha: fila.curso || mat0.cursoFicha || '', cursoAnteriorFicha: fila.cursoAnterior || mat0.cursoAnteriorFicha || '' };
    if (fila.todo && Object.keys(fila.todo).length) mat.campos = { ...(mat0.campos || {}), ...fila.todo };
    ['est_direccion:direccion', 'est_comuna:comuna', 'est_vive_con:viveCon', 'mad_nombre:madreNombre', 'mad_rut:madreRut', 'mad_celular:madreCelular', 'mad_email:madreEmail', 'pad_nombre:padreNombre', 'pad_rut:padreRut', 'pad_celular:padreCelular', 'pad_email:padreEmail', 'sup_nombre:suplenteNombre', 'sup_celular:suplenteCelular', 'sup_email:suplenteEmail']
      .forEach(p => { const [k, d] = p.split(':'); if (v[k]) mat[d] = d === 'comuna' ? this.fmComuna(v[k]) : v[k]; });
    const { sincronizado: _a, ...m0 } = mat0, { sincronizado: _b, ...m1 } = mat;
    if (JSON.stringify(m0) !== JSON.stringify(m1)) cambios.matricula = { ...mat, sincronizado: today() };
    return cambios;
  },
  /** Estudiantes por RUN: el actual, el id y los RUN anteriores (cuando cambian por temas de migración). */
  fmEstudiantes() { const mapa = new Map(); (State.rawStudents || []).forEach(s => { [fmKey(s.rut), fmKey(s.id), ...(s.rutesAnteriores || []).map(fmKey)].forEach(k => { if (k && !mapa.has(k)) mapa.set(k, s); }); }); return mapa; },
  fmRutes(s) { return [s.rut, s.id, ...(s.rutesAnteriores || [])].filter(Boolean); },
  /** Palabras del nombre (sin tildes ni conectores) para comparar a una persona aunque cambie el RUN. */
  fmTokens(txt) { return new Set(fmSinTilde(txt).split(/[^A-ZÑ]+/).filter(w => w.length > 1 && !['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y'].includes(w))); },
  fmNombreFicha(v) { return [v.est_apellido_pat, v.est_apellido_mat, v.est_nombres].filter(Boolean).join(' '); },
  /** Estudiantes de la plataforma que podrían ser la misma persona de una ficha cuyo RUN no coincide. */
  fmCandidatos(fila, ocupados = new Set()) {
    const v = fila.v || {}, A = this.fmTokens(this.fmNombreFicha(v)); if (A.size < 2) return [];
    const fn = this.fmFecha(v.est_fecha_nacim), out = [];
    (State.rawStudents || []).forEach(s => {
      if (ocupados.has(String(s.id))) return;
      const B = this.fmTokens(s.name || [s.apellidoPaterno, s.apellidoMaterno, s.nombres].join(' ')); if (B.size < 2) return;
      const comunes = [...A].filter(w => B.has(w)).length, score = comunes / Math.max(A.size, B.size), mismaFecha = !!(fn && s.fechaNacimiento && this.fmFecha(s.fechaNacimiento) === fn);
      if (score >= 0.6 || (mismaFecha && comunes >= 2)) out.push({ s, score, mismaFecha, fuerte: (mismaFecha && score >= 0.75) || score === 1 });
    });
    return out.sort((x, y) => (y.fuerte - x.fuerte) || (y.score - x.score)).slice(0, 4);
  },
  /** Cambia el RUN de un estudiante al de su ficha, guardando el anterior. El identificador interno no cambia. */
  fmCambiosRut(fila, s) {
    const nuevo = String(fila.rut || '').trim(); if (!nuevo || fmKey(nuevo) === fmKey(s.rut)) return {};
    const ant = [...new Set([...(s.rutesAnteriores || []), ...(s.rut ? [s.rut] : [])])].filter(x => fmKey(x) !== fmKey(nuevo));
    return { rut: nuevo, rutesAnteriores: ant, rutActualizado: today() };
  },

  /** Trae todas las fichas y actualiza los estudiantes de la plataforma. */
  async fmSincronizar({ silencioso = false } = {}) {
    if (State.fmCorriendo) return null;
    if (API.demo) { if (!silencioso) notice({ type: 'info', title: 'Modo de demostración', msg: 'La conexión con las fichas de matrícula funciona con el servidor real de Apps Script.' }); return null; }
    State.fmCorriendo = true;
    const done = silencioso ? () => {} : ui.busy('Actualizando desde las fichas de matrícula', 'Leyendo la planilla de fichas...');
    try {
      const r = await API.call('fichasTraer'), mapa = this.fmEstudiantes(), ops = [], ocupados = new Set(); let sinEstudiante = 0, iguales = 0, rutCorregidos = 0, posibles = 0;
      const filas = r.filas || []; State.fmFilas = filas;
      filas.forEach(f => { const s = mapa.get(f.key); if (s) ocupados.add(String(s.id)); });
      filas.forEach(f => {
        let s = mapa.get(f.key), extra = {};
        if (!s) {
          // El RUN no coincide (por ejemplo, cambió por migración): se busca a la misma persona por nombre y fecha de nacimiento
          const c = this.fmCandidatos(f, ocupados), fuertes = c.filter(x => x.fuerte);
          if (fuertes.length === 1 && c.length === 1) { s = fuertes[0].s; ocupados.add(String(s.id)); extra = this.fmCambiosRut(f, s); if (Object.keys(extra).length) rutCorregidos++; }
          else { if (c.length) posibles++; sinEstudiante++; return; }
        }
        const cambios = { ...this.fmCambios(f, s), ...extra };
        if (Object.keys(cambios).length) ops.push({ col: 'students', id: String(s.id), data: cambios, merge: true }); else iguales++;
      });
      if (ops.length) await DB.batch(ops);
      const res = { fecha: new Date().toISOString(), fichas: filas.length, actualizados: ops.length, iguales, sinEstudiante, rutCorregidos, posibles, sinColumnas: r.sinColumnas || [] };
      State.fm = res; Store.set('cm_fichas_sync', res.fecha);
      if (!silencioso) { notice({ type: 'success', title: 'Fichas de matrícula sincronizadas', items: [`Fichas leídas: ${res.fichas}`, `Estudiantes actualizados: ${res.actualizados}`, `Sin cambios: ${iguales}`, rutCorregidos ? `RUN corregidos (misma persona con otro RUN): ${rutCorregidos}` : '', sinEstudiante ? `Fichas sin estudiante o sin curso: ${sinEstudiante}${posibles ? ` (${posibles} con posible cambio de RUN)` : ''}. Revíselas en «Fichas sin curso», bajo Directorio escolar.` : ''].filter(Boolean) }); }
      return res;
    } catch (e) { console.error(e); if (!silencioso) notice({ type: 'error', title: 'No se pudo actualizar desde las fichas', msg: e.message }); return null; }
    finally { done(); State.fmCorriendo = false; if (!silencioso && State.currentView === 'admin' && State.adminTab === 'fichas') this.renderAdmin(); }
  },
  /** Trae la ficha de un solo estudiante y actualiza su registro. Devuelve el estudiante actualizado. */
  async fmRefrescar(studentId) {
    if (API.demo) return null;
    const s = (State.rawStudents || []).find(x => sameId(x.id, studentId)); if (!s) return null;
    try {
      const r = await API.call('fichasTraer', { ruts: this.fmRutes(s) }), f = (r.filas || [])[0]; if (!f) return s;
      const cambios = { ...this.fmCambios(f, s), ...this.fmCambiosRut(f, s) };
      if (Object.keys(cambios).length) await DB.patch('students', String(s.id), cambios);
    } catch (e) { console.warn('Fichas:', e.message); }
    return (State.rawStudents || []).find(x => sameId(x.id, studentId)) || s;
  },
  /** Escribe en la ficha de matrícula lo que se corrigió aquí. */
  async fmEmpujar(studentId, campos) {
    if (API.demo) return;
    const s = (State.rawStudents || []).find(x => sameId(x.id, studentId)); if (!s) return;
    const lim = {}; Object.entries(campos).forEach(([k, v]) => { if (v !== undefined && v !== null) lim[k] = v; });
    if (!Object.keys(lim).length) return;
    try {
      const r = await API.call('fichasGuardar', { rut: s.rut || s.id, ruts: this.fmRutes(s), campos: lim });
      if (r.encontrado === false) toast('Guardado aquí. Este estudiante no tiene ficha en la planilla de matrícula.', 'warn');
      else if (r.guardados) toast('También se actualizó en la ficha de matrícula');
    } catch (e) { toast('Se guardó aquí, pero no se pudo actualizar la ficha de matrícula: ' + e.message, 'error'); }
  },
  /** Contacto del apoderado → campos de la ficha (madre, padre u otra persona según el parentesco). */
  fmCamposContacto(c) {
    const p = fmSinTilde(c.parentesco), b = /MADRE|MAMA/.test(p) ? 'mad' : /PADRE|PAPA/.test(p) ? 'pad' : 'apo';
    return { [`${b}_nombre`]: c.apoderado, [`${b}_rut`]: c.runApoderado, [`${b}_celular`]: c.telefono, [`${b}_email`]: c.email };
  },

  // ---------------- ADMINISTRACIÓN → FICHAS DE MATRÍCULA ----------------
  admin_fichas() {
    const f = State.fm || {}, ult = Store.get('cm_fichas_sync');
    const e = State.fmEstado;
    return `<section class="panel panel--narrow"><div class="panel__head"><h2>${ico('link')}Fichas de matrícula</h2></div>
      <p class="muted">La plataforma está vinculada con la planilla <strong>«Fichas de Matrícula – Base de datos»</strong> (hoja «Fichas»). De ahí toma los datos del estudiante, su domicilio, los apoderados y sus correos. Lo que se corrija en la plataforma (contacto del apoderado y domicilio) también se actualiza en la ficha de matrícula. Nunca se borra nada: si la ficha trae un dato vacío, se conserva el que ya estaba.</p>
      <div class="row-actions"><button class="btn btn--primary" onclick="app.fmSincronizar()">${ico('refresh-cw')}Actualizar estudiantes desde las fichas</button><button class="btn" onclick="app.fmVerEstado()">${ico('plug-zap')}Probar la conexión y ver columnas</button></div>
      <p class="note">${ico('clock')}${ult ? `Última actualización: ${esc(new Date(ult).toLocaleString('es-CL'))}.` : 'Aún no se ha actualizado desde esta computadora.'} Se actualiza sola al ingresar (cada 12 horas).</p>
      ${f.fichas != null ? `<ul class="ruled"><li><span>Fichas leídas</span><strong class="num">${f.fichas}</strong></li><li><span>Estudiantes actualizados</span><strong class="num">${f.actualizados}</strong></li><li><span>Sin cambios</span><strong class="num">${f.iguales}</strong></li><li><span>Fichas sin estudiante en la plataforma</span><strong class="num">${f.sinEstudiante}</strong></li></ul>` : ''}
      ${e ? `<div class="option-block"><h3>${ico('table')}Columnas de la hoja «${esc(e.hoja)}»</h3><p class="muted small">${e.filas} fichas. Columnas usadas por la plataforma: ${Object.keys(e.usadas).length}.${e.sinColumnas.length ? ` <strong>No se encontraron estas columnas</strong> (no se sincronizan): ${esc(e.sinColumnas.join(', '))}.` : ' Se encontraron todas.'}</p><details><summary class="small">Ver todos los títulos de columna</summary><p class="small num" style="word-break:break-word">${e.columnas.map(esc).join(' · ')}</p></details></div>` : ''}
    </section>`;
  },
  async fmVerEstado() {
    if (API.demo) return notice({ type: 'info', title: 'Modo de demostración', msg: 'Esto funciona con el servidor real de Apps Script.' });
    const done = ui.busy('Conectando con la planilla de fichas', '');
    try { State.fmEstado = await API.call('fichasEstado'); toast('Conexión correcta'); }
    catch (e) { notice({ type: 'error', title: 'No se pudo conectar', msg: e.message + ' (Si dice acción desconocida, publique de nuevo Code.gs en Apps Script.)' }); }
    finally { done(); this.renderAdmin(); }
  }
});

(() => {
  // Pestaña en Administración
  const r0 = app.renderAdmin;
  app.renderAdmin = function () {
    r0.apply(this, arguments);
    const tabs = el('admin-tabs'); if (!tabs || tabs.querySelector('[data-fm-tab]')) return;
    tabs.insertAdjacentHTML('beforeend', `<button type="button" role="tab" class="tab" data-fm-tab aria-selected="${State.adminTab === 'fichas'}" onclick="app.setAdminTab('fichas')">${ico('link')}Fichas de matrícula</button>`);
    icons();
  };

  // Actualización automática al ingresar (cada 12 horas), sin molestar
  const n0 = app.renderNav;
  app.renderNav = function () {
    const r = n0.apply(this, arguments);
    if (!State.fmAuto && State.currentUser && !API.demo && (hasAccess('editar_fichas') || hasAccess('gestionar_usuarios'))) {
      State.fmAuto = true;
      const ult = Date.parse(Store.get('cm_fichas_sync') || '') || 0;
      if (Date.now() - ult > 12 * 3600 * 1000) setTimeout(() => app.fmSincronizar({ silencioso: true }), 4000);
    }
    return r;
  };
  const lo = app.logout; app.logout = function () { State.fmAuto = false; return lo.apply(this, arguments); };

  // Al guardar el contacto del apoderado, también queda en la ficha de matrícula
  const sc = app.saveContacto;
  app.saveContacto = async function () {
    const id = State.selectedStudentId;
    await sc.apply(this, arguments);
    const s = (State.rawStudents || []).find(x => sameId(x.id, id));
    if (s && s.contacto && s.contacto.actualizadoPor === State.currentUser.name && s.contacto.actualizado === today()) app.fmEmpujar(id, app.fmCamposContacto(s.contacto));
  };

  // Domicilio del estudiante editable en la ficha (queda también en la ficha de matrícula)
  const rc = app.renderContactCard;
  app.renderContactCard = function (s) {
    rc.apply(this, arguments);
    const card = el('contact-card'); if (!card) return;
    const can = hasAccess('editar_fichas') || hasAccess('agregar_entrevistas'), m = s.matricula || {};
    const dir = s.direccion || m.direccion || s.contacto?.direccion || '', com = this.fmComuna(s.comuna || m.comuna || ''), en = FM_COMUNAS.includes(com);
    card.insertAdjacentHTML('beforeend', `<div class="panel__head" style="margin-top:14px"><h2>${ico('home')}Domicilio del estudiante</h2></div><div class="grid-3">
      ${fieldHtml('Dirección (calle, número, población)', `<input id="dom-dir" class="input" value="${esc(dir)}" ${can ? '' : 'readonly'} oninput="this.value=this.value.toUpperCase()">`)}
      ${fieldHtml('Comuna', `<select id="dom-com" class="input" ${can ? '' : 'disabled'} onchange="document.getElementById('dom-otra').hidden=this.value!=='__otra'"><option value="">Sin indicar</option>${FM_COMUNAS.map(c => `<option value="${esc(c)}" ${com === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__otra" ${com && !en ? 'selected' : ''}>Otra (otra provincia o región)…</option></select><input id="dom-otra" class="input" style="margin-top:6px" placeholder="Escriba la comuna" value="${com && !en ? esc(com) : ''}" ${com && !en ? '' : 'hidden'}>`)}
      <div class="field-end">${can ? `<button class="btn btn--primary" onclick="app.fmGuardarDomicilio()">${ico('save')}Guardar domicilio</button>` : ''}</div></div>
      ${m.sincronizado ? `<p class="note">${ico('link')}Datos tomados de la ficha de matrícula (actualizado el ${fmtDate(m.sincronizado)}). Lo que corrija aquí también se actualiza allá.</p>` : ''}`);
    icons();
  };
  Object.assign(app, {
    async fmGuardarDomicilio() {
      const id = State.selectedStudentId, dir = el('dom-dir').value.trim().toUpperCase(); let com = el('dom-com').value; if (com === '__otra') com = (el('dom-otra').value || '').trim().toUpperCase();
      const s = State.rawStudents.find(x => sameId(x.id, id)); if (!s) return;
      try {
        await DB.patch('students', String(id), { direccion: dir, comuna: com, matricula: { ...(s.matricula || {}), direccion: dir, comuna: com } });
        toast('Domicilio guardado'); this.renderStudentDetail();
        this.fmEmpujar(id, { est_direccion: dir, est_comuna: com });
      } catch (e) { toast(e.message, 'error'); }
    }
  });

  // Declaración de accidente escolar: se abre de inmediato y, en segundo plano, se completa con la ficha de matrícula
  const sa = app.segAbrir;
  if (sa) app.segAbrir = function (studentId, nursingId) {
    const r = sa.apply(this, arguments);
    const campos = (typeof SEG_CAMPOS !== 'undefined' ? SEG_CAMPOS : []);
    const antes = {}; campos.forEach(k => { const x = el('sg-' + k); if (x) antes[k] = x.value; });
    this.fmRefrescar(studentId).then(s => {
      if (!s || !el('sg-calle') || !State.seg || !sameId(State.seg.studentId, studentId)) return;
      const n = State.rawNursings.find(x => sameId(x.id, nursingId)), nuevo = this.segDefaults(s, n);
      campos.forEach(k => { const x = el('sg-' + k); if (x && nuevo[k] && x.value === antes[k] && x.value !== nuevo[k] && !['fechaAcc', 'hora', 'circ', 'tipoAcc', 'fechaReg'].includes(k)) x.value = nuevo[k]; });
      const sel = el('sg-comunaRes'), c = nuevo.comunaRes; if (sel && c && sel.value === (antes.comunaRes || sel.value)) { if (FM_COMUNAS.includes(c)) { sel.value = c; el('sg-comunaOtra').hidden = true; } else { sel.value = '__otra'; el('sg-comunaOtra').hidden = false; el('sg-comunaOtra').value = c; } }
    });
    return r;
  };
})();
