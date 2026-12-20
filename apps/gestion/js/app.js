import * as S from './store.js';
import * as L from './logic.js';
import { esc, $, ic, toast, modal, cerrarModal, campos, leerForm, initDrag, copiar, conEnlaces, detalleHTML as uiDetalle } from './ui.js';
import { importarArchivo, exportarLibro } from './io.js';
import * as P from './plan.js';
import * as DC from './docente.js';

const CFG = window.SIG_CONFIG || {};
const { all, get, put, del } = S;
function semCronoGuardado() { try { return localStorage.getItem('sigutp:sem-crono') === '1'; } catch { return false; } }
const ui = { hSec: 'hor', tSec: 'perm', matCat: '', licMes: '', licTipo: 'LA', licOtras: false, view: 'hoy', fecha: L.proximoHabil(L.hoy()), mes: '', hTab: 'curso', ciclo: '', curso: '', func: '', sabDia: 0, sabJ: 'M', edit: false, semCrono: semCronoGuardado(), rutMes: false, edificio: 'ED_MATRIZ', cfg: 'datos', q: '', area: '', sideCol: (() => { try { return localStorage.getItem('mch_side_collapsed') === '1'; } catch { return false; } })(), sideMob: false };
const VISTAS_DOC = [['inicio-tray', 'Inicio y pendientes', 'check'], ['mi-dia', 'Mi día', 'home'], ['mi-semana', 'Mi semana', 'week'], ['pedir', 'Pedir espacio', 'pin'], ['permisos', 'Permisos administrativos', 'user']], DOC_RUTAS = VISTAS_DOC.map(v => v[0]);
const VISTAS = [['hoy', 'Hoy', 'home'], ['semana', 'Semana', 'week'], ['calendario', 'Calendario', 'cal'], ['horarios', 'Horarios', 'grid'], ['permanentes', 'Actividades permanentes', 'repeat'], ['plan', 'Carta Gantt (PME)', 'gantt'], ['permisos-adm', 'Permisos administrativos', 'inbox'], ['licencias', 'Licencias médicas', 'med'], ['espacios', 'Espacios', 'door'], ['config', 'Datos y nóminas', 'gear'], ['revision', 'Revisión de datos', 'shield']];
const DIAS_VISTAS = new Set(['hoy', 'semana', 'mi-dia', 'mi-semana']);
const ed = () => S.puedeEditar(), adm = () => S.esAdmin();
const lunes = () => L.lunesDe(ui.fecha);
const cursosOrd = () => all('cursos').slice().sort((a, b) => a.orden - b.orden);
const funcOrd = () => all('funcionarios').slice().sort((a, b) => L.porApellido(a, b));
/** Opciones para escribir nombres: "Nombre Apellido" (el nombre completo solo si dos personas comparten el corto). */
function listaFunc() { const fs = funcOrd(), n = {}; for (const f of fs) { const c = nc(f); n[c] = (n[c] || 0) + 1; } return fs.map(f => { const c = nc(f); return `<option value="${esc(n[c] > 1 ? L.nombreCompleto(f) : c)}">`; }).join(''); }
const nc = n => L.nombreCorto(n); // nombre para mostrar (acepta ID "F80", ficha o texto): primer nombre y primer apellido
const nomAus = a => { const f = a.func_id && get('funcionarios', a.func_id); return f ? L.nombreCompleto(f) : a.nombre; }; // nombre de la nómina si la ausencia tiene ID
const jefaturaDe = f => (all('cursos').find(c => c.profesor_jefe_id === f.id) || {}).id || f.jefatura || ''; // fuente única: Cursos
const equipoPie = c => { const ids = L.equipoCurso(c); return ids.length ? ids.map(nc).join(', ') : (c.equipo_pie || ''); };
/** Crea una ficha nueva en la nómina (solo administración) y devuelve su ID. */
function crearFuncionario(nombre) {
  const n = Math.max(0, ...all('funcionarios').map(f => +(/^F(\d+)$/.exec(f.id) || [0, 0])[1])) + 1, id = 'F' + n, sp = L.splitNombre(nombre.trim());
  const o = { id, nombres: sp.nombres, apellidos: sp.apellidos, estamento: '', departamento: '', cargo: 'Por completar', horas_contrato: '', horas_lectivas: '', horas_no_lectivas: '', cumpleanos: '', email: '' };
  if (all('funcionarios').some(f => 'nombre' in f && !('nombres' in f))) o.nombre = nombre.trim();
  put('funcionarios', o);
  return id;
}
const fn = id => L.nombreCompleto(id) || (id ? '' : 'Por asignar');
/** Ventana «qué hay en este bloque»: las clases de todos los cursos del ciclo en ese tramo, con quién están (PIE incluido). */
function mCiclo(u, dia, ini, fin) {
  const c0 = get('cursos', u), ciclo = c0 ? L.cicloCurso(c0) : 'E-Media', ns = ids => ids.map(x => esc(nc(x))).join(', ');
  const filas = L.cicloEn(ciclo, dia, ini, fin).map(r => {
    const cu = r.clases.map(x => x.electivo ? `<b>${esc(x.materia)}</b> <small>(el curso se desarma: ver abajo)</small>` : `<b>${esc(x.materia ? materia({ detalle: x.materia }) : '—')}</b>${x.docentes.length ? ' · ' + ns(x.docentes) : ' · <small>sin docente</small>'}${x.pie.length ? `<small>PIE: ${ns(x.pie)}</small>` : ''}`).join('<br>');
    return `<tr class="${r.curso === u ? 'sel-r' : ''}"><th>${esc(L.nombreCurso(r.curso))}</th><td>${cu || '<span class="muted">sin clases</span>'}</td></tr>`;
  }).join('');
  const el = L.electivosEn(dia, ini, fin), tabEl = el.length ? `<h4>Electivos a esta hora</h4><table class="tbl"><thead><tr><th>Electivo</th><th>Docente</th><th>PIE que acompaña</th></tr></thead><tbody>${el.map(e => `<tr><td><b>E${e.num}</b> · ${esc(e.nombre)}</td><td>${ns(e.docentes) || '—'}</td><td>${ns(e.pie) || '—'}</td></tr>`).join('')}</tbody></table>` : '';
  modal(`${ciclo} · ${L.DIAS[+dia]} ${ini}–${fin}`, `<p class="muted sm">Qué clases tiene cada curso del ciclo en este bloque y con quién están.</p><div class="tw"><table class="tbl ciclo"><tbody>${filas}</tbody></table></div>${tabEl}`, '', 'wide');
}
/** Qué se cubre: el curso o, en un electivo, «Electivo 1 · Física» (los cursos se desarman a esa hora). */
const unidadTxt = b => b.curso_id ? L.nombreCurso(b.curso_id) : (L.electivoDe(b) ? String(b.detalle).replace(/^.*?(electivo\s*\d)/i, (m, x) => x[0].toUpperCase() + x.slice(1).toLowerCase()).trim() : b.detalle) || '—';
const materia = b => { const d = String(b.detalle || ''); const p = d.split('·'); return (p.length > 1 ? p[p.length - 1] : d.replace(/^\s*\d\s*[º°]\s*(medio|b[aá]sico)\s*[a-d]\b/i, '')).trim() || d; };
const rango = b => `${b.ini}–${b.fin}`;

// ============ render ============
let flashGuardadoHasta = 0;
function syncInfo() {
  const e = S.estado, pend = S.pendientes(), rech = S.cambiosRechazados().length;
  let st, cls = '';
  if (!S.nube) st = ['Modo local', 'gray'];
  else if (!S.sesionValida()) { st = ['Inicia sesión', 'amber']; cls = pend ? 'warn' : ''; }
  else if (e.sync === 'offline') { st = [pend ? `Sin conexión · ${pend}` : 'Sin conexión', 'amber']; cls = pend ? 'warn' : ''; }
  else if (e.sync === 'sincronizando') { st = [pend ? `Guardando… · ${pend}` : 'Sincronizando…', 'blue']; cls = 'busy'; }
  else if (rech > 0) { st = [`Error al guardar · ${rech}`, 'pink']; cls = 'warn'; }
  else if (e.sync === 'error' || e.lsError) { st = [pend ? `Error al guardar · ${pend}` : 'Error de sincronización', 'pink']; cls = 'warn'; }
  else if (pend > 0) { st = [`Por guardar · ${pend}`, 'amber']; cls = 'warn'; }
  else if (e.sync === 'ok') st = ['Sincronizado', 'green'];
  else { st = ['Conectando…', 'blue']; cls = 'busy'; }
  return { st, cls, pend, rech, e };
}
function renderLogin() {
  const card = $('#login .card'); if (!card) return;
  if (!S.modoGAS) {
    const p = card.querySelector('.login-err');
    if (S.estado.authCode === 403 && S.estado.error) {
      if (p) p.textContent = S.estado.error;
      else card.insertAdjacentHTML('beforeend', `<p class="login-err muted sm">${esc(S.estado.error)}</p>`);
    } else if (p) p.remove();
    return;
  }
  const base = CFG.BASE || '', cont = S.estado.loginUrl || '';
  const authUrl = 'https://accounts.google.com/AccountChooser' + (cont ? '?continue=' + encodeURIComponent(cont) : '');
  const es403 = S.estado.authCode === 403;
  card.innerHTML = `<img src="${esc(base)}icons/escudo.png" alt="Escudo Colegio Marina de Chile" width="64" height="81">
    <h1>Actividades</h1>
    <p>${es403 ? esc(S.estado.error || 'Tu cuenta actual no tiene acceso a esta plataforma.') : 'Ingresa con tu cuenta institucional del colegio para continuar.'}</p>
    <a class="btn dark wide" href="${esc(authUrl)}" target="_blank" rel="noopener">${ic('user')} ${es403 ? 'Cambiar de cuenta Google' : 'Iniciar sesión con Google'}</a>
    <button class="btn wide" data-a="reintentar-sesion">Ya inicié sesión · Continuar</button>
    <p class="muted sm">Al iniciar sesión con tu cuenta del colegio y volver aquí, ingresarás automáticamente.</p>`;
}
function renderTools(enDoc, nPend) {
  const pendWrap = $('#side-pend');
  if (pendWrap) {
    if (!enDoc && ed()) {
      pendWrap.innerHTML = `<button type="button" id="pend-btn" data-a="pendientes" class="g-side-pend${nPend ? ' on' : ''}" title="${nPend ? `${nPend} acción${nPend === 1 ? '' : 'es'} pendiente${nPend === 1 ? '' : 's'}` : 'Sin acciones pendientes'}" aria-label="Acciones pendientes">${ic(nPend ? 'alert' : 'check')}${nPend ? `<span>${nPend > 99 ? '99+' : nPend}</span>` : ''}</button>`;
    } else {
      pendWrap.innerHTML = '';
    }
  }
  const swWrap = $('#side-switch');
  if (swWrap) {
    if (!S.esDocente() && (adm() || ed())) {
      swWrap.innerHTML = `<div class="g-side-switch" role="group" aria-label="Perfil de vista"><a href="#hoy" class="${!enDoc ? 'is-on' : ''}">UTP</a><a href="#inicio-tray" class="${enDoc ? 'is-on' : ''}">Docente</a></div>`;
    } else {
      swWrap.innerHTML = '';
    }
  }
  const planWrap = $('#side-plan-wrap');
  if (planWrap) {
    if (!enDoc && adm()) {
      planWrap.innerHTML = `<a id="plan-btn" class="g-side-link" href="../planificacion/" target="_top" title="Mantenimiento: dotación, sedes, horarios y carga">${ic('wrench')}<span>Mantenimiento</span></a>`;
    } else {
      planWrap.innerHTML = '';
    }
  }
}
function renderSideNav(enDoc, nSol) {
  const tPend = (D && D.trayPendientes) ? D.trayPendientes() : 0;
  const groups = enDoc ? [
    ['Mi trabajo', [
      ['inicio-tray', 'Inicio y pendientes', 'check', tPend],
      ['mi-dia', 'Mi día', 'home'],
      ['mi-semana', 'Mi semana', 'week']
    ]],
    ['Trámites', [
      ['pedir', 'Pedir espacio', 'pin'],
      ['permisos', 'Permisos administrativos', 'user']
    ]]
  ] : [
    ['Operación diaria', [
      ['hoy', 'Hoy', 'home'],
      ['semana', 'Semana', 'week'],
      ['calendario', 'Calendario', 'cal']
    ]],
    ['Organización académica', [
      ['horarios', 'Horarios', 'grid'],
      ['permanentes', 'Actividades permanentes', 'repeat'],
      ['plan', 'Carta Gantt (PME)', 'gantt']
    ]],
    ['Trámites y espacios', [
      ['permisos-adm', 'Permisos administrativos', 'inbox', nSol],
      ['licencias', 'Licencias médicas', 'med'],
      ['espacios', 'Espacios', 'door']
    ]],
    ['Administración', [
      ['config', 'Datos y nóminas', 'gear'],
      ...(ed() ? [['revision', 'Revisión de datos', 'shield']] : [])
    ]]
  ];
  const html = groups.map(([titulo, items]) => `<div class="g-nav__group">${esc(titulo)}</div>` + items.map(([k, n, i, badge]) => {
    const on = ui.view === k;
    return `<a href="#${k}" class="g-nav__item${on ? ' on' : ''}${badge ? ' has-badge' : ''}" title="${esc(n)}"${on ? ' aria-current="page"' : ''} data-a="nav-close">${ic(i)}<span class="g-nav__label">${esc(n)}</span>${badge ? `<span class="g-nav__badge">${badge > 99 ? '99+' : badge}</span>` : ''}</a>`;
  }).join('')).join('');
  $('#nav').innerHTML = html;
}
function render(fondo) {
  const a = document.activeElement; // una actualización de fondo (sincronización) no debe pisar lo que se está escribiendo en línea
  if (fondo === true && a && a.closest && a.closest('#view') && a.dataset.inline) { pendFondo = true; return; }
  pendFondo = false;
  if (S.esDocente() && !DOC_RUTAS.includes(ui.view)) { ui.view = 'inicio-tray'; cerrarModal(); try { history.replaceState(null, '', '#inicio-tray'); } catch { } }
  const enDoc = S.esDocente() || DOC_RUTAS.includes(ui.view), nSol = !enDoc && ed() ? solPend().length : 0;
  const nPend = !enDoc && ed() && all('funcionarios').length ? pendientes().length : 0;
  const gShell = $('#g-shell');
  if (gShell) {
    gShell.classList.toggle('is-collapsed', !!ui.sideCol);
    gShell.classList.toggle('is-mobile-open', !!ui.sideMob);
  }
  const sideSub = $('#side-sub');
  if (sideSub) sideSub.textContent = enDoc ? 'Portal docente' : 'Operación diaria';
  const btnCol = $('#btn-side-col');
  if (btnCol) {
    btnCol.innerHTML = ic(ui.sideCol ? 'chevR' : 'chevL');
    const lbl = ui.sideCol ? 'Expandir menú lateral' : 'Contraer menú a íconos';
    btnCol.title = lbl; btnCol.setAttribute('aria-label', lbl);
  }
  const btnMob = $('#btn-side-mob');
  if (btnMob) btnMob.innerHTML = ic('menu');
  renderTools(enDoc, nPend);
  renderSideNav(enDoc, nSol);
  const { st, cls, pend, rech, e } = syncInfo(), syncEl = $('#sync');
  syncEl.className = 'g-sync' + (cls ? ' ' + cls : '') + (Date.now() < flashGuardadoHasta ? ' saved-flash' : '');
  syncEl.dataset.a = 'ver-sync';
  syncEl.setAttribute('role', 'button');
  syncEl.tabIndex = 0;
  syncEl.innerHTML = `<span class="dot ${st[1]}"></span><span class="g-sync-txt">${esc(st[0])}</span>`;
  syncEl.title = `${st[0]}${e.error ? ' · ' + e.error : e.email ? ` · ${e.email} (${e.rol}${e.rev ? ' · rev ' + e.rev : ''})` : ''}`;
  syncEl.setAttribute('aria-label', syncEl.title);
  const subbar = $('#g-subbar');
  const showDay = DIAS_VISTAS.has(ui.view);
  if (subbar) subbar.hidden = !showDay;
  const topDay = $('#top-day');
  if (topDay && showDay) {
    const fTop = ui.fecha || L.hoy(), wTop = L.semanaDe(fTop);
    topDay.innerHTML = `<span class="tit-nav"><button class="ibtn sm" data-a="fecha" data-n="-1" aria-label="Día anterior">${ic('left')}</button><button class="tit-btn" data-a="fecha-hoy" title="Ir a hoy">${esc(fTop === L.hoy() ? 'Hoy' : L.DIAS[L.dow(fTop)])}</button><button class="ibtn sm" data-a="fecha" data-n="1" aria-label="Día siguiente">${ic('right')}</button></span><span class="top-day__meta"><small>${esc(L.fechaLarga(fTop))}${wTop ? ` · ${esc(L.etiquetaSemana(wTop))}${wTop.semestre ? ` · Sem. ${esc(wTop.semestre)}` : ''}` : ''}</small></span>`;
  }
  const v = $('#view'), y = window.scrollY;
  if (!all('funcionarios').length && ui.view !== 'config') v.innerHTML = vacio();
  else v.innerHTML = ({ hoy: vHoy, semana: vSemana, calendario: vCal, horarios: vHor, permanentes: vMat, 'permisos-adm': vPermisosAdmin, licencias: vLicenciasMed, espacios: vEsp, ...D.vistas, plan: () => P.vPlan(head), config: vCfg, revision: vRevision }[ui.view] || vHoy)();
  window.scrollTo(0, y);
  const mostrarLogin = !!(S.nube && !S.sesionValida() && (!S.estado.rol || S.modoGAS));
  $('#login').hidden = !mostrarLogin;
  if (mostrarLogin) {
    renderLogin();
    if (!S.modoGAS) S.iniciarGoogle($('#gbtn'), () => { $('#login').hidden = true; S.sincronizar(); }, { autoPrompt: window.parent === window });
  }
  let ban = '';
  if (mostrarLogin) {
    ban = '';
  } else if (S.nube && !S.sesionValida() && e.rol) {
    ban = `<div class="banner">${ic('alert')}<div>Sesión expirada: ves la copia guardada en este dispositivo.${pend ? ` Hay <b>${pend}</b> cambio${pend === 1 ? '' : 's'} pendiente${pend === 1 ? '' : 's'} de subir.` : ''}</div><button class="btn sm" data-a="relogin">Iniciar sesión</button></div>`;
  } else if (S.nube && rech > 0) {
    ban = `<div class="banner pink">${ic('alert')}<div><b>${rech} cambio${rech === 1 ? '' : 's'} rechazado${rech === 1 ? '' : 's'} por la Hoja de Google:</b> no pudieron guardarse en la nube.</div><button class="btn sm dark" data-a="ver-sync">Revisar y recuperar</button></div>`;
  } else if (S.nube && (e.sync === 'error' || e.lsError) && e.error) {
    ban = `<div class="banner pink">${ic('alert')}<div>${esc(e.error)}</div><button class="btn sm" data-a="sync">Reintentar ahora</button><button class="btn sm" data-a="ver-sync">Ver estado</button></div>`;
  } else if (S.nube && e.sync === 'offline' && pend > 0) {
    ban = `<div class="banner">${ic('alert')}<div>Sin conexión: tienes <b>${pend}</b> cambio${pend === 1 ? '' : 's'} guardado${pend === 1 ? '' : 's'} solo en este dispositivo. No cierres esta pestaña hasta que sincronice.</div><button class="btn sm" data-a="ver-sync">Ver / respaldar</button></div>`;
  } else if (S.nube && pend > 0 && e.pendDesde && Date.now() - e.pendDesde > 10000) {
    ban = `<div class="banner">${ic('alert')}<div>Hay <b>${pend}</b> cambio${pend === 1 ? '' : 's'} pendiente${pend === 1 ? '' : 's'} de subir a la Hoja de Google.</div><button class="btn sm" data-a="sync">Forzar guardado</button><button class="btn sm" data-a="ver-sync">Ver estado</button></div>`;
  } else if (!S.nube && e.editadoLocal && !ui.ocultaLocalWarn) {
    ban = `<div class="banner">${ic('alert')}<div>Estás en <b>Modo local</b>: los cambios NO se suben a la Hoja de Google.</div><button class="btn sm" data-a="exportar">Descargar .xlsx</button><button class="btn sm" data-a="cerrar-local-warn">Entendido</button></div>`;
  }
  $('#banner').innerHTML = ban;
}
let raf, pendFondo = false, hayFrente = false; const pedir = fondo => { if (fondo !== true) hayFrente = true; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const f = !hayFrente; hayFrente = false; render(f); }); };
const vacio = () => `<div class="empty card"><h2>Bienvenido/a a Actividades</h2><p>Aún no hay datos cargados. ${adm() ? 'Carga la <b>base de datos unificada</b> (.xlsx) para comenzar.' : 'Pide a la Jefatura de UTP que cargue la base de horarios.'}</p>${adm() ? `<a class="btn dark" href="#config">${ic('gear')} Ir a Datos y nóminas</a>` : ''}</div>`;
const head = (t, sub, right) => `<div class="phead"><div><h1>${t}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div><div class="pacts">${right || ''}</div></div>`;
const navFecha = (paso, lbl) => `<div class="datenav"><button class="ibtn" data-a="fecha" data-n="${-paso}" aria-label="Anterior">${ic('left')}</button><button class="pill" data-a="fecha-hoy">${lbl}</button><button class="ibtn" data-a="fecha" data-n="${paso}" aria-label="Siguiente">${ic('right')}</button></div>`;

// ============ HOY (contingencia) ============
function donut(p, c1) { const r = 52, C = 2 * Math.PI * r; return `<svg viewBox="0 0 130 130" class="donut"><circle cx="65" cy="65" r="${r}" class="trk"/><circle cx="65" cy="65" r="${r}" stroke="${c1}" stroke-dasharray="${(C * p).toFixed(1)} ${C}" transform="rotate(-90 65 65)" class="arc"/></svg>`; }
const marcas = p => `${p.ensena ? '<span class="dot-ens" title="Le hace clases a este curso"></span>' : ''}${p.esProfPie ? '<small class="lib prof-pie">Prof. PIE</small>' : ''}${p.liberado ? '<small class="lib">curso sin clases</small>' : ''}${p.pieCurso ? `<small class="lib">PIE del curso · ${esc(p.donde)}</small>` : ''}`;
const chipCand = (p, a, k, largo) => `<button class="chip ${L.GRUPOS[p.grupo].k}" data-a="cubrir" data-id="${a.id}" data-k="${k}" data-n="${esc(p.nombre)}" title="${esc(L.GRUPOS[p.grupo].d)}${p.esProfPie ? ' · Profesor/a PIE titular' : ''}${p.ensena ? ' · le hace clases a este curso' : ''}${p.reemplaza ? ' · reemplaza a ' + nc(p.reemplaza) + ' (toma su horario)' : ''} · ${p.n} reemplazo${p.n === 1 ? '' : 's'} este mes">${marcas(p)}${esc(nc(p.nombre))}${p.reemplaza ? `<small class="reem">x ${esc(L.nombreCorto(p.reemplaza))}</small>` : ''}${largo ? `<small>${esc(L.GRUPOS[p.grupo].n)}</small>` : ''}<i>${p.n}</i></button>`;
const LEYENDA_COB = `<div class="cob-ley"><span class="g-verde">PIE en el curso</span><span class="g-amarillo">PIE en aula de recursos</span><span class="g-celeste">Equipo de convivencia</span><span class="g-rojo">Curso sin clases o PIE del curso</span><span class="ley-ens"><span class="dot-ens"></span>Le hace clases al curso</span></div>`;
/** Notita de un reemplazo (ej.: «deja guía en UTP»): visible para todos, editable por quien puede editar. Se guarda en la cobertura como «n|<primer bloque>». */
function notaCob(a, t) {
  const k = t.keys.split(',')[0];
  return t.nota || ed() ? `<div class="nota-cob">${t.nota ? `<span class="tag amber nota-t">${ic('edit')} ${conEnlaces(t.nota)}</span>` : ''}${ed() ? `<button type="button" class="lnk" data-a="nota-cob" data-id="${a.id}" data-nk="${esc(k)}">${t.nota ? 'Editar nota' : '+ Nota'}</button>` : ''}</div>` : '';
}
function chipsCobertura(a, t, fecha) {
  if (t.cubre) return `<div class="cubre"><span class="tag ${t.cubre === L.NO_REQUIERE ? 'gray' : 'green'}">${ic('check')} ${esc(t.cubre === L.NO_REQUIERE ? 'No requiere reemplazo' : nc(t.cubre))}</span>${ed() ? `<button class="ibtn sm" data-a="descubrir" data-id="${a.id}" data-k="${t.keys}" aria-label="Quitar reemplazo">${ic('x')}</button>` : ''}</div>`;
  if (!ed()) return `<span class="tag pink">${t.parcial ? 'Cubierto en parte' : 'Sin cubrir'}</span>`;
  const c = L.candidatos(fecha, t.ini, t.fin, L.unidadBloque(t.b)), prim = c.filter(p => p.grupo !== 'DOC' && p.grupo !== 'OTRO'), doc = c.filter(p => p.grupo === 'DOC').sort((x, y) => (y.esProfPie - x.esProfPie) || ((y.ensena ? 1 : 0) - (x.ensena ? 1 : 0))); // primero Prof. PIE y quien conoce al curso
  const vis = prim.concat(doc.slice(0, 3)), resto = c.length - vis.length;
  return `<div class="chips">${vis.map(p => chipCand(p, a, t.keys)).join('')}
    ${resto > 0 ? `<button class="chip g-rojo otros" data-a="mas-cand" data-id="${a.id}" data-k="${t.keys}" data-ini="${t.ini}" data-fin="${t.fin}">Otros (${resto})</button>` : ''}${!c.length ? '<span class="muted sm">Nadie disponible · </span>' : ''}
    <button class="chip dark" data-a="cubrir" data-id="${a.id}" data-k="${t.keys}" data-n="${esc(L.INSPECTORIA)}">Inspectoría + Guía</button><button class="chip g-gris" data-a="cubrir" data-id="${a.id}" data-k="${t.keys}" data-n="${esc(L.NO_REQUIERE)}" title="No aparecerá en el parte diario">No requiere</button><button class="chip" data-a="cubrir-otro" data-id="${a.id}" data-k="${t.keys}">Otro nombre…</button></div>`;
}
/** Explica por qué una ausencia no deja cursos sin docente (p. ej., registrada solo en la tarde y sus clases son en la mañana). */
function sinClasesTxt(a, fecha) {
  if (L.dow(fecha) > 5) return 'Fin de semana.';
  const todo = L.afectados({ ...a, jornada: 'AMBAS' }, fecha).length, tr = L.textoTramo(a.jornada);
  if (!todo) return `No tiene clases lectivas el ${L.DIAS[L.dow(fecha)].toLowerCase()}.`;
  return `No tiene clases en el tramo registrado: ${tr}. Ese día tiene ${todo} bloque${todo > 1 ? 's' : ''} de clases fuera de ese tramo. Si también falta a ${todo > 1 ? 'esas horas' : 'esa hora'}, edita la ausencia y elige «Día completo» o «Por horas».`;
}
function tarjetaAusencia(a, fecha) {
  const af = L.tramos(a, fecha), jor = L.textoTramo(a.jornada) ? ' · ' + L.textoTramo(a.jornada) : '';
  return `<div class="aus"><div class="aus-h" data-a="edit-aus" data-id="${a.id}"><span class="avatar pink">${ic('user')}</span><div><b>${esc(nc(nomAus(a)))}</b><small>${esc(L.AUS_TIPOS[a.tipo] || a.tipo)}${jor}${a.hasta && a.hasta !== a.fecha ? ` · hasta ${L.fechaCorta(a.hasta)}` : ''}${a.nota ? ' · ' + esc(a.nota) : ''}</small></div></div>
    ${af.length ? LEYENDA_COB + af.map(t => `<div class="afe ${t.cubre ? 'ok' : ''}"><div class="afe-i"><span class="blk">${t.codigo}</span><div><b>${esc(unidadTxt(t.b))}</b>${t.b.curso_id ? ' · ' + esc(materia(t.b)) : ''}<small>${t.ini}–${t.fin} · ${esc(L.nombreEspacio(L.salaDeBloque(t.b)) || 'Sala por definir')} · <button type="button" class="lnk" data-a="ver-ciclo" data-dia="${L.dow(fecha)}" data-ini="${t.ini}" data-fin="${t.fin}" data-u="${esc(L.unidadBloque(t.b))}">ver el ciclo</button></small></div></div>${chipsCobertura(a, t, fecha)}${notaCob(a, t)}</div>`).join('')
      : `<p class="muted sm pad">${a.func_id ? sinClasesTxt(a, fecha) : 'Persona externa a la nómina: sin horario registrado.'}</p>`}</div>`;
}
function vHoy() {
  const f = ui.fecha, r0 = L.resumenDia(f), w = L.semanaDe(f), sin = r0.afectados - r0.cubiertos;
  // En «Ausencias y cobertura» solo quienes dejan clases ese día; los demás (asistentes, docentes sin horas lectivas ese día) van a «Actividades del día».
  const sinHoras = r0.aus.filter(a => !L.afectados({ ...a, jornada: 'AMBAS' }, f).length), r = { ...r0, aus: r0.aus.filter(a => !sinHoras.includes(a)) };
  const evs = r.eventos.slice().sort((a, b) => L.ordenSec(a) - L.ordenSec(b) || L.horaInicio(a) - L.horaInicio(b)); // información primero, externas al final; dentro, por hora
  const evl = l => l.length ? l.map(e => evChip(e)).join('') : '<p class="muted sm">Sin actividades.</p>';
  const btnAus = ed() ? `<button class="btn sm dark" data-a="nueva-aus">${ic('plus')} Ausencia</button>` : '';
  const btnAct = ed() ? `<button class="btn sm" data-a="nuevo-ev" data-f="${f}">${ic('plus')} Actividad</button>` : '';
  return `${cardSolicitudes()}
    ${P.bloqueHoy(f)}
    <div class="grid2w">
      <div class="card"><div class="ch"><h3>Ausencias y cobertura${r.afectados ? ` <span class="ch-meta">${r.cubiertos}/${r.afectados} cubiertos</span>` : ''}</h3><div class="ch-acts">${sin ? `<span class="tag pink">${sin} sin cubrir</span>` : r.afectados ? '<span class="tag green">Cubierto</span>' : ''}${btnAus}</div></div>
        ${r.aus.length ? r.aus.map(a => tarjetaAusencia(a, f)).join('') : `<div class="okbox">${ic('check')}<p>${r.sinAccion.length || sinHoras.length ? 'Sin ausencias que requieran reemplazo hoy.' : 'Sin ausencias registradas para este día.'}</p></div>`}
        ${r.sinAccion.length ? `<p class="muted sm sin-accion">También ausentes, sin acción: ${r.sinAccion.map(a => `<button class="lnk" data-a="reemp" data-id="${a.id}">${esc(nc(nomAus(a)))}</button> <span>(${L.modoReemp(a) === 'contratado' ? 'reemplazo contratado: ' + esc(nc(L.cob(a)['*|*'])) : 'no requiere reemplazo'})</span>`).join(' · ')}</p>` : ''}</div>
      <div class="col">
        <div class="card"><div class="ch"><h3>Actividades del día</h3><div class="ch-acts">${btnAct}</div></div>
          ${evl(evs)}${L.suspensionesDe(f).length ? `<h4>Cursos sin clases</h4><div class="chips">${L.suspensionesDe(f).map(x => `<button class="chip susp" ${ed() ? `data-a="edit-susp" data-id="${x.id}"` : ''} title="${esc(x.motivo || '')}">${esc(String(x.cursos).split(',').map(c => L.cursoCorto(c.trim())).join(', '))}${L.textoTramo(x.jornada) ? ' · ' + esc(L.textoTramo(x.jornada)) : ''} <small>${esc(x.motivo || '')}</small></button>`).join('')}</div><p class="muted sm">Sus docentes quedan disponibles para reemplazos en esas horas.</p>` : ''}${sinHoras.length ? `<h4>Ausentes sin clases que cubrir</h4><div class="chips">${sinHoras.map(a => `<button class="chip" data-a="${/^(LICENCIA|ADMINISTRATIVO|ADMIN_MEDIO)$/.test(a.tipo) ? 'reemp' : 'edit-aus'}" data-id="${a.id}" title="${esc((L.AUS_TIPOS[a.tipo] || a.tipo) + (L.textoTramo(a.jornada) ? ' · ' + L.textoTramo(a.jornada) : ''))}">${esc(nc(nomAus(a)))} <small>${esc(L.AUS_TIPOS[a.tipo] || a.tipo)}</small></button>`).join('')}</div>` : ''}${L.cumplesEntre(f, f).length ? `<h4>🎂 Cumpleaños</h4><div class="chips">${L.cumplesEntre(f, f).map(c => { const cid = c.func_id || c.id, ok = adm() || (ed() && /^CU/.test(cid)); return `<button class="chip cum" data-a="${ok ? 'edit-cum' : 'nada'}" data-id="${esc(cid)}">${esc(L.nombreCumple(c))}</button>`; }).join('')}</div>` : ''}</div>
        <div class="card parte parte-row"><div><h3>Parte diario</h3><p class="muted sm">Listo para Gmail o WhatsApp.</p></div><button class="btn sm dark" data-a="parte">${ic('mail')} Generar 08:00</button></div>
      </div>
    </div>`;
}
const evTools = e => `<div class="evt"><button data-a="ev-mv" data-id="${e.id}" data-n="-1" title="Día anterior" aria-label="Mover al día anterior">${ic('left')}</button><button data-a="ev-mv" data-id="${e.id}" data-n="1" title="Día siguiente" aria-label="Mover al día siguiente">${ic('right')}</button><select data-c="ev-sec" data-id="${e.id}" aria-label="Sección" title="Mover a otra sección">${SEC_OPC.map(([k, n]) => `<option value="${k}" ${L.seccionDe(e) === k ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="grow"></span><button data-a="edit-ev" data-id="${e.id}" title="Editar">Editar</button><button class="del" data-a="ev-del" data-id="${e.id}" title="Eliminar" aria-label="Eliminar">${ic('x')}</button></div>`;
const K_SEC = { INFO: 'nota', ESTUDIANTES: 'est', UTP: 'func', PIE: 'pie', COLEGIO: 'col', EXTERNA: 'ext' };
// Color de una actividad fija igual que en la Semana: talleres celeste, reforzamiento lila, reuniones según su estamento (UTP amarillo, PIE rosado, Consejo/Dirección verde).
const kRut = m => m.categoria === 'TALLER_ACLE' ? 'tal' : m.categoria === 'REFORZAMIENTO' ? 'ref' : m.categoria === 'REUNION_FIJA' ? (K_SEC[L.seccionFija(m)] || 'func') : 'ext';
const rutChip = (m, f) => `<div class="rut k-${kRut(m)}" ${adm() ? (f ? `data-a="cambiar-fija" data-id="${m.id}" data-f="${f}"` : `data-a="edit-mat" data-id="${m.id}"`) : 'data-a="nada"'} title="${esc(`${m.ini}–${m.fin} ${m.titulo}${m.sala_id ? ' · ' + L.nombreEspacio(m.sala_id) : ''}`)}"><b>${m.ini}</b> ${esc(m.titulo)}</div>`;
// Detalle por hora: cada línea "08:30 Ingreso a sala" se muestra con la hora destacada.
// Clase de color de cada burbuja según su sección (vista semanal, Hoy y PDF).
/** Color de un evento: el de su sección, igual en el calendario mensual, la Semana, Hoy y el PDF. */
const kEv = e => K_SEC[L.seccionDe(e)] || 'est';
const LEY_SEC = [['nota', 'Información'], ['est', 'Estudiantes'], ['func', 'UTP'], ['pie', 'PIE'], ['col', 'Colegio'], ['ext', 'Externa']];
// Detalle con subsecciones: "== E-Media" se dibuja con una línea sutil; cada línea muestra hora, curso, actividad y (lugar).
const detalleHTML = d => uiDetalle(L.parseDetalle(d), L.textoItem);
const curEv = e => String(e.cursos || '').split(',').map(x => x.trim()).filter(Boolean).map(L.nombreCurso).join(', ');
const lugEv = e => [...new Set(L.usosEspacio(e).map(u => L.nombreEspacio(u.id)).filter(Boolean))].join(', ');
const horaEnTitulo = e => !!e.hora && String(e.titulo).replace('.', ':').includes(String(e.hora).slice(0, 5)); // "11:40 Carta de amor": no repetir la hora
// En la semana la primera línea muestra solo la hora propia del evento (nunca una deducida del detalle: cada curso tiene la suya).
const evChip = (e, edit, dup, mes) => mes ? `<div class="ev k-${kEv(e)}" ${ed() ? `data-drag="ev:${e.id}"` : ''} data-a="edit-ev" data-id="${e.id}" ${e.detalle ? `title="${esc(L.parseDetalle(e.detalle).map(i => i.sub !== undefined ? '— ' + i.sub : [i.hora, L.textoItem(i)].filter(Boolean).join(' ')).join('\n').slice(0, 400))}"` : ''}>${e.hora && !horaEnTitulo(e) ? `<span class="evh">${esc(String(e.hora).replace('-', '–'))}</span>` : ''}<b>${esc(e.titulo)}</b></div>`
  : (() => {
    const hasDet = !!String(e.detalle || '').trim();
    const d0 = hasDet ? L.parseDetalle(e.detalle).find(i => i.sub === undefined && i.hora) : null, h0 = String(e.hora || '').trim();
    // Sin hora aparte si el detalle ya parte con esa misma hora («19:00 Enseñanza Media»).
    const sp = x => String(x || '').replace(/[–a]/g, '-').replace(/\s+/g, ''), rango = /\d\s*[-–a]\s*\d/.test(h0); // con rango (09:00-10:30) solo se omite si el detalle trae el mismo rango: no perder la hora de término
    const hr = h0 && !horaEnTitulo(e) && !(d0 && (rango ? sp(d0.hora) === sp(h0) : L.tmin(d0.hora.slice(0, 5)) === L.tmin(h0.slice(0, 5)))) ? h0.replace('-', '–') : '';
    const extra = !hasDet ? [curEv(e), lugEv(e)].filter(Boolean).join(' · ') : '';
    // Igual que las tarjetas del calendario: título en mayúscula arriba y, debajo, la hora (con curso o lugar si no hay detalle) y el detalle.
    return `<div class="ev grp evs k-${kEv(e)} ${dup === true ? 'dup' : ''}" ${ed() ? `data-drag="ev:${e.id}"` : ''} data-a="edit-ev" data-id="${e.id}"><b class="gt">${esc(e.titulo)}</b>${hr || extra ? `<div class="gl">${hr ? `<b>${esc(hr)}</b>` : ''}${extra ? `${hr ? ' ' : ''}<span class="lug">${hr ? `(${esc(extra)})` : esc(extra)}</span>` : ''}</div>` : ''}${dup === true ? '<i class="tag amber">¿duplicado?</i>' : ''}${detalleHTML(e.detalle)}${edit === true ? evTools(e) : ''}</div>`;
  })();
// Burbuja que agrupa varias líneas de un mismo tipo en un día (cumpleaños, reforzamiento, talleres, reuniones fijas).
const grupo = (k, titulo, lineas) => lineas.length ? `<div class="ev grp k-${k}">${titulo ? `<b class="gt">${titulo}</b>` : ''}${lineas.join('')}</div>` : '';
// Reunión fija dentro de su burbuja: al tocarla se elige cambiarla solo ese día o en todas las semanas.
const linFija = (m, f, corto) => `<div class="gl" ${ed() ? `data-a="cambiar-fija" data-id="${m.id}" data-f="${f}"` : 'data-a="nada"'}><b>${m.ini}</b> ${esc(corto ? L.tituloFija(m) : m.titulo)}${m.sala_id ? ` <span class="lug">(${esc(L.nombreEspacio(m.sala_id))})</span>` : ''}</div>`;
const linMat = (m, quita, f) => `<div class="gl" ${adm() ? `data-a="cambiar-fija" data-id="${m.id}" data-f="${f}"` : 'data-a="nada"'}><b>${m.ini}</b> ${esc(quita ? m.titulo.replace(quita, '') : m.titulo)}${m.sala_id ? ` <span class="lug">(${esc(L.nombreEspacio(m.sala_id))})</span>` : ''}</div>`;

// Parte diario (formato de "situaciones del día" de Dirección): ausencias agrupadas por tipo con su reemplazo y los
// talleres del día. Un solo modelo de datos que se entrega como tabla (para pegar en Gmail), imagen PNG y texto (WhatsApp).
const GRUPOS_AUS = [['LICENCIAS MÉDICAS', t => t === 'LICENCIA'], ['ADMINISTRATIVOS', t => t === 'ADMINISTRATIVO' || t === 'ADMIN_MEDIO'], ['OTRAS AUSENCIAS', () => true]];
/** "Leyton Opazo Paula Javiera" (docentes: apellidos primero) → "Paula Leyton"; "Romina Rodríguez Lobos" → "Romina Rodríguez". */
const nombreParte = n => nc(n);
function parteDatos(f) {
  const r0 = L.resumenDia(f), r = { ...r0, aus: r0.todas }, w = L.semanaDe(f), grupos = [];
  const usados = new Set();
  for (const [t, es] of GRUPOS_AUS) {
    const filas = [];
    for (const a of r.aus) {
      if (usados.has(a.id) || !es(a.tipo)) continue; usados.add(a.id);
      const tr0 = L.tramos(a, f), tr = tr0.filter(x => x.cubre !== L.NO_REQUIERE); if (tr0.length && !tr.length) continue; // todo "No requiere": no va en el parte
      const sub = [t === 'OTRAS AUSENCIAS' || a.tipo === 'ADMIN_MEDIO' ? L.AUS_TIPOS[a.tipo] || a.tipo : '', L.textoTramo(a.jornada)].filter(Boolean).join(' · ');
      const nombres = [...new Set(tr.map(x => x.cubre))];
      let rem;
      if (L.modoReemp(a) === 'contratado') rem = [{ t: nombreParte(L.cob(a)['*|*']) + ' (reemplazo contratado)' }];
      else if (!tr.length) rem = [{ t: a.func_id ? 'Sin clases que cubrir' : 'Sin reemplazo', mut: 1 }];
      else if (tr.length > 1 && nombres.length === 1 && nombres[0]) rem = [{ t: nombreParte(nombres[0]) }];
      else rem = tr.map(x => ({ t: `${x.ini}–${x.fin} (${x.b.curso_id ? L.cursoCorto(x.b.curso_id) : unidadTxt(x.b)}) `, fin: (x.cubre ? nombreParte(x.cubre) : x.parcial ? 'EN PARTE' : 'POR DEFINIR') + (x.nota ? ' · ' + x.nota : ''), mal: !x.cubre }));
      filas.push([{ t: nombreParte(nomAus(a)), sub: sub ? [sub] : [] }, rem]);
    }
    if (filas.length) grupos.push({ t, filas });
  }
  // talleres del día (matriz fija); se marcan CANCELADO si un evento del día lo suspende
  const evs = r.eventos.filter(e => /\b(cancelad|suspendid|suspension)/.test(L.norm(e.titulo + ' ' + (e.detalle || ''))));
  const tal = L.rutinaDe(f, { TALLER_ACLE: 1 }).map(m => { const clave = L.norm(L.sinTaller ? L.sinTaller(m.titulo) : m.titulo).split(/\s*[-–]\s*/)[0];
    const canc = clave.length > 3 && evs.some(e => L.norm(e.titulo + ' ' + (e.detalle || '')).includes(clave));
    return [{ t: canc ? 'CANCELADO' : `${m.ini}–${m.fin}`, b: canc, mal: canc }, [{ t: m.titulo }]]; });
  // actividades del día (como en Hoy: por sección y luego por hora), con sus líneas de detalle
  const hr = e => { const m = L.tmin((String(e.hora || '').match(/\d{1,2}:\d{2}/) || [''])[0]); return isNaN(m) ? -1 : m; };
  const act = r.eventos.slice().sort((a, b) => L.ordenSec(a) - L.ordenSec(b) || hr(a) - hr(b)).map(e => [{ t: e.hora ? String(e.hora).replace('-', '–') : 'Todo el día', b: L.seccionDe(e) === 'INFO', mal: L.seccionDe(e) === 'INFO' },
    [{ t: e.titulo }, ...L.parseDetalle(e.detalle).map(i => i.sub !== undefined ? { t: i.sub, mut: 1 } : { t: [i.hora && i.hora !== String(e.hora || '').trim() ? i.hora : '', L.textoItem(i)].filter(Boolean).join(' '), mut: 1 }).filter(l => l.t)]]);
  if (act.length) grupos.push({ t: 'ACTIVIDADES DEL DÍA', filas: act });
  if (tal.length) grupos.push({ t: 'TALLERES', filas: tal });
  const sus = L.suspensionesDe(f); if (sus.length) grupos.splice(grupos.length - (tal.length ? 1 : 0) - (act.length ? 1 : 0), 0, { t: 'CURSOS SIN CLASES', filas: sus.map(x => [{ t: String(x.cursos).split(',').map(c => L.cursoCorto(c.trim())).join(', '), sub: L.textoTramo(x.jornada) ? [L.textoTramo(x.jornada)] : [] }, [{ t: x.motivo || '' }]]) });
  return { titulo: 'Parte diario', colegio: CFG.COLEGIO || '', fecha: L.fechaLarga(f), semana: L.etiquetaSemana(w), grupos, vacio: !r.aus.length };
}
// Celdas: la 1ª es un objeto {t, sub}; la 2ª es una lista de líneas {t, fin?, mal?, mut?}.
function parteHTML(d) {
  const F = 'font-family:Arial,Helvetica,sans-serif;', bd = 'border:1px solid #9aa6b8;', pad = 'padding:7px 10px;vertical-align:top;font-size:13.5px;';
  const lin = l => `<div>${esc(l.t)}${l.fin ? (l.mal ? `<b style="color:#b3261e">${esc(l.fin)}</b>` : esc(l.fin)) : ''}</div>`;
  let h = `<p style="${F}font-size:15px;margin:0 0 8px"><b>${esc(d.titulo)} · ${esc(d.colegio)}</b><br><span style="color:#444">${esc(d.fecha)} · ${esc(d.semana)}</span></p>`;
  h += `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:820px;${F}"><tr><td style="${bd}${pad}width:24%"></td><th style="${F}${bd}${pad}text-align:left;width:30%">Ausente</th><th style="${F}${bd}${pad}text-align:left">Reemplazo</th></tr>`;
  if (d.vacio) h += `<tr><td style="${F}${bd}${pad}font-weight:bold">AUSENCIAS</td><td colspan="2" style="${F}${bd}${pad}">Sin ausencias informadas.</td></tr>`;
  for (const g of d.grupos) g.filas.forEach(([a, rem], i) => {
    h += `<tr>${i ? '' : `<td rowspan="${g.filas.length}" style="${F}${bd}${pad}font-weight:bold">${esc(g.t)}</td>`}<td style="${F}${bd}${pad}${a.b ? 'font-weight:bold;' : ''}${a.mal ? 'color:#b3261e;' : ''}">${esc(a.t)}${a.sub && a.sub.length ? `<div style="font-size:12px;color:#666">${a.sub.map(esc).join('<br>')}</div>` : ''}</td><td style="${F}${bd}${pad}${rem.some(l => l.mut) ? 'color:#666;' : ''}">${rem.map(lin).join('')}</td></tr>`;
  });
  return h + '</table>';
}
function parteTexto(d) {
  const ln = [`PARTE DIARIO — ${d.colegio}`, `${d.fecha} · ${d.semana}`];
  if (d.vacio) ln.push('', 'Sin ausencias informadas.');
  for (const g of d.grupos) { ln.push('', g.t); for (const [a, rem] of g.filas) { if (rem.length === 1) ln.push(`• ${a.t}${a.sub && a.sub[0] ? ' (' + a.sub[0] + ')' : ''}: ${rem[0].t}${rem[0].fin || ''}`); else { ln.push(`• ${a.t}${a.sub && a.sub[0] ? ' (' + a.sub[0] + ')' : ''}:`); for (const l of rem) ln.push(`     ${l.t}${l.fin || ''}`); } } }
  return ln.join('\n');
}
function parteDiario(f) { const d = parteDatos(f); return { datos: d, texto: parteTexto(d), html: parteHTML(d), asunto: `Parte diario · ${d.fecha}` }; }
/** Dibuja el parte en un canvas (imagen para pegar en el correo o descargar). */
async function parteImagen(d) {
  try { await document.fonts.load('600 14px Outfit'); await document.fonts.load('400 14px Outfit'); } catch { }
  const FN = document.fonts && document.fonts.check('14px Outfit') ? 'Outfit, Arial, sans-serif' : 'Arial, sans-serif';
  const W = 980, P = 26, S = 2, cv = document.createElement('canvas'), x = cv.getContext('2d'), LH = 20, SL = 16, PAD = 9;
  const ws = [0.24, 0.30, 0.46].map(k => (W - 2 * P) * k), X = [P, P + ws[0], P + ws[0] + ws[1]];
  const font = (sz, b) => { x.font = `${b ? 600 : 400} ${sz}px ${FN}`; };
  const wrap = (t, w, sz, b) => { font(sz, b); const out = []; let l = ''; for (const wd of String(t).split(/\s+/)) { const k = l ? l + ' ' + wd : wd; if (x.measureText(k).width > w && l) { out.push(l); l = wd; } else l = k; } out.push(l); return out; };
  const filas = d.vacio ? [{ g: 'AUSENCIAS', first: 1, n: 1, a: { t: 'Sin ausencias informadas.' }, rem: [] }] : [];
  for (const g of d.grupos) g.filas.forEach(([a, rem], i) => filas.push({ g: g.t, first: !i, n: g.filas.length, a, rem }));
  // medir
  for (const f of filas) {
    f.aL = wrap(f.a.t, ws[1] - 2 * PAD, 15, f.a.b); f.sL = (f.a.sub || []).flatMap(s => wrap(s, ws[1] - 2 * PAD, 12.5));
    f.rL = f.rem.flatMap(l => wrap(l.t + (l.fin || ''), ws[2] - 2 * PAD, 15).map((t, i, arr) => ({ t, l, ult: i === arr.length - 1 })));
    f.h = Math.max(f.aL.length * LH + f.sL.length * SL, f.rL.length * LH, LH) + 2 * PAD;
  }
  const gL = {}; for (const f of filas) if (f.first) gL[f.g] = wrap(f.g, ws[0] - 2 * PAD, 15, 1);
  const top = P + 62, HH = 36, H = top + HH + filas.reduce((a, f) => a + f.h, 0) + P;
  cv.width = W * S; cv.height = H * S; x.scale(S, S); x.textBaseline = 'top';
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#1b2536'; font(19, 1); x.fillText(`${d.titulo} · ${d.colegio}`, P, P); x.fillStyle = '#555'; font(14); x.fillText(`${d.fecha} · ${d.semana}`, P, P + 28);
  x.strokeStyle = '#9aa6b8'; x.lineWidth = 1;
  // encabezado
  font(15, 1); x.fillStyle = '#1b2536'; x.fillText('Ausente', X[1] + PAD, top + 10); x.fillText('Reemplazo', X[2] + PAD, top + 10);
  [0, 1, 2].forEach(i => x.strokeRect(X[i] + .5, top + .5, ws[i], HH));
  let y = top + HH;
  filas.forEach((f, k) => {
    if (f.first) { let gh = 0; for (let j = k; j < k + f.n; j++) gh += filas[j].h; x.strokeRect(X[0] + .5, y + .5, ws[0], gh); font(15, 1); x.fillStyle = '#1b2536'; gL[f.g].forEach((l, i) => x.fillText(l, X[0] + PAD, y + PAD + i * LH)); }
    x.strokeRect(X[1] + .5, y + .5, ws[1], f.h); x.strokeRect(X[2] + .5, y + .5, ws[2], f.h);
    let ty = y + PAD; font(15, f.a.b); x.fillStyle = f.a.mal ? '#b3261e' : '#1b2536'; for (const l of f.aL) { x.fillText(l, X[1] + PAD, ty); ty += LH; }
    font(12.5); x.fillStyle = '#666'; for (const l of f.sL) { x.fillText(l, X[1] + PAD, ty); ty += SL; }
    ty = y + PAD;
    for (const r of f.rL) { // la parte final (nombre o POR DEFINIR) va en rojo si falta reemplazo
      const fin = r.l.fin || '', cut = r.ult && fin && r.t.endsWith(fin) ? r.t.length - fin.length : r.t.length;
      font(15); x.fillStyle = r.l.mut ? '#666' : '#1b2536'; x.fillText(r.t.slice(0, cut), X[2] + PAD, ty);
      if (cut < r.t.length) { const w0 = x.measureText(r.t.slice(0, cut)).width; font(15, r.l.mal); x.fillStyle = r.l.mal ? '#b3261e' : '#1b2536'; x.fillText(r.t.slice(cut), X[2] + PAD + w0, ty); }
      ty += LH; }
    y += f.h;
  });
  return cv;
}
const pngDe = cv => new Promise(ok => cv.toBlob(ok, 'image/png'));
function mParte(o) {
  const u = encodeURIComponent;
  const rapida = ed() ? `<div class="parte-add"><button type="button" class="btn" data-a="parte-aus">${ic('plus')} Registrar ausencia de último momento</button></div>` : '';
  modal('Parte diario', `${rapida}<p class="muted sm">Para el correo: <b>Copiar tabla</b> (o <b>Copiar imagen</b>), luego <b>Abrir Gmail</b> y pega con Ctrl+V en el mensaje.</p><div class="parte-prev">${o.html}</div>`,
    `<button class="btn" data-a="parte-tabla">Copiar tabla</button><button class="btn" data-a="parte-img">Copiar imagen</button><button class="btn" data-a="parte-png">Descargar imagen</button>
     <a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${u(o.texto)}">WhatsApp</a>
     <a class="btn dark" data-a="parte-gmail" target="_blank" rel="noopener noreferrer" href="https://mail.google.com/mail/?view=cm&fs=1&su=${u(o.asunto)}&body=${u('(Pega aquí la tabla del parte con Ctrl+V)')}">${ic('mail')} Abrir Gmail</a>`, 'wide');
  mEnvio.o = o;
}
/** Copia la tabla con formato; si el portapapeles está bloqueado (iframe), selecciona la vista previa y usa copiar del navegador. */
async function copiarTabla() {
  const o = mEnvio.o;
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([o.html], { type: 'text/html' }), 'text/plain': new Blob([o.texto], { type: 'text/plain' }) })]); toast('Tabla copiada: pégala en el correo', 'ok'); return true; }
  catch { const el = $('.parte-prev'); if (el) { const r = document.createRange(); r.selectNodeContents(el); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); try { if (document.execCommand('copy')) { toast('Tabla copiada: pégala en el correo', 'ok'); return true; } } catch { } } toast('Selecciona la tabla y cópiala con Ctrl+C', 'err'); return false; }
}
const lineasDet = (d, sangria) => L.parseDetalle(d).map(i => sangria + (i.sub !== undefined ? `-- ${i.sub} --` : [i.hora, L.textoItem(i)].filter(Boolean).join(' ')));
function boletin(l, opt = {}) {
  const w = L.semanaDe(l), ln = [`BOLETÍN SEMANAL — ${L.etiquetaSemana(w)} (${L.fechaCorta(l)} al ${L.fechaCorta(L.addDias(l, 4))})`, ''];
  const dias = [0, 1, 2, 3, 4].map(i => L.addDias(l, i)), cum = L.cumplesEntre(l, L.addDias(l, 6));
  const curEv = e => String(e.cursos || '').split(',').map(x => x.trim()).filter(Boolean).map(L.nombreCurso).join(', ');
  const lugEv = e => [...new Set(L.usosEspacio(e).map(u => L.nombreEspacio(u.id)).filter(Boolean))].join(', ');
  const ev = (e, pre) => { const sinDet = !String(e.detalle || '').trim(); return [`   ${pre} ${e.hora ? e.hora + ' ' : ''}${e.titulo}${sinDet && curEv(e) ? ' (' + curEv(e) + ')' : ''}${sinDet && lugEv(e) ? ' — ' + lugEv(e) : ''}`, ...lineasDet(e.detalle, '       ')]; };
  const mat = (t, ms) => ms.length ? [`   • ${t}:`, ...ms.map(m => `       ${m.ini}–${m.fin} ${m.titulo}${m.sala_id ? ' (' + L.nombreEspacio(m.sala_id) + ')' : ''}`)] : [];
  const pushFunc = (b, bl) => {
    if (bl.kind === 'grupo') {
      b.push(`   • ${bl.nombre}:`);
      for (const it of bl.items) {
        const m = it.m, tit = bl.subtipo ? L.tituloFija(m) : m.titulo;
        b.push(`       ${m.ini}–${m.fin} ${tit}${m.sala_id ? ' (' + L.nombreEspacio(m.sala_id) + ')' : ''}`);
      }
    } else {
      b.push(...ev(L.conHoraFija(bl.e, bl.fija), '•'));
    }
  };
  if (opt.crono) {
    dias.forEach((f, i) => {
      const evs = L.eventosDe(f), de = k => evs.filter(e => L.seccionDe(e) === k), b = [];
      de('INFO').forEach(e => b.push(...ev(e, '[!]')));
      const cs = cum.filter(c => i === 4 ? c.fecha >= f : c.fecha === f); if (cs.length) b.push('   ¡FELIZ CUMPLEAÑOS! ' + cs.map(c => L.nombreCumple(c)).join(', '));
      for (const bl of L.bloquesDia(f, evs)) {
        if (bl.kind === 'est' || bl.kind === 'ext') b.push(...ev(bl.e, '•'));
        else if (bl.kind === 'ref') b.push(...mat('Reforzamiento', bl.items));
        else if (bl.kind === 'tal') b.push(...mat('Talleres extraescolares', bl.items));
        else pushFunc(b, bl);
      }
      if (b.length) ln.push(`${L.DIAS[i + 1].toUpperCase()} ${L.fechaCorta(f)}`, ...b, '');
    });
    return { texto: ln.join('\n'), asunto: `Boletín semanal · ${L.etiquetaSemana(w)}` };
  }
  for (const [barra, nombre] of [['INFO', 'INFORMACIÓN'], ['ESTUDIANTES', 'ACTIVIDADES ESTUDIANTES'], ['FUNCIONARIOS', 'ACTIVIDADES FUNCIONARIOS'], ['TALLERES', 'TALLERES Y REFORZAMIENTOS']]) {
    ln.push(nombre);
    dias.forEach((f, i) => {
      const evs = L.eventosDe(f), de = k => evs.filter(e => L.seccionDe(e) === k), b = [];
      if (barra === 'INFO') { // información (plazos, feriados, cambios de horario) y cumpleaños
        de('INFO').forEach(e => b.push(...ev(e, '[!]')));
        const cs = cum.filter(c => i === 4 ? c.fecha >= f : c.fecha === f); if (cs.length) b.push('   ¡FELIZ CUMPLEAÑOS! ' + cs.map(c => L.nombreCumple(c)).join(', '));
      } else if (barra === 'ESTUDIANTES') de('ESTUDIANTES').forEach(e => b.push(...ev(e, '•')));
      else if (barra === 'TALLERES') { const rut = L.rutinaDe(f, { REFORZAMIENTO: 1, TALLER_ACLE: 1 });
        b.push(...mat('Reforzamiento', rut.filter(m => m.categoria === 'REFORZAMIENTO')), ...mat('Talleres extraescolares', rut.filter(m => m.categoria === 'TALLER_ACLE')));
      } else {
        for (const bl of L.bloquesFuncionarios(f, evs)) pushFunc(b, bl);
        de('EXTERNA').forEach(e => b.push(...ev(e, '•')));
      }
      if (b.length) ln.push(`  ${L.DIAS[i + 1].toUpperCase()} ${L.fechaCorta(f)}`, ...b);
    });
    ln.push('');
  }
  return { texto: ln.join('\n'), asunto: `Boletín semanal · ${L.etiquetaSemana(w)}` };
}
function mEnvio(titulo, o) {
  const u = encodeURIComponent;
  modal(titulo, `<textarea class="mono" rows="16" readonly>${esc(o.texto)}</textarea>`,
    `<button class="btn" data-a="copiar-txt">Copiar texto</button>${o.html ? `<button class="btn" data-a="copiar-html">Copiar con tabla</button>` : ''}
     <a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${u(o.texto)}">WhatsApp</a>
     <a class="btn dark" target="_blank" rel="noopener noreferrer" href="https://mail.google.com/mail/?view=cm&fs=1&su=${u(o.asunto)}&body=${u(o.texto.slice(0, 6000))}">${ic('mail')} Abrir en Gmail</a>`, 'wide');
  mEnvio.o = o;
}

// ============ SEMANA ============
const renderInfoCum = (de, f, i, E, dups, cum, chips) => {
  const info = de('INFO'), cs = cum.filter(c => i === 4 ? c.fecha >= f : c.fecha === f);
  return chips(info) +
    grupo('cum', '🎂 ¡Feliz cumpleaños!', cs.map(c => { const cid = c.func_id || c.id, ok = adm() || (ed() && /^CU/.test(cid)); return `<button class="gl cumn" data-a="${ok ? 'edit-cum' : 'nada'}" data-id="${esc(cid)}">${L.dow(c.fecha) > 5 ? `<b>${L.DIAS[L.dow(c.fecha)].slice(0, 3)} ${+c.dia}</b> ` : ''}${esc(L.nombreCumple(c))}</button>`; }));
};
const renderBloqueFunc = (b, f, E, dups) => {
  if (b.kind === 'ev') return evChip(L.conHoraFija(b.e, b.fija), E, dups.has(b.e.id));
  return grupo(K_SEC[b.sec] || 'func', b.nombre, b.items.map(it => linFija(it.m, f, !!b.subtipo)));
};
function celdaSemana(f, i, barra, E, dups, cum) {
  const evs = L.eventosDe(f), de = k => evs.filter(e => L.seccionDe(e) === k), chips = l => l.map(e => evChip(e, E, dups.has(e.id))).join('');
  let h = '';
  if (barra === 'CRONO') {
    h += renderInfoCum(de, f, i, E, dups, cum, chips);
    for (const b of L.bloquesDia(f, evs)) {
      if (b.kind === 'est' || b.kind === 'ext') h += evChip(b.e, E, dups.has(b.e.id));
      else if (b.kind === 'ref') h += grupo('ref', 'Reforzamiento', b.items.map(m => linMat(m, /^reforzamiento\s+/i, f)));
      else if (b.kind === 'tal') h += grupo('tal', 'Talleres extraescolares', b.items.map(m => linMat(m, /^taller(?:es)?\s+(de\s+)?/i, f)));
      else h += renderBloqueFunc(b, f, E, dups);
    }
  } else if (barra === 'INFO') { // bajo la fecha: información (plazos, feriados, cambios de horario) en rojo y cumpleaños
    h += renderInfoCum(de, f, i, E, dups, cum, chips);
  } else if (barra === 'ESTUDIANTES') {
    h += chips(de('ESTUDIANTES'));                                                                                 // actividades con estudiantes (azul)
  } else if (barra === 'REF' || barra === 'TAL') { // al final del día, en sub-filas propias: así quedan alineados entre días
    const ref = barra === 'REF', rut = L.rutinaDe(f, ref ? { REFORZAMIENTO: 1 } : { TALLER_ACLE: 1 });
    h += ref ? grupo('ref', 'Reforzamiento', rut.map(m => linMat(m, /^reforzamiento\s+/i, f))) : grupo('tal', 'Talleres extraescolares', rut.map(m => linMat(m, /^taller(?:es)?\s+(de\s+)?/i, f)));
  } else {
    // 1 y 2. UTP, PIE y Dirección/Colegio: eventos sueltos con su título y reuniones fijas agrupadas; ordenados por primera hora
    for (const b of L.bloquesFuncionarios(f, evs)) h += renderBloqueFunc(b, f, E, dups);
    h += chips(de('EXTERNA'));                                                                                     // 3. externas (gris), siempre al final del día
  }
  const fija = barra === 'REF' || barra === 'TAL', crono = barra === 'CRONO';
  const add = fija ? (adm() && barra === 'TAL' ? `<button class="add" data-a="nueva-mat" data-d="${i + 1}" aria-label="Agregar taller o reforzamiento">${ic('plus')}</button>` : '')
    : ed() ? `<button class="add" data-a="nuevo-ev" data-f="${f}" ${crono ? '' : `data-s="${barra}" `}aria-label="Agregar actividad">${ic('plus')}</button>` : '';
  const cls = fija ? 'fila-tal fila-' + barra.toLowerCase() : barra === 'INFO' ? 'fila-info' : crono ? 'fila-crono' : '';
  const drop = fija ? '' : crono ? `data-drop="dia:${f}"` : `data-drop="sec:${f}:${barra}"`;
  return `<div class="wk-cell ${cls} ${i === 4 ? 'u' : ''}" ${drop}><span class="dlbl">${L.DIAS[i + 1]} ${L.fechaCorta(f)}</span>${h}${add}</div>`;
}
function vSemana() {
  const l = lunes(), w = L.semanaDe(l), dis = ed() && w ? '' : 'disabled', E = ui.edit && ed(), crono = !!ui.semCrono;
  const inp = (k, lbl, ph) => `<div class="fld"><label>${lbl}</label><input data-inline="1" data-c="sem" data-k="${k}" value="${esc(w ? w[k] : '')}" placeholder="${ph}" maxlength="300" ${dis}></div>`;
  const dias = [0, 1, 2, 3, 4].map(i => L.addDias(l, i)), cum = L.cumplesEntre(l, L.addDias(l, 6));
  const dups = new Set(); let ndup = 0, nev = 0; if (E) for (const f of dias) for (const id of L.duplicados(L.eventosDe(f))) { dups.add(id); ndup++; }
  for (const f of dias) nev += L.eventosDe(f).length;
  let g = '<div class="wk2">' + dias.map((f, i) => { const n = L.ausenciasDe(f).length; return `<div class="wk-d ${f === L.hoy() ? 'today' : ''}" data-a="ir-dia" data-f="${f}"><b>${L.DIAS[i + 1]}</b><span>${L.fechaCorta(f)}</span>${n ? `<i class="tag pink">${n} aus.</i>` : ''}</div>`; }).join('');
  if (crono) {
    g += dias.map((f, i) => celdaSemana(f, i, 'CRONO', E, dups, cum)).join('');
  } else {
    const hayRef = dias.some(f => L.rutinaDe(f, { REFORZAMIENTO: 1 }).length), hayTal = dias.some(f => L.rutinaDe(f, { TALLER_ACLE: 1 }).length);
    const hayInfo = E || dias.some((f, i) => L.eventosDe(f).some(L.esEspecial) || cum.some(c => i === 4 ? c.fecha >= f : c.fecha === f));
    for (const [barra, nombre] of [['INFO', ''], ['ESTUDIANTES', 'Actividades estudiantes'], ['FUNCIONARIOS', 'Actividades funcionarios'], ['REF', 'Talleres y reforzamientos'], ['TAL', '']]) {
      if ((barra === 'INFO' && !hayInfo) || (barra === 'REF' && !hayRef) || (barra === 'TAL' && !hayTal && !adm())) continue;
      g += (nombre || (barra === 'TAL' && !hayRef) ? `<div class="secbar">${nombre || 'Talleres y reforzamientos'}</div>` : '') + dias.map((f, i) => celdaSemana(f, i, barra, E, dups, cum)).join('');
    }
  }
  g += '</div>';
  const ley = [LEY_SEC[0], ['cum', 'Cumpleaños'], ...LEY_SEC.slice(1), ['ref', 'Reforzamiento'], ['tal', 'Taller extraescolar']];
  const btnCum = adm() || (ed() && all('cumpleanos').length && !all('funcionarios').some(f => f.cumpleanos)) ? `<button class="btn sm" data-a="edit-cum" data-id="" data-f="${l}">🎂 Cumpleaños</button>` : '';
  return head(w ? L.etiquetaSemana(w) : 'Semana', `${L.fechaCorta(l)} al ${L.fechaCorta(L.addDias(l, 4))} ${l.slice(0, 4)}${w ? ` · Semestre ${esc(w.semestre)}` : ' · fuera del año lectivo'}`, navFecha(7, 'Semana actual') + (ed() ? `<button class="btn sm ${E ? 'on' : ''}" data-a="modo-edit" aria-pressed="${E}">${E ? ic('check') + ' Terminar edición' : ic('edit') + ' Modo edición'}</button>${btnCum}` : '') + `<button class="btn sm" data-a="pdf">${ic('doc')} PDF carta</button><button class="btn sm dark" data-a="boletin">${ic('mail')} Boletín del viernes</button>`) +
    `<div class="sem-opc"><label class="pchk sem-chk"><input type="checkbox" data-c="sem-crono" ${crono ? 'checked' : ''}><span>Orden cronológico</span></label><span class="muted sm">Todas las actividades de cada día por hora, sin separar por sección (también en PDF y boletín).</span></div>` +
    (E ? `<div class="editbar">${ic('alert')}<div><b>Modo edición general.</b> Cada actividad muestra sus controles: ◀ ▶ la mueve de día, el selector la cambia de sección, <b>Editar</b> abre su ficha y ✕ la elimina al instante (con opción de deshacer). ${nev} actividades esta semana${ndup ? ` · <b>${ndup} posible${ndup > 1 ? 's' : ''} duplicado${ndup > 1 ? 's' : ''}</b> marcado${ndup > 1 ? 's' : ''} en amarillo` : ''}.</div></div>` : '') +
    `<div class="card nopad semana ${E ? 'editing' : ''} ${crono ? 'crono' : ''}">${g}</div>
     <div class="legend semleg">${ley.map(([k, n]) => `<span><i class="sw k-${k}"></i>${n}</span>`).join('')}</div>`;
}
function mDuplicados() {
  const p = L.paresDuplicados(); if (!p.length) return toast('No hay hitos del mensual repetidos en la semana', 'ok');
  modal(`Eventos repetidos (${p.length})`, `<p class="muted sm">Cada par es un hito del calendario mensual y una actividad de la semana con el mismo nombre y día. Al unirlos queda <b>uno solo</b>: en el mensual se ve como un bloque con el nombre del hito, y en la semana lleva la hora y el detalle de la actividad. Desmarca los que no sean el mismo evento.</p>
    <div class="row sm"><button class="btn sm" data-a="dup-todos" data-v="1">Marcar todos</button><button class="btn sm" data-a="dup-todos" data-v="0">Desmarcar todos</button></div>
    <div class="dups">${p.map(([a, b]) => `<label class="dup"><input type="checkbox" checked data-par="${a.id}|${b.id}"><span class="df">${L.fechaCorta(a.fecha)}</span><span><b>${esc(a.titulo)}</b> <small>mensual</small><br>${esc(b.titulo)} <small>semana${b.hora ? ' · ' + esc(b.hora) : ''}</small></span></label>`).join('')}</div>`,
    `<span class="grow"></span><button class="btn dark" data-a="ok-dup">Unir marcados</button>`, 'wide');
}
function mCumple(id, f) {
  const base = f || ui.fecha;
  if ((id && /^CU/.test(id)) || (!id && !adm() && ed() && all('cumpleanos').length)) {
    if (!ed()) return;
    const c = (id && get('cumpleanos', id)) || { dia: +base.slice(8), mes: +base.slice(5, 7) };
    return modal(id ? 'Editar cumpleaños' : 'Agregar cumpleaños', `<form class="form" data-form="cum" data-legacy="1" data-id="${esc(id || '')}">${campos([{ k: 'nombre', label: 'Nombre', req: 1, list: 'dl-func' }, { k: 'dia', label: 'Día', type: 'number', req: 1, w: 'half' }, { k: 'mes', label: 'Mes', type: 'select', options: L.MESES.map((m, i) => [i + 1, m]), w: 'half' }], c)}</form>`, pie(!!id, 'cum'));
  }
  if (!adm()) return toast('Solo un administrador puede modificar los cumpleaños');
  const fu = id ? get('funcionarios', id) : null, pc = fu ? L.parseCumple(fu.cumpleanos) : null;
  const c = pc ? { nombre: fu.id, dia: pc.dia, mes: pc.mes } : { nombre: fu ? fu.id : '', dia: +base.slice(8), mes: +base.slice(5, 7) };
  const fs = fu
    ? [{ k: 'nombre', type: 'hidden' }, { k: 'dia', label: 'Día', type: 'number', req: 1, w: 'half' }, { k: 'mes', label: 'Mes', type: 'select', options: L.MESES.map((m, i) => [i + 1, m]), w: 'half' }]
    : [{ k: 'nombre', label: 'Funcionario/a', type: 'select', req: 1, options: [['', '— Elige funcionario/a —'], ...funcOrd().map(x => [x.id, nc(x)])] }, { k: 'dia', label: 'Día', type: 'number', req: 1, w: 'half' }, { k: 'mes', label: 'Mes', type: 'select', options: L.MESES.map((m, i) => [i + 1, m]), w: 'half' }];
  modal(fu && pc ? 'Editar cumpleaños' : 'Agregar cumpleaños', `<form class="form" data-form="cum" data-id="${esc(fu ? fu.id : '')}">${fu ? `<p><b>${esc(L.nombreCompleto(fu))}</b></p>` : ''}${campos(fs, c)}</form>`,
    `${fu && pc ? `<button class="btn danger" data-a="cum-quitar" data-id="${esc(fu.id)}">Quitar cumpleaños</button>` : ''}<span class="grow"></span><button class="btn dark" data-a="guardar" data-f="cum">Guardar</button>`);
}

// ============ CALENDARIO ============
function vCal() {
  const y = +(L.semanas()[0] || { inicio: (CFG.ANIO || 2026) + '-03-01' }).inicio.slice(0, 4);
  if (!ui.mes) ui.mes = ui.fecha.slice(0, 7);
  const m = +ui.mes.slice(5) - 1, sems = Object.fromEntries(L.semanas().map(w => [w.inicio, w]));
  let d = L.lunesDe(`${ui.mes}-01`), g = L.DIAS.slice(1).map(x => `<div class="cal-h">${x.slice(0, 3)}</div>`).join('');
  do {
    for (let i = 0; i < 7; i++, d = L.addDias(d, 1)) {
      const en = L.pd(d).getUTCMonth() === m, w = i === 0 && sems[d], list = L.eventosDe(d).filter(e => L.enMensual(e) && (!ui.secMes || L.seccionDe(e) === ui.secMes)).sort((a, b) => L.ordenSec(a) - L.ordenSec(b) || L.horaInicio(a) - L.horaInicio(b)), rut = ui.rutMes && en && !ui.secMes ? (q => L.rutinaDe(d, { TALLER_ACLE: 1, REFORZAMIENTO: 1, REUNION_FIJA: 1 }).filter(m => m.categoria !== 'REUNION_FIJA' || q.has(m.id)))(new Set(L.reunionesDia(d).fijas.map(m => m.id))) : [];
      g += `<div class="cal-d ${en ? '' : 'out'} ${d === L.hoy() ? 'today' : ''} ${i > 4 ? 'we' : ''} ${en && !list.length && !rut.length ? 'vac' : ''}" data-drop="dia:${d}" data-a="nuevo-ev" data-f="${d}" data-m="SI"><div class="cal-n"><span>${L.pd(d).getUTCDate()}<em> ${L.DIAS[i + 1]}</em></span>${w ? `<i class="tag ${w.num ? 'blue' : 'gray'}">${w.num ? 'S' + w.num : 'Receso'}</i>` : ''}</div>${list.map(e => evChip(e, false, false, true)).join('')}${rut.length ? `<div class="rutbox"><span class="rutlbl">Rutina</span>${rut.map(m => rutChip(m, d)).join('')}</div>` : ''}</div>`;
    }
  } while (L.pd(d).getUTCMonth() === m);
  const cnt = {}; for (const e of all('eventos')) if (L.enMensual(e)) cnt[e.fecha.slice(0, 7)] = (cnt[e.fecha.slice(0, 7)] || 0) + 1;
  return head(`${L.MESES[m]} ${y}`, `${cnt[ui.mes] || 0} evento${cnt[ui.mes] === 1 ? "" : "s"} este mes · arrastra un evento para cambiarlo de día`, ed() ? `<button class="btn sm dark" data-a="nuevo-ev" data-m="SI" data-f="${ui.mes === L.hoy().slice(0, 7) ? L.hoy() : ui.mes + '-01'}">${ic('plus')} Evento</button>` : '') +
    `<div class="pills scroll">${L.MESES.map((n, i) => i < 2 ? '' : `<button class="pill sm ${i === m ? 'on' : ''}" data-a="mes" data-m="${y}-${String(i + 1).padStart(2, '0')}">${n.slice(0, 3)}<i>${cnt[`${y}-${String(i + 1).padStart(2, '0')}`] || ''}</i></button>`).join('')}</div>
     <div class="pills scroll"><button class="pill sm ${ui.secMes ? '' : 'on'}" data-a="sec-mes" data-v="">Todas</button>${Object.entries(L.SECCIONES).map(([k, n]) => `<button class="pill sm ${ui.secMes === k ? 'on' : ''}" data-a="sec-mes" data-v="${k}"><i class="sw k-${K_SEC[k]}"></i>${n}</button>`).join('')}<span class="sep"></span><button class="pill sm ${ui.rutMes ? 'on' : ''}" data-a="rut-mes" aria-pressed="${ui.rutMes}">${ui.rutMes ? 'Ocultar' : 'Ver'} rutina</button></div>
     <div class="card nopad"><div class="cal">${g}</div></div>
     <div class="legend semleg">${LEY_SEC.concat(ui.rutMes ? [['ref', 'Reforzamiento'], ['tal', 'Taller extraescolar']] : []).map(([k, n]) => `<span><i class="sw k-${k}"></i>${n}</span>`).join('')}</div>`;
}

// ============ HORARIOS (área informativa: horarios y actividades permanentes) ============
const HOR_SECS = [['hor', 'Horarios', 'grid'], ['mat', 'Actividades permanentes', 'week']];
const horTabs = () => `<div class="pills sec">${HOR_SECS.map(([k, n, i]) => `<button class="pill ${ui.hSec === k ? 'on' : ''}" data-a="hsec" data-v="${k}">${ic(i)} ${n}</button>`).join('')}</div>`;
function vHorarios() { return ({ mat: vMat }[ui.hSec] || vHor)(); }

// ============ PERMISOS Y ESPACIOS (licencias, permisos y espacios) ============
const TRAM_SECS = [['lic', 'Licencias y permisos', 'user'], ['esp', 'Espacios', 'pin']];
const tramTabs = () => {
  const nSol = ed() ? solPend().length : 0;
  return `<div class="pills sec">${TRAM_SECS.map(([k, n, i]) => `<button class="pill ${ui.tSec === k ? 'on' : ''}" data-a="tsec" data-v="${k}">${ic(i)} ${n}${k === 'lic' && nSol ? `<i>${nSol}</i>` : ''}</button>`).join('')}</div>`;
};
function vTramites() { return ({ esp: vEsp }[ui.tSec] || vLic)(); }

/** Matriz de actividades permanentes: lo que se repite cada semana (talleres, reforzamientos, reuniones fijas).
 * Las terminadas siguen en la lista (en gris, «Terminó …»); en Semana y Calendario solo salen hasta su término. Dos vistas: lista por día u horario semanal. */
function vMat() {
  const h = L.hoy(), term = m => !!m.hasta && m.hasta < h, nFin = all('matriz').filter(term).length, grid = ui.matVista === 'grid';
  const base = all('matriz').filter(m => !ui.matSoloVig || !term(m)), cats = Object.entries(L.MATRIZ_CAT), ms = base.filter(m => !ui.matCat || m.categoria === ui.matCat);
  const vig = m => term(m) ? `Terminó ${L.fechaCorta(m.hasta)}` : [m.desde && m.desde > h ? `Desde ${L.fechaCorta(m.desde)}` : '', m.hasta ? `Hasta ${L.fechaCorta(m.hasta)}` : '', L.sinFechas(m).filter(x => x >= L.lunesDe(h)).length ? `No se hace: ${L.sinFechas(m).filter(x => x >= L.lunesDe(h)).map(L.fechaCorta).join(', ')}` : ''].filter(Boolean).join(' · ');
  const edit = m => adm() ? `data-a="edit-mat" data-id="${m.id}"` : '', lugar = m => [L.nombreEspacio(m.sala_id), m.grupo].filter(Boolean).join(' · ');
  const orden = l => l.sort((a, b) => term(a) - term(b) || L.tmin(a.ini) - L.tmin(b.ini));
  const col = d => { const l = orden(ms.filter(m => +m.dia === d));
    return `<div class="mat-col"><div class="mat-h"><b>${L.DIAS[d]}</b>${adm() ? `<button class="ibtn sm" data-a="nueva-mat" data-d="${d}" data-c="${esc(ui.matCat || 'TALLER_ACLE')}" aria-label="Agregar actividad el ${L.DIAS[d]}">${ic('plus')}</button>` : ''}</div>${l.map(m => `<div class="mat-it k-${kRut(m)} ${term(m) ? 'fin' : ''}" ${edit(m)}><small>${m.ini}–${m.fin}</small><b>${esc(m.titulo)}</b>${lugar(m) ? `<small>${esc(lugar(m))}</small>` : ''}${vig(m) ? `<small class="mat-vig">${esc(vig(m))}</small>` : ''}</div>`).join('') || '<p class="muted sm">—</p>'}</div>`; };
  // Horario semanal: cada actividad en su franja; las que se cruzan se reparten el ancho de la columna.
  const horario = () => {
    const ppm = 1.25, ini = ms.length ? Math.min(...ms.map(m => L.tmin(m.ini))) : 480, fin = ms.length ? Math.max(...ms.map(m => Math.max(L.tmin(m.fin), L.tmin(m.ini) + 30))) : 1080;
    const A = Math.floor(Math.min(ini, 480) / 60) * 60, B = Math.ceil(Math.max(fin, 1020) / 60) * 60, alto = (B - A) * ppm, hh = n => String(n).padStart(2, '0');
    const lay = d => {
      const l = ms.filter(m => +m.dia === d).map(m => ({ m, a: L.tmin(m.ini), b: Math.max(L.tmin(m.fin), L.tmin(m.ini) + 20) })).sort((x, y) => x.a - y.a || y.b - x.b);
      // Grupos de actividades que se cruzan; dentro de cada grupo, carriles.
      let grupo = [], finG = -1; const grupos = [];
      for (const x of l) { if (x.a >= finG && grupo.length) { grupos.push(grupo); grupo = []; } grupo.push(x); finG = Math.max(finG, x.b); }
      if (grupo.length) grupos.push(grupo);
      for (const g of grupos) { const fins = []; for (const x of g) { let k = fins.findIndex(f => f <= x.a); if (k < 0) { k = fins.length; fins.push(0); } fins[k] = x.b; x.k = k; } g.forEach(x => x.n = fins.length); }
      return l;
    };
    const L5 = [1, 2, 3, 4, 5].map(lay), anchos = L5.map(l => Math.max(2, ...l.map(x => x.n)));
    // Cada día es tan ancho como su mayor cruce de actividades (mínimo ~76 px por actividad); si no cabe, se desplaza a lo ancho.
    const dia = (l, i) => { const d = i + 1;
      return `<div class="mgd"><div class="mgd-h">${L.DIAS[d]}</div><div class="mgd-b" style="height:${alto}px;--hora:${60 * ppm}px">${l.map(({ m, a, b, k, n }) => `<div class="mgb k-${kRut(m)} ${term(m) ? 'fin' : ''} ${(b - a) * ppm < 34 ? 'corto' : ''}" ${edit(m)} style="top:${(a - A) * ppm}px;height:${(b - a) * ppm - 2}px;left:calc(${k / n * 100}% + 2px);width:calc(${100 / n}% - 4px)" title="${esc(`${m.ini}–${m.fin} ${m.titulo}${lugar(m) ? ' · ' + lugar(m) : ''}${term(m) ? ' · ' + vig(m) : ''}`)}"><small>${m.ini}–${m.fin}</small><b>${esc(m.titulo)}</b>${lugar(m) ? `<small>${esc(lugar(m))}</small>` : ''}</div>`).join('')}</div></div>`;
    };
    return `<div class="mgrid-w"><div class="mgrid" style="grid-template-columns:48px ${anchos.map(n => `minmax(${n * 76}px, ${n}fr)`).join(' ')}"><div class="mgt"><div class="mgd-h"></div><div class="mgt-b" style="height:${alto}px">${Array.from({ length: (B - A) / 60 + 1 }, (_, i) => `<span style="top:${i * 60 * ppm}px">${hh(A / 60 + i)}:00</span>`).join('')}</div></div>${L5.map(dia).join('')}</div></div>`;
  };
  return head('Actividades permanentes', 'Matriz semanal fija: se repite cada semana de clases (no en feriados ni recesos).', adm() ? `<button class="btn sm dark" data-a="nueva-mat" data-d="1" data-c="${esc(ui.matCat || 'TALLER_ACLE')}">${ic('plus')} Actividad</button>` : '') +
    `<div class="vbar"><div class="pills mat-vista"><button class="pill sm ${grid ? '' : 'on'}" data-a="mat-vista" data-v="">${ic('doc')} Lista</button><button class="pill sm ${grid ? 'on' : ''}" data-a="mat-vista" data-v="grid">${ic('grid')} Semanal</button></div></div>
    <div class="pills scroll"><button class="pill sm ${ui.matCat ? '' : 'on'}" data-a="mat-cat" data-v="">Todas<i>${base.length}</i></button>${cats.map(([k, n]) => `<button class="pill sm ${ui.matCat === k ? 'on' : ''}" data-a="mat-cat" data-v="${k}"><span class="dot k-${kRut({ categoria: k })}"></span>${n}<i>${base.filter(m => m.categoria === k).length}</i></button>`).join('')}${nFin ? `<span class="sep"></span><button class="pill sm ${ui.matSoloVig ? 'on' : ''}" data-a="mat-fin" aria-pressed="${!!ui.matSoloVig}" title="Ocultar o mostrar las ${nFin} terminadas">Solo vigentes</button>` : ''}</div>
     ${grid ? horario() : `<div class="matg">${[1, 2, 3, 4, 5].map(col).join('')}</div>`}${adm() ? '<p class="muted sm">Toca una actividad para editarla o eliminarla.</p>' : ''}`;
}

/** Licencias médicas que tocan el mes: inicio, término, días y reemplazos (toca una fila para asignarlos). */
function licMes(mes) {
  const ini = mes + '-01', fin = L.addDias(L.iso(new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5), 1))), -1), hoy = L.hoy();
  const l = all('ausencias').filter(a => a.tipo === 'LICENCIA' && a.fecha <= fin && (a.hasta || a.fecha) >= ini).sort((a, b) => a.fecha.localeCompare(b.fecha) || L.porApellido(a.func_id || a.nombre, b.func_id || b.nombre));
  const est = a => (a.hasta || a.fecha) < hoy ? ['Terminada', 'gray'] : a.fecha > hoy ? ['Próxima', 'blue'] : ['En curso', 'pink'];
  return `<div class="card"><div class="ch"><h3>Licencias médicas de ${L.MESES[+mes.slice(5) - 1].toLowerCase()}</h3>${ed() ? `<button class="btn sm" data-a="nueva-lic">${ic('plus')} Registrar ausencia</button>` : ''}</div>${l.length ? `<table class="tbl lic-tbl"><thead><tr><th>Funcionario/a</th><th>Inicio</th><th>Término</th><th>Días</th><th>Reemplazos</th><th>Estado</th></tr></thead><tbody>${l.map(a => { const r = resumenReemp(a), e = est(a);
    return `<tr data-a="reemp" data-id="${a.id}"><td><b>${esc(nc(nomAus(a)))}</b></td><td>${L.fechaCorta(a.fecha)}</td><td>${L.fechaCorta(a.hasta || a.fecha)}</td><td>${diasEntre(a.fecha, a.hasta || a.fecha)}</td><td class="${r ? '' : 'sin-r'}">${esc(r || 'Sin reemplazo · asignar')}</td><td><span class="tag ${e[1]}">${e[0]}</span></td></tr>`; }).join('')}</tbody></table>`
    : '<p class="muted">No hay licencias médicas en este mes.</p>'}</div>`;
}
/** Días de licencia médica en el año por funcionario (corridos y hábiles, recortados al año). */
function licAnual(y) {
  const por = new Map(), ini = `${y}-01-01`, fin = `${y}-12-31`;
  for (const a of all('ausencias')) {
    if (a.tipo !== 'LICENCIA') continue;
    const de = a.fecha < ini ? ini : a.fecha, ha = (a.hasta || a.fecha) > fin ? fin : (a.hasta || a.fecha); if (de > ha) continue;
    const fu = a.func_id ? get('funcionarios', a.func_id) : funcPorNombre(a.nombre), k = fu ? fu.id : L.norm(a.nombre);
    const r = por.get(k) || { ref: fu ? fu.id : a.nombre, n: 0, corridos: 0, habiles: 0, periodos: [] };
    r.n++; r.corridos += diasEntre(de, ha); for (let f = de; f <= ha; f = L.addDias(f, 1)) if (L.dow(f) <= 5) r.habiles++;
    r.periodos.push([a.fecha, a.hasta || a.fecha]); por.set(k, r);
  }
  for (const f of all('funcionarios')) if (!por.has(f.id)) por.set(f.id, { ref: f.id, n: 0, corridos: 0, habiles: 0, periodos: [] });
  const filas = [...por.values()].sort((a, b) => b.corridos - a.corridos || L.porApellido(a.ref, b.ref)), con = filas.filter(r => r.n).length, sum = k => filas.reduce((s, r) => s + r[k], 0);
  return `<div class="card"><div class="ch"><h3>Días de licencia médica ${y} por funcionario</h3>${S.nube ? '<button class="btn sm" data-a="recargar-todo">Actualizar desde la Hoja</button>' : ''}</div><table class="tbl adm-tbl"><thead><tr><th>Funcionario/a</th><th>Licencias</th><th>Días corridos</th><th>Días hábiles</th><th>Períodos</th></tr></thead><tbody>${filas.map(r =>
    `<tr${r.n ? '' : ' class="cero"'}><td><b>${esc(nc(r.ref))}</b></td><td>${r.n}</td><td><b>${r.corridos}</b></td><td>${r.habiles}</td><td class="muted sm">${esc(r.periodos.sort((a, b) => a[0].localeCompare(b[0])).map(([d, h]) => d === h ? L.fechaCorta(d) : L.fechaCorta(d) + ' al ' + L.fechaCorta(h)).join(', '))}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th>Total colegio</th><th>${sum('n')}</th><th>${sum('corridos')}</th><th>${sum('habiles')}</th><th></th></tr></tfoot></table><p class="muted sm">${filas.length} personas · ${con} con licencia médica en ${y}. Días corridos de cada licencia dentro del año; días hábiles = lunes a viernes.</p></div>`;
}
/** Días administrativos usados en el año por cada funcionario (días hábiles; ½ día cuenta 0,5). */
// ============ MODO REVISIÓN (oculto: 5 toques en el escudo) ============
// Lista lo que parece inconsistente o faltante en los datos y lleva directo a corregirlo. Lo ignorado se recuerda en este dispositivo.
const REV_IGN = 'sigutp:rev-ign';
const revIgn = () => { try { return new Set(JSON.parse(localStorage.getItem(REV_IGN) || '[]')); } catch { return new Set(); } };
const SEV = { error: ['Error', 'pink', 'alert'], aviso: ['Revisar', 'amber', 'alert'], info: ['Completar', 'blue', 'edit'] };
function vRevision() {
  if (!ed()) return head('Revisión de datos', '') + '<div class="card empty"><p>Solo para la Jefatura de UTP.</p></div>';
  const ign = revIgn(), todo = L.revisarDatos(), vis = todo.filter(x => ui.revIgn ? ign.has(x.k) : !ign.has(x.k));
  const grupos = [...new Set(todo.map(x => x.g))], g = grupos.includes(ui.revG) ? ui.revG : '', sv = ui.revS || '';
  const l = vis.filter(x => (!g || x.g === g) && (!sv || x.sev === sv)).sort((a, b) => ['error', 'aviso', 'info'].indexOf(a.sev) - ['error', 'aviso', 'info'].indexOf(b.sev));
  const n = k => vis.filter(x => x.sev === k).length, lim = ui.revN || 60;
  return head('Revisión de datos', `Modo secreto · ${vis.length ? `${vis.length} cosa${vis.length > 1 ? 's' : ''} por revisar` : 'todo en orden'}${ign.size ? ` · ${ign.size} ignorada${ign.size > 1 ? 's' : ''}` : ''}`,
    `<button class="btn" data-a="rev-ign-ver">${ui.revIgn ? 'Ver pendientes' : 'Ver ignoradas'}</button><a class="btn" href="#hoy">Salir</a>`) +
    `<div class="grid3 rev-kpi">${['error', 'aviso', 'info'].map(k => `<button class="card kpi ${sv === k ? 'sel' : ''}" data-a="rev-s" data-v="${sv === k ? '' : k}"><div class="kh"><span class="avatar ${SEV[k][1]}">${ic(SEV[k][2])}</span><span>${k === 'error' ? 'Errores<br> de datos' : k === 'aviso' ? 'Cosas<br> por revisar' : 'Datos<br> por completar'}</span></div><div class="big">${n(k)}</div></button>`).join('')}</div>
     <div class="pills scroll"><button class="pill ${!g ? 'on' : ''}" data-a="rev-g" data-v="">Todo<i>${vis.length}</i></button>${grupos.map(x => `<button class="pill ${g === x ? 'on' : ''}" data-a="rev-g" data-v="${esc(x)}">${esc(x)}<i>${vis.filter(y => y.g === x).length}</i></button>`).join('')}</div>
     <div class="card nopad">${l.length ? `<ul class="rev-l">${l.slice(0, lim).map(x => `<li class="rev-${x.sev}"><span class="tag ${SEV[x.sev][1]}">${SEV[x.sev][0]}</span><div class="grow"><b>${esc(x.txt)}</b>${x.det ? `<small>${esc(x.det)}</small>` : ''}<small class="rev-g">${esc(x.g)}</small></div>${x.t ? `<button class="btn sm dark" data-a="rev-fix" data-t="${esc(x.t)}" data-id="${esc(x.id)}">${ic('edit')} Corregir</button>` : ''}<button class="btn sm" data-a="rev-ign" data-k="${esc(x.k)}">${ui.revIgn ? 'Volver a mostrar' : 'Ignorar'}</button></li>`).join('')}</ul>${l.length > lim ? `<div class="rev-mas"><button class="btn" data-a="rev-mas">Mostrar ${Math.min(60, l.length - lim)} más (quedan ${l.length - lim})</button></div>` : ''}` : `<div class="empty"><p>${ui.revIgn ? 'No hay avisos ignorados.' : '✓ Nada pendiente en esta selección.'}</p></div>`}</div>`;
}
function revFix(t, id) {
  if (t === 'ausencias') return mAusencia(id); if (t === 'eventos') return mEvento(id); if (t === 'bloques') return mBloque(id); if (t === 'cumpleanos') return mCumple(id);
  if (t === 'reservas') return toast('Las reservas se corrigen en la Hoja (pestaña 12_Reservas)', 'err');
  return mCrud(t, id);
}
let toquesEscudo = [];

// ============ SOLICITUDES DE PERMISO (desde la vista docente) ============
const solPend = () => all('solicitudes').filter(x => x.estado === 'PENDIENTE').sort((a, b) => a.fecha.localeCompare(b.fecha));
const perSol = x => `${L.fechaCorta(x.fecha)}${x.hasta && x.hasta !== x.fecha ? ' al ' + L.fechaCorta(x.hasta) : ''}${x.tipo === 'ADMIN_MEDIO' ? (x.jornada === 'TARDE' ? ' · tarde' : ' · mañana') : ''}`;
// ============ ACCIONES PENDIENTES (Hoy) ============
/** Lo que la app detecta y alguien del equipo debería resolver: reemplazos sin cubrir, solicitudes, choques de espacio y datos. */
function pendientes() {
  const h = L.hoy(), out = [], add = (g, k, txt, det, a) => out.push({ g, k, txt, det, a });
  // 1. reemplazos sin cubrir: próximos 10 días hábiles
  let f = L.proximoHabil(h);
  for (let i = 0; i < 10; i++, f = L.proximoHabil(L.addDias(f, 1))) {
    const r = L.resumenDia(f), sin = r.afectados - r.cubiertos; if (!sin) continue;
    const quien = r.aus.filter(a => L.afectados(a, f).some(x => !x.cubre)).map(a => nc(nomAus(a) || a.nombre));
    add('Reemplazos sin cubrir', 'r', `${L.DIAS[L.dow(f)]} ${L.fechaCorta(f)}: ${sin} bloque${sin > 1 ? 's' : ''} sin cubrir`, quien.join(', '), `data-a="ir-dia" data-f="${f}"`);
  }
  // 2. solicitudes de permiso por responder
  for (const x of solPend()) add('Solicitudes por responder', 's', `${nc(x.func_id || x.nombre)} · ${L.SOL_TIPOS[x.tipo] || 'Solicitud'}`, x.fecha ? L.fechaCorta(x.fecha) : '', `data-a="ver-sol" data-id="${esc(x.id)}"`);
  // 3. actividades de las próximas dos semanas que chocan en un espacio
  const fin = L.addDias(h, 14);
  for (const e of all('eventos')) if (e.fecha >= h && e.fecha <= fin && L.usosEspacio(e).length) { const c = L.colisiones(e); if (c.length) add('Choques de espacio', 'c', `${L.fechaCorta(e.fecha)} · ${e.titulo} (${[...new Set(L.usosEspacio(e).map(u => L.nombreEspacio(u.id)))].join(', ')})`, c.slice(0, 2).join(' · ') + (c.length > 2 ? ' …' : ''), `data-a="edit-ev" data-id="${esc(e.id)}"`); }
  // 4. datos: personas sin correo (no pueden entrar) y lo demás del modo revisión, agrupado
  const ign = revIgn(), rev = L.revisarDatos().filter(x => !ign.has(x.k));
  const sinCorreo = rev.filter(x => /sin correo institucional/.test(x.txt));
  if (sinCorreo.length) add('Datos por completar', 'm', `${sinCorreo.length} funcionario${sinCorreo.length > 1 ? 's' : ''} sin correo: no pueden entrar a la plataforma`, sinCorreo.slice(0, 4).map(x => x.txt.split(':')[0]).join(', ') + (sinCorreo.length > 4 ? '…' : ''), `data-a="pend-rev" data-g="${esc(sinCorreo[0].g)}"`);
  const grupos = {}; for (const x of rev) if (x.sev !== 'info' && !sinCorreo.includes(x)) (grupos[x.g] = grupos[x.g] || []).push(x);
  for (const [g, l] of Object.entries(grupos)) { const e = l.filter(x => x.sev === 'error').length;
    add('Datos por revisar', 'd', `${g}: ${l.length} por revisar${e ? ` (${e} error${e > 1 ? 'es' : ''})` : ''}`, l.slice(0, 2).map(x => x.txt).join(' · '), `data-a="pend-rev" data-g="${esc(g)}"`); }
  return out;
}
function mPendientes() {
  const l = pendientes(), gs = [...new Set(l.map(x => x.g))];
  modal('Acciones pendientes', l.length ? gs.map(g => `<h4 class="pend-g">${esc(g)} <span class="tag gray">${l.filter(x => x.g === g).length}</span></h4><ul class="pend-l">${l.filter(x => x.g === g).map(x => `<li><button class="pend-it k-${x.k}" ${x.a}><b>${esc(x.txt)}</b>${x.det ? `<small>${esc(x.det)}</small>` : ''}</button></li>`).join('')}</ul>`).join('') : '<p>✓ No hay nada pendiente.</p>', '');
}
function cardSolicitudes() {
  const l = ed() ? solPend() : []; if (!l.length) return '';
  return `<div class="card sol-card"><div class="ch"><h3>${ic('inbox')} Solicitudes de permiso <span class="tag amber">${l.length}</span></h3></div>${l.map(x => `<button class="sol-it" data-a="ver-sol" data-id="${esc(x.id)}"><b>${esc(nc(x.func_id || x.nombre))}</b><span>${esc(L.SOL_TIPOS[x.tipo] || x.tipo)} · ${esc(perSol(x))}</span><small>${Object.keys(L.materiales(x)).length} bloque(s) con material</small>${ic('right')}</button>`).join('')}</div>`;
}
/** Días administrativos ya usados en el año (ausencias registradas). */
function usadosAdm(fid, y) {
  let n = 0; const nom = L.norm(L.nombreCompleto(get('funcionarios', fid)));
  for (const a of all('ausencias')) if ((a.tipo === 'ADMINISTRATIVO' || a.tipo === 'ADMIN_MEDIO') && (a.func_id === fid || (!a.func_id && nom && L.norm(a.nombre) === nom)))
    for (let f = a.fecha, h = a.hasta || a.fecha; f <= h; f = L.addDias(f, 1)) if (f.startsWith(y) && L.dow(f) <= 5) n += a.tipo === 'ADMIN_MEDIO' ? .5 : 1;
  return n;
}
function mSolicitud(id) {
  const x = get('solicitudes', id); if (!x) return; const m = L.materiales(x), y = x.fecha.slice(0, 4), us = usadosAdm(x.func_id, y), est = L.SOL_ESTADOS[x.estado] || L.SOL_ESTADOS.PENDIENTE;
  const lista = L.tramosPeriodo(x.func_id, x.fecha, x.hasta, x.jornada), cruces = all('ausencias').filter(a => a.func_id === x.func_id && a.fecha <= (x.hasta || x.fecha) && (a.hasta || a.fecha) >= x.fecha);
  const fila = ({ f, t, key }) => { const k = m[key] || {}; return `<div class="sol-b"><div><b>${esc(L.DIAS[L.dow(f)])} ${L.fechaCorta(f)} · ${t.ini}–${t.fin}</b><small>${esc(t.b.curso_id ? L.cursoCorto(t.b.curso_id) : t.b.detalle || '')} · ${esc(materia(t.b))}</small></div><div>${k.t ? `<p>${conEnlaces(k.t)}</p>` : ''}${(k.a || []).map(a => `<a class="chip sm" href="${esc(a.u)}" target="_blank" rel="noopener">${ic('doc')} ${esc(a.n)}</a>`).join('')}${k.l ? `<p>${conEnlaces(k.l)}</p>` : ''}${!k.t && !k.l && !(k.a || []).length ? '<span class="tag pink">Sin material</span>' : ''}</div></div>`; };
  modal(`${L.SOL_TIPOS[x.tipo] || 'Solicitud'} · ${nc(x.func_id || x.nombre)}`, `
    <div class="sel flat lic-ficha"><div class="stat"><b>${esc(perSol(x))}</b><small>Período</small></div><div class="stat"><b>${String(us).replace('.', ',')}</b><small>Administrativos usados ${y}</small></div><div class="stat"><b>${lista.length}</b><small>Bloques a cubrir</small></div><div class="stat"><span class="tag ${est[1]}">${est[0]}</span><small>${esc(x.creado || '')}</small></div></div>
    ${x.motivo ? `<p><b>Motivo:</b> ${esc(x.motivo)}</p>` : ''}
    ${cruces.length ? `<div class="alert">${ic('alert')}<div>Ya tiene registrado en esas fechas: ${cruces.map(a => `<b>${esc(L.AUS_TIPOS[a.tipo] || a.tipo)}</b> ${L.fechaCorta(a.fecha)}`).join(' · ')}.</div></div>` : ''}
    <h4>Material para los reemplazos</h4>${lista.length ? lista.map(fila).join('') : '<p class="muted sm">No deja clases en ese período.</p>'}
    ${x.estado === 'PENDIENTE' && ed() ? `<div class="fld"><label for="sol-resp">Respuesta para el docente (opcional)</label><input id="sol-resp" maxlength="200" placeholder="Ej.: aprobado, recuerda firmar el libro"></div>` : x.respuesta ? `<p><b>Respuesta:</b> ${esc(x.respuesta)}</p>` : ''}`,
    x.estado === 'PENDIENTE' && ed() ? `<button class="btn" data-a="sol-rechazar" data-id="${esc(id)}">Rechazar</button><span class="grow"></span><button class="btn dark" data-a="sol-aprobar" data-id="${esc(id)}">${ic('check')} Aprobar y registrar</button>` : (x.aus_id && get('ausencias', x.aus_id) ? `<button class="btn" data-a="edit-aus" data-id="${esc(x.aus_id)}">Ver la ausencia</button>` : ''), 'wide');
}
function resolverSol(id, ok) {
  const x = get('solicitudes', id); if (!x || x.estado !== 'PENDIENTE' || !ed()) return;
  const resp = (($('#sol-resp') || {}).value || '').trim(), hoyH = new Date().toISOString().slice(0, 16).replace('T', ' ');
  if (!ok) { put('solicitudes', { ...x, estado: 'RECHAZADA', respuesta: resp || 'Rechazada por UTP', resuelto: hoyH }); cerrarModal(); return toast('Solicitud rechazada: el docente verá la respuesta', 'ok'); }
  const m = L.materiales(x), cob = {}; for (const { key } of L.tramosPeriodo(x.func_id, x.fecha, x.hasta, x.jornada)) { const n = L.notaMaterial(m[key]); if (n) cob['n|' + key] = n; }
  const aid = S.uid('AU'), fu = get('funcionarios', x.func_id);
  put('ausencias', { id: aid, fecha: x.fecha, hasta: x.hasta || '', func_id: x.func_id, nombre: fu ? L.nombreCompleto(fu) : x.nombre, tipo: x.tipo, jornada: x.jornada || 'AMBAS', nota: [x.motivo, 'Solicitado desde la app'].filter(Boolean).join(' · '), cobertura: Object.keys(cob).length ? JSON.stringify(cob) : '' });
  put('solicitudes', { ...x, estado: 'APROBADA', respuesta: resp, aus_id: aid, resuelto: hoyH });
  cerrarModal(); irAus = x.fecha; toast('Aprobada y registrada como ausencia (con el material en cada bloque)', 'ok', ['Ir a ese día', 'ir-aus']);
}
function adminAnual(y) {
  const por = new Map(), ini = `${y}-01-01`, fin = `${y}-12-31`;
  for (const a of all('ausencias')) {
    if (a.tipo !== 'ADMINISTRATIVO' && a.tipo !== 'ADMIN_MEDIO') continue;
    const fu = a.func_id ? get('funcionarios', a.func_id) : funcPorNombre(a.nombre); // misma persona aunque venga sin id desde la planilla
    const k = fu ? fu.id : L.norm(a.nombre), r = por.get(k) || { ref: fu ? fu.id : a.nombre, completos: 0, medios: 0, fechas: [] };
    for (let f = a.fecha < ini ? ini : a.fecha, h = (a.hasta || a.fecha) > fin ? fin : (a.hasta || a.fecha); f <= h; f = L.addDias(f, 1)) {
      if (L.dow(f) > 5) continue; if (a.tipo === 'ADMIN_MEDIO') r.medios++; else r.completos++; r.fechas.push([f, a.tipo === 'ADMIN_MEDIO']);
    }
    if (r.completos || r.medios) por.set(k, r);
  }
  for (const f of all('funcionarios')) if (!por.has(f.id)) por.set(f.id, { ref: f.id, completos: 0, medios: 0, fechas: [] }); // también quienes no han usado días
  const filas = [...por.values()].map(r => ({ ...r, total: r.completos + r.medios / 2 })).sort((a, b) => b.total - a.total || L.porApellido(a.ref, b.ref));
  const ceros = filas.filter(r => !r.total).length;
  const n = x => String(x).replace('.', ',');
  return `<div class="card"><div class="ch"><h3>Días administrativos ${y} por funcionario</h3>${S.nube ? '<button class="btn sm" data-a="recargar-todo">Actualizar desde la Hoja</button>' : ''}</div>${filas.some(r => r.total) || filas.length ? `<table class="tbl adm-tbl"><thead><tr><th>Funcionario/a</th><th>Días completos</th><th>Medios días</th><th>Total</th><th>Fechas</th></tr></thead><tbody>${filas.map(r =>
    `<tr${r.total ? '' : ' class="cero"'}><td><b>${esc(nc(r.ref))}</b></td><td>${r.completos}</td><td>${r.medios}</td><td><b>${n(r.total)}</b></td><td class="muted sm">${esc(r.fechas.sort((a, b) => a[0].localeCompare(b[0])).map(([f, m]) => L.fechaCorta(f) + (m ? ' (½)' : '')).join(', '))}</td></tr>`).join('')}</tbody><tfoot><tr><th>Total colegio</th><th>${filas.reduce((s, r) => s + r.completos, 0)}</th><th>${filas.reduce((s, r) => s + r.medios, 0)}</th><th>${n(filas.reduce((s, r) => s + r.total, 0))}</th><th></th></tr></tfoot></table>`
    : `<p class="muted">No hay días administrativos registrados en ${y}.</p>`}<p class="muted sm">${filas.length} personas · ${ceros} sin días administrativos en ${y}. Se cuentan los días hábiles (lunes a viernes) de cada permiso; el ½ día administrativo suma 0,5.</p></div>`;
}
/** Licencias médicas y permisos administrativos en vista de calendario (lunes a viernes). */
/** Resumen de los reemplazos de un período: "Ana Pérez" o "3ºMC: Ana Pérez · 2ºMB: Luis Soto". */
function resumenReemp(a) {
  const c = L.cob(a), r = c['*|*'] ? [nc(c['*|*'])] : [];
  if (c['*|modo'] === 'sin-reemplazo') return 'No requiere reemplazo'; if (c['*|modo'] === 'contratado') return 'Contratado: ' + nc(c['*|*']);
  for (const k of Object.keys(c)) if (k.startsWith('*|') && k !== '*|*' && k !== '*|modo') r.push(`${L.cursoCorto(k.slice(2))}: ${c[k] ? nc(c[k]) : 'sin reemplazo'}`);
  const d = Object.keys(c).filter(k => !k.startsWith('*|') && !k.startsWith('n|') && c[k]).length;
  return r.concat(d ? [`${d} bloque${d > 1 ? 's' : ''} asignado${d > 1 ? 's' : ''} por día`] : []).join(' · ');
}
const DIA3 = d => L.DIAS[d].slice(0, 3);
/** Ficha de una licencia o permiso: inicio, término, días y su reemplazo COMPLETO (para todo el período).
 * Los reemplazos por bloque se asignan solo en «Hoy», día a día. */
function mReemplazos(id, nuevo) {
  const a = get('ausencias', id); if (!a) return; const c = L.cob(a), cs = L.cursosDelPeriodo(a), fin = a.hasta || a.fecha, modo = L.modoReemp(a);
  let habiles = 0; for (let f = a.fecha; f <= fin; f = L.addDias(f, 1)) if (L.dow(f) <= 5) habiles++;
  const corridos = diasEntre(a.fecha, fin), hoyF = L.hoy(), diaHoy = L.proximoHabil(a.fecha > hoyF ? a.fecha : hoyF <= fin ? hoyF : a.fecha);
  // reglas antiguas (por curso o «todo el período» sin modo): se respetan y se pueden quitar
  const viejas = Object.keys(c).filter(k => k.startsWith('*|') && k !== '*|modo' && !(modo && k === '*|*'));
  const dato = (k, v) => `<div class="stat"><b>${v}</b><small>${k}</small></div>`;
  const opc = [['', 'Se cubre por bloques en «Hoy»', 'Cada día aparece en «Hoy» con sus bloques para asignar quién toma cada curso.'],
    ['contratado', 'Una persona todo el período', 'Reemplazante contratado (o un funcionario) que toma todas sus horas. Ya no aparece en «Hoy»; sí en el parte diario.'],
    ['sin-reemplazo', 'No requiere reemplazo', 'Queda resuelta para todo el período y no aparece en «Hoy».']];
  modal(`${L.AUS_TIPOS[a.tipo] || 'Ausencia'} · ${nc(nomAus(a))}`,
    `${nuevo ? `<div class="alert green">${ic('check')}<div>Registrada. Indica cómo se reemplaza durante el período.</div></div>` : ''}
     <div class="sel flat lic-ficha">${dato('Inicio', L.fechaCorta(a.fecha))}${dato('Término', L.fechaCorta(fin))}${dato(a.tipo === 'LICENCIA' ? 'Días corridos' : 'Días hábiles', a.tipo === 'LICENCIA' ? corridos : (a.tipo === 'ADMIN_MEDIO' ? '½' : habiles))}${dato('Tramo', esc(L.textoTramo(a.jornada) || 'Día completo'))}</div>
     ${a.nota ? `<p class="muted sm">${esc(a.nota)}</p>` : ''}
     <p class="muted sm">${cs.length ? `Deja ${cs.length} curso${cs.length > 1 ? 's' : ''}: ${cs.map(r => esc(r.curso ? L.cursoCorto(r.curso) : unidadTxt(r.bloques[0]))).join(', ')}.` : a.func_id ? 'No tiene clases lectivas en este período.' : 'Persona fuera de la nómina: sin horario registrado.'}</p>
     <form class="rp-form" data-form="reemp" data-id="${esc(id)}">
       <div class="rp-opc">${opc.map(([v, n, d]) => `<label class="rp-op"><input type="radio" name="rp-modo" value="${v}" ${modo === v ? 'checked' : ''} ${ed() ? '' : 'disabled'}><span><b>${n}</b><small>${d}</small></span></label>`).join('')}</div>
       <div class="fld rp-todo" ${modo === 'contratado' ? '' : 'hidden'}><label for="rp-todo">Nombre de quien reemplaza</label><input id="rp-todo" list="dl-func" value="${esc(modo === 'contratado' ? nc(c['*|*'] || '') : '')}" placeholder="Ej.: reemplazante contratado" autocomplete="off" ${ed() ? '' : 'disabled'}></div>
       ${viejas.length ? `<div class="alert rp-viejas">${ic('alert')}<div>Reemplazos registrados antes para el período: ${viejas.map(k => `${k === '*|*' ? 'todos los cursos' : esc(L.cursoCorto(k.slice(2)))}: <b>${esc(c[k] ? nc(c[k]) : 'sin reemplazo')}</b>`).join(' · ')}. Se mantienen en «Hoy».${ed() ? ` <label class="chk"><input type="checkbox" name="rp-quitar" value="1"><span>Quitarlos al guardar</span></label>` : ''}</div></div>` : ''}
     </form>`,
    ed() ? `<button class="btn" data-a="edit-aus" data-id="${esc(id)}">Editar fechas y datos</button>${cs.length ? `<button class="btn" data-a="ir-dia" data-f="${diaHoy}">Ver en «Hoy»</button>` : ''}<span class="grow"></span><button class="btn dark" data-a="rp-guardar">${ic('check')} Guardar</button>` : '');
}
const TIPO_LIC = a => a.tipo === 'LICENCIA' ? 'lic' : (a.tipo === 'ADMINISTRATIVO' || a.tipo === 'ADMIN_MEDIO') ? 'adm' : 'otra';
function vAusenciasCal(modo) {
  if (!ui.licMes) ui.licMes = ui.fecha.slice(0, 7);
  const [y, mm] = ui.licMes.split('-').map(Number), m = mm - 1, hoy = L.hoy();
  const esAdm = modo === 'adm';
  const filtro = esAdm
    ? (a => TIPO_LIC(a) === 'adm')
    : (a => ui.licOtras ? TIPO_LIC(a) !== 'adm' : TIPO_LIC(a) === 'lic');
  const aus = all('ausencias').filter(filtro);
  let d = L.lunesDe(`${ui.licMes}-01`), g = [1, 2, 3, 4, 5].map(i => `<div class="cal-h">${L.DIAS[i].slice(0, 3)}</div>`).join('');
  do {
    for (let i = 0; i < 5; i++) {
      const f = L.addDias(d, i), en = L.pd(f).getUTCMonth() === m, l = aus.filter(a => L.ausActiva(a, f)).sort((a, b) => TIPO_LIC(a).localeCompare(TIPO_LIC(b)) || L.porApellido(a.func_id || a.nombre, b.func_id || b.nombre));
      g += `<div class="cal-d lic-d ${en ? '' : 'out'} ${f === hoy ? 'today' : ''}" ${ed() ? `data-a="nueva-lic" data-tipo="${esAdm ? 'ADMINISTRATIVO' : 'LICENCIA'}" data-f="${f}"` : ''}><div class="cal-n"><span>${L.pd(f).getUTCDate()}</span>${l.length ? `<i class="tag gray">${l.length}</i>` : ''}</div>${l.map(a => `<div class="lic-chip ${TIPO_LIC(a)}" data-a="reemp" data-id="${a.id}" title="${esc(nomAus(a) + ' · ' + (L.AUS_TIPOS[a.tipo] || a.tipo) + ' · ' + L.fechaCorta(a.fecha) + ' al ' + L.fechaCorta(a.hasta || a.fecha))}">${esc(nombreParte(nomAus(a)))}${a.tipo === 'ADMIN_MEDIO' ? ' ½' : ''}</div>`).join('')}</div>`;
    }
    d = L.addDias(d, 7);
  } while (L.pd(d).getUTCMonth() === m && d.slice(0, 7) === ui.licMes);
  const prox = aus.filter(a => (a.hasta || a.fecha) >= hoy).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const dias = a => { if (TIPO_LIC(a) !== 'adm') return Math.round((L.pd(a.hasta || a.fecha) - L.pd(a.fecha)) / 864e5) + 1;
    let n = 0; for (let f = a.fecha; f <= (a.hasta || a.fecha); f = L.addDias(f, 1)) if (L.dow(f) <= 5) n++; return n; };
  const mesTxt = (k, paso) => { const dt = new Date(Date.UTC(y, m + paso, 1)); return dt.toISOString().slice(0, 7); };
  const titulo = esAdm ? 'Permisos administrativos' : 'Licencias médicas';
  const sub = esAdm
    ? `${L.MESES[m]} ${y} · solicitudes pendientes y días administrativos registrados`
    : `${L.MESES[m]} ${y} · licencias médicas vigentes, historial y días corridos`;
  const btn = ed()
    ? `<button class="btn sm dark" data-a="nueva-lic" data-tipo="${esAdm ? 'ADMINISTRATIVO' : 'LICENCIA'}">${ic('plus')} ${esAdm ? 'Registrar permiso' : 'Registrar licencia'}</button>`
    : '';
  const extraToggle = esAdm
    ? ''
    : `<div class="pills scroll"><button class="pill sm ${ui.licOtras ? '' : 'on'}" data-a="lic-otras" data-v="0"><span class="lic-dot lic"></span>Solo licencias médicas</button><button class="pill sm ${ui.licOtras ? 'on' : ''}" data-a="lic-otras" data-v="1">Incluir otras ausencias</button></div>`;
  return head(titulo, sub, `<div class="datenav"><button class="ibtn" data-a="lic-mes" data-v="${mesTxt(0, -1)}" aria-label="Mes anterior">${ic('left')}</button><button class="pill" data-a="lic-mes" data-v="${hoy.slice(0, 7)}">${L.MESES[m]}</button><button class="ibtn" data-a="lic-mes" data-v="${mesTxt(0, 1)}" aria-label="Mes siguiente">${ic('right')}</button></div>` + btn)
    + (esAdm ? cardSolicitudes() : '')
    + extraToggle
    + `<div class="card nopad"><div class="cal cal5">${g}</div></div>`
    + (!esAdm ? licMes(ui.licMes) : '')
    + `<div class="card"><h3>${esAdm ? 'Permisos vigentes y próximos' : 'Licencias vigentes y próximas'}</h3>${prox.length ? `<div class="lic-list">${prox.map(a => `<div class="lic-row" data-a="reemp" data-id="${a.id}"><span class="lic-dot ${TIPO_LIC(a)}"></span><b>${esc(nc(nomAus(a)))}</b><span>${esc(L.AUS_TIPOS[a.tipo] || a.tipo)}</span><span>${L.fechaCorta(a.fecha)}${a.hasta && a.hasta !== a.fecha ? ' al ' + L.fechaCorta(a.hasta) : ''} · ${dias(a)} día${dias(a) > 1 ? 's' : ''}${TIPO_LIC(a) === 'adm' ? ' hábil' + (dias(a) > 1 ? 'es' : '') : ''}${a.fecha <= hoy ? ' · <b>en curso</b>' : ''}</span><span class="${resumenReemp(a) ? '' : 'sin-r'}">${esc(resumenReemp(a) || 'Sin reemplazo')}</span></div>`).join('')}</div>` : `<p class="muted">${esAdm ? 'No hay permisos administrativos vigentes.' : 'No hay licencias médicas vigentes.'}</p>`}</div>`
    + (esAdm ? adminAnual(y) : licAnual(y));
}
function vPermisosAdmin() { return vAusenciasCal('adm'); }
function vLicenciasMed() { return vAusenciasCal('lic'); }
function vLic() { return vPermisosAdmin(); }

function filasBloque(jor) { return L.BLOQUES.filter(b => !jor || (jor === 'MANANA' ? b.j === 'M' : b.j === 'T')); }
function celdas(blocks) { const m = {}; for (const b of blocks) { const c = L.bloqueDe(b.ini, b.fin); if (c) (m[c + '|' + b.dia] = m[c + '|' + b.dia] || []).push(b); } return m; }
function ausenteEn(fecha, b) { return L.ausenciasDe(fecha).find(a => a.func_id === b.func_id && L.enJornada(a.jornada, b.ini, b.fin)); }
function grillaHor(blocks, rows, modo, pref) {
  const m = celdas(blocks), l = lunes();
  let g = `<div class="hg"><div class="hg-c"></div>${[1, 2, 3, 4, 5].map(d => `<div class="hg-d ${L.addDias(l, d - 1) === L.hoy() ? 'today' : ''}"><b>${L.DIAS[d]}</b><span>${L.fechaCorta(L.addDias(l, d - 1))}</span></div>`).join('')}`;
  for (const r of rows) {
    g += `<div class="hg-b"><b>${r.c}</b><small>${r.i}<br>${r.f}</small></div>`;
    for (let d = 1; d <= 5; d++) {
      const bs = (m[r.c + '|' + d] || []).sort((a, b) => (a.tipo === 'CLASE' ? 0 : 1) - (b.tipo === 'CLASE' ? 0 : 1)), f = L.addDias(l, d - 1), key = `${pref}:${r.c}:${d}`;
      g += `<div class="hg-cell" data-drop="${key}" ${adm() ? `data-a="nuevo-blq" data-d="${d}" data-c="${r.c}"` : ''}>${bs.map((b, i) => {
        const T = L.TIPOS[b.tipo] || L.TIPOS.GESTION, au = b.tipo === 'CLASE' && ausenteEn(f, b), cu = au && L.cob(au)[f + '|' + b.id];
        const t = modo === 'curso' ? (b.tipo === 'CLASE' ? `<b>${esc(materia(b))}</b><small>${L.esMarcaElectivo(b) ? 'ver electivos' : esc(nc(fn(b.func_id)))}</small>` : `PIE · ${esc(nc(fn(b.func_id)))}`)
          : `<b>${esc(b.curso_id ? L.nombreCurso(b.curso_id) : T.n)}</b><small>${esc(b.curso_id ? materia(b) : b.detalle || '')}</small>`;
        return `<div class="hb ${T.k} ${b.tipo !== 'CLASE' && modo === 'curso' ? 'mini' : ''} ${au ? 'aus' : ''}" ${adm() && i === 0 ? `data-drag="${key}"` : ''} ${L.esMarcaElectivo(b) ? `data-a="ver-ciclo" data-dia="${d}" data-ini="${b.ini}" data-fin="${b.fin}" data-u="${esc(b.curso_id)}"` : `data-a="edit-blq" data-id="${b.id}"`} title="${esc(T.n)} · ${rango(b)}">${t}${au ? `<em>${cu ? '↪ ' + esc(nc(cu)) : 'Ausente · sin cubrir'}</em>` : ''}</div>`;
      }).join('')}</div>`;
    }
  }
  return g + '</div>';
}
function vHor() {
  const tabs = `<div class="pills"><button class="pill sm ${ui.hTab === 'curso' ? 'on' : ''}" data-a="htab" data-v="curso">Por curso</button><button class="pill sm ${ui.hTab === 'docente' ? 'on' : ''}" data-a="htab" data-v="docente">Por docente / PIE</button><button class="pill sm ${ui.hTab === 'sabana' ? 'on' : ''}" data-a="htab" data-v="sabana">Sábana</button></div>`;
  const l = lunes(), w = L.semanaDe(l), btnSusp = ed() ? `<button class="btn sm" data-a="nueva-susp">${ic('cal')} Sin clases</button>` : '', hd = head('Horarios', `${L.etiquetaSemana(w)} · ${L.fechaCorta(l)} al ${L.fechaCorta(L.addDias(l, 4))}`, btnSusp + navFecha(7, 'Semana actual')) + `<div class="vbar">${tabs}</div>`;
  if (ui.hTab === 'docente') {
    const f = get('funcionarios', ui.func) || funcOrd()[0]; if (!f) return hd; ui.func = f.id;
    const bs = all('bloques').filter(b => b.func_id === f.id), usados = new Set(bs.map(b => L.bloqueDe(b.ini, b.fin))), rows = L.BLOQUES.filter(r => usados.has(r.c) || (r.c !== 'M8' && r.c !== 'T7'));
    const hrs = t => (bs.filter(b => t.includes(b.tipo)).reduce((s, b) => s + L.tmin(b.fin) - L.tmin(b.ini), 0) / 60).toFixed(1).replace('.0', '');
    const jef = jefaturaDe(f), pies = L.cursosProfPieDe(f.id).map(c => L.cursoCorto(c.id));
    return hd + `<div class="card sel"><div class="fld grow"><label>Funcionario/a</label><select data-c="func">${[['Docentes', x => L.tieneEst(x, 'Docente')], ['Equipo PIE', x => !L.tieneEst(x, 'Docente') && L.esPIE(x)], ['Asistentes de la educación', x => !L.tieneEst(x, 'Docente') && !L.esPIE(x) && L.tieneEst(x, 'Asistente')], ['Gestión', x => L.estamentos(x).join() === 'Gestión'], ['Sin estamento', x => !L.estamentos(x).length && !L.esPIE(x)]].map(([g, es]) => { const l = funcOrd().filter(es); return l.length ? `<optgroup label="${g}">${l.map(x => `<option value="${x.id}" ${x.id === f.id ? 'selected' : ''}>${esc(nc(x))}</option>`).join('')}</optgroup>` : ''; }).join('')}</select></div>
      <div class="stat"><b>${hrs(['CLASE'])} h</b><small>lectivas</small></div><div class="stat"><b>${hrs(['NOLECT'])} h</b><small>no lectivas</small></div><div class="stat"><b>${esc(f.horas_contrato || '—')}</b><small>contrato</small></div><div class="stat grow2"><b>${esc(f.departamento || '')}</b><small>${esc(f.cargo || f.estamento)}${jef ? ' · Jefatura ' + esc(L.nombreCurso(jef)) : ''}${pies.length ? ' · Prof. PIE ' + esc(pies.join(', ')) : ''}</small></div></div>
      <div class="card nopad">${grillaHor(bs, rows, 'docente', 'hf')}</div><div class="legend">${['CLASE', 'CODOC', 'NOLECT', 'AULAREC', 'COLAB', 'CONSEJO', 'COLACION'].map(t => `<span><i class="hb ${L.TIPOS[t].k}"></i>${t === 'CONSEJO' ? 'Reuniones / turnos' : L.TIPOS[t].n}</span>`).join('')}</div>`;
  }
  if (ui.hTab === 'sabana') {
    const d = ui.sabDia || Math.min(L.dow(ui.fecha), 5), f = L.addDias(l, d - 1), rows = filasBloque(ui.sabJ === 'M' ? 'MANANA' : 'TARDE'), por = {};
    for (const b of all('bloques')) if (+b.dia === d && b.tipo === 'CLASE' && b.curso_id) (por[b.curso_id + '|' + L.bloqueDe(b.ini, b.fin)] = por[b.curso_id + '|' + L.bloqueDe(b.ini, b.fin)] || []).push(b);
    const evs = L.eventosDe(f);
    let t = `<table class="sab"><thead><tr><th>Curso</th>${rows.map(r => `<th>${r.c}<small>${r.i}</small></th>`).join('')}</tr></thead><tbody>`, ciclo = '';
    for (const c of cursosOrd()) {
      const cic = L.cicloCurso(c);
      if (cic !== ciclo) { ciclo = cic; t += `<tr class="grp"><td colspan="${rows.length + 1}">${esc(ciclo)}</td></tr>`; }
      const ea = evs.filter(e => L.eventoAfectaCurso(e, c));
      t += `<tr><th data-a="ver-curso" data-id="${esc(c.id)}">${esc(L.nombreCurso(c.id))}${ea.length ? `<i class="tag amber" title="${esc(ea.map(e => e.titulo).join(' · '))}">${ea.length} act.</i>` : ''}</th>${rows.map(r => { const bs = por[c.id + '|' + r.c] || []; if (!bs.length) return '<td class="vac">·</td>'; const b = bs[0], au = ausenteEn(f, b), cu = au && L.cob(au)[f + '|' + b.id]; return `<td class="${au ? (cu ? 'cub' : 'desc') : ''}" ${L.esMarcaElectivo(b) ? `data-a="ver-ciclo" data-dia="${d}" data-ini="${b.ini}" data-fin="${b.fin}" data-u="${esc(c.id)}"` : `data-a="edit-blq" data-id="${b.id}"`}><b>${esc(materia(b))}</b><small>${au ? (cu ? '↪ ' + esc(nc(cu)) : 'SIN DOCENTE') : L.esMarcaElectivo(b) ? 'ver electivos' : esc(nc(fn(b.func_id)))}</small></td>`; }).join('')}</tr>`;
    }
    return hd + `<div class="pills scroll">${[1, 2, 3, 4, 5].map(x => `<button class="pill sm ${x === d ? 'on' : ''}" data-a="sabdia" data-v="${x}">${L.DIAS[x]} ${L.fechaCorta(L.addDias(l, x - 1)).slice(0, 2)}</button>`).join('')}<span class="sep"></span><button class="pill sm ${ui.sabJ === 'M' ? 'on' : ''}" data-a="sabj" data-v="M">Mañana</button><button class="pill sm ${ui.sabJ === 'T' ? 'on' : ''}" data-a="sabj" data-v="T">Tarde</button></div><div class="card nopad scrollx">${t}</tbody></table></div>`;
  }
  const cs = cursosOrd(); if (!cs.length) return hd;
  let c = get('cursos', ui.curso); if (!c) { c = cs.find(x => !ui.ciclo || L.cicloCurso(x) === ui.ciclo) || cs[0]; ui.curso = c.id; } ui.ciclo = L.cicloCurso(c);
  const bs = all('bloques').filter(b => b.curso_id === c.id && (b.tipo === 'CLASE' || b.tipo === 'CODOC')), usados = new Set(bs.filter(b => b.tipo === 'CLASE').map(b => L.bloqueDe(b.ini, b.fin)));
  const rows = L.BLOQUES.filter(r => usados.has(r.c) || ((c.jornada === 'TARDE' ? r.j === 'T' : r.j === 'M') && r.c !== 'M8' && r.c !== 'T7'));
  const al = []; for (let i = 0; i < 5; i++) for (const e of L.eventosDe(L.addDias(l, i))) if (L.eventoAfectaCurso(e, c)) al.push(e);
  const pPie = L.profPieDe(c), eqRest = pPie ? L.restoEquipoPie(c).map(nc).join(', ') : equipoPie(c);
  return hd + `<div class="pills scroll">${L.CICLOS.map(x => `<button class="pill sm ${x === ui.ciclo ? 'on' : ''}" data-a="ciclo" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div class="pills scroll">${cs.filter(x => L.cicloCurso(x) === ui.ciclo).map(x => `<button class="pill sm ${x.id === c.id ? 'on' : ''}" data-a="curso" data-v="${esc(x.id)}">${esc(L.nombreCurso(x.id))}</button>`).join('')}</div>
    ${al.length ? `<div class="alerts">${al.map(e => `<div class="alert" data-a="edit-ev" data-id="${e.id}">${ic('alert')}<div><b>${L.DIAS[L.dow(e.fecha)]} ${L.fechaCorta(e.fecha)}${e.hora ? ' · ' + esc(e.hora) : ''}</b> ${esc(e.titulo)}</div></div>`).join('')}</div>` : ''}
    <div class="card sel"><div class="stat grow2"><b>${esc(L.nombreCurso(c.id))}</b><small>${esc(L.nombreEspacio(c.sala_id) || 'Sala por definir')} · Jornada ${c.jornada === 'TARDE' ? 'tarde' : 'mañana'}</small></div><div class="stat grow"><b>${esc(nc(c.profesor_jefe_id || c.profesor_jefe) || '—')}</b><small>Profesor/a jefe</small></div><div class="stat grow"><b>${esc(nc(pPie) || '—')}</b><small>Profesor/a PIE</small></div><div class="stat grow"><b class="sm">${esc(eqRest || '—')}</b><small>Equipo PIE</small></div></div>
    <div class="card nopad">${grillaHor(bs, rows, 'curso', 'hc')}</div>${adm() ? '<p class="muted sm">Arrastra una asignatura sobre otra para intercambiar los bloques. Toca un bloque para editarlo.</p>' : ''}`;
}

// ============ ESPACIOS ============
function ocupacion(id) {
  const o = {}, add = (dia, ini, fin, txt, k) => { const c = L.bloqueDe(ini, fin); if (!c) return; const key = c + '|' + dia; o[key] = o[key] || []; if (!o[key].some(x => x.txt === txt)) o[key].push({ txt, k }); };
  for (const b of all('bloques')) if (L.salaDeBloque(b) === id && b.tipo !== 'COLACION') add(+b.dia, b.ini, b.fin, b.tipo === 'CLASE' ? `${L.cursoCorto(b.curso_id)} · ${materia(b)}` : `${(L.TIPOS[b.tipo] || {}).n} · ${nc(fn(b.func_id))}`, (L.TIPOS[b.tipo] || {}).k);
  const l = lunes(); for (const m of all('matriz')) if (m.sala_id === id && L.vigente(m, L.addDias(l, +m.dia - 1))) for (const B of L.BLOQUES) if (L.tmin(m.ini) < B.b && L.tmin(m.fin) > B.a) add(+m.dia, B.i, B.f, m.titulo, m.categoria === 'USO_ESPACIO' ? 'blue' : 'amber');
  for (let d = 1; d <= 5; d++) {
    const f = L.addDias(l, d - 1);
    for (const r of L.reservasDe(f, id)) for (const B of L.BLOQUES) if (L.tmin(r.ini) < B.b && L.tmin(r.fin) > B.a) add(d, B.i, B.f, `Reserva · ${r.curso_id ? L.cursoCorto(r.curso_id) : r.grupo || ''} ${r.actividad ? '· ' + r.actividad : ''}`.trim(), 'pink');
    for (const e of L.eventosDe(f)) for (const u of L.usosEspacio(e)) if (u.id === id) for (const B of L.BLOQUES) if (u.a < B.b && u.b > B.a) add(d, B.i, B.f, `Evento · ${e.titulo}`, 'pink');
  }
  return o;
}
function vEsp() {
  const esp = all('espacios').filter(s => s.edificio === ui.edificio).sort(L.porOrdenEsp);
  const acc = adm() ? `<button class="btn sm ${ui.espOrd ? 'dark' : ''}" data-a="esp-ord">${ic(ui.espOrd ? 'check' : 'grid')} ${ui.espOrd ? 'Listo' : 'Ordenar'}</button><button class="btn sm dark" data-a="edit-esp" data-id="">${ic('plus')} Espacio</button>` : '';
  const top = head('Espacios', ui.espOrd && adm() ? 'Ordena los espacios como se recorren en el edificio' : 'Capacidad, encargado y ocupación por bloque de cada dependencia', acc);
  if (ui.espOrd && adm()) return top +
    `<div class="pills scroll">${Object.entries(L.EDIFICIOS).map(([k, n]) => `<button class="pill sm ${k === ui.edificio ? 'on' : ''}" data-a="edif" data-v="${k}">${n}<i>${all('espacios').filter(s => s.edificio === k).length}</i></button>`).join('')}</div>
     <div class="card nopad"><p class="muted sm esp-ord-ayuda">Arrastra cada espacio (o usa las flechas) para dejarlos en el orden del recorrido: por piso, pasillo o ala. La ubicación es un texto corto que ven todos, p. ej. «2° piso, pasillo norte».</p>
     <ol class="esp-ord">${esp.map((s, i) => `<li data-drop="esp:${esc(s.id)}"><span class="esp-h" data-drag="esp:${esc(s.id)}" title="Arrastrar">⋮⋮</span><b>${i + 1}</b><span class="grow"><strong>${esc(s.nombre)}</strong><input data-inline="1" data-c="esp-ubic" data-id="${esc(s.id)}" value="${esc(s.ubicacion || '')}" placeholder="Ubicación (opcional)" maxlength="60"></span><button class="ibtn sm" data-a="esp-mover" data-id="${esc(s.id)}" data-n="-1" aria-label="Subir" ${i ? '' : 'disabled'}>↑</button><button class="ibtn sm" data-a="esp-mover" data-id="${esc(s.id)}" data-n="1" aria-label="Bajar" ${i < esp.length - 1 ? '' : 'disabled'}>↓</button></li>`).join('')}</ol></div>`;
  return top +
    `<div class="pills scroll">${Object.entries(L.EDIFICIOS).map(([k, n]) => `<button class="pill sm ${k === ui.edificio ? 'on' : ''}" data-a="edif" data-v="${k}">${n}<i>${all('espacios').filter(s => s.edificio === k).length}</i></button>`).join('')}</div>
     <div class="grid3">${esp.map(s => { const o = ocupacion(s.id), n = Object.keys(o).length, p = Math.round(n / (L.BLOQUES.length * 5) * 100); return `<div class="card kpi esp" data-a="ver-esp" data-id="${esc(s.id)}"><div class="kh"><span class="avatar ${p > 60 ? 'pink' : p > 25 ? 'blue' : 'green'}">${ic('pin')}</span><span>${esc(s.nombre)}</span><span class="ibtn">${ic('arrow')}</span></div><div class="big">${p}%<sup>${n} bloques/sem.</sup></div><div class="bar"><i class="${p > 60 ? 'pink' : p > 25 ? 'blue' : 'green'}" style="width:${Math.max(p, 2)}%"></i></div><div class="kf">${s.ubicacion ? esc(s.ubicacion) + ' · ' : ''}${s.capacidad ? 'Capacidad ' + esc(s.capacidad) + ' · ' : ''}${esc(nc(L.encargadoDe(s)) || 'Sin encargado')}</div></div>`; }).join('') || '<p class="muted">No hay espacios en este edificio.</p>'}</div>`;
}
function mEspacio(id) {
  const s = get('espacios', id), o = ocupacion(id), l = lunes(); if (!s) return;
  const evs = []; for (let i = 0; i < 5; i++) for (const e of L.eventosDe(L.addDias(l, i))) if (L.usosEspacio(e).some(u => u.id === id)) evs.push(e);
  let g = `<div class="hg sm"><div class="hg-c"></div>${[1, 2, 3, 4, 5].map(d => `<div class="hg-d"><b>${L.DIAS[d].slice(0, 3)}</b></div>`).join('')}`;
  for (const r of L.BLOQUES.filter(r => r.c !== 'M8' && r.c !== 'T7' || [1, 2, 3, 4, 5].some(d => o[r.c + '|' + d]))) { g += `<div class="hg-b"><b>${r.c}</b><small>${r.i}</small></div>`; for (let d = 1; d <= 5; d++) g += `<div class="hg-cell">${(o[r.c + '|' + d] || []).map(x => `<div class="hb ${x.k || 'gray'}"><small>${esc(x.txt)}</small></div>`).join('')}</div>`; }
  modal(s.nombre, `<div class="sel flat"><div class="stat"><b>${esc(s.capacidad || '—')}</b><small>capacidad</small></div><div class="stat grow2"><b>${esc(nc(L.encargadoDe(s)) || '—')}</b><small>encargado/a</small></div><div class="stat grow2"><b class="sm">${esc(L.EDIFICIOS[s.edificio] || '')}</b><small>${esc(s.tipo || '')}</small></div></div>
    ${evs.length ? `<h4>Reservas esta semana</h4>${evs.map(e => evChip(e)).join('')}` : ''}<h4>Ocupación fija semanal</h4><div class="scrollx">${g}</div></div>`,
    `${adm() ? `<button class="btn" data-a="edit-esp" data-id="${esc(id)}">Editar ficha</button>` : ''}${ed() ? `<button class="btn dark" data-a="nuevo-ev" data-f="${ui.fecha}" data-e="${esc(id)}">${ic('plus')} Reservar</button>` : ''}`, 'wide');
}

// ============ CONFIGURACIÓN ============
const ESQ = {
  funcionarios: { n: 'Funcionarios', cols: [['_nombre', 'Nombre'], ['estamento', 'Estamento'], ['departamento', 'Departamento'], ['ciclo', 'Ciclo'], ['cumpleanos', 'Cumpleaños'], ['email', 'Correo'], ['_lic', 'Licencia']], pre: 'F',
    f: () => [{ k: 'nombres', label: 'Nombres', req: 1, w: 'half' }, { k: 'apellidos', label: 'Apellidos', req: 1, w: 'half' }, { k: 'estamento', label: 'Estamento (puede ser más de uno)', type: 'multi', options: [['Docente', 'Docente'], ['Asistente', 'Asistente de la educación'], ['Gestión', 'Gestión']] }, { k: 'ciclo', label: 'Ciclo (puede ser más de uno)', type: 'multi', options: L.CICLOS_FUNC.map(c => [c, c]) }, { k: 'departamento', label: 'Departamento', w: 'half' }, { k: 'cargo', label: 'Cargo / rol', w: 'half' }, { k: 'email', label: 'Correo institucional', type: 'email' }, { k: 'cumple_dia', label: 'Cumpleaños (día)', type: 'number', w: 'half', ph: '1–31' }, { k: 'cumple_mes', label: 'Mes de cumpleaños', type: 'select', options: [['', '— Sin fecha —'], ...L.MESES.map((m, i) => [i + 1, m])], w: 'half' }, { k: 'cubre_ciclos', label: 'Puede tomar cursos de estos ciclos (reemplazos)', type: 'multi', options: L.CICLOS_FUNC.map(c => [c, c]), hint: 'Déjalo vacío si no toma cursos.' }, { k: 'horas_contrato', label: 'Horas contrato', w: 'third' }, { k: 'horas_lectivas', label: 'Horas lectivas', w: 'third' }, { k: 'horas_no_lectivas', label: 'Horas no lectivas', w: 'third' }] },
  cursos: { n: 'Cursos', cols: [['id', 'Curso'], ['ciclo', 'Ciclo'], ['profesor_jefe_id', 'Profesor/a jefe'], ['profesor_pie_id', 'Profesor/a PIE'], ['equipo_pie_ids', 'Equipo PIE']], idEdit: 1,
    f: r => {
      const selPie = new Set([r && r.profesor_pie_id, ...String((r && r.equipo_pie_ids) || '').split(',').map(x => x.trim())].filter(Boolean));
      const pieOps = funcOrd().filter(x => L.esPIE(x) || selPie.has(x.id)).map(x => [x.id, nc(x)]);
      const docOps = funcOrd().filter(x => L.tieneEst(x, 'Docente') || !L.estamentos(x).length || (r && r.profesor_jefe_id === x.id)).map(x => [x.id, nc(x)]);
      return [{ k: 'id', label: 'Nombre del curso', req: 1, w: 'half' }, { k: 'orden', label: 'Orden', type: 'number', w: 'half' }, { k: 'ciclo', label: 'Ciclo', type: 'select', options: L.CICLOS, w: 'half' }, { k: 'jornada', label: 'Jornada', type: 'select', options: [['MANANA', 'Mañana'], ['TARDE', 'Tarde']], w: 'half' }, { k: 'sala_id', label: 'Sala base', type: 'select', options: optEsp() }, { k: 'profesor_jefe_id', label: 'Profesor/a jefe', type: 'select', options: [['', '— Sin jefatura —']].concat(docOps) }, { k: 'profesor_pie_id', label: 'Profesor/a PIE titular', type: 'select', options: [['', '— Sin docente PIE —']].concat(pieOps) }, { k: 'equipo_pie_ids', label: 'Resto del equipo PIE', type: 'multi', options: pieOps, hint: 'Otros profesionales PIE que trabajan en el curso.' }];
    } },
  espacios: { n: 'Espacios', cols: [['nombre', 'Espacio'], ['edificio', 'Edificio'], ['capacidad', 'Capacidad'], ['encargado_id', 'Encargado/a']], pre: 'SALA',
    f: () => [{ k: 'nombre', label: 'Nombre del espacio', req: 1 }, { k: 'edificio', label: 'Edificio / sector', type: 'select', options: Object.entries(L.EDIFICIOS) }, { k: 'ubicacion', label: 'Ubicación', ph: 'Ej.: 2° piso, pasillo norte', w: 'half' }, { k: 'orden', label: 'Orden en el edificio', type: 'number', w: 'half', hint: 'También se puede ordenar arrastrando en Espacios → Ordenar' }, { k: 'tipo', label: 'Tipo', w: 'half' }, { k: 'capacidad', label: 'Capacidad máxima', type: 'number', w: 'half' }, { k: 'encargado_id', label: 'Funcionario/a responsable', type: 'select', options: [['', '— Sin encargado —']].concat(funcOrd().map(x => [x.id, nc(x)])) }, { k: 'reservable', label: 'Los docentes pueden pedir este espacio', type: 'check', texto: 'Se puede reservar desde la vista de docentes' }] },
  matriz: { n: 'Matriz fija', cols: [['titulo', 'Actividad'], ['categoria', 'Categoría'], ['dia', 'Día'], ['ini', 'Inicio'], ['fin', 'Fin']], pre: 'REC',
    f: () => [{ k: 'titulo', label: 'Actividad', req: 1 }, { k: 'categoria', label: 'Categoría', type: 'select', options: Object.entries(L.MATRIZ_CAT) }, { k: 'dia', label: 'Día', type: 'select', options: [1, 2, 3, 4, 5].map(d => [d, L.DIAS[d]]), w: 'third' }, { k: 'ini', label: 'Inicio', type: 'time', w: 'third' }, { k: 'fin', label: 'Fin', type: 'time', w: 'third' }, { k: 'grupo', label: 'Ciclo / departamento', w: 'half' }, { k: 'sala_id', label: 'Espacio', type: 'select', options: optEsp(), w: 'half' }, { k: 'participantes_ids', label: 'Participantes', type: 'hidden' }, { k: 'desde', label: 'Desde (vacío = desde siempre)', type: 'date', w: 'half' }, { k: 'hasta', label: 'Hasta (vacío = sin término)', type: 'date', w: 'half' }, { k: 'sin', label: 'Semanas en que no se hace (fechas AAAA-MM-DD, separadas por coma)', ph: 'Ej.: 2026-12-16' }] },
  semanas: { n: 'Semanas lectivas', cols: [['_num', 'N°'], ['inicio', 'Inicio'], ['fin', 'Término'], ['tipo', 'Tipo'], ['semestre', 'Sem.'], ['etiqueta', 'Etiqueta']], pre: 'W',
    f: () => [{ k: 'inicio', label: 'Lunes de inicio', type: 'date', req: 1, w: 'half' }, { k: 'tipo', label: 'Tipo', type: 'select', options: [['LECTIVA', 'Semana lectiva (cuenta)'], ['RECESO', 'Receso / no lectiva (no cuenta)']], w: 'half' }, { k: 'semestre', label: 'Semestre', type: 'select', options: [1, 2], w: 'half' }, { k: 'etiqueta', label: 'Etiqueta (recesos)', w: 'half' }] }
};
function optEsp() { return [['', '— Sin espacio —']].concat(Object.entries(L.EDIFICIOS).map(([k, n]) => ({ group: n, items: all('espacios').filter(s => s.edificio === k).sort(L.porOrdenEsp).map(s => [s.id, s.nombre]) }))); }
const TABLA_NOM = { semanas: 'Semanas', eventos: 'Eventos', ausencias: 'Ausencias', funcionarios: 'Funcionarios', cursos: 'Cursos', espacios: 'Espacios', bloques: 'Horarios', matriz: 'Actividades fijas', proyectos: 'Proyectos', tareas: 'Tareas', reservas: 'Reservas', suspensiones: 'Sin clases', solicitudes: 'Solicitudes', cumpleanos: 'Cumpleaños' };
const horaCorta = ts => ts ? new Date(ts).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
const descOp = o => { const r = (o && o.row) || {}; return r.titulo || L.nombreCompleto(r) || r.nombre || r.motivo || r.actividad || (o && o.id) || ''; };
function mSync() {
  const { st, e } = syncInfo(), pend = S.colaPendiente(), rech = S.cambiosRechazados(), hist = S.historialGuardados();
  const verTxt = !S.nube ? 'Modo local (sin Hoja)'
    : e.verificado === true ? '<span class="tag green">Activa (post-escritura)</span>'
    : e.verificado === false ? '<span class="tag amber">Requiere actualizar Code.gs</span>'
    : 'Pendiente';
  const verPend = pend.slice(0, 50).map(o => `<li class="sync-item"><div><b>${esc(descOp(o))}</b><small>${esc(TABLA_NOM[o.t] || o.t)} · ${o.del ? 'Eliminar' : 'Guardar'}${o.ts ? ' · ' + horaCorta(o.ts) : ''}</small></div></li>`).join('');
  const verRech = rech.map(r => `<li class="sync-item"><div><b>${esc(descOp(r.op))}</b><small>${esc(TABLA_NOM[r.op && r.op.t] || (r.op && r.op.t) || '')} · ${r.code ? esc(String(r.code)) + ': ' : ''}${esc(r.error || 'Rechazado')}</small></div><div class="row"><button class="btn sm dark" data-a="rech-reint" data-id="${esc(r.op && r.op.opId || '')}">Reintentar</button><button class="btn sm" data-a="rech-desc" data-id="${esc(r.op && r.op.opId || '')}">Descartar</button></div></li>`).join('');
  const verHist = hist.slice(0, 15).map(h => `<li class="sync-item"><div><b>${h.count} ${h.count === 1 ? 'cambio' : 'cambios'} (${esc((h.tablas || []).map(t => TABLA_NOM[t] || t).join(', '))})</b><small>${horaCorta(h.ts)} · rev #${h.rev || 0}</small></div><span class="tag ${h.verificado ? 'green' : 'gray'}">${h.verificado ? 'Verificado' : 'Confirmado'}</span></li>`).join('');
  modal('Estado de guardado', `<div class="sync-m">
    <div class="sel flat lic-ficha">
      <div class="stat"><b><span class="dot ${st[1]}"></span> ${esc(st[0])}</b><small>Estado actual</small></div>
      <div class="stat"><b>#${e.rev || 0}</b><small>Revisión en la Hoja</small></div>
      <div class="stat"><b>${verTxt}</b><small>Verificación de lectura</small></div>
      <div class="stat"><b>${horaCorta(e.ultima)}</b><small>Última confirmación</small></div>
    </div>
    ${e.error && (e.sync === 'error' || e.lsError) ? `<div class="alert pink">${ic('alert')}<div>${esc(e.error)}</div></div>` : ''}
    ${pend.length ? `<h4>Cambios pendientes de subir (${pend.length})</h4>
      <ul class="sync-ul">${verPend}${pend.length > 50 ? `<li class="sync-item"><small>…y ${pend.length - 50} más en cola</small></li>` : ''}</ul>
      <div class="row sm">${S.nube ? `<button class="btn dark" data-a="sync">${ic('cloud')} Guardar ahora en la Hoja</button>` : ''}<button class="btn" data-a="descargar-pend">Descargar respaldo (.json)</button></div>` : ''}
    ${rech.length ? `<h4>Cambios rechazados por la Hoja (${rech.length})</h4>
      <p class="muted sm">Estos cambios no pudieron guardarse en la Hoja de Google; los demás cambios válidos sí se guardaron.</p>
      <ul class="sync-ul">${verRech}</ul>
      <div class="row sm"><button class="btn dark" data-a="rech-reint">Reintentar todos</button><button class="btn" data-a="rech-desc">Descartar todos</button><button class="btn" data-a="descargar-pend">Descargar respaldo (.json)</button></div>` : ''}
    <h4>Últimos guardados confirmados</h4>
    ${hist.length ? `<ul class="sync-hist">${verHist}</ul>` : '<p class="muted sm">Aún no hay guardados registrados en esta sesión.</p>'}
  </div>`, `${S.nube ? '<button class="btn" data-a="sync">Sincronizar ahora</button>' : ''}<span class="grow"></span><button class="btn dark" data-a="cerrar">Cerrar</button>`, 'wide');
}
function vCfg() {
  const tabs = `<div class="pills scroll"><button class="pill ${ui.cfg === 'datos' ? 'on' : ''}" data-a="cfg" data-v="datos">Datos y conexión</button>${Object.entries(ESQ).map(([k, e]) => `<button class="pill ${ui.cfg === k ? 'on' : ''}" data-a="cfg" data-v="${k}">${e.n}<i>${all(k).length}</i></button>`).join('')}</div>`;
  const btnPreview = adm() ? `<a class="btn" href="#mi-dia">${ic('eye')} Previsualizar vista docente</a>` : '';
  if (ui.cfg === 'datos') {
    const e = S.estado;
    return head('Configuración', 'Datos, respaldo y conexión con Google Workspace', btnPreview) + tabs + `<div class="grid2">
      <div class="card cfg-doc"><h3>${ic('user')} Vista docente</h3><p class="muted sm">Lo que ve cada docente al entrar con su correo: <b>Mi día</b>, <b>Mi semana</b>, <b>Pedir espacio</b> y <b>Permisos</b>. Elige a una persona para verla como ella.</p>
        <div class="fld"><label for="cfg-vc">Ver como</label><select id="cfg-vc" data-c="ver-como"><option value="">${S.estado.yo ? 'Mi propia ficha' : '— Elige a una persona —'}</option>${funcOrd().map(f => `<option value="${esc(f.id)}" ${f.id === ui.verComo ? 'selected' : ''}>${esc(nc(f))}</option>`).join('')}</select></div>
        <a class="btn dark wide" href="#mi-dia">${ic('eye')} Previsualizar vista docente</a>
        <label class="chk cfg-chk"><input type="checkbox" data-c="inicio-doc" ${inicioDoc() ? 'checked' : ''}><span>Abrir la app en la vista docente en este dispositivo (para quien también hace clases)</span></label></div>
      <div class="card"><h3>Base de datos unificada</h3><p class="muted sm">Toda la plataforma vive en <b>un solo libro .xlsx</b> (una hoja por tabla + un LEEME). Descárgalo como respaldo, edítalo en Excel si quieres y vuelve a cargarlo para sumar los cambios.</p>
        <button class="btn dark wide" data-a="exportar">Descargar base unificada (.xlsx)</button>
        ${adm() ? `<label class="btn wide filebtn">Actualizar / agregar a la base (.xlsx)<input type="file" accept=".xlsx" data-c="import" hidden></label><p class="muted sm">Agrega las filas nuevas y actualiza las que tienen el mismo id. <b>No borra nada</b>: lo que ya está en la plataforma y no viene en el archivo se conserva. Para reemplazar la base completa, carga el archivo directo en la Hoja de Google.</p>` : '<p class="tag amber">Solo un administrador puede cargar datos.</p>'}</div>
      <div class="card"><h3>Agregar desde archivos originales</h3><p class="muted sm">Opcional. Para incorporar datos desde las planillas antiguas del colegio: base de horarios (BD_AppSheet), Calendario Anual (hojas por mes) o Calendario Semanal (hojas 01, 02…) o los listados de docentes y asistentes del Mineduc (.csv) para los cumpleaños. El formato se detecta solo y nada se duplica.</p>
        ${adm() ? `<label class="btn wide filebtn">${ic('plus')} Elegir archivo original<input type="file" accept=".xlsx,.xls,.csv" data-c="import" hidden></label>` : ''}</div>
      ${ed() ? `<div class="card"><h3>Limpieza del calendario</h3><p class="muted sm">${(n => n ? `<b>${n} evento${n === 1 ? '' : 's'}</b> aparece${n === 1 ? '' : 'n'} dos veces el mismo día: como hito del mensual y como actividad de la semana.` : 'No hay hitos del mensual repetidos en la semana.')(L.paresDuplicados().length)}</p><button class="btn wide" data-a="ver-dup">Revisar y unir repetidos</button></div>` : ''}
      <div class="card"><h3>Conexión</h3><p><span class="dot ${S.nube ? 'green' : 'gray'}"></span> ${S.nube ? (S.modoGAS ? 'Conectado a la Hoja de Google (app servida por Apps Script)' + (S.estado.respaldo ? ` · último respaldo automático: ${new Date(S.estado.respaldo).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} (carpeta «SIG-UTP Respaldos» en Drive)` : ' · respaldo automático: aún sin copias') : 'Conectado a Google Sheets (nube)') : '<b>Modo local</b>: los datos viven solo en este navegador. Para trabajar con la Hoja de Google del colegio, abre la app desde el enlace de la <b>aplicación web de Apps Script</b> (termina en <code>/exec</code>).'}</p>
        ${S.nube ? `<p class="muted sm">Cuenta: <b>${esc(e.email || '—')}</b> · Rol: <b>${esc(e.rol || '—')}</b> · Revisión: <b>#${e.rev || 0}</b> · Verificación de lectura: <b>${e.verificado === true ? 'Activa' : e.verificado === false ? 'Pendiente actualizar Code.gs' : '—'}</b><br>Cambios pendientes de subir: <b>${S.pendientes()}</b>${S.cambiosRechazados().length ? ` · Rechazados: <b class="pink">${S.cambiosRechazados().length}</b>` : ''}${e.ultima ? ' · Última sincronización ' + new Date(e.ultima).toLocaleTimeString('es-CL') : ''}</p><div class="row"><button class="btn" data-a="sync">Sincronizar ahora</button><button class="btn" data-a="ver-sync">Estado e historial de guardado</button><button class="btn" data-a="recargar-todo">Recargar todo desde la Hoja</button><button class="btn" data-a="salir">Cerrar sesión y borrar datos de este equipo</button></div>`
        : '<p class="muted sm">Para trabajar varios usuarios a la vez, sigue el README: crea la planilla, despliega el Apps Script y completa <code>config.js</code>.</p>'}</div>
      <div class="card"><h3>Roles</h3><p class="muted sm"><b>admin</b>: todo, incluida la configuración e importación. <b>editor</b>: eventos, ausencias, reemplazos y foco semanal. <b>lector</b>: solo consulta. Los permisos se administran en la hoja <code>usuarios</code> de la planilla maestra.</p>
        ${adm() && !all('semanas').length ? `<button class="btn" data-a="gen-sem">Generar semanas lectivas ${CFG.ANIO || ''}</button>` : ''}</div>
      ${adm() && S.nube ? `<div class="card" style="grid-column:1/-1"><h3>Ingresos a la plataforma</h3><p class="muted sm">Registra quién entró y cuándo (una fila por visita; se guardan los últimos 5.000). Solo la administración lo ve.</p>
        <button class="btn" data-a="ver-accesos">${ui.acc === 'cargando' ? 'Cargando…' : ui.acc ? 'Actualizar' : 'Ver últimos ingresos'}</button>
        ${Array.isArray(ui.acc) ? (ui.acc.length ? `<div class="tw" style="max-height:340px;overflow:auto;margin-top:10px"><table class="tbl"><thead><tr><th>Fecha y hora</th><th>Persona</th><th>Cuenta</th><th>Rol</th><th>Entró por</th></tr></thead><tbody>${ui.acc.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[3] ? nc(r[3]) : '—')}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[4])}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted sm">Aún no hay ingresos registrados.</p>') : ui.acc === 'error' ? '<p class="muted sm">No se pudo cargar el registro.</p>' : ''}</div>` : ''}</div>`;
  }
  const E = ESQ[ui.cfg] || ESQ.funcionarios, q = L.norm(ui.q), sems = ui.cfg === 'semanas' ? Object.fromEntries(L.semanas().map(w => [w.id, w.num])) : null, fu = ui.cfg === 'funcionarios', hoy = L.hoy();
  const lic = r => fu ? L.licenciaDe(r.id, hoy) : null;
  const cel = (r, k) => {
    if (k === '_lic') return (x => x ? `Con licencia${x.hasta && x.hasta !== x.fecha ? ' hasta ' + L.fechaCorta(x.hasta) : ''}` : '')(lic(r));
    if (fu && k === '_nombre') return nc(r);
    if (fu && k === 'estamento') return L.estamentos(r).join(', ');
    if (fu && k === 'ciclo') return L.ciclosFunc(r).join(', ');
    if (fu && k === 'cumpleanos') { const p = L.parseCumple(r.cumpleanos); return p ? `${p.dia} ${L.MESES[p.mes - 1].slice(0, 3)}` : ''; }
    if (k === '_num') return sems[r.id] || '—';
    if (k === 'dia') return L.DIAS[r.dia];
    if (k === 'edificio') return L.EDIFICIOS[r.edificio];
    if (k === 'categoria') return L.MATRIZ_CAT[r.categoria];
    if (k === 'encargado_id') return nc(L.encargadoDe(r));
    if (k === 'profesor_jefe_id') return nc(r.profesor_jefe_id || r.profesor_jefe);
    if (k === 'profesor_pie_id') return nc(L.profPieDe(r));
    if (k === 'equipo_pie_ids') return L.restoEquipoPie(r).map(nc).join(', ');
    if (ui.cfg === 'cursos' && k === 'id') return L.nombreCurso(r.id);
    if (ui.cfg === 'cursos' && k === 'ciclo') return L.cicloCurso(r);
    return r[k];
  };
  let rows = all(ui.cfg).filter(r => !q || L.norm([...E.cols.map(([k]) => cel(r, k)), fu ? L.nombreCompleto(r) + ' ' + (r.cargo || '') : ''].join(' ')).includes(q));
  rows = ui.cfg === 'semanas' ? rows.sort((a, b) => a.inicio < b.inicio ? -1 : 1) : ui.cfg === 'cursos' ? rows.sort((a, b) => a.orden - b.orden) : fu ? rows.sort((a, b) => L.porApellido(a, b)) : rows.sort((a, b) => String(a[E.cols[0][0]]).localeCompare(String(b[E.cols[0][0]]), 'es', { numeric: true }));
  // Orden al hacer clic en el encabezado: primero ascendente, luego descendente; los vacíos siempre al final. Empates: el orden de base.
  const o = ui.ord && ui.ord.t === ui.cfg && E.cols.some(([k]) => k === ui.ord.k) ? ui.ord : null;
  if (o) { const base = new Map(rows.map((r, i) => [r, i])), val = r => o.k === '_nombre' && fu ? '' : o.k === 'cumpleanos' && fu ? (r.cumpleanos || '') : String(cel(r, o.k) ?? ''); rows.sort((a, b) => { const x = val(a), y = val(b); if (!x !== !y) return x ? -1 : 1; return (o.k === '_nombre' && fu ? L.porApellido(a, b) : x.localeCompare(y, 'es', { numeric: true, sensitivity: 'base' })) * o.dir || base.get(a) - base.get(b); }); }
  const th = ([k, n]) => `<th class="ord ${o && o.k === k ? 'on' : ''}" data-a="cfg-ord" data-k="${k}" aria-sort="${o && o.k === k ? (o.dir > 0 ? 'ascending' : 'descending') : 'none'}" title="Ordenar por ${esc(n.toLowerCase())}">${n}<span class="ordi">${o && o.k === k ? (o.dir > 0 ? '▲' : '▼') : '↕'}</span></th>`;
  // Correo a todos los listados que tienen correo y no están con licencia hoy (van en copia oculta).
  const dest = fu ? rows.filter(r => r.email && !lic(r)) : [], nLic = fu ? rows.filter(r => lic(r)).length : 0, nSin = fu ? rows.filter(r => !r.email && !lic(r)).length : 0;
  const mail = fu ? (dest.length ? `<a class="btn" target="_blank" rel="noopener" href="https://mail.google.com/mail/?view=cm&fs=1&bcc=${encodeURIComponent([...new Set(dest.map(r => r.email.trim()))].join(','))}" title="Se abre Gmail con ${dest.length} destinatario${dest.length === 1 ? '' : 's'} en copia oculta${nLic ? ` · fuera ${nLic} con licencia` : ''}${nSin ? ` · ${nSin} sin correo` : ''}">${ic('mail')} Enviar correo a ${dest.length}</a>` : `<button class="btn" disabled>${ic('mail')} Sin destinatarios</button>`) : '';
  return head('Configuración', `${E.n}: ${rows.length} registros`, btnPreview + (adm() ? `<button class="btn dark" data-a="crud" data-t="${ui.cfg}" data-id="">${ic('plus')} Agregar</button>` : '')) + tabs +
    `<div class="card nopad"><div class="tbar${fu ? ' tbar-mail' : ''}"><input type="search" data-inline="1" data-c="q" value="${esc(ui.q)}" placeholder="Buscar…" aria-label="Buscar">${mail}</div><div class="scrollx"><table class="tbl"><thead><tr>${E.cols.map(th).join('')}</tr></thead><tbody>${rows.map(r => `<tr data-a="crud" data-t="${ui.cfg}" data-id="${esc(r.id)}">${E.cols.map(([k]) => `<td>${esc(cel(r, k))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
}
function renderPartBox(idsStr) {
  const ids = String(idsStr || '').split(',').map(x => L.idPersona(x.trim())).filter(L.esIdF);
  return `<div class="part-chips">${ids.length ? ids.map(fid => `<span class="chip">${esc(nc(fid))}</span>`).join('') : '<span class="muted sm">Sin participantes vinculados por ID</span>'}</div><button type="button" class="btn sm" data-a="pick-part">${ic('plus')} Elegir participantes</button>`;
}
function pickParticipantes() {
  cerrarPop();
  const inp = $('[data-form=crud] [name=participantes_ids]'); if (!inp) return;
  const sel = new Set(String(inp.value || '').split(',').map(x => L.idPersona(x.trim())).filter(Boolean));
  const chips = funcOrd().map(f => `<label class="chip chk-chip"><input type="checkbox" data-pv="${esc(f.id)}" ${sel.has(f.id) ? 'checked' : ''}><span>${esc(nc(f))}${f.departamento || f.cargo ? ` <small>${esc(f.departamento || f.cargo)}</small>` : ''}</span></label>`).join('');
  document.body.insertAdjacentHTML('beforeend', `<div class="pop-ovl" data-a="cerrar-pop"><div class="pop pop-sm" role="dialog" aria-modal="true" aria-label="Elegir participantes">
    <div class="mhead"><h2>Participantes</h2><button class="ibtn" data-a="cerrar-pop" aria-label="Cerrar">${ic('x')}</button></div>
    <div class="mbody"><input type="search" class="part-q" data-c="part-q" placeholder="Buscar por nombre, departamento o cargo…" autocomplete="off">
    <div class="chips" style="max-height:52vh;overflow:auto">${chips}</div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn" data-a="pick-limpiar">Quitar todos</button><button type="button" class="btn dark" data-a="pick-part-ok">Listo</button></div></div></div></div>`);
  setTimeout(() => { const q = $('.pop-ovl [data-c=part-q]'); if (q) q.focus(); }, 30);
}
function pickPartOk() {
  const inp = $('[data-form=crud] [name=participantes_ids]'), ov = $('.pop-ovl'); if (!inp || !ov) return cerrarPop();
  const vals = [...ov.querySelectorAll('[data-pv]:checked')].map(x => x.dataset.pv);
  inp.value = vals.join(',');
  const box = $('[data-form=crud] .part-box'); if (box) box.innerHTML = renderPartBox(inp.value);
  cerrarPop();
}
function mCrud(t, id, pre) {
  const E = ESQ[t]; if (!E) return;
  if (!adm()) return toast('Solo un administrador puede modificar la configuración');
  const r = get(t, id) || pre || (t === 'matriz' ? { dia: 1, categoria: 'TALLER_ACLE' } : t === 'semanas' ? { tipo: 'LECTIVA', semestre: 2 } : t === 'espacios' ? { edificio: ui.edificio } : t === 'cursos' ? { ciclo: L.CICLOS[0], jornada: 'MANANA' } : { estamento: 'Docente' });
  const v = { ...r };
  if (t === 'funcionarios') {
    const sp = (r.nombres || r.apellidos) ? { nombres: r.nombres || '', apellidos: r.apellidos || '' } : L.splitNombre(r.nombre || '', r.estamento);
    v.nombres = sp.nombres; v.apellidos = sp.apellidos;
    const pc = L.parseCumple(r.cumpleanos); v.cumple_dia = pc ? pc.dia : ''; v.cumple_mes = pc ? pc.mes : '';
    v.estamento = L.estamentos(r).join(','); v.ciclo = L.ciclosFunc(r).join(','); v.cubre_ciclos = L.cubreCiclos(r).join(',');
  } else if (t === 'cursos') {
    v.ciclo = L.cicloCurso(r) || L.CICLOS[0];
    v.profesor_pie_id = L.profPieDe(r);
    v.equipo_pie_ids = (v.profesor_pie_id ? L.restoEquipoPie(r) : L.equipoCurso(r)).join(',');
  } else if (t === 'espacios') {
    v.encargado_id = L.idPersona(L.encargadoDe(r)) || '';
  } else if (t === 'matriz') {
    const ids = String(r.participantes_ids || '').split(',').map(x => L.idPersona(x.trim())).filter(L.esIdF);
    v.participantes_ids = ids.join(',');
  }
  const fs = E.f(v).filter(f => !(f.k === 'id' && id));
  modal((id ? 'Editar · ' : 'Nuevo · ') + E.n, `<form class="form" data-form="crud" data-t="${t}" data-id="${esc(id || '')}">${campos(fs, v)}</form>`, pie(!!id, 'crud'));
  if (t === 'matriz') {
    const inp = $('[data-form=crud] [name=participantes_ids]');
    if (inp) inp.insertAdjacentHTML('afterend', `<div class="part-box">${renderPartBox(v.participantes_ids)}</div>`);
  }
}
const pie = (existe, f, extra) => `${existe ? `<button class="btn danger" data-a="borrar" data-f="${f}">Eliminar</button>` : ''}<span class="grow"></span>${extra || ''}<button class="btn dark" data-a="guardar" data-f="${f}">Guardar</button>`;

// ============ modales de dominio ============
const SEC_OPC = Object.entries(L.SECCIONES);
// Editor de «Detalles»: líneas de hora · curso (o ciclo) · actividad · lugar, y subsecciones (p. ej. por ciclo) con una línea sutil.
// Curso y lugar se eligen de una lista o se escriben; ▲ ▼ mueven la línea o la subsección.
const movDet = `<span class="dmv"><button type="button" class="ibtn sm" data-a="det-mv" data-n="-1" aria-label="Subir" title="Subir">▲</button><button type="button" class="ibtn sm" data-a="det-mv" data-n="1" aria-label="Bajar" title="Bajar">▼</button></span>`;
const filaDet = i => i.sub !== undefined
  ? `<div class="drow dsubrow">${movDet}<input data-f="sub" value="${esc(i.sub)}" placeholder="Subsección (ej.: E-Media, Primer-Ciclo)" aria-label="Subsección"><button type="button" class="ibtn sm" data-a="det-del" aria-label="Quitar">${ic('x')}</button></div>`
  : `<div class="drow">${movDet}<input data-f="hora" value="${esc(i.hora || '')}" placeholder="Hora" aria-label="Hora" class="dh"><span class="dcur"><input data-f="curso" list="dl-dcur" value="${esc(i.curso || '')}" placeholder="Curso o ciclo" aria-label="Curso o ciclo" autocomplete="off"><button type="button" class="dcur-b" data-a="det-cur" title="Elegir uno o más cursos o ciclos" aria-label="Elegir uno o más cursos o ciclos">${ic('plus')}</button></span><input data-f="act" value="${esc(i.act || '')}" placeholder="Actividad" aria-label="Actividad"><input data-f="lugar" list="dl-lugar" value="${esc(i.lugar || '')}" placeholder="Lugar" aria-label="Lugar" autocomplete="off"><button type="button" class="ibtn sm" data-a="det-del" aria-label="Quitar">${ic('x')}</button></div>`;
// Con estudiantes se eligen cursos; en las secciones de funcionarios, ciclos.
const opcCurso = sec => (sec === 'ESTUDIANTES' || sec === 'INFO' ? [...cursosOrd().map(c => L.nombreCurso(c.id)), 'Todos los cursos', ...L.CICLOS] : [...L.CICLOS, 'Todos los ciclos']).map(v => `<option value="${esc(v)}">`).join('');
const opcLugar = () => all('espacios').slice().sort(L.porOrdenEsp).map(x => `<option value="${esc(x.nombre)}">`).join('');
const editorDet = (d, sec) => `<div class="detedit"><div class="dhead"><b>Detalles</b><span class="muted sm">Cada línea: hora, curso o ciclo, actividad y lugar (elige de la lista o escribe). Si cada curso o ciclo tiene su propio horario, deja vacío el Horario de arriba y agrega una subsección por ciclo.</span></div>
  <div class="drows">${L.parseDetalle(d).map(filaDet).join('')}</div>
  <div class="row sm"><button type="button" class="btn sm" data-a="det-add" data-t="item">${ic('plus')} Línea</button><button type="button" class="btn sm" data-a="det-add" data-t="sub">${ic('plus')} Subsección</button></div>
  <datalist id="dl-dcur">${opcCurso(sec)}</datalist><datalist id="dl-lugar">${opcLugar()}</datalist>
  <input type="hidden" name="detalle" value="${esc(d || '')}"></div>`;
/** Elegir varios cursos o ciclos para una línea del detalle: ventana encima del editor con casillas; se guardan separados por coma. */
function pickCursos(inp) {
  cerrarPop(); document.querySelectorAll('[data-pick]').forEach(x => delete x.dataset.pick); inp.dataset.pick = '1';
  const sec = (($('[data-form=ev] [name=seccion]:checked') || {}).value) || 'ESTUDIANTES', conCursos = sec === 'ESTUDIANTES' || sec === 'INFO';
  const sel = String(inp.value || '').split(',').map(x => x.trim()).filter(Boolean), tiene = v => sel.some(x => L.norm(x) === L.norm(v));
  const chip = (v, txt, cls = '') => `<label class="chip chk-chip ${cls}"><input type="checkbox" data-pv="${esc(v)}" ${tiene(v) ? 'checked' : ''}><span>${esc(txt)}</span></label>`;
  const grupos = L.CICLOS.map(ci => { const cs = cursosOrd().filter(c => L.cicloCurso(c) === ci); return cs.length || !conCursos ? `<div class="susp-ciclo"><div class="chips">${chip(ci, ci, 'ciclo')}${conCursos ? cs.map(c => chip(L.nombreCurso(c.id), L.cursoCorto(c.id))).join('') : ''}</div></div>` : ''; }).join('');
  const todos = conCursos ? 'Todos los cursos' : 'Todos los ciclos';
  document.body.insertAdjacentHTML('beforeend', `<div class="pop-ovl" data-a="cerrar-pop"><div class="pop pop-sm" role="dialog" aria-modal="true" aria-label="Elegir cursos o ciclos">
    <div class="mhead"><h2>${conCursos ? 'Cursos o ciclos' : 'Ciclos'}</h2><button class="ibtn" data-a="cerrar-pop" aria-label="Cerrar">${ic('x')}</button></div>
    <div class="mbody"><p class="muted sm">Marca uno o más. ${conCursos ? 'Elige el ciclo completo o cursos sueltos.' : ''}</p><div class="chips">${chip(todos, todos, 'ciclo')}</div>${grupos}
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn" data-a="pick-limpiar">Quitar todos</button><button type="button" class="btn dark" data-a="pick-ok">Listo</button></div></div></div></div>`);
  $('.pop-ovl').dataset.extra = JSON.stringify(sel.filter(x => ![todos, ...L.CICLOS, ...cursosOrd().flatMap(c => [c.id, L.nombreCurso(c.id)])].some(v => L.norm(v) === L.norm(x)))); // texto libre que no está en la lista: se conserva
}
function pickOk() {
  const inp = $('[data-pick]'), ov = $('.pop-ovl'); if (!inp || !ov) return cerrarPop();
  const vals = [...ov.querySelectorAll('[data-pv]:checked')].map(x => x.dataset.pv), extra = JSON.parse(ov.dataset.extra || '[]');
  inp.value = [...vals, ...extra].join(', '); delete inp.dataset.pick; cerrarPop(); inp.dispatchEvent(new Event('change', { bubbles: true }));
}
function syncDet(form) { const h = form && form.querySelector('[name=detalle]'); if (!h) return; h.value = L.serializarDetalle([...form.querySelectorAll('.drow')].map(r => { const v = k => (r.querySelector(`[data-f=${k}]`) || {}).value || ''; return r.classList.contains('dsubrow') ? { sub: v('sub') } : { hora: v('hora').trim(), curso: v('curso'), act: v('act'), lugar: v('lugar') }; }).filter(i => i.sub !== undefined ? i.sub.trim() : (i.hora || i.curso || i.act || i.lugar))); }
/** Los cursos y el espacio que antes iban en su propio campo pasan a una línea del detalle (si no estaban ya ahí). */
function detalleConFicha(e) {
  const its = L.parseDetalle(e.detalle);
  const lugs = String(e.espacio_id || '').split(',').map(x => L.nombreEspacio(x.trim())).filter(Boolean);
  const cur = String(e.cursos || '').trim();
  const tiene = (k, v) => its.some(i => i.sub === undefined && L.norm(i[k]) === L.norm(v));
  const c = cur && !tiene('curso', cur) && !its.some(i => i.curso) ? cur : '';
  const faltan = lugs.filter(l => !tiene('lugar', l));
  if (!c && !faltan.length) return e.detalle || '';
  const prep = [];
  if (c || faltan.length) prep.push({ hora: '', curso: c, act: '', lugar: faltan[0] || '' });
  for (let i = 1; i < faltan.length; i++) prep.push({ hora: '', curso: '', act: '', lugar: faltan[i] });
  return L.serializarDetalle([...prep, ...its]);
}
function mEvento(id, pre) {
  const e0 = get('eventos', id) || { fecha: ui.fecha, seccion: 'ESTUDIANTES', mensual: 'NO', ...pre }, e = { ...e0, seccion: L.seccionDe(e0), detalle: detalleConFicha(e0) };
  if (!ed() && !id) return;
  modal(id ? 'Editar evento' : 'Nuevo evento', `<form class="form" data-form="ev" data-id="${esc(id || '')}" ${!id && pre && pre.origen ? `data-origen="${esc(pre.origen)}"` : ''}>${campos([
    { k: 'titulo', label: 'Actividad', req: 1, ph: 'Ej.: Ensayo SIMCE 4° básicos' }, { k: 'fecha', label: 'Fecha', type: 'date', req: 1, w: 'half' }, { k: 'hora', label: 'Horario', ph: '09:00-10:30 (vacío = sin hora)', w: 'half', max: 20 },
    { k: 'seccion', label: 'Sección', type: 'seg', options: SEC_OPC, hint: 'Define el color de la tarjeta (y su fila cuando no se usa orden cronológico). Información: plazos, feriados y cambios de horario (en rojo bajo la fecha). UTP, PIE, Colegio (convivencia, ACLE y dirección) y Externa son actividades con funcionarios.' },
    { k: 'mensual', label: '¿Aparece en el calendario mensual?', type: 'seg', options: [['SI', 'Sí, es un hito del mes'], ['NO', 'No, solo en la semana']] },
    { k: 'web', label: 'Página web', type: 'check', texto: 'Publicar en la página web del colegio', hint: 'Marca la columna «web» de la base con SI; el script de la página web toma esas actividades.' }], e)}
    ${editorDet(e.detalle, e.seccion)}
    <div id="colis"></div></form>`,
    ed() ? pie(!!id, 'ev', id ? `<button class="btn" data-a="duplicar">Duplicar +7 días</button>` : '') : '', 'wide');
  { const fh = $('[data-form=ev] #f_hora'); if (fh) fh.closest('.fld').insertAdjacentHTML('beforeend', `<button type="button" class="lnk-hor" data-a="ver-horarios" title="Ver el horario de cada curso ese día">${ic('cal')} Horarios de los cursos</button>`); }
  avisoColision();
}
/** «Cosas por resolver» del evento que se edita: lugares ocupados (otra actividad, clase, actividad fija o reserva) y cursos con evaluación ese día. */
function avisoColision() {
  const f = $('[data-form=ev]'); if (!f) return; syncDet(f); const o = leerForm(f); o.id = f.dataset.id;
  const dl = $('#dl-dcur'), sec = o.seccion || 'ESTUDIANTES'; if (dl && dl.dataset.s !== sec) { dl.innerHTML = opcCurso(sec); dl.dataset.s = sec; }
  const lug = L.colisiones(o), ev = L.evaluacionesCruzadas(o), lista = (t, l) => l.length ? `<b>${t}</b><br>${l.slice(0, 5).map(esc).join('<br>')}${l.length > 5 ? `<br>…y ${l.length - 5} más` : ''}` : '';
  $('#colis').innerHTML = lug.length || ev.length ? `<div class="alert pink">${ic('alert')}<div><b class="pr-t">Cosas por resolver</b><br>${[lista('Lugar ocupado', lug), lista('Curso con evaluación ese día', ev)].filter(Boolean).join('<br>')}</div></div>` : '';
}
/** Cursos sin clases (salida pedagógica, cierre anticipado del año…): sus profesores quedan libres esas horas. */
function mSusp(id) {
  const x = get('suspensiones', id) || { fecha: ui.fecha, hasta: ui.fecha, jornada: 'AMBAS', cursos: '' }, sel = new Set(String(x.cursos || '').split(',').map(c => c.trim()));
  const porCiclo = L.CICLOS.map(ci => { const cs = cursosOrd().filter(c => L.cicloCurso(c) === ci); return cs.length ? `<div class="susp-ciclo"><b>${esc(ci)}</b><div class="chips">${cs.map(c => `<label class="chip chk-chip"><input type="checkbox" data-curso="${esc(c.id)}" ${sel.has(c.id) ? 'checked' : ''}><span>${esc(L.cursoCorto(c.id))}</span></label>`).join('')}</div></div>` : ''; }).join('');
  modal(id ? 'Editar curso sin clases' : 'Cursos sin clases', `<form class="form" data-form="susp" data-id="${esc(id || '')}"><p class="muted sm">Las clases de estos cursos no se cuentan como bloques por cubrir y sus profesores aparecen libres para reemplazos (con punto verde si conocen al curso que necesita reemplazo).</p>
    <div class="fld"><label>Cursos</label>${porCiclo}</div>${campos([{ k: 'motivo', label: 'Motivo', ph: 'Ej.: salida pedagógica, cierre de año 4° medios', req: 1 },
    { k: 'jornada', label: 'Tramo', type: 'seg', options: [['AMBAS', 'Día completo'], ['MANANA', 'Mañana'], ['TARDE', 'Tarde (desde 14:00)']] },
    { k: 'fecha', label: 'Desde', type: 'date', req: 1, w: 'half' }, { k: 'hasta', label: 'Hasta', type: 'date', w: 'half' }], x)}</form>`, pie(!!id, 'susp'));
}
const diasEntre = (a, b) => Math.round((L.pd(b) - L.pd(a)) / 864e5) + 1;
/** Ausencia de un día o de un período: el mismo formulario desde «Hoy», «Licencias y permisos» y el parte diario.
 * opt.fecha: día sugerido · opt.volver = 'parte': al guardar vuelve a abrir el parte diario. */
const AYUDA_AUS = { LICENCIA: 'Ingresa el período completo una sola vez. Al guardar eliges el reemplazo para todo el período (contratado o sin reemplazo); si se cubre por bloques, se hace cada día en «Hoy».',
  OTRO: 'Aparecerá en «Hoy» y en el parte diario cada día hábil del período. Los reemplazos de sus bloques se asignan en «Hoy».' };
function mAusencia(id, opt = {}) {
  const a0 = get('ausencias', id) || { fecha: opt.fecha || ui.fecha, tipo: opt.tipo || 'ADMINISTRATIVO', jornada: 'AMBAS' }, mh = L.RE_HORAS.exec(a0.jornada || '');
  const a = { ...(mh ? { ...a0, jornada: 'HORAS', h_ini: mh[1], h_fin: mh[2] } : a0) }; a.dias = diasEntre(a.fecha, a.hasta || a.fecha);
  if (!ed()) return;
  modal(id ? 'Editar ausencia' : 'Registrar ausencia', `<form class="form" data-form="aus" data-id="${esc(id || '')}" ${opt.volver ? `data-volver="${esc(opt.volver)}"` : ''}><p class="muted sm aus-ayuda">${AYUDA_AUS[a.tipo === 'LICENCIA' ? 'LICENCIA' : 'OTRO']}</p>${campos([
    { k: 'nombre', label: 'Docente o funcionario/a', req: 1, list: 'dl-func', ph: 'Escribe para buscar o ingresa un nombre libre' },
    { k: 'tipo', label: 'Motivo', type: 'select', options: Object.entries(L.AUS_TIPOS) },
    { k: 'jornada', label: 'Tramo', type: 'seg', options: [['AMBAS', 'Día completo'], ['MANANA', 'Mañana'], ['TARDE', 'Tarde (desde 14:00)'], ['HORAS', 'Por horas']] },
    { k: 'h_ini', label: 'Desde la hora', type: 'time', w: 'half horas' }, { k: 'h_fin', label: 'Hasta la hora', type: 'time', w: 'half horas' },
    { k: 'fecha', label: 'Desde', type: 'date', req: 1, w: 'third' }, { k: 'hasta', label: 'Hasta (vacío = un día)', type: 'date', w: 'third' }, { k: 'dias', label: 'Días corridos', type: 'number', w: 'third', hint: 'Calcula la fecha de término' },
    { k: 'nota', label: 'Observación', ph: 'Ej.: licencia N°, deja guía en UTP' }], a)}<div id="prev"></div></form>`, pie(!!id, 'aus'));
  previaAusencia();
}
function funcPorNombre(n) { const id = L.idPersona(n); return L.esIdF(id) ? get('funcionarios', id) : undefined; } // nombre completo o "Nombre Apellido"
function previaAusencia() {
  const f = $('[data-form=aus]'); if (!f) return; const o = leerForm(f), fu = funcPorNombre(o.nombre), box = $('#prev');
  f.querySelectorAll('.fld.horas').forEach(el => el.hidden = o.jornada !== 'HORAS');
  if (o.jornada === 'HORAS') o.jornada = o.h_ini && o.h_fin ? o.h_ini + '-' + o.h_fin : 'AMBAS';
  if (o.tipo === 'ADMIN_MEDIO' && o.jornada === 'AMBAS') { const r = f.querySelector('[name=jornada][value=MANANA]'); r.checked = true; o.jornada = 'MANANA'; }
  const ay = f.querySelector('.aus-ayuda'); if (ay) ay.textContent = AYUDA_AUS[o.tipo === 'LICENCIA' ? 'LICENCIA' : 'OTRO'];
  if (!o.nombre) return box.innerHTML = '';
  // misma persona con otra ausencia que se cruza con estas fechas: aviso (evita registrarla dos veces)
  const ya = fu && o.fecha ? all('ausencias').filter(x => x.id !== f.dataset.id && x.func_id === fu.id && x.fecha <= (o.hasta || o.fecha) && (x.hasta || x.fecha) >= o.fecha) : [];
  const dup = ya.length ? `<div class="alert amber">${ic('alert')}<div>Ya tiene registrada: ${ya.map(x => `<b>${esc(L.AUS_TIPOS[x.tipo] || x.tipo)}</b> ${L.fechaCorta(x.fecha)}${x.hasta && x.hasta !== x.fecha ? ' al ' + L.fechaCorta(x.hasta) : ''}${L.textoTramo(x.jornada) ? ' (' + esc(L.textoTramo(x.jornada)) + ')' : ''}`).join(' · ')}. Revisa que no sea la misma.</div></div>` : '';
  const marcado = !!(box.querySelector('[name=nuevo_id]') || {}).checked;
  if (!fu) return box.innerHTML = `<div class="alert">${ic('user')}<div>Nombre libre (fuera de la nómina): se registrará sin cruce de horario.${adm() ? `<label class="chk nuevo-id"><input type="checkbox" name="nuevo_id" value="SI" ${marcado ? 'checked' : ''}><span>Agregar a la nómina con un ID nuevo</span></label>` : ''}</div></div>`;
  const aa = { func_id: fu.id, jornada: o.jornada, cobertura: '' }, af = L.tramos(aa, o.fecha);
  box.innerHTML = dup + (af.length ? `<div class="alert pink">${ic('alert')}<div><b>Deja ${af.length} tramo${af.length > 1 ? 's' : ''} de clases sin docente el ${L.DIAS[L.dow(o.fecha)].toLowerCase()}:</b><div class="prevl">${af.map(t => `<span><b>${t.ini}–${t.fin}</b> ${esc(unidadTxt(t.b))} · ${L.candidatos(o.fecha, t.ini, t.fin, L.unidadBloque(t.b)).filter(p => p.grupo !== 'OTRO').length} disp.</span>`).join('')}</div></div></div>` : `<div class="alert green">${ic('check')}<div>${esc(sinClasesTxt(aa, o.fecha))}</div></div>`);
}
function mBloque(id, pre) {
  const b = get('bloques', id) || { tipo: 'CLASE', ...pre }, T = L.TIPOS[b.tipo] || {};
  if (!adm()) { if (!id) return; return modal('Bloque', `<div class="sel flat"><div class="stat grow2"><b>${esc(b.curso_id ? L.nombreCurso(b.curso_id) : T.n)}</b><small>${esc(b.detalle || '')}</small></div><div class="stat"><b>${L.DIAS[b.dia]}</b><small>${rango(b)}</small></div></div><p><b>${esc(nc(fn(b.func_id)))}</b><br><span class="muted">${esc(T.n || '')} · ${esc(L.nombreEspacio(L.salaDeBloque(b)))}</span></p>`); }
  modal(id ? 'Editar bloque' : 'Nuevo bloque', `<form class="form" data-form="blq" data-id="${esc(id || '')}">${campos([
    { k: 'func_id', label: 'Funcionario/a', type: 'select', options: [['', '— Por asignar —']].concat(funcOrd().map(f => [f.id, nc(f)])) }, { k: 'tipo', label: 'Tipo de actividad', type: 'select', options: Object.entries(L.TIPOS).map(([k, v]) => [k, v.n]) },
    { k: 'dia', label: 'Día', type: 'select', options: [1, 2, 3, 4, 5].map(d => [d, L.DIAS[d]]), w: 'third' }, { k: 'ini', label: 'Inicio', type: 'time', req: 1, w: 'third' }, { k: 'fin', label: 'Fin', type: 'time', req: 1, w: 'third' },
    { k: 'curso_id', label: 'Curso', type: 'select', options: [['', '— Sin curso —']].concat(cursosOrd().map(c => [c.id, L.nombreCurso(c.id)])), w: 'half' }, { k: 'sala_id', label: 'Sala', type: 'select', options: optEsp(), w: 'half' }, { k: 'detalle', label: 'Asignatura / detalle' }], b)}</form>`, pie(!!id, 'blq'));
}

// ============ acciones ============
function guardar(f) {
  const form0 = $(`[data-form=${f}]`); if (f === 'ev') syncDet(form0);
  const form = form0, o = leerForm(form), id = form.dataset.id;
  const falta = [...form.querySelectorAll('[required]')].find(el => !el.value.trim()); if (falta) { falta.focus(); return toast('Completa los campos obligatorios', 'err'); }
  if (f === 'ev') { const prev = { ...(get('eventos', id) || { origen: form0.dataset.origen || 'App' }) }; delete prev.nota; delete prev.tipo; put('eventos', L.completarEvento({ ...prev, ...o, id: id || S.uid('EV') })); ui.fecha = o.fecha; if (ui.view === 'calendario') ui.mes = o.fecha.slice(0, 7); }
  else if (f === 'aus') {
    if (o.hasta && o.hasta < o.fecha) return toast('La fecha "hasta" es anterior al inicio', 'err');
    if (o.jornada === 'HORAS') { if (!(o.h_ini && o.h_fin && L.tmin(o.h_fin) > L.tmin(o.h_ini))) return toast('Indica la hora de inicio y de término de la ausencia', 'err'); o.jornada = o.h_ini + '-' + o.h_fin; }
    delete o.h_ini; delete o.h_fin; delete o.dias;
    let fu = funcPorNombre(o.nombre); const prev = get('ausencias', id) || {};
    if (!fu && o.nuevo_id === 'SI' && adm()) fu = get('funcionarios', crearFuncionario(o.nombre)); delete o.nuevo_id;
    const nid = id || S.uid('AU'), nomFu = fu ? L.nombreCompleto(fu) : o.nombre;
    put('ausencias', { ...prev, ...o, hasta: o.hasta || o.fecha, func_id: fu ? fu.id : '', nombre: nomFu, cobertura: prev.func_id === (fu ? fu.id : '') ? (prev.cobertura || '') : '', id: nid });
    // Después de guardar, lo mismo venga de donde venga: la licencia nueva pide su reemplazo para todo el período;
    // el resto se cubre por bloques en «Hoy» (si no se está ahí, el aviso trae un botón para ir a ese día).
    if (ui.view === 'hoy') ui.fecha = o.fecha;
    if (form.dataset.volver === 'parte') { const p = parteDiario(ui.fecha); p.abierto = 0; mParte(p); return toast('Ausencia registrada: ya está en el parte', 'ok'); }
    if (!id && o.tipo === 'LICENCIA') { setTimeout(() => mReemplazos(nid, true), 60); return; }
    cerrarModal(); irAus = o.fecha;
    const txt = `${id ? 'Guardada' : 'Registrada'}: ${nombreParte(nomFu)} · ${L.fechaCorta(o.fecha)}${o.hasta && o.hasta !== o.fecha ? ' al ' + L.fechaCorta(o.hasta) : ''}`;
    return ui.view === 'hoy' ? toast(txt, 'ok') : toast(txt + '. Los reemplazos se asignan en «Hoy».', 'ok', ['Ir a Hoy', 'ir-aus']);
  }
  else if (f === 'pry' || f === 'tar') { if (!P.guardarPlan(f, o, id)) return; }
  else if (f === 'susp') {
    const cursos = [...form0.querySelectorAll('[data-curso]:checked')].map(i => i.dataset.curso); if (!cursos.length) return toast('Marca al menos un curso', 'err');
    if (o.hasta && o.hasta < o.fecha) return toast('La fecha "hasta" es anterior al inicio', 'err');
    put('suspensiones', { id: id || S.uid('SC'), fecha: o.fecha, hasta: o.hasta || o.fecha, cursos: cursos.join(','), jornada: o.jornada || 'AMBAS', motivo: o.motivo });
  }
  else if (f === 'cum') {
    o.dia = +o.dia; o.mes = +o.mes; if (!(o.dia >= 1 && o.dia <= 31)) return toast('El día debe estar entre 1 y 31', 'err');
    const md = L.fmtCumple(o.mes, o.dia); if (!md) return toast('Fecha de cumpleaños no válida', 'err');
    if (form.dataset.legacy || (id && /^CU/.test(id))) {
      const fu = funcPorNombre(o.nombre);
      put('cumpleanos', { ...o, nombre: fu ? L.nombreCompleto(fu) : o.nombre, func_id: fu ? fu.id : '', id: id || S.uid('CU') });
    } else {
      const fu = (id && L.esIdF(id) ? get('funcionarios', id) : null) || funcPorNombre(o.nombre);
      if (!fu) return toast('Elige un funcionario/a de la nómina', 'err');
      if (!adm()) return toast('Solo un administrador puede modificar los cumpleaños', 'err');
      put('funcionarios', { ...fu, cumpleanos: md });
    }
  }
  else if (f === 'blq') { if (!(L.tmin(o.fin) > L.tmin(o.ini))) return toast('La hora de término debe ser posterior al inicio', 'err');
    if (avisoOcupacion(form, L.choquesBloque({ ...(get('bloques', id) || {}), ...o, dia: +o.dia, id: id || '' }).map(t => ({ quien: o.func_id, txt: 'ya tiene ' + t })))) return;
    put('bloques', { ...(get('bloques', id) || {}), ...o, dia: +o.dia, id: id || S.uid('B') }); }
  else if (f === 'crud') {
    const t = form.dataset.t, E = ESQ[t]; let nid = id;
    if (!id) { nid = E.idEdit ? o.id.toUpperCase() : t === 'semanas' ? 'W' + o.inicio : S.uid(E.pre); if (get(t, nid)) return toast('Ya existe un registro con ese nombre', 'err'); }
    if (t === 'semanas') { if (L.dow(o.inicio) !== 1) return toast('La semana debe comenzar un lunes', 'err'); o.fin = L.addDias(o.inicio, 4); }
    if (t === 'matriz' || t === 'cursos') for (const k of ['dia', 'orden']) if (o[k] != null) o[k] = +o[k];
    const base = { ...(get(t, id) || {}) };
    if (t === 'funcionarios') {
      if (o.cumple_dia || o.cumple_mes) {
        if (!(o.cumple_dia && o.cumple_mes)) return toast('Completa día y mes de cumpleaños (o deja ambos vacíos)', 'err');
        const md = L.fmtCumple(+o.cumple_mes, +o.cumple_dia); if (!md) return toast('Fecha de cumpleaños no válida', 'err');
        o.cumpleanos = md;
      } else o.cumpleanos = '';
      delete o.cumple_dia; delete o.cumple_mes;
      o.estamento = L.estamentos({ estamento: o.estamento }).join(',');
      o.ciclo = L.ciclosLista(o.ciclo).join(',');
      o.cubre_ciclos = L.ciclosLista(o.cubre_ciclos).join(',');
      const legacy = all('funcionarios').some(x => 'nombre' in x && !('nombres' in x));
      if (legacy) o.nombre = L.nombreCompleto(o);
      else { delete base.nombre; delete base.jefatura; }
    }
    if (t === 'cursos') {
      o.ciclo = L.normCiclo(o.ciclo) || o.ciclo;
      o.equipo_pie_ids = String(o.equipo_pie_ids || '').split(',').map(x => x.trim()).filter(x => x && x !== o.profesor_pie_id).join(',');
      delete base.profesor_jefe; delete base.equipo_pie;
    }
    if (t === 'espacios') delete base.encargado;
    if (t === 'matriz') { o.participantes_ids = String(o.participantes_ids || '').split(',').map(x => L.idPersona(x.trim())).filter(L.esIdF).join(','); delete base.participantes; }
    put(t, { ...base, ...o, id: nid });
  }
  cerrarModal(); toast('Guardado', S.nube ? '' : 'ok');
}
/** Ventana sobre el editor (sin cerrarlo) con el horario de cada curso el día de la actividad: una tabla por ciclo,
 *  bloques en filas y cursos en columnas; se marcan los bloques que cruzan la hora de la actividad y los cursos sin clases. */
function popHorarios(fecha, ciclo) {
  if (!fecha) return toast('Elige primero la fecha', 'err');
  const d = L.dow(fecha), sin = L.diaSinClases(fecha), hora = String(($('[data-form=ev] [name=hora]') || {}).value || ''), hh = hora.match(/\d{1,2}:\d{2}/g) || [];
  const evA = hh[0] ? L.tmin(hh[0]) : null, evB = hh[1] ? L.tmin(hh[1]) : evA != null ? evA + 1 : null;
  const cursos = cursosOrd(), ciclos = L.CICLOS.filter(c => cursos.some(x => L.cicloCurso(x) === c));
  ciclo = ciclos.includes(ciclo) ? ciclo : ciclos.includes(ui.phCiclo) ? ui.phCiclo : ciclos[0]; ui.phCiclo = ciclo;
  const cs = cursos.filter(c => L.cicloCurso(c) === ciclo), bs = sin ? [] : all('bloques').filter(b => +b.dia === d && b.tipo === 'CLASE' && cs.some(c => c.id === b.curso_id));
  const cubre = (b, B) => Math.min(L.tmin(b.fin), B.b) - Math.max(L.tmin(b.ini), B.a) >= 25;
  const filas = L.BLOQUES.filter(B => bs.some(b => cubre(b, B)));
  const celda = (c, B) => {
    const su = L.cursoSinClases(c.id, fecha, B.i, B.f); if (su) return `<td class="ph-su" title="${esc(su.motivo || 'Sin clases')}">sin clases</td>`;
    const x = bs.filter(b => b.curso_id === c.id && cubre(b, B)); if (!x.length) return '<td></td>';
    if (x.some(L.esMarcaElectivo)) return '<td><b>Electivos</b></td>';
    const mats = [...new Set(x.map(b => materia(b)))], docs = [...new Set(x.filter(b => b.func_id).map(b => L.nombreCorto(fn(b.func_id))).filter(Boolean))];
    return `<td><b>${esc(mats.join(' / '))}</b>${docs.length ? `<small>${esc(docs.join(', '))}</small>` : ''}</td>`;
  };
  const cruza = B => evA != null && B.a < evB && B.b > evA;
  const tabla = filas.length ? `<div class="ph-wrap"><table class="ph-hor"><thead><tr><th></th>${cs.map(c => `<th>${esc(L.cursoCorto(c.id))}</th>`).join('')}</tr></thead><tbody>${filas.map(B => `<tr class="${cruza(B) ? 'cruza' : ''}"><th><b>${B.c}</b><small>${B.i}–${B.f}</small></th>${cs.map(c => celda(c, B)).join('')}</tr>`).join('')}</tbody></table></div>`
    : `<p class="muted sm">${sin ? 'No hay clases este día.' : 'Este ciclo no tiene clases cargadas este día.'}</p>`;
  const html = `<div class="mhead"><h2>Horarios de los cursos · ${esc(L.DIAS[d] || '')} ${L.fechaCorta(fecha)}</h2><button class="ibtn" data-a="cerrar-pop" aria-label="Cerrar">${ic('x')}</button></div>
    <div class="mbody">${sin ? `<div class="alert pink">${ic('alert')}<div><b>Sin clases:</b> ${esc(sin)}</div></div>` : ''}
      <div class="seg ph-seg">${ciclos.map(c => `<button type="button" class="${c === ciclo ? 'on' : ''}" data-a="ph-ciclo" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      ${evA != null && filas.some(cruza) ? `<p class="muted sm">Resaltados los bloques que cruzan la actividad (${esc(hora)}).</p>` : ''}${tabla}</div>`;
  const pop = $('.pop-ovl .pop'); if (pop) { pop.innerHTML = html; return; }
  document.body.insertAdjacentHTML('beforeend', `<div class="pop-ovl" data-a="cerrar-pop"><div class="pop" role="dialog" aria-modal="true" aria-label="Horarios de los cursos">${html}</div></div>`);
  $('.pop-ovl .pop').dataset.f = fecha;
}
const cerrarPop = () => document.querySelectorAll('.pop-ovl').forEach(x => x.remove());
/** Eliminar una actividad fija: desde una fecha en adelante (las semanas anteriores la conservan) o todas sus semanas. */
function mFinMat(id, fecha) {
  const m = get('matriz', id); if (!m) return; const h = fecha || L.hoy();
  modal('Eliminar · ' + m.titulo, `<p>¿Desde cuándo deja de hacerse? Las semanas anteriores la siguen mostrando (Semana, Calendario, PDF).</p>
    <div class="form"><div class="fld"><label for="fin-desde">Deja de hacerse desde</label><input type="date" id="fin-desde" name="fin-desde" value="${h}"></div></div>
    <p class="muted sm">«Todas las semanas» la borra también de las semanas pasadas.</p>`,
    `<button class="btn danger" data-a="fin-mat" data-v="todas" data-id="${esc(id)}">Todas las semanas</button><span class="grow"></span><button class="btn dark" data-a="fin-mat" data-id="${esc(id)}">Desde esa fecha en adelante</button>`);
}
function borrar(btn, f) {
  { const fm = $(`[data-form=${f}]`); if (fm && fm.dataset.t === 'matriz' && fm.dataset.id) return mFinMat(fm.dataset.id, ui.matF); }
  if (!btn.dataset.ok) { btn.dataset.ok = 1; btn.textContent = '¿Seguro? Toca de nuevo'; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.ok; btn.textContent = 'Eliminar'; } }, 3500); return; }
  const form = $(`[data-form=${f}]`), t = { susp: 'suspensiones', ev: 'eventos', aus: 'ausencias', blq: 'bloques', cum: 'cumpleanos', pry: 'proyectos', tar: 'tareas', crud: form.dataset.t }[f];
  if (!P.puedeBorrar(t, form.dataset.id)) return;
  if (t === 'funcionarios' && all('bloques').some(b => b.func_id === form.dataset.id)) return toast('Tiene bloques de horario asignados: reasígnalos antes de eliminar', 'err');
  if (t === 'cursos' && all('bloques').some(b => b.curso_id === form.dataset.id)) return toast('El curso tiene bloques de horario: no se puede eliminar', 'err');
  del(t, form.dataset.id); cerrarModal(); toast('Eliminado');
}
// ---------- alertas de ocupación al asignar personas ----------
const filasOcup = filas => filas.map(x => `<li><b>${esc(nc(x.quien))}</b>: ${esc(x.txt)}</li>`).join('');
/** Aviso dentro de un formulario abierto. Devuelve true si hay que detenerse (primer aviso); al volver a pulsar con los mismos choques, deja pasar. */
function avisoOcupacion(form, filas) {
  const prev = form.querySelector('.aviso-ocup'); if (prev) prev.remove();
  if (!filas.length) { delete form.dataset.ok; return false; }
  const firma = filas.map(x => x.quien + '|' + x.txt).join(';');
  if (form.dataset.ok === firma) return false;
  form.dataset.ok = firma;
  form.insertAdjacentHTML('beforeend', `<div class="alert pink aviso-ocup">${ic('alert')}<div><b>Está ocupado/a en ese horario</b><ul class="ocup-l">${filasOcup(filas)}</ul><small>Para asignarlo igual, vuelve a pulsar el botón.</small></div></div>`);
  const av = form.querySelector('.aviso-ocup'); if (av && av.scrollIntoView) av.scrollIntoView({ block: 'nearest' });
  return true;
}
let confOk = null, irAus = ''; // irAus: fecha de la última ausencia registrada (botón «Ir a Hoy» del aviso)
/** Confirmación en ventana (cuando no hay un formulario abierto, p. ej. al tocar una sugerencia). */
function confirmarOcupacion(filas, ok) {
  confOk = ok;
  modal('Revisar asignación', `<div class="alert pink">${ic('alert')}<div><b>Está ocupado/a en ese horario</b><ul class="ocup-l">${filasOcup(filas)}</ul></div></div><p class="muted sm">¿Quieres asignarlo igual?</p>`,
    `<button class="btn" data-a="conf-no">Cancelar</button><span class="grow"></span><button class="btn dark" data-a="conf-ok">Asignar de todos modos</button>`);
}
/** Choques de una persona en los bloques (clave "fecha|bloque,…") que se le van a asignar. */
function choquesClaves(a, keys, nombre) {
  const por = new Map(); // por fecha: tramo completo (las horas seguidas se revisan juntas)
  for (const x of String(keys).split(',')) { const [f, bid] = x.split('|'), b = get('bloques', bid); if (!b) continue; const t = por.get(f) || { ini: b.ini, fin: b.fin, curso: unidadTxt(b), u: L.unidadBloque(b) }; if (L.tmin(b.ini) < L.tmin(t.ini)) t.ini = b.ini; if (L.tmin(b.fin) > L.tmin(t.fin)) t.fin = b.fin; por.set(f, t); }
  const filas = [];
  for (const [f, t] of por) for (const m of L.conflictosPersona(nombre, f, t.ini, t.fin, { excluirAus: a && a.id, unidad: t.u })) filas.push({ quien: nombre, txt: `${m} · para ${t.curso || 'otro curso'} ${t.ini}–${t.fin}` });
  return filas;
}
/** Choques de los reemplazos de un período (valorDe: curso → persona). Agrupa por persona, curso y motivo con la cantidad de días. */
function choquesPeriodo(a, valorDe) {
  const res = new Map(), fin = a.hasta || a.fecha, tope = L.addDias(a.fecha, 60);
  for (const r of L.cursosDelPeriodo(a)) { const v = valorDe(r); if (!v || v === L.NO_REQUIERE || v === L.INSPECTORIA) continue;
    for (let f = a.fecha; f <= fin && f <= tope; f = L.addDias(f, 1)) { const d = L.dow(f); if (d > 5) continue;
      for (const t of r.tramos) if (t.dia === d && L.enJornada(a.jornada, t.ini, t.fin) && !L.cursoSinClases(r.curso, f, t.ini, t.fin))
        for (const m of L.conflictosPersona(v, f, t.ini, t.fin, { excluirAus: a.id, unidad: r.unidad })) { const k = L.idPersona(v) + '|' + r.clave + '|' + m, x = res.get(k) || { quien: v, curso: L.cursoCorto(r.curso || r.detalle), txt: m, dias: [] }; x.dias.push(f); res.set(k, x); } } }
  return [...res.values()].map(x => ({ quien: x.quien, txt: `${x.curso}: ${x.txt}${x.dias.length > 1 ? ` · ${x.dias.length} días` : ` · ${L.fechaCorta(x.dias[0])}`}` }));
}
function setCob(id, k, nombre) {
  const a = get('ausencias', id); if (!a) return; const c = L.cob(a);
  for (const x of String(k).split(',')) { const b = get('bloques', x.split('|')[1]), regla = b && (c['*|' + L.cursoClave(b)] || c['*|*']);
    if (nombre) c[x] = L.idPersona(nombre); else if (regla) c[x] = ''; else delete c[x]; } // quitar un reemplazo de período solo ese día deja la marca vacía
  put('ausencias', { ...a, cobertura: JSON.stringify(c) });
}
function swap(pref, a, b) { // intercambia día/horario de los bloques de dos celdas
  if (a === b || !adm()) return; const [, ca, da] = a.split(':'), [, cb, db] = b.split(':');
  const base = pref === 'hc' ? all('bloques').filter(x => x.curso_id === ui.curso && (x.tipo === 'CLASE' || x.tipo === 'CODOC')) : all('bloques').filter(x => x.func_id === ui.func);
  const en = (c, d) => base.filter(x => +x.dia === +d && L.bloqueDe(x.ini, x.fin) === c), A = en(ca, da), B = en(cb, db), sa = L.BLOQUES.find(x => x.c === ca), sb = L.BLOQUES.find(x => x.c === cb);
  for (const x of A) put('bloques', { ...x, dia: +db, ini: sb.i, fin: sb.f }); for (const x of B) put('bloques', { ...x, dia: +da, ini: sa.i, fin: sa.f });
  toast(B.length ? 'Bloques intercambiados' : 'Bloque movido', 'ok');
}
let ultimo = null; // último registro eliminado en modo edición (para Deshacer)
function borrarRapido(t, id) { const r = get(t, id); if (!r) return; ultimo = { t, r }; del(t, id); toast(`Eliminado: ${String(r.titulo || '').slice(0, 40)}`, '', ['Deshacer', 'deshacer']); }
const D = DC.crear({ ui, head, navFecha, nc, materia, cursoCorto: L.cursoCorto, nombreCurso: L.nombreCurso, lunes, cursosOrd, redibujar: () => pedir(true) });
const A = {
  ...D.acciones,
  'modo-edit': () => { ui.edit = !ui.edit; },
  'det-add': el => { const c = el.closest('.detedit').querySelector('.drows'); c.insertAdjacentHTML('beforeend', filaDet(el.dataset.t === 'sub' ? { sub: '' } : {})); const n = c.lastElementChild.querySelector('input'); if (n) n.focus(); },
  'det-del': el => { el.closest('.drow').remove(); avisoColision(); },
  'det-mv': el => { const r = el.closest('.drow'), o = +el.dataset.n < 0 ? r.previousElementSibling : r.nextElementSibling; if (!o) return; if (+el.dataset.n < 0) o.before(r); else o.after(r); el.focus(); avisoColision(); },
  'rut-mes': () => { ui.rutMes = !ui.rutMes; },
  'nueva-mat': el => { if (adm()) mCrud('matriz', '', { dia: +el.dataset.d, categoria: el.dataset.c || 'TALLER_ACLE' }); },
  hsec: el => { ui.hSec = el.dataset.v; },
  tsec: el => { ui.tSec = el.dataset.v; },
  reemp: el => mReemplazos(el.dataset.id),
  'rp-guardar': () => {
    const f = $('[data-form=reemp]'), a = get('ausencias', f.dataset.id); if (!a) return;
    const modo = (f.querySelector('[name=rp-modo]:checked') || {}).value || '', todo = ($('#rp-todo') || {}).value ? $('#rp-todo').value.trim() : '';
    const quitar = !!(f.querySelector('[name=rp-quitar]:checked'));
    if (modo === 'contratado' && !todo) { $('#rp-todo').focus(); return toast('Escribe el nombre de quien reemplaza', 'err'); }
    if (modo === 'contratado' && avisoOcupacion(f, choquesPeriodo(a, () => todo))) return;
    const c = L.cob(a); delete c['*|modo'];
    if (modo || quitar) for (const k of Object.keys(c)) if (k.startsWith('*|')) delete c[k]; // reglas de período anteriores
    if (modo) { c['*|modo'] = modo; c['*|*'] = modo === 'contratado' ? L.idPersona(todo) : L.NO_REQUIERE; }
    put('ausencias', { ...a, cobertura: JSON.stringify(c) }); cerrarModal();
    toast(modo === 'contratado' ? 'Reemplazo para todo el período registrado: ya no aparece en «Hoy»' : modo ? 'Marcada sin reemplazo: ya no aparece en «Hoy»' : 'Guardado: sus bloques se cubren día a día en «Hoy»', 'ok');
  }, 'mat-cat': el => { ui.matCat = el.dataset.v; }, 'lic-mes': el => { ui.licMes = el.dataset.v; }, 'lic-tipo': el => { ui.licTipo = el.dataset.v; }, 'lic-otras': el => { ui.licOtras = el.dataset.v === '1'; },
  'side-col': () => { ui.sideCol = !ui.sideCol; try { localStorage.setItem('mch_side_collapsed', ui.sideCol ? '1' : '0'); } catch { } },
  'side-mob': () => { ui.sideMob = !ui.sideMob; },
  'nav-close': () => { ui.sideMob = false; },
  'nueva-lic': (el, e) => { if (e && e.target.closest('[data-a=edit-aus]') && e.target.closest('[data-a=edit-aus]') !== el) return; mAusencia('', { lic: 1, fecha: el.dataset.f, tipo: el.dataset.tipo }); },
  'mas-det': el => { const d = el.nextElementSibling, ab = d.hidden; d.hidden = !ab; el.setAttribute('aria-expanded', ab); el.firstChild.textContent = ab ? 'Ocultar detalles' : 'Todos los detalles'; if (ab) { const f = d.querySelector('select,input'); if (f && matchMedia('(pointer:fine)').matches) f.focus(); } },
  'ver-dup': () => mDuplicados(),
  'ok-dup': () => { const sel = [...document.querySelectorAll('[data-par]:checked')].map(x => x.dataset.par); const pares = L.paresDuplicados(); let n = 0; for (const [a, b] of pares) if (sel.includes(a.id + '|' + b.id)) { put('eventos', L.fusionar(a, b)); del('eventos', b.id); n++; } cerrarModal(); toast(`${n} evento${n === 1 ? '' : 's'} fusionado${n === 1 ? '' : 's'}`, 'ok'); },
  'dup-todos': el => { const v = el.dataset.v === '1'; document.querySelectorAll('[data-par]').forEach(x => x.checked = v); }, 'ev-del': el => borrarRapido('eventos', el.dataset.id), 'mat-del': el => adm() && mFinMat(el.dataset.id, el.dataset.f),
  deshacer: () => { if (ultimo) { put(ultimo.t, ultimo.r); ultimo = null; toast('Restaurado', 'ok'); } },
  'ev-mv': el => { const e = get('eventos', el.dataset.id); if (!e || !ed()) return; let f = L.addDias(e.fecha, +el.dataset.n); while (L.dow(f) > 5) f = L.addDias(f, Math.sign(+el.dataset.n)); put('eventos', { ...e, fecha: f }); if (L.lunesDe(f) !== lunes()) toast(`Movido al ${L.DIAS[L.dow(f)].toLowerCase()} ${L.fechaCorta(f)} (otra semana)`, 'ok'); },
  'edit-cum': el => mCumple(el.dataset.id, el.dataset.f),
  'cum-quitar': el => { const f = get('funcionarios', el.dataset.id); if (!f || !adm()) return; put('funcionarios', { ...f, cumpleanos: '' }); cerrarModal(); toast('Cumpleaños quitado', 'ok'); },
  pdf: () => { toast('Generando PDF…'); import('./pdf.js').then(m => m.pdfSemana(lunes(), { crono: !!ui.semCrono })).then(n => toast('PDF descargado: ' + n, 'ok')).catch(e => toast(e.message || 'No se pudo generar el PDF', 'err')); },
  cerrar: cerrarModal, 'cerrar-ovl': (el, e) => { if (e.target === el) cerrarModal(); },
  'det-cur': el => pickCursos(el.closest('.dcur').querySelector('input')), 'pick-ok': pickOk, 'pick-limpiar': () => document.querySelectorAll('.pop-ovl [data-pv]').forEach(x => { x.checked = false; }),
  'pick-part': () => pickParticipantes(), 'pick-part-ok': pickPartOk,
  'ver-horarios': () => { cerrarPop(); popHorarios(($('[data-form=ev] [name=fecha]') || {}).value || ui.fecha); }, 'ph-ciclo': el => popHorarios($('.pop-ovl .pop').dataset.f, el.dataset.v), 'cerrar-pop': (el, e) => { if (el.classList.contains('ibtn') || e.target === el) cerrarPop(); },
  fecha: el => { ui.fecha = L.addDias(ui.fecha, +el.dataset.n); if (Math.abs(+el.dataset.n) === 1) { const s = Math.sign(+el.dataset.n); while (L.dow(ui.fecha) > 5) ui.fecha = L.addDias(ui.fecha, s); } ui.sabDia = 0; },
  'fecha-hoy': () => { ui.fecha = L.proximoHabil(L.hoy()); ui.sabDia = 0; }, 'ir-dia': el => { cerrarModal(); ui.fecha = el.dataset.f; location.hash = '#hoy'; },
  'ir-aus': () => { if (irAus) { ui.fecha = L.proximoHabil(irAus); location.hash = '#hoy'; } },
  'nueva-susp': () => mSusp(), 'edit-susp': el => mSusp(el.dataset.id),
  'nueva-aus': () => mAusencia(), 'edit-aus': el => mAusencia(el.dataset.id), 'nuevo-ev': el => { if (ed()) mEvento('', { fecha: el.dataset.f, ...(el.dataset.s ? { seccion: el.dataset.s === 'FUNCIONARIOS' ? 'UTP' : el.dataset.s } : {}), mensual: el.dataset.m === 'SI' ? 'SI' : 'NO', ...(el.dataset.e ? { espacio_id: el.dataset.e } : {}) }); }, 'edit-ev': el => mEvento(el.dataset.id),
  'edit-mat': el => { if (!adm()) return; ui.matF = el.dataset.f || ''; mCrud('matriz', el.dataset.id); }, 'fija-fin': el => adm() && mFinMat(el.dataset.id, el.dataset.f), pendientes: () => mPendientes(),
  'pend-rev': el => { cerrarModal(); ui.revG = el.dataset.g; ui.revS = ''; ui.revN = 0; location.hash = '#revision'; }, 'mat-fin': () => { ui.matSoloVig = !ui.matSoloVig; }, 'mat-vista': el => { ui.matVista = el.dataset.v; },
  'cambiar-fija': el => { const m = get('matriz', el.dataset.id), f = el.dataset.f; if (!m || !ed()) return;
    const reu = m.categoria === 'REUNION_FIJA', dia = `${L.DIAS[L.dow(f)].toLowerCase()} ${L.fechaCorta(f)}`;
    modal(m.titulo, `<p class="muted">${esc(L.DIAS[L.dow(f)])} ${L.fechaCorta(f)} · ${m.ini}–${m.fin}${m.sala_id ? ' · ' + esc(L.nombreEspacio(m.sala_id)) : ''}</p>${reu ? `<p>Al cambiarla solo este día, la reunión de esa semana toma el <b>título</b> que escribas y sus <b>líneas</b> (detalle por horario); la reunión fija no se repite ese día.</p>` : ''}${adm() ? `<p><b>Quitar solo esta semana</b> la saca del ${esc(dia)}; las demás semanas siguen igual.<br><b>Terminar desde este día</b> la deja de hacer desde el ${esc(dia)} en adelante; las semanas anteriores la conservan.</p>` : ''}`,
      `${adm() ? `<button class="btn danger" data-a="fija-quitar" data-id="${esc(m.id)}" data-f="${f}">Quitar solo esta semana</button><button class="btn danger" data-a="fija-fin" data-id="${esc(m.id)}" data-f="${f}">Terminar desde este día</button>` : ''}<span class="grow"></span>${reu ? `<button class="btn dark" data-a="fija-dia" data-id="${esc(m.id)}" data-f="${f}">Cambiar solo el ${esc(dia)}</button>` : ''}${adm() ? `<button class="btn" data-a="edit-mat" data-id="${esc(m.id)}" data-f="${f}">${reu ? 'Cambiar' : 'Editar'} todas las semanas</button>` : ''}`); },
  'fija-quitar': el => { const m = get('matriz', el.dataset.id), f = el.dataset.f; if (!m || !adm()) return; ultimo = { t: 'matriz', r: { ...m } };
    put('matriz', { ...m, sin: [...new Set([...L.sinFechas(m), f])].sort().join(',') }); cerrarModal(); toast(`Quitada solo el ${L.fechaCorta(f)}`, '', ['Deshacer', 'deshacer']); },
  'fin-mat': el => { const m = get('matriz', el.dataset.id); if (!m || !adm()) return; ultimo = { t: 'matriz', r: { ...m } };
    if (el.dataset.v === 'todas') { del('matriz', m.id); cerrarModal(); return toast('Eliminada de todas las semanas', '', ['Deshacer', 'deshacer']); }
    const d = ($('[name=fin-desde]') || {}).value; if (!d) return toast('Elige desde qué fecha deja de hacerse', 'err');
    const hasta = L.addDias(d, -1);
    if (m.desde && hasta < m.desde) { del('matriz', m.id); cerrarModal(); return toast('No alcanzó a hacerse: eliminada', '', ['Deshacer', 'deshacer']); }
    put('matriz', { ...m, hasta, sin: L.sinFechas(m).filter(x => x <= hasta).join(',') }); cerrarModal(); toast(`Deja de hacerse desde el ${L.fechaCorta(d)}; las semanas anteriores la siguen mostrando`, 'ok', ['Deshacer', 'deshacer']); },
  'fija-dia': el => { const m = get('matriz', el.dataset.id); if (!m) return; cerrarModal();
    mEvento('', { fecha: el.dataset.f, titulo: m.titulo, hora: `${m.ini}-${m.fin}`, seccion: L.seccionFija(m), mensual: 'NO', espacio_id: m.sala_id || '', origen: L.origenFija(m) }); }, 'edit-esp': el => mCrud('espacios', el.dataset.id), 'ver-esp': el => mEspacio(el.dataset.id), crud: el => mCrud(el.dataset.t, el.dataset.id),
  'edit-blq': el => mBloque(el.dataset.id), 'nuevo-blq': el => { const r = L.BLOQUES.find(x => x.c === el.dataset.c); mBloque('', { dia: +el.dataset.d, ini: r.i, fin: r.f, ...(ui.hTab === 'curso' ? { curso_id: ui.curso, sala_id: (get('cursos', ui.curso) || {}).sala_id } : { func_id: ui.func }) }); },
  guardar: el => guardar(el.dataset.f), borrar: el => borrar(el, el.dataset.f),
  duplicar: () => { const f = $('[data-form=ev]'); syncDet(f); const o = leerForm(f); put('eventos', L.completarEvento({ ...o, id: S.uid('EV'), fecha: L.addDias(o.fecha, 7) })); cerrarModal(); toast(`Duplicado al ${L.fechaCorta(L.addDias(o.fecha, 7))}`, 'ok'); },
  cubrir: el => { const id = el.dataset.id, k = el.dataset.k, n = el.dataset.n, listo = () => { setCob(id, k, n); if ($('#modal-root').firstChild) cerrarModal(); };
    const ch = choquesClaves(get('ausencias', id), k, n); if (ch.length) confirmarOcupacion(ch, listo); else listo(); },
  'conf-ok': () => { const f = confOk; confOk = null; cerrarModal(); if (f) f(); }, 'conf-no': () => { confOk = null; cerrarModal(); },
  descubrir: el => setCob(el.dataset.id, el.dataset.k, ''),
  'cubrir-otro': el => modal('Asignar reemplazo', `<form class="form" data-form="otro" data-id="${el.dataset.id}" data-k="${el.dataset.k}">${campos([{ k: 'n', label: 'Nombre de quien cubre', req: 1, list: 'dl-func', ph: 'Cualquier funcionario o reemplazante externo' }], {})}${adm() ? '<label class="chk nuevo-id"><input type="checkbox" name="nuevo_id" value="SI"><span>Si no está en la nómina, agregarlo con un ID nuevo (si no, queda como texto libre)</span></label>' : ''}</form>`, `<span class="grow"></span><button class="btn dark" data-a="ok-otro">Asignar</button>`),
  'ok-otro': () => { const f = $('[data-form=otro]'), o = leerForm(f), n = o.n; if (!n) return;
    if (avisoOcupacion(f, choquesClaves(get('ausencias', f.dataset.id), f.dataset.k, n))) return;
    const v = !funcPorNombre(n) && !L.esIdF(n) && o.nuevo_id === 'SI' && adm() ? crearFuncionario(n) : n; setCob(f.dataset.id, f.dataset.k, v); cerrarModal(); },
  'nota-cob': el => {
    const a = get('ausencias', el.dataset.id); if (!a || !ed()) return; const k = el.dataset.nk, actual = L.cob(a)['n|' + k] || '';
    modal('Nota del reemplazo', `<p class="muted sm">Una línea que verán quienes revisen este reemplazo (y quien reemplaza, en su vista). Ej.: «deja guía en UTP», «llevar notebook».</p><div class="fld"><label>Nota</label><input id="f_nota_cob" maxlength="140" value="${esc(actual)}" autocomplete="off"></div>`,
      `<button class="btn" data-a="cerrar">Cancelar</button><button class="btn dark" data-a="guardar-nota-cob" data-id="${a.id}" data-nk="${esc(k)}">Guardar</button>`); setTimeout(() => { const i = $('#f_nota_cob'); if (i) i.focus(); }, 50); },
  'guardar-nota-cob': el => {
    const a = get('ausencias', el.dataset.id); if (!a) return; const c = L.cob(a), v = $('#f_nota_cob').value.trim().slice(0, 140);
    if (v) c['n|' + el.dataset.nk] = v; else delete c['n|' + el.dataset.nk];
    put('ausencias', { ...a, cobertura: JSON.stringify(c) }); cerrarModal(); toast(v ? 'Nota guardada' : 'Nota eliminada', 'ok'); },
  'ver-ciclo': el => mCiclo(el.dataset.u, el.dataset.dia, el.dataset.ini, el.dataset.fin),
  'mas-cand': el => { const a = get('ausencias', el.dataset.id), k = el.dataset.k, [f, bid] = k.split(',')[0].split('|'), b = get('bloques', bid), ini = el.dataset.ini || b.ini, fin = el.dataset.fin || b.fin, c = L.candidatos(f, ini, fin, L.unidadBloque(b));
    modal('¿Quién puede cubrir?', `<p class="muted sm">${esc(unidadTxt(b))} · ${ini}–${fin} · en cada grupo, primero quien tiene menos reemplazos en el mes · <button type="button" class="lnk" data-a="ver-ciclo" data-dia="${L.dow(f)}" data-ini="${ini}" data-fin="${fin}" data-u="${esc(L.unidadBloque(b))}">ver el ciclo</button></p>${Object.keys(L.GRUPOS).map(g => { const l = c.filter(p => p.grupo === g); return l.length ? `<h4 class="cob-g ${L.GRUPOS[g].k}">${esc(L.GRUPOS[g].n)} <small>${esc(L.GRUPOS[g].d)}</small></h4><div class="chips col">${l.map(p => chipCand(p, a, k, 1)).join('')}</div>` : ''; }).join('') || '<p class="muted">Nadie disponible en ese horario.</p>'}`); },
  parte: () => mParte(parteDiario(ui.fecha)),
  'parte-aus': () => mAusencia('', { fecha: ui.fecha, volver: 'parte' }),
  'parte-tabla': () => copiarTabla(), 'parte-gmail': () => { copiarTabla(); },
  'parte-png': async () => { const cv = await parteImagen(mEnvio.o.datos), a = document.createElement('a'); a.href = URL.createObjectURL(await pngDe(cv)); a.download = `Parte_diario_${ui.fecha}.png`; document.body.appendChild(a); a.click(); a.remove(); },
  'parte-img': async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': parteImagen(mEnvio.o.datos).then(pngDe) })]); toast('Imagen copiada: pégala en el correo', 'ok'); } catch { toast('Este navegador no permite copiar imágenes aquí: usa «Descargar imagen» y adjúntala', 'err'); } }, boletin: () => mEnvio('Boletín semanal', boletin(lunes(), { crono: !!ui.semCrono })),
  'copiar-txt': () => copiar(mEnvio.o.texto), 'copiar-html': () => copiar(mEnvio.o.texto, mEnvio.o.html),
  mes: el => ui.mes = el.dataset.m, 'sec-mes': el => ui.secMes = el.dataset.v, htab: el => ui.hTab = el.dataset.v, ciclo: el => { ui.ciclo = el.dataset.v; ui.curso = ''; }, curso: el => ui.curso = el.dataset.v,
  'ver-curso': el => { ui.curso = el.dataset.id; ui.hTab = 'curso'; }, sabdia: el => ui.sabDia = +el.dataset.v, sabj: el => ui.sabJ = el.dataset.v, edif: el => ui.edificio = el.dataset.v, 'esp-ord': () => { ui.espOrd = !ui.espOrd; }, 'rev-fix': el => revFix(el.dataset.t, el.dataset.id), 'rev-g': el => { ui.revG = el.dataset.v; ui.revN = 0; }, 'rev-s': el => { ui.revS = el.dataset.v; ui.revN = 0; }, 'rev-mas': () => { ui.revN = (ui.revN || 60) + 60; }, 'rev-ign-ver': () => { ui.revIgn = !ui.revIgn; },
  'rev-ign': el => { const s = revIgn(), k = el.dataset.k; if (s.has(k)) s.delete(k); else s.add(k); try { localStorage.setItem(REV_IGN, JSON.stringify([...s])); } catch { } }, 'ver-sol': el => mSolicitud(el.dataset.id), 'sol-aprobar': el => resolverSol(el.dataset.id, true), 'sol-rechazar': el => resolverSol(el.dataset.id, false), 'esp-mover': el => moverEsp(el.dataset.id, '', +el.dataset.n), cfg: el => { ui.cfg = el.dataset.v; ui.q = ''; }, 'cfg-ord': el => { const k = el.dataset.k, o = ui.ord; ui.ord = o && o.t === ui.cfg && o.k === k ? (o.dir > 0 ? { t: ui.cfg, k, dir: -1 } : null) : { t: ui.cfg, k, dir: 1 }; },
  exportar: () => exportarLibro().catch(e => toast(e.message, 'err')),
  'ver-sync': () => mSync(),
  'cerrar-local-warn': () => { ui.ocultaLocalWarn = true; },
  'descargar-pend': () => {
    const b = new Blob([S.respaldoPendienteJSON()], { type: 'application/json' }), u = URL.createObjectURL(b), a = document.createElement('a');
    a.href = u; a.download = `Gestion-pendientes_${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 2000); toast('Respaldo descargado', 'ok');
  },
  'rech-reint': el => { S.reintentarRechazado(el.dataset.id || ''); toast('Reintentando guardado…'); if ($('#modal-root .sync-m')) mSync(); },
  'rech-desc': el => { S.descartarRechazado(el.dataset.id || ''); toast('Descartado'); if ($('#modal-root .sync-m')) mSync(); },
  sync: async () => { await S.sincronizar(); if (S.estado.sync === 'ok' && !S.pendientes()) toast('Sincronizado con la Hoja' + (S.estado.rev ? ' (rev ' + S.estado.rev + ')' : ''), 'ok'); if ($('#modal-root .sync-m')) mSync(); },
  'recargar-todo': () => { S.recargarTodo(); toast('Descargando la Hoja completa…'); }, relogin: () => { renderLogin(); $('#login').hidden = false; if (!S.modoGAS) S.iniciarGoogle($('#gbtn'), () => { $('#login').hidden = true; S.sincronizar(); }, { autoPrompt: false }); }, 'reintentar-sesion': () => { S.reintentarSesion(); },
  salir: el => { if (!el.dataset.ok) { el.dataset.ok = 1; const p = S.pendientes(); el.textContent = p ? `Hay ${p} cambios sin subir · Toca de nuevo para salir igual` : '¿Seguro? Toca de nuevo'; return; } S.cerrarSesion(true); },
  'ver-accesos': async () => { ui.acc = 'cargando'; pedir(); ui.acc = (await S.cargarAccesos()) || 'error'; pedir(); },
  'gen-sem': () => { S.bulk('semanas', L.generarSemanas(CFG.ANIO || new Date().getFullYear())); toast('Semanas lectivas generadas', 'ok'); }
};
Object.assign(A, P.ACCIONES);
document.addEventListener('click', e => {
  if (e.target.closest('.g-side__brand') && ed()) { const t = Date.now(); toquesEscudo = toquesEscudo.filter(x => t - x < 2500).concat(t); if (toquesEscudo.length >= 5) { toquesEscudo = []; e.preventDefault(); location.hash = '#revision'; toast('Modo revisión de datos', 'ok'); return; } }
  const el = e.target.closest('[data-a]'); if (!el) return;
  if ((el.dataset.a === 'cerrar-ovl' || el.classList.contains('pop-ovl')) && e.target !== el) return; // clic dentro de la ventana: dejar funcionar casillas, opciones y enlaces
  if (el.tagName !== 'A') e.preventDefault();
  const fnA = A[el.dataset.a]; if (fnA) { fnA(el, e); pedir(); }
});
document.addEventListener('change', e => {
  const el = e.target, c = el.dataset && el.dataset.c;
  if (c === 'sem') { const w = L.semanaDe(lunes()); if (w && ed()) { const { num, ...row } = w; put('semanas', { ...row, [el.dataset.k]: el.value.trim() }); toast('Guardado', 'ok'); } }
  else if (c === 'func') { ui.func = el.value; pedir(); }
  else if (c === 'ver-como') { ui.verComo = el.value; pedir(); }
  else if (c === 'inicio-doc') { try { localStorage.setItem('sigutp:inicio-doc', el.checked ? '1' : '0'); } catch { } toast(el.checked ? 'Al abrir verás la vista docente' : 'Al abrir verás la gestión', 'ok'); }
  else if (c === 'sem-crono') { ui.semCrono = el.checked; try { localStorage.setItem('sigutp:sem-crono', el.checked ? '1' : '0'); } catch { } pedir(); }
  else if (c === 'esp-ubic') { const x = get('espacios', el.dataset.id); if (x && adm() && (x.ubicacion || '') !== el.value.trim()) { put('espacios', { ...x, ubicacion: el.value.trim() }); toast('Ubicación guardada', 'ok'); } }
  else if (el.dataset && (el.dataset.pe || el.dataset.sp || el.dataset.spm || el.dataset.spf)) { if (D.alEscribir(el)) pedir(); }
  else if (P.cambioPlan(el)) pedir();
  else if (c === 'ev-sec') { const e = get('eventos', el.dataset.id); if (e && ed()) { put('eventos', { ...e, seccion: el.value, especial: '', area: '' }); toast('Movido a ' + L.SECCIONES[el.value].toLowerCase(), 'ok'); } }
  else if (c === 'import') { const file = el.files[0]; if (!file) return; if (file.size > 15e6) return toast('Archivo demasiado grande', 'err'); toast('Importando…'); importarArchivo(file).then(m => { toast(m, 'ok'); pedir(); }).catch(err => toast(err.message || 'No se pudo importar', 'err')); el.value = ''; }
  if (el.closest('[data-form=ev]')) avisoColision(); if (el.closest('[data-form=aus]')) previaAusencia();
  if (el.name === 'rp-modo') { const t = el.closest('form').querySelector('.rp-todo'); t.hidden = el.value !== 'contratado'; if (!t.hidden) t.querySelector('input').focus(); }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset && el.dataset.c === 'q') { ui.q = el.value; const p = el.selectionStart; delete el.dataset.inline; render(); const n = $('[data-c=q]'); n.focus(); n.setSelectionRange(p, p); }
  if (el.dataset && el.dataset.c === 'part-q') { const q = L.norm(el.value); for (const l of document.querySelectorAll('.pop-ovl .chk-chip')) l.hidden = !!q && !L.norm(l.textContent).includes(q); }
  if (el.dataset && (el.dataset.pe || el.dataset.spm || el.dataset.sp === 'motivo')) D.alEscribir(el);
  if (el.closest('[data-form=aus]') && el.name === 'nombre') previaAusencia();
  if (el.closest('[data-form=aus]') && ['dias', 'fecha', 'hasta'].includes(el.name)) { // período: días corridos ⇄ fecha de término
    const f = el.closest('form'), de = f.querySelector('[name=fecha]').value, ha = f.querySelector('[name=hasta]'), di = f.querySelector('[name=dias]');
    if (el.name === 'hasta') { if (de && ha.value >= de) di.value = diasEntre(de, ha.value); }
    else if (de && (el.name === 'dias' ? +di.value >= 1 : +di.value >= 1)) ha.value = L.addDias(de, Math.min(366, +di.value) - 1);
  }
});
document.addEventListener('focusout', e => { if (pendFondo) setTimeout(() => pedir(true), 50); });
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target.dataset.form; if (f === 'otro') A['ok-otro'](); else if (f) guardar(f); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (document.querySelector('.pop-ovl')) return cerrarPop(); return cerrarModal(); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.id === 'sync') { e.preventDefault(); mSync(); }
});
initDrag((src, dst) => {
  const [k, id] = src.split(':'), d = dst.split(':');
  if (k === 'ev' && ed()) { const e = get('eventos', id); if (!e) return; if (d[0] === 'dia' && e.fecha !== d[1]) { put('eventos', { ...e, fecha: d[1] }); toast(`Movido al ${L.fechaCorta(d[1])}`, 'ok'); } else if (d[0] === 'sec') { const act = L.seccionDe(e), sec = L.barraDe(act) === d[2] ? act : d[2] === 'FUNCIONARIOS' ? 'UTP' : d[2]; if (e.fecha !== d[1] || sec !== act) { put('eventos', { ...e, fecha: d[1], seccion: sec, especial: '', area: '' }); toast(`Movido a ${L.DIAS[L.dow(d[1])].toLowerCase()} · ${L.SECCIONES[sec].toLowerCase()}`, 'ok'); } } }
  else if ((k === 'hc' || k === 'hf') && d[0] === k) swap(k, src, dst);
  else if (k === 'esp' && d[0] === 'esp' && adm()) moverEsp(id, d[1]);
});
/** Reordena un espacio dentro de su edificio (a la posición de `destino`, o un paso con `paso`) y renumera 10, 20, 30… */
function moverEsp(id, destino, paso) {
  const s0 = get('espacios', id); if (!s0) return; const l = all('espacios').filter(s => s.edificio === s0.edificio).sort(L.porOrdenEsp), i = l.indexOf(s0);
  const j = paso ? Math.max(0, Math.min(l.length - 1, i + paso)) : l.findIndex(s => s.id === destino); if (j < 0 || j === i) return;
  l.splice(i, 1); l.splice(j, 0, s0);
  l.forEach((s, n) => { if (String(s.orden) !== String((n + 1) * 10)) put('espacios', { ...s, orden: String((n + 1) * 10) }); });
}

// ============ arranque ============
function inicioDoc() { try { return localStorage.getItem('sigutp:inicio-doc') === '1'; } catch { return false; } }
function ruta() {
  let h = location.hash.slice(1);
  if (h === 'tramites') h = 'permisos-adm';
  ui.sideMob = false;
  ui.view = S.esDocente()
    ? (DOC_RUTAS.includes(h) ? h : 'inicio-tray')
    : (VISTAS.some(v => v[0] === h) || DOC_RUTAS.includes(h) ? h : 'hoy');
  if (ui.view === 'inicio-tray' && D.pedirTray) D.pedirTray(false);
  cerrarModal(); render(); window.scrollTo(0, 0);
}
S.cargarLocal();
if (S.puedeEditar() && (!S.nube || (S.estado.ultima && !S.pendientes()))) {
  const mig = all('eventos').map(L.migrarEvento).filter(Boolean); if (mig.length) S.bulk('eventos', mig); // nombres de columnas anteriores; secciones antiguas (área, nota especial) → secciones nuevas
  const tal = all('matriz').filter(m => m.categoria === 'TALLER_ACLE' && L.sinTaller(m.titulo) !== m.titulo && /^\s*taller(?:es)?\s/i.test(m.titulo)).map(m => ({ ...m, titulo: L.sinTaller(m.titulo) }));
  if (tal.length && S.esAdmin()) S.bulk('matriz', tal); // los talleres se nombran sin la palabra "Taller"
}
/** Corrige la base ya cargada (una vez, al abrir o al recibir datos de la nube): salas de mañana y tarde que son la misma. */
let migrandoSalas = false, tSalas = 0;
function migrarSalas() {
  if (migrandoSalas) return;
  if (S.nube && (!S.estado.ultima || S.pendientes() > 0)) return;
  if (S.puedeEditar()) { const mig = all('eventos').map(L.migrarEvento).filter(Boolean); if (mig.length) { migrandoSalas = true; try { S.bulk('eventos', mig); } finally { migrandoSalas = false; } } } // secciones antiguas que lleguen de la nube
  if (!S.esAdmin()) return;
  const u = L.unificarSalas({ espacios: all('espacios'), bloques: all('bloques'), cursos: all('cursos'), matriz: all('matriz'), eventos: all('eventos') }); if (!u) return;
  migrandoSalas = true;
  try { S.bulk('espacios', u.espacios); for (const t in u.refs) if (u.refs[t].length) S.bulk(t, u.refs[t]); for (const id of u.borrar) S.del('espacios', id); } finally { migrandoSalas = false; }
  toast(`Salas unificadas: ${u.borrar.length} duplicados de mañana/tarde pasan a ser una sola sala`, 'ok');
}
migrarSalas();
S.onChange(() => { if (!migrandoSalas) { clearTimeout(tSalas); tSalas = setTimeout(migrarSalas, 300); } $('#dl-func').innerHTML = listaFunc(); pedir(true); });
S.onGuardado(g => {
  flashGuardadoHasta = Date.now() + 1000;
  const s = $('#sync');
  if (s) { s.classList.add('saved-flash'); setTimeout(() => { const x = $('#sync'); if (x) x.classList.remove('saved-flash'); }, 1000); }
  const t = $('#toast'), tx = t ? t.textContent : '';
  if (t && t.classList.contains('show') && (t.classList.contains('act') || /importada|cargada|unificadas/i.test(tx))) return;
  toast(g.count === 1 ? '✓ Guardado en la Hoja' : `✓ ${g.count} cambios guardados en la Hoja`, 'ok');
  if ($('#modal-root .sync-m')) mSync();
});
window.addEventListener('hashchange', ruta);
// Enlaces internos (#vista): se navega dentro de esta misma página. Con <base> (app servida por Apps Script) un href="#x"
// apuntaría a GitHub Pages y sacaría al usuario de la versión conectada a la Hoja.
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a || e.defaultPrevented || e.ctrlKey || e.metaKey) return;
  e.preventDefault(); const h = a.getAttribute('href'); if (location.hash !== h) location.hash = h; else ruta();
}, true);
$('#dl-func').innerHTML = listaFunc();
{ const br = $('#brand'); if (br) br.textContent = CFG.COLEGIO || 'Actividades'; }
document.querySelectorAll('.g-side__name, #login h1').forEach(x => { x.textContent = 'Actividades'; });
if (!location.hash && inicioDoc() && !S.esDocente()) try { history.replaceState(null, "", "#inicio-tray"); } catch { }
ruta();
if (window.parent && window.parent !== window) {
  window.addEventListener('message', e => {
    if (e.origin !== window.location.origin) return;
    const d = e.data;
    if (d && d.type === 'mch:auth-token' && d.token) {
      if (S.aplicarTokenExterno(d.token)) pedir();
    }
  });
}
if (S.nube) {
  if (S.sesionValida()) {
    S.sincronizar();
  } else if (!S.modoGAS) {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'mch:auth-request' }, window.location.origin);
    } else {
      S.iniciarGoogle($('#gbtn'), () => { $('#login').hidden = true; S.sincronizar(); }, { autoPrompt: true });
    }
  }
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
