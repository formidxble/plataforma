// Utilidades de interfaz: escape, modales DOM (sin alert/confirm: iframe-safe), toasts y arrastre táctil.
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Texto escapado con los enlaces (http/https) convertidos en links que abren en otra pestaña. */
export const conEnlaces = s => esc(s).replace(/https?:\/\/[^\s<>"']+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u.length > 48 ? u.slice(0, 45) + '…' : u}</a>`);
export const detalleHTML = (its, textoFn) => its && its.length ? `<div class="det">${its.map(i => i.sub !== undefined ? `<div class="dsub">${esc(i.sub)}</div>` : `<div class="dit">${i.hora ? `<b>${esc(i.hora.replace('-', '–'))}</b> ` : ''}${esc(textoFn(i))}</div>`).join('')}</div>` : '';
export const $ = (s, r = document) => r.querySelector(s);
export const ICON = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', left: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', right: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>', arrow: '<svg viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>', check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>', mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 8l9 6 9-6"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path d="M7 18a4 4 0 010-8 6 6 0 0111.5 1.5A3.5 3.5 0 0118 18z"/></svg>', alert: '<svg viewBox="0 0 24 24"><path d="M12 4l9 16H3zM12 10v4M12 17v.5"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v9H4z"/></svg>', week: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M9 5v14M15 5v14"/></svg>',
  grid: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>',
  gantt: '<svg viewBox="0 0 24 24"><path d="M4 6h9M8 12h10M6 18h7"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  inbox: '<svg viewBox="0 0 24 24"><path d="M4 13l2.5-7h11L20 13v6H4z"/><path d="M4 13h4.5l1.5 2.5h4l1.5-2.5H20"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  repeat: '<svg viewBox="0 0 24 24"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
  door: '<svg viewBox="0 0 24 24"><path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h20"/><path d="M13 20V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16"/><path d="M10 12h.01"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg>',
  med: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>',
  wrench: '<svg viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  chevL: '<svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>',
  chevR: '<svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>'
};
export const ic = n => `<span class="ic">${ICON[n] || ''}</span>`;

let toastT;
export function toast(msg, tipo, accion) { // accion = [etiqueta, data-a]: botón dentro del aviso (p. ej. Deshacer)
  const t = $('#toast'); t.textContent = msg; if (accion) { const b = document.createElement('button'); b.textContent = accion[0]; b.dataset.a = accion[1]; t.appendChild(b); }
  t.className = 'toast show ' + (tipo || '') + (accion ? ' act' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.className = 'toast', accion ? 7000 : 3800); }

/** Modal genérico. `body` es HTML ya escapado. Devuelve el elemento; se cierra con cerrarModal(). */
export function modal(titulo, body, pie, ancho) {
  cerrarModal();
  const r = $('#modal-root');
  r.innerHTML = `<div class="ovl" data-a="cerrar-ovl"><div class="modal ${ancho || ''}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
    <div class="mhead"><h2>${esc(titulo)}</h2><button class="ibtn" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></div>
    <div class="mbody">${body}</div>${pie ? `<div class="mfoot">${pie}</div>` : ''}</div></div>`;
  const f = r.querySelector('input:not([type=hidden]),select,textarea'); if (f && matchMedia('(pointer:fine)').matches) f.focus();
  return r.firstElementChild;
}
export function cerrarModal() { $('#modal-root').innerHTML = ''; }

/** Campos de formulario declarativos. */
export function campos(fs, val) {
  return fs.map(f => {
    const v = val[f.k] == null ? '' : val[f.k], a = `name="${f.k}" id="f_${f.k}" ${f.req ? 'required' : ''}`;
    let c;
    if (f.type === 'select') c = `<select ${a}>${f.options.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return o.group ? `<optgroup label="${esc(o.group)}">${o.items.map(([x, y]) => `<option value="${esc(x)}" ${String(x) === String(v) ? 'selected' : ''}>${esc(y)}</option>`).join('')}</optgroup>` : `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`; }).join('')}</select>`;
    else if (f.type === 'check') c = `<label class="chk"><input type="checkbox" name="${f.k}" value="SI" ${v === 'SI' ? 'checked' : ''}><span>${esc(f.texto || '')}</span></label>`;
    else if (f.type === 'multi') { const sel = String(v).split(',').map(x => x.trim()); c = `<div class="multi" role="group" aria-label="${esc(f.label || '')}">${f.options.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<label class="mchip"><input type="checkbox" data-multi="${f.k}" value="${esc(ov)}" ${sel.includes(String(ov)) ? 'checked' : ''}><span>${esc(ol)}</span></label>`; }).join('')}</div>`; }
    else if (f.type === 'seg') c = `<div class="seg">${f.options.map(([ov, ol]) => `<label><input type="radio" name="${f.k}" value="${esc(ov)}" ${String(ov) === String(v) ? 'checked' : ''}><span>${esc(ol)}</span></label>`).join('')}</div>`;
    else if (f.type === 'textarea') c = `<textarea ${a} rows="3" maxlength="1500">${esc(v)}</textarea>`;
    else c = `<input ${a} type="${f.type || 'text'}" value="${esc(v)}" maxlength="${f.max || 200}" ${f.list ? `list="${f.list}"` : ''} ${f.ph ? `placeholder="${esc(f.ph)}"` : ''} autocomplete="off">`;
    return `<div class="fld ${f.w || ''}">${f.label ? `<label for="f_${f.k}">${esc(f.label)}</label>` : ''}${c}${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</div>`;
  }).join('');
}
export function leerForm(root) { const o = {}; for (const el of root.querySelectorAll('[data-multi]')) { const k = el.dataset.multi; o[k] = o[k] || ''; if (el.checked) o[k] = o[k] ? o[k] + ',' + el.value : el.value; } for (const el of root.querySelectorAll('[name]')) { if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; } else if (el.type === 'checkbox') o[el.name] = el.checked ? 'SI' : 'NO'; else o[el.name] = el.value.trim(); } return o; }

/** Arrastrar y soltar con Pointer Events: funciona con mouse y con dedo (pulsación larga). */
export function initDrag(onDrop) {
  let st = null, ghost = null, over = null, tragar = false, vy = 0, rafS = 0, ult = null;
  // Desplazamiento automático: al acercar el elemento al borde superior o inferior, la página avanza sola.
  const auto = () => { rafS = 0; if (!st || !st.active || !vy) return; window.scrollBy(0, vy); if (ult) { const d = destino(ult[0], ult[1]); if (d !== over) { if (over) over.classList.remove('dropover'); over = d; if (over) over.classList.add('dropover'); } } rafS = requestAnimationFrame(auto); };
  const fin = () => { vy = 0; ult = null; if (st) clearTimeout(st.t); if (ghost) ghost.remove(); if (over) over.classList.remove('dropover'); if (st && st.el) st.el.classList.remove('dragging'); document.body.classList.remove('arrastrando'); st = ghost = over = null; };
  const start = () => {
    st.active = true; st.el.classList.add('dragging'); document.body.classList.add('arrastrando');
    ghost = st.el.cloneNode(true); ghost.classList.add('drag-ghost'); ghost.style.width = st.el.offsetWidth + 'px'; document.body.appendChild(ghost); pos(st.x, st.y);
    if (st.touch && navigator.vibrate) navigator.vibrate(12);
  };
  const pos = (x, y) => { ghost.style.transform = `translate(${x + 10}px,${y + 10}px)`; };
  const destino = (x, y) => { ghost.style.display = 'none'; const el = document.elementFromPoint(x, y); ghost.style.display = ''; return el && el.closest('[data-drop]'); };
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest('[data-drag]'); if (!el || e.button) return;
    st = { el, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', active: false };
    if (st.touch) st.t = setTimeout(() => st && start(), 380);
  });
  document.addEventListener('pointermove', e => {
    if (!st) return;
    if (!st.active) { if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > 8) { if (st.touch) fin(); else start(); } if (!st || !st.active) return; }
    pos(e.clientX, e.clientY); ult = [e.clientX, e.clientY];
    const B = 70, h = window.innerHeight; vy = e.clientY < B ? -Math.ceil((B - e.clientY) / 4) : e.clientY > h - B ? Math.ceil((e.clientY - (h - B)) / 4) : 0;
    if (vy && !rafS) rafS = requestAnimationFrame(auto);
    const d = destino(e.clientX, e.clientY); if (d !== over) { if (over) over.classList.remove('dropover'); over = d; if (over) over.classList.add('dropover'); }
  });
  document.addEventListener('touchmove', e => { if (st && st.active) e.preventDefault(); }, { passive: false });
  document.addEventListener('pointerup', e => {
    if (!st) return; const s = st, d = s.active && destino(e.clientX, e.clientY); const activo = s.active; fin();
    if (activo) { tragar = true; setTimeout(() => tragar = false, 60); if (d) onDrop(s.el.dataset.drag, d.dataset.drop); }
  });
  document.addEventListener('pointercancel', fin);
  document.addEventListener('click', e => { if (tragar) { e.stopPropagation(); e.preventDefault(); tragar = false; } }, true);
  document.addEventListener('contextmenu', e => { if (st && st.touch) e.preventDefault(); });
}
export async function copiar(texto, html) {
  try {
    if (html && window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })]);
    else await navigator.clipboard.writeText(texto);
    toast('Copiado al portapapeles', 'ok');
  } catch { // dentro de algunos iframes el portapapeles está bloqueado: se selecciona el texto para copiar a mano
    const ta = document.querySelector('.mbody textarea'); if (ta) { ta.focus(); ta.select(); try { document.execCommand('copy'); toast('Copiado', 'ok'); return; } catch { } }
    toast('Selecciona el texto y cópialo manualmente');
  }
}
