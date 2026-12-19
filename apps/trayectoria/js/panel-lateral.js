// =====================================================================
// PANEL LATERAL: la tarjeta de la persona (nombre, «Mi clave» y «Cerrar sesión») ocupaba mucho espacio.
// Ahora va compacta (una sola línea con íconos) y se puede ampliar con la flecha para ver el perfil,
// la versión y la autoría. Así el menú tiene más espacio. Se recuerda la última elección.
// =====================================================================
(() => {
  const K = 'cm_side_compacto';
  const compacto = () => { try { return localStorage.getItem(K) !== 'no'; } catch (e) { return true; } };
  function aplicar() {
    const su = document.querySelector('.side__user'); if (!su) return;
    const c = compacto(); su.dataset.compacto = c ? '1' : '0';
    const acc = su.querySelector('.who__actions'); if (!acc) return;
    su.querySelectorAll('.side-btn:not(.side-user-toggle)').forEach(x => { if (!x.title) x.title = x.textContent.trim(); x.setAttribute('aria-label', x.title); });
    let b = su.querySelector('.side-user-toggle');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = 'side-btn side-user-toggle';
      b.addEventListener('click', () => { try { localStorage.setItem(K, compacto() ? 'no' : 'si'); } catch (e) { /* sin almacenamiento */ } aplicar(); });
      acc.appendChild(b);
    }
    const t = c ? 'Ampliar: perfil, versión y autoría' : 'Reducir esta tarjeta';
    b.title = t; b.setAttribute('aria-label', t); b.setAttribute('aria-expanded', String(!c));
    b.innerHTML = `<i data-lucide="${c ? 'chevron-up' : 'chevron-down'}" class="ico" aria-hidden="true"></i>`;
    if (window.icons) icons();
    // El nombre completo y el perfil quedan en la ayuda emergente cuando la tarjeta está reducida
    const nom = document.getElementById('user-name'), rol = document.getElementById('user-role');
    if (nom && rol && c) nom.title = `${nom.textContent} · ${rol.textContent.trim()}`;
  }
  const r0 = app.renderNav;
  if (r0) app.renderNav = function () { const r = r0.apply(this, arguments); aplicar(); return r; };
  aplicar();
  document.addEventListener('DOMContentLoaded', aplicar);
})();
