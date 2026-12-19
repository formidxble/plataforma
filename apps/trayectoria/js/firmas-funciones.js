// =====================================================================
// FIRMANTES POR FUNCIÓN
// - Funciones de UNA sola persona para todo el colegio: director(a), jefe(a) de UTP, coordinador(a) de
//   convivencia educativa y orientador(a).
// - Funciones POR CURSOS (varias personas, cada una con sus cursos): inspectores, coordinadores de ciclo,
//   psicólogos(as) y trabajador(a) social.
// Se asignan una sola vez en Administración → «Firmas y funciones». Desde ahí se completan solos los nombres
// de las firmas en las cartas de compromiso, el reforzamiento y los documentos que se descargan.
// =====================================================================
const FIRMA_FUNCIONES = [
  { k: 'DIRECTORA', t: 'Director(a)', grupo: 'unica', re: /direct(or|ora)\b/i, def: (typeof FIRMANTES !== 'undefined' && FIRMANTES['DIRECTORA']) || '' },
  { k: 'UTP', t: 'Jefe(a) de la Unidad Técnico-Pedagógica (UTP)', grupo: 'unica', re: /\butp\b|t[eé]cnic/i, def: '' },
  { k: 'CONVIVENCIA', t: 'Coordinador(a) de convivencia educativa', grupo: 'unica', re: /convivencia/i, def: (typeof FIRMANTES !== 'undefined' && FIRMANTES['COORDINADORA DE CONVIVENCIA EDUCATIVA']) || '' },
  { k: 'ORIENTADOR', t: 'Orientador(a)', grupo: 'unica', re: /orientador/i, def: '' },
  { k: 'INSPECTOR', t: 'Inspectores(as)', un: 'Inspector(a)', grupo: 'cursos', re: /inspector/i },
  { k: 'COORDINADOR', t: 'Coordinadores(as) de ciclo', un: 'Coordinador(a) de ciclo', grupo: 'cursos', re: /coordina(ci[oó]n|dor(a)?).*(ciclo|medi)/i, ex: /convivencia/i },
  { k: 'PSICOLOGO', t: 'Psicólogos(as)', un: 'Psicólogo(a)', grupo: 'cursos', re: /psic[oó]log/i },
  { k: 'TRABAJADOR_SOCIAL', t: 'Trabajador(a) social', un: 'Trabajador(a) social', grupo: 'cursos', re: /trabajador.{0,3}social|asistente social/i }
];
Object.assign(app, {
  firmaPuedeEditar() { return hasAccess('acceso_total') || hasAccess('configurar_sistema') || hasAccess('gestionar_usuarios'); },
  firmaUsuarios() { return (State.users || []).filter(u => !u.eliminado && u.active !== false); },
  firmaCursos() { const c = ALL_COURSES.filter(k => (State.rawStudents || []).some(s => this.courseNameOf(s) === k)); return c.length ? c : ALL_COURSES.slice(); },
  /** Lo asignado a una función, siempre como lista (las funciones de una persona tienen una sola entrada). */
  firmaEntradas(k) {
    const v = ((State.variables || {}).funcionesFirma || {})[k];
    if (Array.isArray(v)) return v.filter(e => e && (e.userId || e.nombre));
    return v && (v.userId || v.nombre) ? [v] : [];
  },
  firmaResolver(e) {
    if (e.userId) { const u = this.firmaUsuarios().find(x => sameId(x.id, e.userId)); if (u) return { nombre: u.name, email: u.email || '' }; }
    return { nombre: e.nombre || '', email: e.email || '' };
  },
  /** Persona que firma por una función; en las funciones por cursos, la que atiende el curso indicado. */
  firmaPersona(k, curso) {
    const f = FIRMA_FUNCIONES.find(x => x.k === k); if (!f) return { nombre: '', email: '', origen: '' };
    const lista = this.firmaEntradas(k);
    if (f.grupo === 'cursos') {
      const e = lista.find(x => (x.cursos || []).includes(curso)) || lista.find(x => !(x.cursos || []).length);
      if (e) return { ...this.firmaResolver(e), origen: 'asignado' };
      // Sin asignar: solo se adivina si hay un único funcionario con ese cargo
      const cand = this.firmaUsuarios().filter(x => { const t = (x.customRole || x.role || ''); return f.re.test(t) && !(f.ex && f.ex.test(t)); });
      return cand.length === 1 ? { nombre: cand[0].name, email: cand[0].email || '', origen: 'detectado' } : { nombre: '', email: '', origen: '' };
    }
    if (lista[0]) return { ...this.firmaResolver(lista[0]), origen: 'asignado' };
    const u = this.firmaUsuarios().find(x => f.re.test((x.customRole || x.role || '')));
    if (u) return { nombre: u.name, email: u.email || '', origen: 'detectado' };
    return { nombre: f.def || '', email: '', origen: f.def ? 'predeterminado' : '' };
  },
  firmaNombre(k, curso) { return String(this.firmaPersona(k, curso).nombre || '').toUpperCase(); },
  /** Ciclo del curso: primer ciclo (hasta 4° básico), segundo ciclo (5° a 8°) o enseñanza media. */
  firmaCiclo(curso) {
    const c = String(curso || '').toLowerCase();
    if (/medio/.test(c)) return 'MEDIA';
    if (/k[ií]nder|pre|transici|nt\d/.test(c) && !/b[aá]sico/.test(c)) return 'CICLO1';
    const n = parseInt((c.match(/(\d+)/) || [])[1], 10);
    return n >= 5 ? 'CICLO2' : 'CICLO1';
  },

  // ---------------- Administración → Firmas y funciones ----------------
  firmaDraft() {
    if (!State.ffDraft) { const d = {}; FIRMA_FUNCIONES.forEach(f => { const l = this.firmaEntradas(f.k).map(e => ({ userId: e.userId || '', nombre: e.nombre || '', cursos: (e.cursos || []).slice() })); d[f.k] = f.grupo === 'cursos' ? (l.length ? l : [{ userId: '', nombre: '', cursos: [] }]) : [l[0] || { userId: '', nombre: '', cursos: [] }]; }); State.ffDraft = d; }
    return State.ffDraft;
  },
  /** Pasa a la copia de trabajo lo que hay escrito en pantalla. */
  firmaLeer() {
    const d = this.firmaDraft();
    FIRMA_FUNCIONES.forEach(f => d[f.k].forEach((e, i) => {
      const u = el(`ff-u-${f.k}-${i}`), n = el(`ff-n-${f.k}-${i}`); if (!u) return;
      e.userId = u.value || ''; e.nombre = (n.value || '').trim();
      if (f.grupo === 'cursos') e.cursos = [...document.querySelectorAll(`[data-ffc="${f.k}-${i}"]:checked`)].map(c => c.value);
    }));
  },
  firmaAgregar(k) { this.firmaLeer(); this.firmaDraft()[k].push({ userId: '', nombre: '', cursos: [] }); this.renderAdmin(); },
  firmaQuitar(k, i) { this.firmaLeer(); const l = this.firmaDraft()[k]; l.splice(i, 1); if (!l.length) l.push({ userId: '', nombre: '', cursos: [] }); this.renderAdmin(); },
  /** Marca de una vez los cursos de un ciclo (o todos / ninguno) de una persona. */
  firmaMarcar(k, i, cual) {
    document.querySelectorAll(`[data-ffc="${k}-${i}"]`).forEach(c => { c.checked = cual === 'TODOS' ? true : cual === 'NINGUNO' ? false : this.firmaCiclo(c.value) === cual; });
    this.firmaResumenCursos(k, i);
  },
  firmaResumenCursos(k, i) { const n = document.querySelectorAll(`[data-ffc="${k}-${i}"]:checked`).length, s = el(`ff-r-${k}-${i}`); if (s) s.textContent = n ? `${n} curso(s)` : 'Sin cursos: aplica a todos'; },
  admin_firmas() {
    const edit = this.firmaPuedeEditar(), us = this.firmaUsuarios().slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'es')), d = this.firmaDraft(), cursos = this.firmaCursos();
    const sel = (f, e, i) => `<select class="input" id="ff-u-${f.k}-${i}" ${edit ? '' : 'disabled'}><option value="">Elegir funcionario(a)…</option>${us.map(u => `<option value="${esc(String(u.id))}" ${sameId(u.id, e.userId) ? 'selected' : ''}>${esc(u.name)}${u.customRole ? ' · ' + esc(u.customRole) : ''}</option>`).join('')}</select>`;
    const nom = (f, e, i) => `<input class="input" id="ff-n-${f.k}-${i}" value="${esc(e.nombre || '')}" placeholder="O escriba el nombre" ${edit ? '' : 'disabled'}>`;
    const unicas = FIRMA_FUNCIONES.filter(f => f.grupo === 'unica').map(f => { const e = d[f.k][0], p = this.firmaPersona(f.k);
      return `<tr><td><strong>${esc(f.t)}</strong></td><td>${sel(f, e, 0)}</td><td>${nom(f, e, 0)}</td><td class="small">${p.nombre ? `<strong>${esc(p.nombre)}</strong><span class="cell-sub">${esc(p.email || 'sin correo')} · ${p.origen === 'asignado' ? 'asignado' : p.origen === 'detectado' ? 'detectado por su cargo' : 'predeterminado'}</span>` : '<span class="muted">Sin asignar</span>'}</td></tr>`; }).join('');
    const porCursos = FIRMA_FUNCIONES.filter(f => f.grupo === 'cursos').map(f => {
      const usados = new Map(); d[f.k].forEach((e, i) => (e.cursos || []).forEach(c => usados.set(c, (usados.get(c) || 0) + 1)));
      const sinAsignar = cursos.filter(c => !usados.has(c)), dobles = cursos.filter(c => usados.get(c) > 1);
      const entradas = d[f.k].map((e, i) => `<div class="ff-entry"><div class="ff-entry__top">${sel(f, e, i)}${nom(f, e, i)}${edit ? `<button type="button" class="icon-btn icon-btn--danger" title="Quitar a esta persona" aria-label="Quitar a esta persona" onclick="app.firmaQuitar(${jsq(f.k)}, ${i})">${ico('trash-2')}</button>` : ''}</div>
        <details class="subpanel"><summary><strong>Cursos que atiende:</strong> <span id="ff-r-${f.k}-${i}">${(e.cursos || []).length ? (e.cursos || []).length + ' curso(s)' : 'Sin cursos: aplica a todos'}</span></summary>
          ${edit ? `<div class="row-actions"><button type="button" class="btn btn--sm" onclick="app.firmaMarcar(${jsq(f.k)}, ${i}, 'CICLO1')">Pre-kínder a 4° básico</button><button type="button" class="btn btn--sm" onclick="app.firmaMarcar(${jsq(f.k)}, ${i}, 'CICLO2')">5° a 8° básico</button><button type="button" class="btn btn--sm" onclick="app.firmaMarcar(${jsq(f.k)}, ${i}, 'MEDIA')">Enseñanza media</button><button type="button" class="btn btn--sm" onclick="app.firmaMarcar(${jsq(f.k)}, ${i}, 'TODOS')">Todos</button><button type="button" class="btn btn--sm" onclick="app.firmaMarcar(${jsq(f.k)}, ${i}, 'NINGUNO')">Ninguno</button></div>` : ''}
          <div class="ff-cursos">${cursos.map(c => `<label class="check"><input type="checkbox" data-ffc="${f.k}-${i}" value="${esc(c)}" ${(e.cursos || []).includes(c) ? 'checked' : ''} ${edit ? '' : 'disabled'} onchange="app.firmaResumenCursos(${jsq(f.k)}, ${i})"><span>${esc(c)}</span></label>`).join('')}</div></details></div>`).join('');
      return `<section class="panel"><div class="panel__head"><h2>${esc(f.t)}</h2><span class="muted small">Cada persona firma solo los cursos que atiende</span></div>${entradas}
        ${edit ? `<div class="row-actions"><button type="button" class="btn btn--sm" onclick="app.firmaAgregar(${jsq(f.k)})">${ico('user-plus')}Agregar otra persona</button></div>` : ''}
        ${dobles.length ? `<p class="note" data-tone="warn">${ico('alert-triangle')}<span>Estos cursos están con dos personas: ${esc(dobles.join(', '))}. Se usará la primera.</span></p>` : ''}
        ${sinAsignar.length && d[f.k].some(e => (e.cursos || []).length) ? `<p class="note">${ico('info')}<span>Cursos sin ${esc(f.un.toLowerCase())}: ${esc(sinAsignar.join(', '))}. En sus documentos la firma queda para escribir a mano.</span></p>` : ''}</section>`; }).join('');
    return `<section class="panel"><div class="panel__head"><h2>${ico('signature')}Firmas y funciones</h2></div>
      <p class="muted">Asigne una sola vez quién firma. Los nombres se completan solos en las <strong>cartas de compromiso, el reforzamiento y los documentos que se descargan</strong>: la persona solo firma, no hay que volver a escribir su nombre.</p>
      <p class="note">${ico('info')}<span>Los funcionarios y sus correos son los ya ingresados en «Funcionarios». El profesor jefe de cada curso se asigna en «Profesores jefes y PIE».</span></p></section>
      <section class="panel"><div class="panel__head"><h2>Una sola persona para todo el colegio</h2></div><div class="table-wrap"><table class="table table--dense"><thead><tr><th>Función</th><th>Funcionario(a)</th><th>O nombre escrito</th><th>Se usará</th></tr></thead><tbody>${unicas}</tbody></table></div></section>
      ${porCursos}
      ${edit ? `<div class="row-actions"><button type="button" class="btn btn--primary" onclick="app.firmaGuardar()">${ico('save')}Guardar firmantes</button></div>` : '<p class="muted small">Solo la administración puede cambiar las asignaciones.</p>'}`;
  },
  async firmaGuardar() {
    this.firmaLeer(); const d = this.firmaDraft(), map = {};
    FIRMA_FUNCIONES.forEach(f => { const l = d[f.k].filter(e => e.userId || e.nombre).map(e => ({ userId: e.userId, nombre: e.nombre, cursos: f.grupo === 'cursos' ? (e.cursos || []) : [] })); if (!l.length) return; map[f.k] = f.grupo === 'cursos' ? l : l[0]; });
    try { await DB.saveVars({ funcionesFirma: map }); State.ffDraft = null; toast('Firmantes guardados'); this.render(); } catch (e) { toast(e.message, 'error'); }
  }
});
(() => {
  // Los documentos con firmas usan a las personas asignadas (según el curso del estudiante)
  const cd0 = app.cfDatos;
  if (cd0) app.cfDatos = function () {
    const D = cd0.apply(this, arguments), cur = D.CURSO, ciclo = this.firmaCiclo(cur), cord = this.firmaPersona('COORDINADOR', cur);
    const etiqueta = { CICLO1: 'Coordinación primer ciclo', CICLO2: 'Coordinación segundo ciclo', MEDIA: 'Coordinación enseñanza media' }[ciclo];
    Object.assign(D, { FIRMA_ESTUDIANTE: D.ESTUDIANTE, FIRMA_APODERADO: D.APODERADO, FIRMA_DIRECCION: this.firmaNombre('DIRECTORA'), FIRMA_UTP: this.firmaNombre('UTP'), FIRMA_CONVIVENCIA: this.firmaNombre('CONVIVENCIA'), FIRMA_ORIENTADOR: this.firmaNombre('ORIENTADOR'),
      FIRMA_INSPECTOR: this.firmaNombre('INSPECTOR', cur), FIRMA_COORDINACION: String(cord.nombre || '').toUpperCase(), FIRMA_PSICOLOGO: this.firmaNombre('PSICOLOGO', cur), FIRMA_TRABAJADOR_SOCIAL: this.firmaNombre('TRABAJADOR_SOCIAL', cur),
      PROFESIONAL_GESTIONA: etiqueta + (cord.nombre ? ' · ' + String(cord.nombre).toUpperCase() : '') });
    return D;
  };
  // Pestaña «Firmas y funciones» en Administración
  const r0 = app.renderAdmin;
  app.renderAdmin = function () {
    r0.apply(this, arguments);
    const tabs = el('admin-tabs'); if (!tabs) return;
    tabs.insertAdjacentHTML('beforeend', `<button type="button" role="tab" class="tab" aria-selected="${State.adminTab === 'firmas'}" onclick="app.setAdminTab('firmas')">${ico('signature')}Firmas y funciones</button>`);
    icons();
  };
})();
