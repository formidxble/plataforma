// Almacén de datos: persistencia local inmediata (RF-5.3) + sincronización verificada por filas con Google Sheets.
const CFG = window.SIG_CONFIG || {};
export const TABLES = ['semanas', 'eventos', 'ausencias', 'funcionarios', 'cursos', 'espacios', 'bloques', 'matriz', 'proyectos', 'tareas', 'reservas', 'suspensiones', 'solicitudes'];
// Dos formas de conectarse a la Hoja de Google:
//  · App servida por el propio Apps Script (google.script.run): Google identifica la cuenta del colegio; no requiere Google Cloud.
//  · App en GitHub Pages + API_URL y GOOGLE_CLIENT_ID (requiere un ID de cliente OAuth en Google Cloud).
export const modoGAS = !!(window.google && google.script && google.script.run);
export const nube = modoGAS || !!(CFG.API_URL && CFG.GOOGLE_CLIENT_ID);
const syncTimeout = () => Number((window.SIG_CONFIG || CFG).SYNC_TIMEOUT_MS) || 35000;
const debounceMs = () => { const v = (window.SIG_CONFIG || CFG).DEBOUNCE_MS; return v != null ? Number(v) : 300; };
const llamarGAS = cuerpo => new Promise((ok, no) => {
  let done = false;
  const tid = setTimeout(() => { if (!done) { done = true; no(new Error('TIMEOUT')); } }, syncTimeout());
  google.script.run
    .withSuccessHandler(r => { if (done) return; done = true; clearTimeout(tid); try { ok(JSON.parse(r)); } catch (e) { no(e); } })
    .withFailureHandler(e => { if (done) return; done = true; clearTimeout(tid); no(e); })
    .api(cuerpo);
});
async function llamarHTTP(payload, extraOpts = {}) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const tid = ctrl ? setTimeout(() => ctrl.abort(), syncTimeout()) : 0;
  try {
    const res = await fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      ...(ctrl ? { signal: ctrl.signal } : {}),
      ...extraOpts
    });
    if (res.ok === false) throw new Error('HTTP_' + res.status);
    return await res.json();
  } finally {
    if (tid) clearTimeout(tid);
  }
}
const K = 'sigutp:';
const db = {}, idx = {};
let outbox = [], rechazados = [], historial = [], rev = 0, listeners = [], guardadoListeners = [], timer = null, syncing = false, retryMs = 5000;
function ls_get(k, d) { try { const v = localStorage.getItem('sigutp:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }
export const estado = { sync: nube ? 'pendiente' : 'local', error: '', rol: nube ? '' : 'admin', email: '', yo: ls_get('yo', ''), ultima: 0, rev: 0, verificado: null, lsError: false, editadoLocal: false, ultimoGuardado: null, pendDesde: 0, authCode: 0, loginUrl: '' };

const ls = {
  get(k, d) { try { const v = localStorage.getItem(K + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) {
    try { localStorage.setItem(K + k, JSON.stringify(v)); return true; }
    catch (e) {
      estado.lsError = true;
      estado.error = 'No se pudo guardar en este dispositivo (almacenamiento lleno o bloqueado). Mantén esta pestaña abierta hasta que aparezca «Sincronizado».';
      return false;
    }
  }
};

export function uid(p) { const a = new Uint8Array(6); crypto.getRandomValues(a); return p + '-' + Date.now().toString(36) + Array.from(a, x => x.toString(16).padStart(2, '0')).join('').slice(0, 6); }
const tabId = uid('tab');
const normOp = o => o && o.opId && o.ts ? o : { ...o, opId: (o && o.opId) || uid('op'), ts: (o && o.ts) || Date.now() };
function mergeOutbox(a, b) {
  const m = new Map();
  for (const r of (a || [])) { const o = normOp(r); if (o && o.t && o.id) m.set(o.t + '|' + o.id, o); }
  for (const r of (b || [])) {
    const o = normOp(r);
    if (!o || !o.t || !o.id) continue;
    const k = o.t + '|' + o.id, prev = m.get(k);
    if (!prev || (o.ts || 0) >= (prev.ts || 0)) m.set(k, o);
  }
  return [...m.values()];
}
function guardarOutbox() { if (ls.set('outbox', outbox)) estado.lsError = false; }
function guardarRechazados() { ls.set('rechazados', rechazados); }
function registrarHistorial(count, tablas, revNum, verificado) {
  historial = [{ ts: Date.now(), count, tablas, rev: revNum, verificado }, ...historial].slice(0, 30);
  ls.set('hist', historial);
}

export function cargarLocal() {
  for (const t of TABLES) { db[t] = ls.get('t:' + t, []); idx[t] = null; }
  db.cumpleanos = ls.get('t:cumpleanos', []); idx.cumpleanos = null; // compatibilidad temporal antes de migrar 09_Cumpleanos → 04_Funcionarios
  outbox = ls.get('outbox', []).map(normOp);
  rechazados = ls.get('rechazados', []);
  historial = ls.get('hist', []);
  rev = ls.get('rev', 0);
  // Primera conexión a la nube: manda la Hoja de Google. Lo acumulado en modo local no se sube (podría pisar datos más nuevos).
  if (nube && !ls.get('nube-ok', false)) { outbox = []; rev = 0; ls.set('outbox', []); ls.set('rev', 0); ls.set('nube-ok', true); }
  // Al abrir, descarga la Hoja completa si la última descarga completa tiene más de 20 minutos: así llegan también las filas
  // agregadas directamente en la planilla (cargas masivas) aunque no se haya notado el cambio. Lo pendiente de subir se conserva.
  if (nube && Date.now() - ls.get('completa', 0) > 12e5) { rev = 0; ls.set('rev', 0); }
  estado.rev = rev;
  estado.pendDesde = outbox.length ? Math.min(...outbox.map(o => o.ts || Date.now())) : 0;
  if (nube && outbox.length > 0) estado.sync = 'pendiente';
}
function index(t) { if (!idx[t]) { idx[t] = new Map(); for (const r of db[t]) idx[t].set(r.id, r); } return idx[t]; }
function persist(t) { ls.set('t:' + t, db[t]); }
function emit() { for (const f of listeners) f(); }
function emitGuardado(g) { for (const f of guardadoListeners) f(g); }
export function onChange(f) { listeners.push(f); }
export function onGuardado(f) { guardadoListeners.push(f); }
export const all = t => db[t] || [];
export const get = (t, id) => (id == null || id === '') ? undefined : index(t).get(id);
export const puedeEditar = () => estado.rol === 'admin' || estado.rol === 'editor';
export const esDocente = () => estado.rol === 'docente';
// Los docentes solo pueden escribir reservas de espacios y sus solicitudes de permiso (el servidor lo vuelve a verificar y fuerza que sean suyas).
const puede = t => puedeEditar() || ((t === 'reservas' || t === 'solicitudes') && estado.rol === 'docente');
export const esAdmin = () => estado.rol === 'admin';

function setLocal(t, row) { const m = index(t), old = m.get(row.id); if (old) db[t][db[t].indexOf(old)] = row; else db[t].push(row); m.set(row.id, row); }
function delLocal(t, id) { const m = index(t), old = m.get(id); if (old) { db[t].splice(db[t].indexOf(old), 1); m.delete(id); } }
function encolar(op) { outbox = mergeOutbox(ls.get('outbox', []), outbox).filter(o => !(o.t === op.t && o.id === op.id)); outbox.push(op); }
function tras() {
  guardarOutbox();
  estado.pendDesde = outbox.length ? Math.min(...outbox.map(o => o.ts || Date.now())) : 0;
  retryMs = 5000;
  if (!nube) estado.editadoLocal = true;
  else if (estado.sync === 'ok') estado.sync = 'pendiente';
  emit();
  programar(estado.lsError ? 0 : debounceMs());
}

export function put(t, row) { if (!puede(t)) return; setLocal(t, row); persist(t); encolar({ opId: uid('op'), t, id: row.id, row, ts: Date.now() }); tras(); return row; }
export function del(t, id) { if (!puede(t)) return; delLocal(t, id); persist(t); encolar({ opId: uid('op'), t, id, del: 1, ts: Date.now() }); tras(); }
/** Escritura masiva. reemplazar=true elimina las filas existentes que no vengan en `rows`. */
export function bulk(t, rows, reemplazar) {
  if (!puedeEditar()) return;
  const now = Date.now();
  outbox = mergeOutbox(ls.get('outbox', []), outbox);
  if (reemplazar) {
    const nuevos = new Set(rows.map(r => r.id));
    for (const r of db[t]) if (!nuevos.has(r.id)) {
      outbox = outbox.filter(o => !(o.t === t && o.id === r.id));
      outbox.push({ opId: uid('op'), t, id: r.id, del: 1, ts: now });
    }
    db[t] = []; idx[t] = null;
  }
  const pend = new Map(outbox.map((o, i) => [o.t + '|' + o.id, i]));
  for (const row of rows) {
    setLocal(t, row);
    const k = t + '|' + row.id, op = { opId: uid('op'), t, id: row.id, row, ts: now };
    if (pend.has(k)) outbox[pend.get(k)] = op; else { pend.set(k, outbox.length); outbox.push(op); }
  }
  persist(t); tras();
}
export const pendientes = () => outbox.length;
export const colaPendiente = () => outbox.slice();
export const cambiosRechazados = () => rechazados.slice();
export const historialGuardados = () => historial.slice();
export function respaldoPendienteJSON() {
  return JSON.stringify({ fecha: new Date().toISOString(), rev, pendientes: outbox, rechazados }, null, 2);
}
export function reintentarRechazado(opId) {
  const tomar = opId ? rechazados.filter(r => r.op && r.op.opId === opId) : rechazados.slice();
  if (!tomar.length) return;
  rechazados = opId ? rechazados.filter(r => !r.op || r.op.opId !== opId) : [];
  guardarRechazados();
  const touched = new Set(), now = Date.now();
  outbox = mergeOutbox(ls.get('outbox', []), outbox);
  for (const r of tomar) {
    const o = r.op; if (!o || !o.t || !o.id) continue;
    if (TABLES.includes(o.t) || o.t === 'cumpleanos') {
      if (o.del) delLocal(o.t, o.id);
      else if (o.row) setLocal(o.t, o.row);
      touched.add(o.t);
    }
    outbox = outbox.filter(x => !(x.t === o.t && x.id === o.id));
    outbox.push({ ...o, opId: uid('op'), ts: now });
  }
  for (const t of touched) persist(t);
  guardarOutbox();
  estado.pendDesde = outbox.length ? Math.min(...outbox.map(o => o.ts || now)) : 0;
  estado.sync = rechazados.length ? 'error' : (nube ? 'pendiente' : 'local');
  estado.error = rechazados.length ? `${rechazados.length} cambio${rechazados.length === 1 ? '' : 's'} rechazado${rechazados.length === 1 ? '' : 's'} por la Hoja de Google.` : '';
  emit();
  if (nube) sincronizar();
}
export function descartarRechazado(opId) {
  rechazados = opId ? rechazados.filter(r => !r.op || r.op.opId !== opId) : [];
  guardarRechazados();
  if (!rechazados.length) {
    estado.error = estado.lsError ? estado.error : '';
    if (nube && !outbox.length && estado.sync === 'error') estado.sync = 'ok';
  } else {
    estado.error = `${rechazados.length} cambio${rechazados.length === 1 ? '' : 's'} rechazado${rechazados.length === 1 ? '' : 's'} por la Hoja de Google.`;
  }
  emit();
}

// ---------- autenticación (Google Identity Services) ----------
let token = '';
let gsiIniciado = false;
function claims(tk) {
  try {
    const parts = String(tk || '').split('.');
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    if (typeof TextDecoder === 'function') {
      const bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    }
    return JSON.parse(bin);
  } catch { return null; }
}
function tokenEsValido(tk) {
  const c = tk && claims(tk);
  return !!(c && Number(c.exp) * 1000 > Date.now() + 30000);
}
function leerTokenGuardado() {
  try {
    const t1 = sessionStorage.getItem(K + 'tok') || '';
    if (tokenEsValido(t1)) return t1;
    const rawPortal = sessionStorage.getItem('mch_plataforma_session_v1');
    if (rawPortal) {
      const p = JSON.parse(rawPortal);
      if (p && p.idToken && tokenEsValido(p.idToken)) {
        sessionStorage.setItem(K + 'tok', p.idToken);
        return p.idToken;
      }
    }
  } catch { /* sin sessionStorage */ }
  return '';
}
token = leerTokenGuardado();
export function sesionValida() {
  if (modoGAS) return estado.authCode !== 401 && estado.authCode !== 403;
  if (!tokenEsValido(token)) {
    const rec = leerTokenGuardado();
    if (rec) {
      token = rec;
      estado.email = (claims(token) || {}).email || estado.email;
    }
  }
  return tokenEsValido(token);
}
export function aplicarTokenExterno(tk) {
  if (!tk || !tokenEsValido(tk)) return false;
  const cambio = token !== tk;
  token = tk;
  try { sessionStorage.setItem(K + 'tok', tk); } catch { /* sin sessionStorage */ }
  estado.email = (claims(tk) || {}).email || estado.email;
  if (estado.authCode === 401) estado.authCode = 0;
  if (cambio || !estado.ultima) {
    estado.error = '';
    if (nube) sincronizar();
  }
  emit();
  return true;
}
export function reintentarSesion() { estado.authCode = 0; estado.error = ''; return sincronizar(); }
export function iniciarGoogle(btn, alEntrar, opts = {}) {
  const permitirPrompt = opts.autoPrompt !== false;
  const go = () => {
    if (!gsiIniciado) {
      gsiIniciado = true;
      google.accounts.id.initialize({
        client_id: CFG.GOOGLE_CLIENT_ID, auto_select: true, use_fedcm_for_prompt: true,
        callback: r => {
          token = r.credential;
          try { sessionStorage.setItem(K + 'tok', token); } catch { /* sin sessionStorage */ }
          estado.email = (claims(token) || {}).email || '';
          if (estado.authCode === 401) estado.authCode = 0;
          alEntrar();
        }
      });
    }
    if (btn) {
      btn.innerHTML = '';
      google.accounts.id.renderButton(btn, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', locale: 'es' });
    }
    if (permitirPrompt && !sesionValida()) {
      google.accounts.id.prompt();
    }
  };
  if (window.google && google.accounts && google.accounts.id) return go();
  if (document.querySelector('script[src="https://accounts.google.com/gsi/client"]')) return;
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = go;
  s.onerror = () => { estado.error = 'No se pudo cargar el inicio de sesión de Google (sin conexión).'; emit(); };
  document.head.appendChild(s);
}
export function cerrarSesion(borrarDatos) {
  token = ''; sessionStorage.removeItem(K + 'tok');
  try { google.accounts.id.disableAutoSelect(); } catch { }
  if (borrarDatos) { for (const k of Object.keys(localStorage)) if (k.startsWith(K)) localStorage.removeItem(k); }
  location.reload();
}
if (token) estado.email = (claims(token) || {}).email || '';
estado.rol = nube ? ls.get('rol', '') : 'admin';

// ---------- sincronización ----------
function programar(ms) { if (!nube) return; clearTimeout(timer); timer = setTimeout(sincronizar, ms); }
const enviarPeticion = cuerpo => modoGAS ? llamarGAS(JSON.stringify(cuerpo)) : llamarHTTP({ token, ...cuerpo });
/** Administración: últimos ingresos a la plataforma (la hoja `accesos` del servidor). Devuelve filas [fecha_hora, email, rol, func_id, via] o null. */
export async function cargarAccesos() {
  if (!nube || estado.rol !== 'admin') return null;
  try {
    const j = await enviarPeticion({ since: rev, ops: [], accesos: true });
    return j.ok ? (j.accesos || []) : null;
  } catch (e) { return null; }
}
function cuarentenaOp(op, code, error) {
  rechazados = [{ op, code, error: error || 'Cambio rechazado por el servidor', ts: Date.now() }, ...rechazados].slice(0, 200);
  guardarRechazados();
  outbox = mergeOutbox(ls.get('outbox', []), outbox).filter(o => o.opId !== op.opId);
  guardarOutbox();
}
function aplicarRespuestaOk(j, lote, confirmadosAcc) {
  const backendVerif = Array.isArray(j.ack);
  if (lote.length) {
    if (backendVerif) {
      estado.verificado = j.verified !== false;
      const confIds = new Set(j.ack.map(a => a && a.opId).filter(Boolean));
      const confKeys = new Set(j.ack.filter(a => a && !a.opId).map(a => a.t + '|' + a.id));
      const confirmados = [], faltan = [];
      for (const o of lote) {
        if ((o.opId && confIds.has(o.opId)) || confKeys.has(o.t + '|' + o.id)) confirmados.push(o);
        else faltan.push(o);
      }
      const rmIds = new Set(confirmados.map(o => o.opId).filter(Boolean));
      outbox = mergeOutbox(ls.get('outbox', []), outbox).filter(o => !rmIds.has(o.opId));
      guardarOutbox();
      if (confirmados.length && confirmadosAcc) {
        confirmadosAcc.count += confirmados.length;
        for (const o of confirmados) confirmadosAcc.tablas.add(o.t);
        registrarHistorial(confirmados.length, [...new Set(confirmados.map(o => o.t))], j.rev, estado.verificado);
      }
      if (faltan.length) return { ok: false, incompleto: faltan.length };
    } else {
      estado.verificado = false;
      const rmIds = new Set(lote.map(o => o.opId).filter(Boolean));
      outbox = mergeOutbox(ls.get('outbox', []), outbox).filter(o => !rmIds.has(o.opId));
      guardarOutbox();
      if (confirmadosAcc) {
        confirmadosAcc.count += lote.length;
        for (const o of lote) confirmadosAcc.tablas.add(o.t);
        registrarHistorial(lote.length, [...new Set(lote.map(o => o.t))], j.rev, false);
      }
    }
  } else {
    estado.verificado = backendVerif ? true : (estado.verificado === null ? false : estado.verificado);
  }
  const pend = new Set(outbox.map(o => o.t + '|' + o.id));
  const completo = rev === 0; // descarga completa: lo local que no exista en la nube (y no esté pendiente) se elimina
  const chObj = j.changes || {};
  for (const t of TABLES) {
    const ch = chObj[t];
    if (completo) { db[t] = db[t].filter(r => pend.has(t + '|' + r.id)); idx[t] = null; if (!ch) { persist(t); continue; } }
    if (!ch || !ch.length) continue;
    for (const r of ch) { if (pend.has(t + '|' + r.id)) continue; if (r._del) delLocal(t, r.id); else { delete r._del; setLocal(t, r); } }
    persist(t);
  }
  if (chObj.cumpleanos) {
    const ch = chObj.cumpleanos;
    if (completo) { db.cumpleanos = db.cumpleanos.filter(r => pend.has('cumpleanos|' + r.id)); idx.cumpleanos = null; }
    for (const r of ch) { if (pend.has('cumpleanos|' + r.id)) continue; if (r._del) delLocal('cumpleanos', r.id); else { delete r._del; setLocal('cumpleanos', r); } }
    persist('cumpleanos');
  } else if (completo && db.cumpleanos.length) {
    db.cumpleanos = []; idx.cumpleanos = null; try { localStorage.removeItem(K + 't:cumpleanos'); } catch { }
  }
  rev = j.rev; estado.rev = rev; ls.set('rev', rev);
  estado.authCode = 0;
  if (completo) ls.set('completa', Date.now());
  estado.rol = j.role; ls.set('rol', j.role);
  estado.email = j.email || estado.email;
  if (j.yo !== undefined) { estado.yo = j.yo || ''; ls.set('yo', estado.yo); }
  if (j.respaldo) estado.respaldo = j.respaldo;
  // la Hoja se editó fuera de la app (a mano o con otra herramienta): se descarga todo de nuevo
  let otra = false;
  const ext = String(j.externo == null ? '' : j.externo);
  if (ext && ext !== ls.get('externo', '')) { ls.set('externo', ext); if (!completo) { rev = 0; estado.rev = 0; ls.set('rev', 0); otra = true; } }
  return { ok: true, otra };
}
async function resolverLoteRechazado(lote, confirmadosAcc) {
  let quarantined = 0;
  async function paso(sub) {
    if (!sub.length) return { ok: true };
    if (!estado.lsError) ls.set('sync-lock', { tab: tabId, exp: Date.now() + syncTimeout() + 5000 });
    const payloadOps = sub.map(({ opId, t, id, row, del }) => del ? { opId, t, id, del } : { opId, t, id, row });
    let j;
    try { j = await enviarPeticion({ since: rev, ops: payloadOps }); }
    catch (e) { return { ok: false, netErr: e }; }
    if (j && j.ok) {
      const r = aplicarRespuestaOk(j, sub, confirmadosAcc);
      if (!r.ok) return { ok: false, serverRes: { ok: false, code: 500, error: 'Confirmación incompleta del servidor.' } };
      return { ok: true };
    }
    if (j && (j.code === 400 || j.code === 403 || j.code === 409)) {
      if (sub.length === 1) { cuarentenaOp(sub[0], j.code, j.error); quarantined++; return { ok: true }; }
      const mid = Math.ceil(sub.length / 2);
      const r1 = await paso(sub.slice(0, mid)); if (!r1.ok) return r1;
      const r2 = await paso(sub.slice(mid)); if (!r2.ok) return r2;
      return { ok: true };
    }
    return { ok: false, serverRes: j || { ok: false, code: 500, error: 'Error del servidor.' } };
  }
  const fin = await paso(lote);
  return { ...fin, quarantined };
}
function manejarErrorServidor(j, conOps) {
  if (j && j.code === 401) {
    if (!modoGAS) { token = ''; sessionStorage.removeItem(K + 'tok'); }
    estado.sync = 'sesion';
    estado.authCode = 401;
    if (j.loginUrl) estado.loginUrl = j.loginUrl;
    if (!conOps && modoGAS) { estado.rol = ''; ls.set('rol', ''); }
  } else if (j && j.code === 403 && !conOps) {
    estado.sync = 'sesion';
    estado.authCode = 403;
    if (j.loginUrl) estado.loginUrl = j.loginUrl;
    estado.rol = ''; ls.set('rol', '');
  } else {
    estado.sync = 'error'; retryMs = Math.min(30000, retryMs * 2);
  }
  estado.error = (j && j.error) || 'Error del servidor';
}
export async function sincronizar() {
  if (!nube || syncing) return;
  if (!sesionValida()) { estado.sync = 'sesion'; emit(); return; }
  if (!navigator.onLine) { estado.sync = 'offline'; emit(); return; }
  const lk0 = ls.get('sync-lock', null);
  if (lk0 && lk0.tab !== tabId && lk0.exp > Date.now()) { programar(1500); return; }
  syncing = true; estado.sync = 'sincronizando'; emit();
  const confirmadosAcc = { count: 0, tablas: new Set() };
  try {
    if (!estado.lsError) ls.set('sync-lock', { tab: tabId, exp: Date.now() + syncTimeout() + 5000 });
    let otra = false;
    do {
      otra = false;
      if (!estado.lsError) ls.set('sync-lock', { tab: tabId, exp: Date.now() + syncTimeout() + 5000 });
      outbox = mergeOutbox(ls.get('outbox', []), outbox);
      const lote = outbox.slice(0, 1200);
      const payloadOps = lote.map(({ opId, t, id, row, del }) => del ? { opId, t, id, del } : { opId, t, id, row });
      const j = await enviarPeticion({ since: rev, ops: payloadOps });
      if (!j || !j.ok) {
        if (j && (j.code === 403 || j.code === 400 || j.code === 409) && lote.length) {
          if (lote.length === 1) {
            cuarentenaOp(lote[0], j.code, j.error);
            rev = 0; estado.rev = 0; ls.set('rev', 0); otra = true;
            continue;
          }
          const bis = await resolverLoteRechazado(lote, confirmadosAcc);
          if (bis.quarantined > 0) { rev = 0; estado.rev = 0; ls.set('rev', 0); otra = true; }
          if (!bis.ok) {
            if (bis.netErr) throw bis.netErr;
            manejarErrorServidor(bis.serverRes, true);
            return;
          }
          continue;
        }
        manejarErrorServidor(j, lote.length > 0);
        return;
      }
      const res = aplicarRespuestaOk(j, lote, confirmadosAcc);
      if (!res.ok) {
        retryMs = Math.min(30000, retryMs * 2);
        estado.sync = 'error';
        estado.error = 'La Hoja no confirmó todos los cambios enviados. Se reintentará automáticamente.';
        return;
      }
      otra = res.otra;
    } while (outbox.length || otra);
    estado.ultima = Date.now();
    retryMs = 5000;
    estado.pendDesde = outbox.length ? Math.min(...outbox.map(o => o.ts || Date.now())) : 0;
    estado.sync = rechazados.length ? 'error' : (outbox.length ? 'pendiente' : 'ok');
    estado.error = rechazados.length
      ? `${rechazados.length} cambio${rechazados.length === 1 ? '' : 's'} rechazado${rechazados.length === 1 ? '' : 's'} por la Hoja de Google.`
      : (estado.lsError ? estado.error : '');
  } catch (e) {
    retryMs = Math.min(30000, retryMs * 2);
    const esTimeout = e && (e.message === 'TIMEOUT' || e.name === 'AbortError');
    estado.sync = !navigator.onLine ? 'offline' : 'error';
    estado.error = esTimeout
      ? 'La Hoja de Google tardó demasiado en responder. Los cambios siguen guardados en este dispositivo.'
      : !navigator.onLine
        ? 'Sin conexión con la nube. Los cambios quedan guardados en este dispositivo.'
        : 'Sin conexión con la nube. Los cambios quedan guardados en este dispositivo.';
  }
  finally {
    syncing = false;
    estado.pendDesde = outbox.length ? Math.min(...outbox.map(o => o.ts || Date.now())) : 0;
    try {
      const lkFin = ls.get('sync-lock', null);
      if (lkFin && lkFin.tab === tabId) localStorage.removeItem(K + 'sync-lock');
    } catch { }
    if (confirmadosAcc.count > 0) {
      estado.ultimoGuardado = { ts: Date.now(), count: confirmadosAcc.count, tablas: [...confirmadosAcc.tablas], rev, verificado: estado.verificado !== false };
      emitGuardado(estado.ultimoGuardado);
    }
    emit();
    if (nube) { clearTimeout(timer); timer = setTimeout(sincronizar, outbox.length ? retryMs : 40000); }
  }
}
/** Sube un archivo (material para los reemplazos) a la carpeta de Drive del colegio. Devuelve { nombre, url } o lanza un error. */
export async function subirArchivo(file) {
  if (!nube) throw new Error('Para subir archivos hay que estar conectado a la Hoja de Google. Pega un enlace en su lugar.');
  if (file.size > 10 * 1024 * 1024) throw new Error('El archivo supera los 10 MB. Súbelo a Drive y pega el enlace.');
  if (!navigator.onLine) throw new Error('Sin conexión: no se puede subir el archivo ahora.');
  const datos = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('No se pudo leer el archivo.')); r.readAsDataURL(file); });
  const cuerpo = { since: rev, ops: [], subir: { nombre: file.name, tipo: file.type, datos } };
  const j = modoGAS ? await llamarGAS(JSON.stringify(cuerpo))
    : await (await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token, ...cuerpo }), redirect: 'follow' })).json();
  if (!j.ok) throw new Error(j.error || 'No se pudo subir el archivo.');
  return j.archivo;
}
/** Descarga completa desde la nube (lo pendiente de subir se conserva y se envía). */
export function recargarTodo() { rev = 0; estado.rev = 0; ls.set('rev', 0); return sincronizar(); }
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', e => {
    if (!e || !e.key || !e.key.startsWith(K)) return;
    const k = e.key.slice(K.length);
    if (k === 'outbox') { outbox = ls.get('outbox', []).map(normOp); estado.pendDesde = outbox.length ? Math.min(...outbox.map(o => o.ts || Date.now())) : 0; emit(); }
    else if (k === 'rechazados') { rechazados = ls.get('rechazados', []); emit(); }
    else if (k === 'hist') { historial = ls.get('hist', []); emit(); }
    else if (k === 'rev') { rev = ls.get('rev', 0); estado.rev = rev; emit(); }
    else if (k.startsWith('t:')) { const t = k.slice(2); if (TABLES.includes(t) || t === 'cumpleanos') { db[t] = ls.get(k, []); idx[t] = null; emit(); } }
  });
}
if (nube) {
  window.addEventListener('online', () => { retryMs = 5000; sincronizar(); });
  window.addEventListener('beforeunload', e => {
    if (outbox.length > 0 || syncing) { e.preventDefault(); e.returnValue = ''; }
  });
  window.addEventListener('pagehide', () => {
    if (!modoGAS && CFG.API_URL && sesionValida() && outbox.length > 0 && navigator.onLine) {
      const lote = outbox.slice(0, 50).map(({ opId, t, id, row, del }) => del ? { opId, t, id, del } : { opId, t, id, row });
      const body = JSON.stringify({ token, since: rev, ops: lote });
      if (body.length < 60000) {
        try { fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, redirect: 'follow', keepalive: true }).catch(() => { }); } catch { }
      }
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (outbox.length > 0 && !syncing) sincronizar(); }
    else if (modoGAS && (estado.authCode === 401 || estado.authCode === 403)) reintentarSesion();
    else if (outbox.length > 0 || Date.now() - estado.ultima > 15000) sincronizar();
  });
}
