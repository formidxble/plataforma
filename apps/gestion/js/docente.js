// Vista simplificada para docentes y asistentes: mi día, mi semana, pedir espacios y solicitar permisos (con el material para sus reemplazos).
// Los docentes reciben del servidor solo lo necesario (ver Code.gs) y solo pueden escribir sus propias reservas.
import * as S from './store.js';
import * as L from './logic.js';
import { esc, ic, toast, conEnlaces, detalleHTML } from './ui.js';

export function crear(c) {
  const { ui, head, navFecha, nc, materia, cursoCorto, nombreCurso = cursoCorto } = c, all = S.all, get = S.get;
  ui.pe = ui.pe || { esp: '', fecha: '', sel: [], form: {}, ok: '' };
  ui.sp = ui.sp || { tipo: 'ADMINISTRATIVO', fecha: '', hasta: '', jornada: 'MANANA', motivo: '', mat: {}, subiendo: '' };

  // ---------- puente con Libro de Clases (Trayectoria v2) en el Portal ----------
  const enPortal = window.parent && window.parent !== window;
  const trayState = { loading: false, inicio: null, error: '', requested: false };
  const enviarPortal = msg => { if (enPortal) window.parent.postMessage(msg, window.location.origin); };
  if (enPortal) {
    window.addEventListener('message', e => {
      if (e.origin !== window.location.origin) return;
      const d = e.data; if (!d || d.type !== 'mch:tray-data') return;
      trayState.loading = false;
      if (d.ok && d.inicio) { trayState.inicio = d.inicio; trayState.error = ''; }
      else if (!d.ok) { trayState.error = d.error || 'No se pudo cargar Libro de Clases'; }
      c.redibujar && c.redibujar();
    });
  }
  const pedirTray = force => {
    if (!enPortal) return;
    if (trayState.loading && !force) return;
    trayState.loading = true; trayState.requested = true;
    enviarPortal({ type: force ? 'mch:tray-reload' : 'mch:tray-load' });
  };
  const trayPendientes = () => (trayState.inicio && Array.isArray(trayState.inicio.pendientes)) ? trayState.inicio.pendientes.length : 0;

  function vInicioTray() {
    if (!enPortal) {
      return head('Inicio y pendientes', 'Libro de Clases · acuerdos y registros recientes', `<a class="btn dark sm" href="../#/trayectoria" target="_top">${ic('book')} Abrir Libro de Clases</a>`) + selectorVerComo() +
        `<div class="card empty"><h2>Abre esta sección desde la Plataforma</h2><p>Los pendientes de Libro de Clases se sincronizan cuando entras a través del portal institucional.</p><a class="btn dark" href="../#/trayectoria" target="_top">Ir a Libro de Clases</a></div>`;
    }
    if (!trayState.requested) pedirTray(false);
    const ini = trayState.inicio;
    const accs = `<button class="btn sm" data-a="tray-recargar">Actualizar</button><button class="btn dark sm" data-a="ir-libro" data-sub="">${ic('book')} Abrir Libro de Clases</button>`;
    if (!ini) {
      if (trayState.error) {
        return head('Inicio y pendientes', 'Libro de Clases', accs) + selectorVerComo() +
          `<div class="card empty"><h2>No se pudo cargar Libro de Clases</h2><p class="muted">${esc(trayState.error)}</p><button class="btn dark" data-a="tray-recargar">Reintentar</button></div>`;
      }
      return head('Inicio y pendientes', 'Libro de Clases', accs) + selectorVerComo() +
        `<div class="card empty"><p class="muted">Cargando acuerdos pendientes y últimos registros desde Libro de Clases…</p></div>`;
    }
    const hoyIso = L.hoy(), pends = Array.isArray(ini.pendientes) ? ini.pendientes : [], recs = Array.isArray(ini.recientes) ? ini.recientes : [];
    const tipos = ini.tipos || {}, ests = ini.estudiantes || [];
    const nombreEst = id => (ests.find(s => s.id === id) || {}).nombre || 'Estudiante';
    const conteo30 = ini.conteo30 || {};
    const total30 = Object.values(conteo30).reduce((a, b) => a + Number(b || 0), 0);
    const vencidos = pends.filter(p => p.plazo && p.plazo < hoyIso).length;
    const primerNom = (ini.yo && ini.yo.nombre) ? String(ini.yo.nombre).split(' ')[0] : '';
    const sub = [ini.yo && ini.yo.perfilNombre, ini.yo && ini.yo.todos ? 'todos los cursos' : (ini.yo && ini.yo.cursos && ini.yo.cursos.length ? ini.yo.cursos.map(x => x.curso).join(', ') : '')].filter(Boolean).join(' · ');
    return head(primerNom ? `Hola, ${esc(primerNom)}` : 'Inicio y pendientes', esc(sub || 'Libro de Clases · acuerdos y registros'), accs) + selectorVerComo() + `
      <div class="grid3">
        <div class="card"><span class="muted sm">Acuerdos pendientes</span><div class="big">${pends.length}</div><div class="kf">${vencidos ? `<span style="color:#be123c;font-weight:600">${vencidos} con plazo vencido</span>` : 'Sin plazos vencidos'}</div></div>
        <div class="card"><span class="muted sm">Registros (30 días)</span><div class="big">${total30}</div><div class="kf">${esc(['atraso', 'inasistencia', 'anotacion_neg'].filter(t => tipos[t]).map(t => `${conteo30[t] || 0} ${String(tipos[t].nombre || t).toLowerCase()}`).join(' · '))}</div></div>
        <div class="card"><span class="muted sm">Accesos rápidos</span><div class="row" style="margin-top:10px"><a class="btn sm" href="#mi-dia">${ic('home')} Mi día</a><a class="btn sm" href="#pedir">${ic('pin')} Pedir espacio</a><button class="btn sm dark" data-a="ir-libro" data-sub="cursos">${ic('book')} Cursos</button></div></div>
      </div>
      <div class="grid2">
        <div class="card">
          <div class="ch"><h3>${ic('check')} Acuerdos pendientes</h3><span class="tag ${pends.length ? 'amber' : 'green'}">${pends.length}</span></div>
          ${pends.length ? `<ul class="dc-tray-list">${pends.map(p => `<li class="dc-tray-it ${p.plazo && p.plazo < hoyIso ? 'is-venc' : ''}"><button type="button" class="dc-tray-chk" data-a="tray-acuerdo" data-id="${esc(p.registroId)}" data-idx="${esc(p.indice)}" title="Marcar acuerdo como cumplido" aria-label="Marcar como cumplido"></button><div class="grow"><div>${esc(p.texto)}</div><small class="muted"><button type="button" class="dc-tray-lnk" data-a="ir-libro" data-sub="estudiante/${esc(encodeURIComponent(p.estudianteId))}">${esc(nombreEst(p.estudianteId))}</button> · ${esc((tipos[p.tipo] || {}).nombre || p.tipo)} · ${esc(L.fechaCorta(p.fecha))}${p.plazo ? ` · plazo ${esc(L.fechaCorta(p.plazo))}` : ''}</small></div></li>`).join('')}</ul>` : '<div class="okbox">' + ic('check') + '<p>No tienes acuerdos pendientes.</p></div>'}
        </div>
        <div class="card">
          <div class="ch"><h3>${ic('doc')} Últimos registros</h3><button class="btn sm" data-a="ir-libro" data-sub="">Ver todo</button></div>
          ${recs.length ? `<ul class="dc-tray-list">${recs.slice(0, 6).map(r => `<li class="dc-tray-it"><div class="grow"><div><strong>${esc((tipos[r.tipo] || {}).nombre || r.tipo)}</strong>${r.estudianteIds && r.estudianteIds[0] ? ` · <button type="button" class="dc-tray-lnk" data-a="ir-libro" data-sub="estudiante/${esc(encodeURIComponent(r.estudianteIds[0]))}">${esc(nombreEst(r.estudianteIds[0]))}</button>` : ''}</div><small class="muted">${esc(L.fechaCorta(r.fecha))}${r.resumen ? ' · ' + esc(String(r.resumen).slice(0, 90)) : ''}</small></div></li>`).join('')}</ul>` : '<p class="muted sm">Aún no hay registros recientes.</p>'}
        </div>
      </div>`;
  }

  // ---------- quién soy ----------
  const miId = () => {
    if (S.estado.rol === 'docente') return S.estado.yo || '';
    if (ui.verComo) return ui.verComo;
    const em = String(S.estado.email || '').toLowerCase();
    return S.estado.yo || (em && (all('funcionarios').find(f => String(f.email || '').toLowerCase() === em) || {}).id) || '';
  };
  const selectorVerComo = () => S.esDocente() ? '' : `<div class="card sel flat dc-prev"><span class="tag blue">Vista previa</span><div class="fld grow"><label for="vc">Ver como</label><select id="vc" data-c="ver-como"><option value="">— Elige a una persona —</option>${all('funcionarios').slice().sort(L.porApellido).map(f => `<option value="${esc(f.id)}" ${f.id === miId() ? 'selected' : ''}>${esc(nc(f))}</option>`).join('')}</select></div><a class="btn" href="#hoy">Volver a la gestión</a></div>`;
  const sinFicha = () => `${selectorVerComo()}<div class="card empty"><h2>${S.esDocente() ? 'Tu cuenta aún no está vinculada' : 'Elige a una persona'}</h2><p>${S.esDocente() ? 'Pide a la Jefatura de UTP que agregue tu correo institucional a la nómina para ver tu horario y pedir espacios.' : 'Selecciona a quién quieres ver para previsualizar su vista.'}</p></div>`;

  // ---------- helpers ----------
  const misCursos = me => [...new Set([...all('bloques').filter(b => b.func_id === me && b.tipo === 'CLASE' && b.curso_id).map(b => b.curso_id), ...all('cursos').filter(x => x.profesor_jefe_id === me || x.profesor_pie_id === me).map(x => x.id)])];
  const porIni = (a, b) => L.tmin(a.ini) - L.tmin(b.ini);
  /** Une bloques seguidos iguales (2 horas de la misma clase = un solo tramo). */
  function tramos(bs) {
    const out = [];
    for (const b of bs.slice().sort(porIni)) {
      const t = out[out.length - 1];
      if (t && t.tipo === b.tipo && (t.curso_id || '') === (b.curso_id || '') && String(t.detalle || '').trim() === String(b.detalle || '').trim() && (t.sala_id || '') === (b.sala_id || '') && L.tmin(b.ini) <= L.tmin(t.fin) + 15) { t.fin = L.tmin(b.fin) > L.tmin(t.fin) ? b.fin : t.fin; continue; }
      out.push({ ...b });
    }
    return out;
  }
  const titulo = b => b.tipo === 'CLASE' ? `${b.curso_id ? cursoCorto(b.curso_id) + ' · ' : ''}${materia(b)}` : `${(L.TIPOS[b.tipo] || {}).n || b.tipo}${b.curso_id ? ' · ' + cursoCorto(b.curso_id) : ''}`;
  const hoyF = () => L.hoy();
  const K_SEC = { INFO: 'nota', ESTUDIANTES: 'est', UTP: 'func', PIE: 'pie', COLEGIO: 'col', EXTERNA: 'ext' };
  const lugEv = e => [...new Set(L.usosEspacio(e).map(u => L.nombreEspacio(u.id)).filter(Boolean))].join(', ');

  function actividadesDia(f, cursos) {
    const evs = L.eventosDe(f), mias = e => cursos.some(id => { const cu = get('cursos', id); return cu && L.eventoAfectaCurso(e, cu); });
    const lista = evs.map(e => ({ e, mia: mias(e) })).sort((x, y) => (y.mia ? 1 : 0) - (x.mia ? 1 : 0));
    return lista.length ? `<ul class="dc-ev">${lista.map(({ e, mia }) => {
      const k = K_SEC[L.seccionDe(e)] || 'est', lug = !e.detalle ? lugEv(e) : '';
      return `<li class="ev k-${k}${mia ? ' mia' : ''}">${e.hora ? `<b>${esc(String(e.hora).replace('-', '–'))}</b> ` : ''}${esc(e.titulo)}${mia ? ' <span class="tag blue">tus cursos</span>' : ''}${lug ? `<small>${esc(lug)}</small>` : ''}${detalleHTML(L.parseDetalle(e.detalle), L.textoItem)}</li>`;
    }).join('')}</ul>` : '<p class="muted sm">Sin actividades registradas.</p>';
  }

  // ---------- MI DÍA ----------
  function vMiDia() {
    const me = miId(); if (!me) return head('Mi día', '', navFecha(1, 'Hoy')) + sinFicha();
    const f = ui.fecha, d = L.dow(f), p = get('funcionarios', me) || {}, cs = misCursos(me);
    const bs = tramos(all('bloques').filter(b => b.func_id === me && +b.dia === d && b.tipo !== 'COLACION'));
    const res = all('reservas').filter(r => r.fecha === f && r.func_id === me).sort(porIni);
    const cubre = []; for (const a of L.ausenciasDe(f)) for (const x of L.tramos(a, f)) if (L.idPersona(x.cubre) === me) cubre.push({ a, x });
    const sus = L.suspensionesDe(f).filter(x => String(x.cursos).split(',').some(k => cs.includes(k.trim())));
    const cum = L.cumplesEntre(f, f);
    return head(f === hoyF() ? 'Mi día' : L.DIAS[d], `${L.fechaLarga(f)} · ${esc(nc(p))}`, navFecha(1, f === hoyF() ? 'Hoy' : 'Ir a hoy')) + selectorVerComo() + (d > 5 ? '<div class="card empty"><p>Fin de semana.</p></div>' : `
      ${sus.length ? `<div class="alert blue">${ic('alert')}<div><b>Sin clases hoy:</b> ${sus.map(x => esc(String(x.cursos).split(',').filter(k => cs.includes(k.trim())).map(k => cursoCorto(k.trim())).join(', ') + (x.motivo ? ' (' + x.motivo + ')' : ''))).join(' · ')}</div></div>` : ''}
      ${cubre.length ? `<div class="card dc-cubre"><h3>Hoy cubres a otro docente</h3>${cubre.map(({ a, x }) => `<div class="md-it g-rojo"><b>${x.ini}–${x.fin}</b><div><strong>${esc(x.b.curso_id ? cursoCorto(x.b.curso_id) : x.b.detalle || '')} · ${esc(materia(x.b))}</strong><small>en lugar de ${esc(nc(a.func_id || a.nombre))} · ${esc(L.nombreEspacio(L.salaDeBloque(x.b)) || 'sala por definir')}</small>${x.nota ? `<small class="dc-nota"><b>Nota:</b> ${conEnlaces(x.nota)}</small>` : ''}</div></div>`).join('')}</div>` : ''}
      <div class="grid2w"><div class="card"><h3>Mi horario</h3>${bs.length ? bs.map(b => { const T = L.TIPOS[b.tipo] || {}, sin = b.tipo === 'CLASE' && L.cursoSinClases(b.curso_id, f, b.ini, b.fin); return `<div class="md-it ${T.k || ''} ${sin ? 'sin' : ''}"><b>${b.ini}–${b.fin}</b><div><strong>${esc(titulo(b))}</strong><small>${sin ? 'Curso sin clases · ' : ''}${esc(L.nombreEspacio(L.salaDeBloque(b)) || '')}</small></div></div>`; }).join('') : '<p class="muted">No tienes horas registradas este día.</p>'}
        ${res.length ? `<h4>Mis reservas de espacios</h4>${res.map(r => `<div class="md-it pink"><b>${r.ini}–${r.fin}</b><div><strong>${esc(L.nombreEspacio(r.espacio_id) || r.lugar_original)}</strong><small>${esc([r.curso_id && cursoCorto(r.curso_id), r.actividad || r.asignatura].filter(Boolean).join(' · '))}</small></div></div>`).join('')}` : ''}</div>
      <div class="col"><div class="card"><h3>Actividades del día</h3>${actividadesDia(f, cs)}${cum.length ? `<h4>🎂 Cumpleaños</h4><div class="chips">${cum.map(k => `<span class="chip cum">${esc(L.nombreCumple(k))}</span>`).join('')}</div>` : ''}</div>
        ${tarjetaSolicitudes(me)}
        <div class="card"><h3>¿Necesitas un espacio?</h3><p class="muted sm">Sala de computación, gimnasio, biblioteca y más: elige el día y los bloques libres.</p><a class="btn dark wide" href="#pedir">${ic('pin')} Pedir espacio</a></div></div></div>`);
  }

  // ---------- MI SEMANA ----------
  function vMiSemana() {
    const me = miId(); if (!me) return head('Mi semana', '', navFecha(7, 'Semana actual')) + sinFicha();
    const l = c.lunes(), w = L.semanaDe(l), p = get('funcionarios', me) || {}, cs = misCursos(me), bs = all('bloques').filter(b => b.func_id === me && b.tipo !== 'COLACION');
    const usados = new Set(bs.map(b => L.bloqueDe(b.ini, b.fin))), rows = L.BLOQUES.filter(r => usados.has(r.c) || (r.c !== 'M8' && r.c !== 'T7'));
    const m = {}; for (const b of bs) { const k = L.bloqueDe(b.ini, b.fin); if (k) (m[k + '|' + b.dia] = m[k + '|' + b.dia] || []).push(b); }
    const res = all('reservas').filter(r => r.func_id === me);
    let g = `<div class="hg"><div class="hg-c"></div>${[1, 2, 3, 4, 5].map(d => `<div class="hg-d ${L.addDias(l, d - 1) === hoyF() ? 'today' : ''}"><b>${L.DIAS[d]}</b><span>${L.fechaCorta(L.addDias(l, d - 1))}</span></div>`).join('')}`;
    for (const r of rows) {
      g += `<div class="hg-b"><b>${r.c}</b><small>${r.i}<br>${r.f}</small></div>`;
      for (let d = 1; d <= 5; d++) {
        const f = L.addDias(l, d - 1), cel = (m[r.c + '|' + d] || []).sort((a, b) => (a.tipo === 'CLASE' ? 0 : 1) - (b.tipo === 'CLASE' ? 0 : 1));
        const rs = res.filter(x => x.fecha === f && L.tmin(x.ini) < r.b && L.tmin(x.fin) > r.a);
        g += `<div class="hg-cell">${cel.map(b => { const T = L.TIPOS[b.tipo] || L.TIPOS.GESTION, sin = b.tipo === 'CLASE' && L.cursoSinClases(b.curso_id, f, b.ini, b.fin);
          return `<div class="hb ${T.k} ${sin ? 'aus' : ''}" title="${esc(T.n + ' · ' + b.ini + '–' + b.fin)}"><b>${esc(b.curso_id ? cursoCorto(b.curso_id) : T.n)}</b><small>${esc(b.tipo === 'CLASE' ? materia(b) : b.detalle || '')}${sin ? ' · sin clases' : ''}</small></div>`; }).join('')}${rs.map(x => `<div class="hb pink mini"><b>Reserva</b><small>${esc(L.nombreEspacio(x.espacio_id) || x.lugar_original || '')}</small></div>`).join('')}</div>`;
      }
    }
    g += '</div>';
    const dias = [1, 2, 3, 4, 5].map(d => { const f = L.addDias(l, d - 1), ev = L.eventosDe(f); return `<div class="dc-dia"><h4>${L.DIAS[d]} ${L.fechaCorta(f)}</h4>${ev.length ? `<ul class="dc-ev">${ev.map(e => { const k = K_SEC[L.seccionDe(e)] || 'est', lug = !e.detalle ? lugEv(e) : ''; return `<li class="ev k-${k}">${e.hora ? `<b>${esc(String(e.hora).replace('-', '–'))}</b> ` : ''}${esc(e.titulo)}${lug ? `<small>${esc(lug)}</small>` : ''}${detalleHTML(L.parseDetalle(e.detalle), L.textoItem)}</li>`; }).join('')}</ul>` : '<p class="muted sm">—</p>'}</div>`; }).join('');
    return head('Mi semana', `${L.etiquetaSemana(w)} · ${L.fechaCorta(l)} al ${L.fechaCorta(L.addDias(l, 4))} · ${esc(nc(p))}`, navFecha(7, 'Semana actual')) + selectorVerComo() +
      `<div class="card nopad scrollx">${g}</div><div class="card"><h3>Actividades de la semana</h3><div class="dc-sem">${dias}</div></div>`;
  }

  // ---------- PEDIR ESPACIO ----------
  const bloqueDe = cod => L.BLOQUES.find(b => b.c === cod);
  function rangoSel() {
    const bl = ui.pe.sel.map(bloqueDe).filter(Boolean).sort((a, b) => a.a - b.a); if (!bl.length) return null;
    for (let i = 1; i < bl.length; i++) if (bl[i].a > bl[i - 1].b + 15) return { error: 'Los bloques elegidos no son seguidos: haz una reserva por tramo.' };
    return { ini: bl[0].i, fin: bl[bl.length - 1].f, bl };
  }
  function vPedir() {
    const me = miId(), esps = L.espaciosReservables(), f = ui.fecha, pe = ui.pe;
    if (pe.fecha !== f) { pe.fecha = f; pe.sel = []; pe.ok = ''; }
    if (!esps.some(e => e.id === pe.esp)) { pe.esp = (esps[0] || {}).id || ''; pe.sel = []; }
    if (!me) return head('Pedir espacio', '', navFecha(1, 'Hoy')) + sinFicha();
    const esp = get('espacios', pe.esp), pasada = f < hoyF(), finde = L.dow(f) > 5;
    const ocu = esp ? L.ocupacionEspacio(esp.id, f, { yo: me }) : [];
    const filas = L.BLOQUES.map(b => { const o = ocu.filter(x => x.a < b.b && x.b > b.a); return { b, o, libre: !o.length && !pasada && !finde, mia: o.some(x => x.mia) }; });
    const r = rangoSel(), sel = new Set(pe.sel), cs = misCursos(me), fm = pe.form || {};
    const form = r && !r.error ? `<div class="card pe-form"><h3>Datos de la reserva</h3><p><b>${esc(esp.nombre)}</b> · ${esc(L.DIAS[L.dow(f)])} ${L.fechaCorta(f)} · <b>${r.ini}–${r.fin}</b></p>
      <div class="fld"><label for="pe_curso">Curso</label><select id="pe_curso" data-pe="curso"><option value="">— Elige el curso —</option>${cs.length ? `<optgroup label="Mis cursos">${cs.map(k => `<option value="${esc(k)}" ${fm.curso === k ? 'selected' : ''}>${esc(nombreCurso(k))}</option>`).join('')}</optgroup>` : ''}<optgroup label="Otros cursos">${c.cursosOrd().filter(k => !cs.includes(k.id)).map(k => `<option value="${esc(k.id)}" ${fm.curso === k.id ? 'selected' : ''}>${esc(nombreCurso(k.id))}</option>`).join('')}</optgroup><option value="__grupo" ${fm.curso === '__grupo' ? 'selected' : ''}>Otro grupo (electivo, taller, reunión…)</option></select></div>
      ${fm.curso === '__grupo' ? `<div class="fld"><label for="pe_grupo">Grupo</label><input id="pe_grupo" data-inline="1" data-pe="grupo" maxlength="60" value="${esc(fm.grupo || '')}" placeholder="Ej.: Electivo 3, Taller de teatro"></div>` : ''}
      <div class="fld"><label for="pe_asig">Asignatura</label><input id="pe_asig" data-inline="1" data-pe="asig" maxlength="60" value="${esc(fm.asig || '')}" placeholder="Ej.: Lenguaje"></div>
      <div class="fld"><label for="pe_act">¿Qué van a hacer?</label><input id="pe_act" data-inline="1" data-pe="act" maxlength="120" value="${esc(fm.act || '')}" placeholder="Ej.: Elaboración de disertación"></div>
      <div class="fld"><label for="pe_rec">Recursos que necesitas (opcional)</label><input id="pe_rec" data-inline="1" data-pe="rec" maxlength="120" value="${esc(fm.rec || '')}" placeholder="Ej.: 20 Chromebooks, proyector"></div>
      ${pe.aviso ? `<div class="alert pink">${ic('alert')}<div><b>Estás ocupado/a en ese horario</b><ul class="ocup-l">${pe.aviso.map(x => `<li>${esc(x)}</li>`).join('')}</ul><small>Si quieres reservar igual, vuelve a pulsar el botón.</small></div></div>` : ''}
      <button class="btn dark wide" data-a="pe-reservar">${ic('check')} Reservar</button></div>` : (r && r.error ? `<div class="alert pink">${ic('alert')}<div>${esc(r.error)}</div></div>` : '');
    const mias = all('reservas').filter(x => x.func_id === me && x.fecha >= hoyF()).sort((a, b) => (a.fecha + a.ini).localeCompare(b.fecha + b.ini));
    return head('Pedir espacio', 'Elige el día, el espacio y los bloques que necesitas', navFecha(1, 'Hoy')) + selectorVerComo() +
      (esps.length ? `<div class="pills scroll">${esps.map(e => `<button class="pill sm ${e.id === pe.esp ? 'on' : ''}" data-a="pe-esp" data-v="${esc(e.id)}" title="${esc(e.ubicacion || '')}">${esc(e.nombre)}</button>`).join('')}</div>${esp && (esp.ubicacion || esp.edificio) ? `<p class="muted sm pe-ubic">${ic('pin')} ${esc([L.EDIFICIOS[esp.edificio], esp.ubicacion].filter(Boolean).join(' · '))}</p>` : ''}` : '<div class="card empty"><p>La Jefatura de UTP aún no habilitó espacios para pedir.</p></div>') +
      (esp ? `<div class="card nopad"><div class="pe-tab">${pasada ? '<p class="pe-nota">Esa fecha ya pasó.</p>' : finde ? '<p class="pe-nota">Elige un día de lunes a viernes.</p>' : ''}${filas.map(({ b, o, libre, mia }) => `<div class="pe-row ${sel.has(b.c) ? 'on' : ''} ${libre ? '' : 'oc'}"><span class="pe-b"><b>${b.c}</b> ${b.i}–${b.f}</span>${libre ? `<button class="pe-bt" data-a="pe-sel" data-c="${b.c}" aria-pressed="${sel.has(b.c)}">${sel.has(b.c) ? '✓ Elegido' : 'Libre · elegir'}</button>` : `<span class="pe-oc ${mia ? 'mia' : ''}">${esc(o.map(x => x.txt).join(' · ') || '—')}</span>${o.some(x => x.mia && x.id) ? `<button class="pe-bt anular" data-a="pe-del" data-id="${esc(o.find(x => x.mia && x.id).id)}">${ui.pe.conf === o.find(x => x.mia && x.id).id ? '¿Anular? Toca de nuevo' : 'Anular'}</button>` : ''}`}</div>`).join('')}</div></div>` : '') +
      form + `<div class="card"><h3>Mis reservas próximas</h3>${mias.length ? mias.map(x => `<div class="md-it pink"><b>${L.fechaCorta(x.fecha)} ${x.ini}–${x.fin}</b><div><strong>${esc(L.nombreEspacio(x.espacio_id) || x.lugar_original)}</strong><small>${esc([x.curso_id && cursoCorto(x.curso_id), x.grupo, x.actividad || x.asignatura].filter(Boolean).join(' · '))}</small></div><button class="btn sm" data-a="pe-del" data-id="${esc(x.id)}">${ui.pe.conf === x.id ? '¿Anular? Toca de nuevo' : 'Anular'}</button></div>`).join('') : '<p class="muted sm">No tienes reservas próximas.</p>'}</div>`;
  }

  // ---------- SOLICITAR PERMISO ----------
  const misSol = me => all('solicitudes').filter(x => x.func_id === me).sort((a, b) => String(b.creado || b.fecha).localeCompare(String(a.creado || a.fecha)));
  const tagEstado = x => { const [n, k] = L.SOL_ESTADOS[x.estado] || L.SOL_ESTADOS.PENDIENTE; return `<span class="tag ${k}">${n}</span>`; };
  const periodoTxt = x => `${L.fechaCorta(x.fecha)}${x.hasta && x.hasta !== x.fecha ? ' al ' + L.fechaCorta(x.hasta) : ''}${x.tipo === 'ADMIN_MEDIO' ? ' · ' + (x.jornada === 'TARDE' ? 'tarde' : 'mañana') : ''}`;
  function tarjetaSolicitudes(me) {
    const l = misSol(me).filter(x => x.estado === 'PENDIENTE' || (x.resuelto && x.resuelto >= L.addDias(hoyF(), -7)));
    return `<div class="card"><h3>¿Necesitas un día administrativo?</h3>${l.length ? l.slice(0, 3).map(x => `<div class="md-it"><b>${esc(periodoTxt(x))}</b><div><strong>${esc(L.SOL_TIPOS[x.tipo] || x.tipo)}</strong>${x.respuesta ? `<small>${esc(x.respuesta)}</small>` : ''}</div>${tagEstado(x)}</div>`).join('') : '<p class="muted sm">Solicítalo aquí y deja el material para cada bloque que se debe cubrir.</p>'}<a class="btn wide" href="#permisos">${ic('user')} Solicitar permiso</a></div>`;
  }
  /** Material entregado para un tramo: indicaciones, enlace o archivos. */
  const tieneMat = m => !!(m && (String(m.t || '').trim() || String(m.l || '').trim() || (m.a || []).length));
  function datosSol(me) {
    const sp = ui.sp, jor = sp.tipo === 'ADMIN_MEDIO' ? sp.jornada : 'AMBAS', hasta = sp.tipo === 'PERMISO' && sp.hasta > sp.fecha ? sp.hasta : '';
    return { jor, hasta, lista: L.tramosPeriodo(me, sp.fecha, hasta, jor) };
  }
  function vPermisos() {
    const me = miId(); if (!me) return head('Solicitar permiso', '') + sinFicha();
    const sp = ui.sp; if (!sp.fecha || sp.fecha < hoyF()) sp.fecha = L.proximoHabil(L.addDias(hoyF(), 1));
    const { lista } = datosSol(me), listos = lista.filter(x => tieneMat(sp.mat[x.key])).length, y = hoyF().slice(0, 4);
    const usados = misSol(me).filter(x => x.estado === 'APROBADA' && String(x.fecha).startsWith(y)).reduce((n, x) => n + (x.tipo === 'ADMINISTRATIVO' ? 1 : x.tipo === 'ADMIN_MEDIO' ? .5 : 0), 0);
    const opt = (v, n, cur) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${n}</option>`;
    const bloque = ({ f, t, key }) => { const m = sp.mat[key] || {}, ok = tieneMat(m), sala = L.salaDeBloque(t.b);
      return `<div class="sp-b ${ok ? 'ok' : ''}"><div class="sp-bh"><span class="sp-n">${ok ? ic('check') : ''}</span><div><b>${esc(L.DIAS[L.dow(f)])} ${L.fechaCorta(f)} · ${t.ini}–${t.fin}</b><small>${esc(t.b.curso_id ? cursoCorto(t.b.curso_id) : t.b.detalle || '')} · ${esc(materia(t.b))}${sala ? ' · ' + esc(L.nombreEspacio(sala)) : ''}</small></div></div>
        <textarea data-inline="1" data-spm="${esc(key)}" data-k="t" rows="2" maxlength="600" placeholder="¿Qué deben hacer? Ej.: guía págs. 34–36, en parejas; entregar al final">${esc(m.t || '')}</textarea>
        <div class="sp-arch">${(m.a || []).map((x, i) => `<span class="chip sm">${ic('doc')} <a href="${esc(x.u)}" target="_blank" rel="noopener">${esc(x.n)}</a><button class="lnk" data-a="sp-quitar" data-k="${esc(key)}" data-i="${i}" aria-label="Quitar archivo">✕</button></span>`).join('')}
          ${S.nube ? `<label class="btn sm sp-up">${sp.subiendo === key ? 'Subiendo…' : ic('plus') + ' Subir archivo'}<input type="file" data-spf="${esc(key)}" hidden ${sp.subiendo ? 'disabled' : ''}></label>` : ''}
          <input data-inline="1" data-spm="${esc(key)}" data-k="l" value="${esc(m.l || '')}" maxlength="400" placeholder="o pega un enlace (Drive, Classroom…)" class="sp-link"></div></div>`; };
    const form = `<div class="card sp-form"><h3>Nueva solicitud</h3>
      <div class="form"><div class="fld half"><label for="sp_tipo">Tipo</label><select id="sp_tipo" data-sp="tipo">${Object.entries(L.SOL_TIPOS).map(([k, n]) => opt(k, n, sp.tipo)).join('')}</select></div>
      <div class="fld ${sp.tipo === 'PERMISO' ? 'third' : sp.tipo === 'ADMIN_MEDIO' ? 'third' : 'half'}"><label for="sp_f">${sp.tipo === 'PERMISO' ? 'Desde' : 'Fecha'}</label><input id="sp_f" type="date" data-sp="fecha" min="${hoyF()}" value="${esc(sp.fecha)}"></div>
      ${sp.tipo === 'PERMISO' ? `<div class="fld third"><label for="sp_h">Hasta (opcional)</label><input id="sp_h" type="date" data-sp="hasta" min="${esc(sp.fecha)}" value="${esc(sp.hasta || '')}"></div>` : ''}
      ${sp.tipo === 'ADMIN_MEDIO' ? `<div class="fld third"><label for="sp_j">Jornada</label><select id="sp_j" data-sp="jornada">${opt('MANANA', 'Mañana', sp.jornada)}${opt('TARDE', 'Tarde (desde 14:00)', sp.jornada)}</select></div>` : ''}
      <div class="fld"><label for="sp_m">Motivo ${sp.tipo === 'PERMISO' ? '' : '(opcional)'}</label><input id="sp_m" data-inline="1" data-sp="motivo" maxlength="200" value="${esc(sp.motivo || '')}" placeholder="${sp.tipo === 'PERMISO' ? 'Ej.: trámite médico, matrimonio' : 'Solo si quieres contarlo'}"></div></div>
      <h4 class="sp-h4">Material para tus reemplazos <span class="tag ${lista.length && listos === lista.length ? 'green' : 'amber'}">${listos}/${lista.length}</span></h4>
      ${lista.length ? `<p class="muted sm">Deja indicaciones, un archivo o un enlace para <b>cada bloque</b>: lo verá quien te reemplace.${S.nube ? ' Archivos de hasta 10 MB.' : ''}</p>${lista.map(bloque).join('')}` : `<p class="muted sm">No tienes clases en ese período: no hay bloques que cubrir.</p>`}
      <button class="btn dark wide" data-a="sp-enviar" ${listos < lista.length ? 'data-falta="1"' : ''}>${ic('check')} Enviar solicitud a UTP</button></div>`;
    const mias = misSol(me);
    return head('Solicitar permiso', `Días administrativos y otros permisos${usados ? ` · has usado ${String(usados).replace('.', ',')} día${usados === 1 ? '' : 's'} administrativo${usados === 1 ? '' : 's'} en ${y}` : ''}`) + selectorVerComo() + form +
      `<div class="card"><h3>Mis solicitudes</h3>${mias.length ? mias.map(x => { const nb = Object.keys(L.materiales(x)).length; return `<div class="md-it"><b>${esc(periodoTxt(x))}</b><div><strong>${esc(L.SOL_TIPOS[x.tipo] || x.tipo)}</strong><small>${[x.motivo && esc(x.motivo), nb ? `material para ${nb} bloque${nb > 1 ? 's' : ''}` : '', x.respuesta && `<b>UTP:</b> ${esc(x.respuesta)}`].filter(Boolean).join(' · ')}</small></div>${tagEstado(x)}${x.estado === 'PENDIENTE' ? `<button class="btn sm" data-a="sp-retirar" data-id="${esc(x.id)}">${ui.sp.conf === x.id ? '¿Retirar? Toca de nuevo' : 'Retirar'}</button>` : ''}</div>`; }).join('') : '<p class="muted sm">Aún no has enviado solicitudes.</p>'}</div>`;
  }
  async function subir(el) {
    const file = el.files && el.files[0], key = el.dataset.spf; if (!file) return;
    ui.sp.subiendo = key; c.redibujar && c.redibujar();
    try { const a = await S.subirArchivo(file); const m = ui.sp.mat[key] = ui.sp.mat[key] || {}; (m.a = m.a || []).push({ n: a.nombre, u: a.url }); toast('Archivo subido', 'ok'); }
    catch (e) { toast(e.message || 'No se pudo subir el archivo', 'err'); }
    finally { ui.sp.subiendo = ''; c.redibujar && c.redibujar(); }
  }

  // ---------- acciones ----------
  const acciones = {
    'tray-recargar': () => { pedirTray(true); toast('Actualizando Libro de Clases…', 'ok'); },
    'tray-acuerdo': el => {
      if (!enPortal) return;
      trayState.loading = true;
      enviarPortal({ type: 'mch:tray-acuerdo', registroId: el.dataset.id, indice: Number(el.dataset.idx) });
      toast('Marcando acuerdo como cumplido…', 'ok');
    },
    'ir-libro': el => {
      const sub = el.dataset.sub || '';
      const hash = sub ? `#/trayectoria/${sub}` : '#/trayectoria';
      if (enPortal) enviarPortal({ type: 'mch:navigate-app', hash });
      else window.top.location.href = `../${hash}`;
    },
    'sp-quitar': el => { const m = ui.sp.mat[el.dataset.k]; if (m && m.a) m.a.splice(+el.dataset.i, 1); },
    'sp-retirar': el => {
      const id = el.dataset.id; if (ui.sp.conf !== id) { ui.sp.conf = id; clearTimeout(ui.sp.tConf); ui.sp.tConf = setTimeout(() => { ui.sp.conf = ''; c.redibujar && c.redibujar(); }, 4000); return; }
      ui.sp.conf = ''; const x = get('solicitudes', id); if (!x || x.estado !== 'PENDIENTE' || x.func_id !== miId()) return; S.del('solicitudes', id); toast('Solicitud retirada', 'ok');
    },
    'sp-enviar': () => {
      const me = miId(), sp = ui.sp, p = get('funcionarios', me) || {}; if (!me) return;
      if (sp.subiendo) return toast('Espera a que termine de subir el archivo', 'err');
      if (!sp.fecha || sp.fecha < hoyF()) return toast('Elige una fecha desde hoy en adelante', 'err');
      if (sp.tipo === 'PERMISO' && !String(sp.motivo || '').trim()) return toast('Cuéntanos el motivo del permiso', 'err');
      const { jor, hasta, lista } = datosSol(me), falta = lista.filter(x => !tieneMat(sp.mat[x.key]));
      if (falta.length) { toast(`Falta el material de ${falta.length} bloque${falta.length > 1 ? 's' : ''}`, 'err'); const t = document.querySelector(`[data-spm="${falta[0].key}"]`); if (t) { t.focus(); t.scrollIntoView({ block: 'center', behavior: 'smooth' }); } return; }
      const ya = misSol(me).find(x => x.estado !== 'RECHAZADA' && x.fecha <= (hasta || sp.fecha) && (x.hasta || x.fecha) >= sp.fecha);
      if (ya && sp.dupOk !== ya.id) { sp.dupOk = ya.id; return toast(`Ya tienes una solicitud para ${periodoTxt(ya)}. Pulsa de nuevo para enviar igual.`, 'err'); }
      const mat = {}; for (const x of lista) { const m = sp.mat[x.key]; mat[x.key] = { t: String(m.t || '').trim().slice(0, 600), l: String(m.l || '').trim().slice(0, 400), a: (m.a || []).slice(0, 5) }; }
      S.put('solicitudes', { id: S.uid('SOL'), func_id: me, nombre: L.nombreCompleto(p), tipo: sp.tipo, fecha: sp.fecha, hasta, jornada: jor, motivo: String(sp.motivo || '').trim(), materiales: JSON.stringify(mat), estado: 'PENDIENTE', respuesta: '', aus_id: '', creado: new Date().toISOString().slice(0, 16).replace('T', ' '), resuelto: '' });
      ui.sp = { tipo: 'ADMINISTRATIVO', fecha: '', hasta: '', jornada: 'MANANA', motivo: '', mat: {}, subiendo: '' }; toast('Solicitud enviada a UTP', 'ok'); window.scrollTo(0, 0);
    },
    'pe-esp': el => { ui.pe.esp = el.dataset.v; ui.pe.sel = []; ui.pe.aviso = null; },
    'pe-sel': el => { const k = el.dataset.c, i = ui.pe.sel.indexOf(k); if (i >= 0) ui.pe.sel.splice(i, 1); else ui.pe.sel.push(k); ui.pe.aviso = null; },
    'pe-del': el => {
      const id = el.dataset.id; // confirmación en dos toques (la pantalla se redibuja entre ellos, por eso el estado vive en la vista)
      if (ui.pe.conf !== id) { ui.pe.conf = id; clearTimeout(ui.pe.tConf); ui.pe.tConf = setTimeout(() => { ui.pe.conf = ''; c.redibujar && c.redibujar(); }, 4000); return; }
      ui.pe.conf = ''; clearTimeout(ui.pe.tConf);
      const r = get('reservas', id); if (!r || (S.esDocente() && r.func_id !== S.estado.yo)) return; S.del('reservas', r.id); toast('Reserva anulada', 'ok');
    },
    'pe-reservar': () => {
      const me = miId(), pe = ui.pe, f = ui.fecha, r = rangoSel(), fm = pe.form || {};
      if (!me || !r || r.error) return;
      if (!fm.curso) return toast('Elige el curso', 'err'); if (fm.curso === '__grupo' && !String(fm.grupo || '').trim()) return toast('Escribe el nombre del grupo', 'err'); if (!String(fm.act || '').trim()) return toast('Cuéntanos qué van a hacer', 'err');
      const libre = L.choqueEspacio(pe.esp, f, r.ini, r.fin, { yo: me }); // nadie más puede haberlo tomado mientras tanto
      if (libre.length) { pe.sel = []; return toast('Ese horario ya no está libre: ' + libre[0], 'err'); }
      const mios = L.conflictosPersona(me, f, r.ini, r.fin), firma = mios.join('|');
      if (mios.length && pe.ok !== firma) { pe.ok = firma; pe.aviso = mios; return; }
      const p = get('funcionarios', me) || {};
      S.put('reservas', { id: 'RS-' + f + '-' + r.ini.replace(':', '') + '-' + pe.esp.slice(-8) + '-' + S.uid('').slice(1, 6), fecha: f, ini: r.ini, fin: r.fin, espacio_id: pe.esp, curso_id: fm.curso === '__grupo' ? '' : fm.curso, grupo: fm.curso === '__grupo' ? String(fm.grupo).trim() : '',
        func_id: me, responsable: L.nombreCompleto(p), asignatura: String(fm.asig || '').trim(), actividad: String(fm.act).trim(), recursos: String(fm.rec || '').trim(), lugar_original: '', origen: 'SIG-UTP' });
      pe.sel = []; pe.form = {}; pe.aviso = null; pe.ok = ''; toast('Reserva guardada', 'ok');
    }
  };
  /** Guarda lo escrito en el formulario para que no se pierda al redibujar (elegir bloques, etc.). */
  const alEscribir = el => {
    const d = el.dataset || {};
    if (d.spf) { subir(el); return false; }
    if (d.spm) { const m = ui.sp.mat[d.spm] = ui.sp.mat[d.spm] || {}; m[d.k] = el.value; const box = el.closest('.sp-b'); if (box) { box.classList.toggle('ok', tieneMat(m)); const t = document.querySelector('.sp-h4 .tag'), n = document.querySelectorAll('.sp-b').length, k = document.querySelectorAll('.sp-b.ok').length; if (t) { t.textContent = k + '/' + n; t.className = 'tag ' + (k === n ? 'green' : 'amber'); } } return false; }
    if (d.sp) { ui.sp[d.sp] = el.value; ui.sp.dupOk = ''; return d.sp !== 'motivo'; }
    if (d.pe) { ui.pe.form = ui.pe.form || {}; ui.pe.form[el.dataset.pe] = el.value; ui.pe.aviso = null; return el.dataset.pe === 'curso'; } return false; };
  return { vistas: { 'inicio-tray': vInicioTray, 'mi-dia': vMiDia, 'mi-semana': vMiSemana, pedir: vPedir, permisos: vPermisos }, acciones, alEscribir, miId, trayPendientes, pedirTray };
}
