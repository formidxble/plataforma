'use strict';
// =====================================================================
// MENÚ SUPERIOR (mismo modelo que Gestión): 6 secciones en píldoras y, debajo, las opciones de la sección activa.
// Se arma a partir del menú lateral que ya calcula app.renderNav (filtrado por permisos y con las opciones que
// agregan otros módulos). Ese menú queda en la página, oculto, y cada opción de arriba usa su mismo botón:
// así no se repite la lógica de permisos ni de navegación.
// =====================================================================
(function () {
  const SECCIONES = [
    ['inicio', 'Inicio', 'house', [/navigate\('(dashboard|mine)'\)/, /acuMostrar/, /calAbrir/]],
    ['estudiantes', 'Estudiantes', 'users', [/navigate\('(courses|fichas_sin_curso|alerts|sin_reportes|pie)'\)/]],
    ['registrar', 'Registrar', 'clipboard-pen', [/navigate\('(quick|asistencia|enfermeria|entrevistas_reg|cartas_fmt|evaluacion_pre)'\)/]],
    ['cursos', 'Cursos', 'school', [/openCoursePicker/, /navigate\('(consejo|course_summary|reuniones)'\)/]],
    ['informes', 'Informes', 'printer', [/navigate\('(reportes|presentaciones|audit)'\)/, /openStaffReportModal/]],
    ['admin', 'Administración', 'settings', [/navigate\('(admin|cargas)'\)/]]
  ];
  // Orden dentro de cada sección: primero lo más usado
  const ORDEN = ["'dashboard'", "'mine'", 'acuMostrar', 'calAbrir', "'courses'", "'alerts'", "'sin_reportes'", "'pie'", "'fichas_sin_curso'",
    "'quick'", "'asistencia'", "'enfermeria'", "'entrevistas_reg'", "'cartas_fmt'", "'evaluacion_pre'",
    "'traspaso'", "'riesgos'", "'dia'", "'consejo'", "'reuniones'", "'course_summary'",
    "'reportes'", 'openStaffReportModal', "'presentaciones'", "'audit'", "'admin'", "'cargas'"];
  const rango = accion => { const i = ORDEN.findIndex(k => accion.includes(k)); return i < 0 ? 99 : i; };
  const PLANO = 6; // con pocas opciones (p. ej. registro rápido) se muestran todas arriba, sin secciones
  const seccionDe = accion => { const s = SECCIONES.find(x => x[3].some(r => r.test(accion))); return s ? s[0] : null; };
  const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function leerMenu() {
    const nav = document.getElementById('nav-menu');
    if (!nav) return [];
    let previa = 'inicio';
    return [...nav.querySelectorAll('button.nav__item')].map((b, i) => {
      const accion = b.getAttribute('onclick') || '';
      const sec = seccionDe(accion) || previa; // lo que agrega otro módulo queda junto a la opción que lo antecede
      previa = sec;
      const cuenta = b.querySelector('i, .nav__badge, .badge, [class*="cuenta"], [class*="count"]');
      return {
        i, b, accion, sec,
        texto: (b.querySelector('span') || b).textContent.trim(),
        actual: b.getAttribute('aria-current') === 'page',
        icono: (b.querySelector('svg') || {}).outerHTML || '',
        cuenta: cuenta && /^\d+$/.test(cuenta.textContent.trim()) ? cuenta.textContent.trim() : ''
      };
    });
  }

  function asegurarEstructura() {
    const main = document.getElementById('main');
    if (!main) return null;
    let bar = document.getElementById('tbar');
    if (!bar) {
      main.insertAdjacentHTML('afterbegin', `<header id="tbar" class="tbar no-print"><div class="tbar__fila">
        <div class="tbar__marca"><img id="tbar-logo" alt="" hidden><b id="tbar-nombre"></b></div>
        <nav id="tbar-nav" class="tbar__nav" aria-label="Secciones"></nav>
        <div class="tbar__herr" id="tbar-herr"></div>
      </div></header><div id="subbar" class="subbar no-print" hidden><div class="subbar__fila" id="subbar-fila" role="tablist" aria-label="Opciones de la sección"></div></div>`);
      bar = document.getElementById('tbar');
      bar.addEventListener('click', clic);
      document.getElementById('subbar').addEventListener('click', clic);
      document.addEventListener('click', e => { const m = document.getElementById('tbar-menu'); if (m && !m.hidden && !e.target.closest('#tbar-menu, [data-tbar="yo"]')) m.hidden = true; });
    }
    return bar;
  }

  let items = [], ordenadas = [];
  function clic(e) {
    const t = e.target.closest('[data-tbar]');
    if (!t) return;
    const k = t.dataset.tbar;
    if (k === 'sec') {
      const de = ordenadas.filter(x => x.sec === t.dataset.sec);
      State.menuSeccion = t.dataset.sec;
      const ir = de.find(x => x.actual) || de[0];
      if (ir) ir.b.click();
      armar();
    } else if (k === 'item') {
      const it = items[+t.dataset.i];
      if (it) { State.menuSeccion = it.sec; it.b.click(); }
      armar();
    } else if (k === 'manual') app.abrirManual && app.abrirManual();
    else if (k === 'yo') { const m = document.getElementById('tbar-menu'); if (m) m.hidden = !m.hidden; }
    else if (k === 'salir') app.logout && app.logout();
  }

  function armar() {
    const u = State.currentUser;
    const bar = asegurarEstructura();
    if (!bar) return;
    document.body.classList.toggle('tbar-on', !!u);
    bar.hidden = !u;
    const sub = document.getElementById('subbar');
    if (!u) { sub.hidden = true; return; }

    const marca = app.brand ? app.brand() : { name: 'Trayectoria Escolar' };
    document.getElementById('tbar-nombre').textContent = marca.name || 'Trayectoria Escolar';
    const logoLat = document.querySelector('.side .brand__logo');
    const logo = document.getElementById('tbar-logo');
    if (logoLat && logoLat.getAttribute('src')) { logo.src = logoLat.getAttribute('src'); logo.hidden = false; }

    items = leerMenu();
    const manual = items.find(x => /abrirManual/.test(x.accion));
    const opciones = items.filter(x => x !== manual).sort((a, b) => (rango(a.accion) - rango(b.accion)) || (a.i - b.i));
    ordenadas = opciones;
    const actual = opciones.find(x => x.actual);
    const plano = opciones.length <= PLANO;
    let sec = actual ? actual.sec : (State.menuSeccion || 'inicio');
    if (!opciones.some(x => x.sec === sec)) sec = (opciones[0] || {}).sec || 'inicio';

    const nav = document.getElementById('tbar-nav');
    if (plano) {
      nav.innerHTML = opciones.map(x => `<button type="button" class="tbar__pill" data-tbar="item" data-i="${x.i}" ${x.actual ? 'aria-current="page"' : ''}>${x.icono}<span>${escH(x.texto)}</span>${x.cuenta ? `<i class="cuenta">${escH(x.cuenta)}</i>` : ''}</button>`).join('');
      sub.hidden = true;
    } else {
      nav.innerHTML = SECCIONES.filter(s => opciones.some(x => x.sec === s[0])).map(([id, nombre, icono]) => {
        const n = opciones.filter(x => x.sec === id).reduce((a, x) => a + (Number(x.cuenta) || 0), 0);
        return `<button type="button" class="tbar__pill" data-tbar="sec" data-sec="${id}" ${id === sec ? 'aria-current="page"' : ''}>${typeof ico === 'function' ? ico(icono) : ''}<span>${nombre}</span>${n ? `<i class="cuenta">${n > 99 ? '99+' : n}</i>` : ''}</button>`;
      }).join('');
      const de = opciones.filter(x => x.sec === sec);
      document.getElementById('subbar-fila').innerHTML = de.map(x => `<button type="button" class="subbar__item" role="tab" data-tbar="item" data-i="${x.i}" ${x.actual ? 'aria-current="page" aria-selected="true"' : 'aria-selected="false"'}>${x.icono}<span>${escH(x.texto)}</span>${x.cuenta ? `<i class="cuenta">${escH(x.cuenta)}</i>` : ''}</button>`).join('');
      sub.hidden = de.length < 2; // una sección con una sola opción no necesita segunda barra
    }

    const herr = document.getElementById('tbar-herr');
    if (!herr.dataset.listo) {
      herr.innerHTML = `<button type="button" class="icon-btn" data-tbar="manual" title="Manual de uso" aria-label="Manual de uso">${typeof ico === 'function' ? ico('circle-help') : '?'}</button>
        <button type="button" class="tbar__yo" data-tbar="yo" aria-haspopup="true"><span class="avatar" id="tbar-avatar"></span><span id="tbar-quien"></span></button>
        <div id="tbar-menu" class="tbar__menu" hidden><p><strong id="tbar-menu-nombre"></strong><span id="tbar-menu-rol"></span></p><p id="tbar-menu-correo"></p><button type="button" class="btn" data-tbar="salir">${typeof ico === 'function' ? ico('log-out') : ''}Cerrar sesión</button></div>`;
      herr.dataset.listo = '1';
    }
    // El buscador (buscador.js) se monta en el menú lateral: se trae a la barra, con sus eventos
    const bus = document.getElementById('bus');
    if (bus && bus.parentElement !== herr) herr.insertBefore(bus, herr.firstChild);
    document.getElementById('tbar-avatar').textContent = (u.name || '?').charAt(0).toUpperCase();
    document.getElementById('tbar-quien').textContent = (u.name || '').split(' ')[0];
    document.getElementById('tbar-menu-nombre').textContent = u.name || '';
    document.getElementById('tbar-menu-rol').textContent = [u.role, u.customRole].filter(Boolean).join(' · ');
    document.getElementById('tbar-menu-correo').textContent = u.email || '';
    if (typeof icons === 'function') icons();
  }

  const r0 = app.renderNav;
  app.renderNav = function () { const r = r0.apply(this, arguments); try { armar(); } catch (e) { console.error('menú superior', e); } return r; };
  const s0 = app.sessionExpired;
  if (s0) app.sessionExpired = function () { const r = s0.apply(this, arguments); armar(); return r; };
  Object.assign(app, { armarMenuSuperior: armar });
})();
