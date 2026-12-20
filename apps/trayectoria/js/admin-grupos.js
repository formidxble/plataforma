'use strict';
// =====================================================================
// ADMINISTRACIÓN EN 4 GRUPOS
// Las 19 pestañas de Administración (las agregan distintos módulos) se ordenan en 4 grupos:
// Personas y permisos · Datos e importación · Configuración · Año escolar y respaldo.
// Arriba se elige el grupo y debajo aparecen solo sus pestañas. Cada pestaña sigue siendo el mismo botón
// que crea su módulo (con sus permisos): aquí solo se agrupan y se ocultan las de otros grupos.
// =====================================================================
(function () {
  const GRUPOS = [
    ['personas', 'Personas y permisos', 'users', /^(Funcionarios|Asignar cursos|Acceso a cursos|Profesores jefes|Autorizaciones|Firmas y funciones)/i],
    ['datos', 'Datos e importación', 'file-up', /^(Carga masiva|Traspasar datos|Fichas de matr|Conteo de entrevistas)/i],
    ['config', 'Configuración', 'sliders-horizontal', /^(Variables|Nombre, logos|Normativas|Correos|Metas de entrevistas|Presentaciones)/i],
    ['anio', 'Año escolar y respaldo', 'calendar-range', /^(Año escolar|Respaldo|Almacenamiento)/i]
  ];
  const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const grupoDe = texto => (GRUPOS.find(g => g[3].test(texto)) || GRUPOS[2])[0]; // lo nuevo y desconocido va a Configuración

  function agrupar() {
    const tabs = document.getElementById('admin-tabs');
    if (!tabs) return;
    const botones = [...tabs.querySelectorAll('button.tab')];
    if (botones.length <= 6) { // pocos permisos: se ven todas, sin grupos
      const g0 = document.getElementById('admin-grupos'); if (g0) g0.hidden = true;
      botones.forEach(b => { b.hidden = false; });
      tabs.hidden = false;
      return;
    }
    const info = botones.map(b => ({ b, texto: b.textContent.trim() }));
    info.forEach(x => { x.g = grupoDe(x.texto); });
    const activa = info.find(x => x.b.getAttribute('aria-selected') === 'true');
    const actual = activa ? activa.g : (State.adminGrupo || 'personas');
    State.adminGrupo = actual;

    let g = document.getElementById('admin-grupos');
    if (!g) {
      tabs.insertAdjacentHTML('beforebegin', '<div id="admin-grupos" class="tabs adm-grupos" role="tablist" aria-label="Grupos de administración"></div>');
      g = document.getElementById('admin-grupos');
      g.addEventListener('click', e => {
        const btn = e.target.closest('[data-grupo]');
        if (!btn) return;
        const destino = btn.dataset.grupo;
        const primera = [...document.querySelectorAll('#admin-tabs button.tab')].find(b => grupoDe(b.textContent.trim()) === destino);
        State.adminGrupo = destino;
        if (primera) primera.click();
      });
    }
    g.hidden = false;
    const presentes = GRUPOS.filter(x => info.some(i => i.g === x[0]));
    g.innerHTML = presentes.map(([id, nombre, icono]) => {
      const n = info.filter(i => i.g === id).length;
      return `<button type="button" role="tab" class="tab" data-grupo="${id}" aria-selected="${id === actual}">${ico(icono)}${escH(nombre)}<span class="adm-grupos__n">${n}</span></button>`;
    }).join('');
    info.forEach(x => { x.b.hidden = x.g !== actual; });
    tabs.classList.add('adm-sub');
    tabs.hidden = info.filter(x => x.g === actual).length < 2;
    icons();
  }

  const r0 = app.renderAdmin;
  app.renderAdmin = function () {
    const r = r0.apply(this, arguments);
    try { agrupar(); } catch (e) { console.error('admin-grupos', e); } // si falla, quedan las pestañas de siempre
    return r;
  };
})();
