/*!
 * Planificación UTP · módulo de la Plataforma del Colegio Marina de Chile.
 */
'use strict';
// =====================================================================
// HORARIOS POR CURSO: editor de grilla, disponibilidad en vivo y generador automático
// - Elija una asignación "por ubicar" y la grilla muestra en verde dónde se puede poner (curso, docentes
//   y sala libres; sin actividades no lectivas del docente) y en rojo por qué no.
// - Un bloque ubicado se selecciona con un clic y se mueve con otro clic en la celda de destino.
// - "Bloques sin clases" marca los periodos que el curso no usa (por ejemplo, la 7.ª y 8.ª del viernes).
// - El generador ubica todo lo pendiente respetando choques, bloques dobles y la distribución en la semana.
// =====================================================================
Object.assign(P, {
  /** Índice de ocupación (por curso, docente y sala) para revisar disponibilidad rápido. */
  indice(excluir = null) {
    const ix = { curso: new Map(), docente: new Map(), sala: new Map(), unidadDia: new Map() };
    const add = (m, k, dia, it) => { const key = k + '|' + dia; if (!m.has(key)) m.set(key, []); m.get(key).push(it); };
    S.sesiones.forEach(s => {
      if (excluir && excluir.has(s.id)) return;
      const iv = this.intervalo(s); if (!iv) return;
      const it = { ...iv, sid: s.id, s };
      this.cursosSesion(s).forEach(c => add(ix.curso, c, s.dia, it));
      this.docentesSesion(s).forEach(d => add(ix.docente, d, s.dia, it));
      (s.u ? this.unidad(s.u)?.espacios || [] : []).forEach(e => add(ix.sala, e, s.dia, it));
      if (s.u) { const k = s.u + '|' + s.dia; ix.unidadDia.set(k, (ix.unidadDia.get(k) || 0) + 1); }
    });
    ix.act = new Map(); S.docentes.forEach(d => ix.act.set(String(d.id), this.actividadesDocente(d.id)));
    return ix;
  },

  /** ¿Se puede ubicar la unidad en (día, periodo, largo)? Devuelve { ok, motivos, aviso }. */
  puedeUbicar(key, dia, p, len, ix = this.indice()) {
    const u = this.unidad(key); if (!u) return { ok: false, motivos: ['La asignación no existe'] };
    const motivos = [];
    const per = this.periodosCurso(u.cursos[0]);
    if (!per[p] || !per[p + len - 1]) return { ok: false, motivos: ['Fuera de la jornada del curso'] };
    for (let k = 0; k + 1 < len; k++) if (per[p + k].fin !== per[p + k + 1].ini) return { ok: false, motivos: ['Un bloque doble no puede cruzar un recreo'] };
    const ini = per[p].ini, fin = per[p + len - 1].fin;
    const choca = (lista) => (lista || []).filter(it => it.ini < fin && ini < it.fin);
    u.cursos.forEach(c => {
      const cu = Q.curso(c);
      for (let k = 0; k < len; k++) if ((cu?.mascara || []).includes(`${dia}-${p + k}`)) motivos.push(`${cu.nombre}: bloque sin clases`);
      choca(ix.curso.get(c + '|' + dia)).forEach(it => motivos.push(`${Q.nombreCurso(c)} ya tiene ${this.etiquetaSesion(it.s)}`));
    });
    u.docentes.forEach(d => {
      choca(ix.docente.get(d + '|' + dia)).forEach(it => motivos.push(`${Q.codDoc(d)} está en ${this.cursosSesion(it.s).map(c => Q.nombreCurso(c)).slice(0, 2).join(', ')} (${this.etiquetaSesion(it.s)})`));
      (ix.act.get(String(d)) || []).filter(a => a.dia === dia && a.ini < fin && ini < a.fin).forEach(a => motivos.push(`${Q.codDoc(d)}: ${a.titulo}`));
    });
    u.espacios.forEach(e => { const sp = Q.espacio(e); const cap = Math.max(1, num(sp?.capacidad) || 1); const l = choca(ix.sala.get(e + '|' + dia)); if (l.length >= cap) motivos.push(`${sp?.nombre || e} ocupada`); });
    const yaDia = ix.unidadDia.get(key + '|' + dia) || 0;
    return { ok: !motivos.length, motivos: [...new Set(motivos)], aviso: yaDia ? 'Ya tiene un bloque de esta asignatura ese día' : '' };
  },

  // =================================================================
  // VISTA
  // =================================================================
  vista_horarios() {
    const cursos = Q.cursos();
    if (!S.sel.curso || !Q.curso(S.sel.curso)) S.sel.curso = cursos.find(c => c.jornada !== 'parv')?.id || cursos[0]?.id;
    const c = Q.curso(S.sel.curso);
    const an = this.analizar(); const ix = this.indice();
    const pend = this.pendientes(an).filter(x => x.u.cursos.includes(String(c.id)));
    const hs = S.hsel || null;
    const idx = cursos.findIndex(x => same(x.id, c.id));
    const choquesCurso = an.choques.filter(ch => ch.sids.some(id => { const s = S.sesiones.find(x => x.id === id); return s && this.cursosSesion(s).includes(String(c.id)); }));
    const totalUb = S.sesiones.filter(s => this.cursosSesion(s).includes(String(c.id))).reduce((t, s) => t + (s.len || 1), 0);
    const totalReq = this.unidades().filter(u => u.cursos.includes(String(c.id))).reduce((t, u) => t + u.horas, 0);
    return `<header class="page__head"><div><h1>Horarios por curso</h1><p class="lede">Elija una asignación por ubicar y la grilla le muestra dónde cabe. Haga clic en un bloque para moverlo, fijarlo o quitarlo.</p></div>
      <div class="row-actions"><button class="btn" onclick="P.abrirGenerar()">${ico('wand-2')}Generar automáticamente</button>
      <label class="btn">${ico('upload')}Importar horarios (Excel)<input type="file" accept=".xlsx,.xls" hidden onchange="P.abrirImportarHorarios(this.files[0]); this.value=''"></label>
      <button class="btn" onclick="P.exportarHorariosCursos('utp')">${ico('file-spreadsheet')}Excel UTP</button>
      <button class="btn btn--primary" onclick="P.exportarHorariosCursos('oficial')">${ico('file-spreadsheet')}Excel Oficial</button></div></header>
      <section class="panel"><div class="toolbar">
        <div class="row-actions"><button class="icon-btn" aria-label="Curso anterior" onclick="P.irCurso(${idx - 1})" ${idx <= 0 ? 'disabled' : ''}>${ico('chevron-left')}</button>
        <select class="input" onchange="S.sel.curso=this.value; S.hsel=null; P.render()" aria-label="Curso">${cursos.map(x => `<option value="${esc(x.id)}" ${same(x.id, c.id) ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>
        <button class="icon-btn" aria-label="Curso siguiente" onclick="P.irCurso(${idx + 1})" ${idx >= cursos.length - 1 ? 'disabled' : ''}>${ico('chevron-right')}</button></div>
        <div class="chips">${chip(Q.jornada(c.jornada)?.nombre || '', 'ink')}${chip('Sala: ' + (Q.espacio(c.sala)?.nombre || 'sin sala'), c.sala ? 'neutral' : 'warn')}${(() => { const jf = Q.jefeCurso(c); return chip('Jefatura: ' + (jf ? Q.nombreDoc(jf) : 'sin asignar'), jf ? 'neutral' : 'warn'); })()}${chip(`${totalUb} de ${totalReq} h ubicadas`, totalUb === totalReq ? 'conv' : 'warn')}${choquesCurso.length ? chip(`${choquesCurso.length} choques`, 'proto', 'alert-triangle') : ''}</div>
        <div class="row-actions"><button class="btn btn--sm" aria-pressed="${!!S.hmask}" onclick="S.hmask=!S.hmask; S.hsel=null; P.render()">${ico('square-slash')}${S.hmask ? 'Terminar' : 'Bloques sin clases'}</button>
        <button class="btn btn--sm" onclick="P.mascaraAuto('${esc(c.id)}')">${ico('sparkles')}Calcular sin clases</button>
        <button class="btn btn--sm btn--ghost" onclick="P.vaciarCurso('${esc(c.id)}')">${ico('eraser')}Vaciar</button></div></div>
        ${S.hmask ? `<p class="note">${ico('info')}Haga clic en los bloques que este curso NO usa (quedan grises). El generador no ubicará clases ahí.</p>` : ''}
        <div class="pl-hgrid-wrap"><div class="pl-hgrid">${this.grillaCurso(c, an, ix)}</div>
        <aside class="pl-hside">${this.panelLateralHorario(c, pend, hs, an, ix)}</aside></div></section>
      ${choquesCurso.length ? `<section class="panel"><h2>${ico('alert-triangle')}Choques de ${esc(c.nombre)}</h2><ul class="pl-lista">${choquesCurso.map(ch => `<li>${chip(ch.tipo, 'proto')} ${esc(ch.msg)}</li>`).join('')}</ul></section>` : ''}`;
  },
  irCurso(i) { const cs = Q.cursos(); if (cs[i]) { S.sel.curso = cs[i].id; S.hsel = null; this.render(); } },

  grillaCurso(c, an, ix) {
    const per = this.periodosCurso(c.id); const hs = S.hsel;
    const ocupa = {}; // "dia-p" → sesión
    S.sesiones.forEach(s => { if (!this.cursosSesion(s).includes(String(c.id))) return; for (let k = 0; k < (s.len || 1); k++) ocupa[`${s.dia}-${s.p + k}`] = { s, primero: k === 0 }; });
    let html = `<table class="pl-grid"><thead><tr><th class="pl-grid__h">Bloque</th>${DIAS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>`;
    per.forEach((x, i) => {
      if (i > 0 && per[i - 1].fin < x.ini) html += `<tr class="pl-grid__sep"><td colspan="6">${x.ini - per[i - 1].fin >= 25 ? 'Colación' : 'Recreo'} ${fmtMin(per[i - 1].fin)}–${fmtMin(x.ini)}</td></tr>`;
      html += `<tr><th class="pl-grid__h"><span class="num">${i + 1}</span><span class="cell-sub num">${esc(x.txt)}</span></th>`;
      for (let d = 0; d < 5; d++) {
        const o = ocupa[`${d}-${i}`];
        if (o && !o.primero) continue;
        const mask = (c.mascara || []).includes(`${d}-${i}`);
        if (o) {
          const s = o.s; const u = s.u ? this.unidad(s.u) : null; const mot = an.porSesion.get(s.id) || [];
          const tone = TONOS_ASIG[u?.asignatura] || 'neutral';
          const docs = this.docentesSesion(s).map(id => Q.codDoc(id)).join(' · ');
          const sel = hs?.modo === 'sesion' && hs.sid === s.id;
          html += `<td rowspan="${s.len || 1}" class="pl-cell pl-cell--s ${mot.length ? 'is-choque' : ''} ${sel ? 'is-sel' : ''} ${!u ? 'is-texto' : ''}" data-tone="${tone}" title="${esc([this.etiquetaSesion(s), docs, ...mot].filter(Boolean).join('\n'))}" onclick="P.hClick(${d},${i})">
            <span class="pl-cell__t">${s.fijo ? ico('pin', 'pl-pin') : ''}${esc(this.etiquetaSesion(s))}</span>${u?.franja ? `<span class="pl-cell__m">${esc(this.resumenFranja(u))}</span>` : ''}<span class="pl-cell__d">${esc(docs || (u ? 'sin docente' : 'solo texto'))}</span>${mot.length ? `<span class="pl-cell__x">${ico('alert-triangle')}${mot.length}</span>` : ''}</td>`;
        } else {
          let cls = '', tit = '';
          if (mask) { cls = 'is-mask'; tit = 'Sin clases'; }
          else if (hs?.modo === 'unidad') { const r = this.puedeUbicar(hs.key, d, i, hs.len, ix); cls = r.ok ? (r.aviso ? 'is-ok is-aviso' : 'is-ok') : 'is-no'; tit = r.ok ? (r.aviso || 'Disponible') : r.motivos.join('\n'); }
          else if (hs?.modo === 'sesion') { const s = S.sesiones.find(x => x.id === hs.sid); if (s?.u) { const r = this.puedeUbicar(s.u, d, i, s.len || 1, this.indice(new Set([s.id]))); cls = r.ok ? 'is-ok' : 'is-no'; tit = r.ok ? 'Mover aquí' : r.motivos.join('\n'); } }
          html += `<td class="pl-cell ${cls}" title="${esc(tit)}" onclick="P.hClick(${d},${i})">${mask ? '<span class="pl-cell__d">sin clases</span>' : ''}</td>`;
        }
      }
      html += '</tr>';
    });
    return html + '</tbody></table>';
  },
  resumenFranja(u) { return u.miembros.map(m => m.nombre || Q.cortoAsig(m.asignatura)).slice(0, 4).join(' · ') + (u.miembros.length > 4 ? ` +${u.miembros.length - 4}` : ''); },

  panelLateralHorario(c, pend, hs, an, ix) {
    let det = '';
    if (hs?.modo === 'sesion') {
      const s = S.sesiones.find(x => x.id === hs.sid);
      if (s) {
        const u = s.u ? this.unidad(s.u) : null; const mot = an.porSesion.get(s.id) || [];
        det = `<div class="pl-det"><h3>${esc(this.etiquetaSesion(s))}</h3>
          <p class="small">${DIAS[s.dia]} · bloque ${s.p + 1}${(s.len || 1) > 1 ? '–' + (s.p + s.len) : ''}</p>
          ${u ? `<ul class="pl-lista pl-lista--sm">${u.miembros.map(m => `<li><strong>${esc(Q.codDoc(m.docente) || 'Sin docente')}</strong> · ${esc(m.nombre || Q.asig(m.asignatura)?.nombre || '')} · ${fmtN(m.horas)} h</li>`).join('')}</ul>
          <p class="small muted">Cursos: ${esc(this.resumirCursos(u.cursos))}<br>Sala: ${esc(u.espacios.map(e => Q.espacio(e)?.nombre).join(', ') || 'por definir')}</p>` : `<p class="small muted">Bloque de solo texto (importado). Vincúlelo a una asignación para que ocupe al docente.</p>
          <select class="input" onchange="P.vincularSesion('${esc(s.id)}', this.value)"><option value="">Vincular a…</option>${this.unidades().filter(x => x.cursos.includes(String(c.id))).map(x => `<option value="${esc(x.key)}">${esc(x.etiqueta)} (${esc(x.docentes.map(d => Q.codDoc(d)).join(', '))})</option>`).join('')}</select>`}
          ${mot.length ? `<ul class="pl-lista pl-lista--sm pl-lista--alerta">${mot.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
          <p class="note">${ico('mouse-pointer-click')}Haga clic en una celda verde para mover este bloque.</p>
          <div class="row-actions"><button class="btn btn--sm" onclick="P.fijarSesion('${esc(s.id)}')">${ico(s.fijo ? 'pin-off' : 'pin')}${s.fijo ? 'Soltar' : 'Fijar'}</button>
          ${(s.len || 1) > 1 ? `<button class="btn btn--sm" onclick="P.partirSesion('${esc(s.id)}')">${ico('split')}Separar</button>` : ''}
          <button class="btn btn--sm btn--danger" onclick="P.quitarSesion('${esc(s.id)}')">${ico('trash-2')}Quitar</button>
          <button class="btn btn--sm btn--ghost" onclick="S.hsel=null; P.render()">Listo</button></div></div>`;
      }
    }
    const lista = pend.length ? pend.map(x => {
      const sel = hs?.modo === 'unidad' && hs.key === x.u.key;
      return `<li class="pl-pend ${sel ? 'is-sel' : ''} ${x.faltan < 0 ? 'is-exceso' : ''}" data-tone="${TONOS_ASIG[x.u.asignatura] || 'neutral'}">
        <button type="button" class="pl-pend__b" onclick="P.elegirUnidad(${jsq(x.u.key)})"><strong>${esc(x.u.etiqueta)}</strong><span class="cell-sub">${esc(x.u.docentes.map(d => Q.codDoc(d)).join(' · ') || 'sin docente')}${x.u.cursos.length > 1 ? ' · ' + esc(this.resumirCursos(x.u.cursos)) : ''}</span></button>
        <span class="chip num" data-tone="${x.faltan < 0 ? 'proto' : 'warn'}">${x.faltan < 0 ? `sobran ${-x.faltan}` : `faltan ${x.faltan}`} h</span>
        ${sel ? `<div class="segs pl-len" role="group" aria-label="Largo del bloque">${[1, 2].map(n => `<button type="button" class="seg" aria-pressed="${hs.len === n}" onclick="S.hsel.len=${n}; P.render()">${n} h</button>`).join('')}</div>` : ''}</li>`;
    }).join('') : `<li class="muted small">${ico('check-circle-2')} Todo lo asignado a este curso está ubicado.</li>`;
    return `${det}<h3>Por ubicar</h3><ul class="pl-pends">${lista}</ul>
      <p class="note small">${ico('info')}Verde: disponible. Amarillo: disponible, pero ya hay un bloque de esa asignatura ese día. Rojo: pase el mouse para ver el motivo.</p>`;
  },

  elegirUnidad(key) {
    if (S.hsel?.modo === 'unidad' && S.hsel.key === key) S.hsel = null;
    else { const u = this.unidad(key); const placed = this.analizar().horasUnidad.get(key) || 0; S.hsel = { modo: 'unidad', key, len: Math.min(u?.bloque || 2, Math.max(1, (u?.horas || 1) - placed)) }; }
    S.hmask = false; this.render();
  },

  hClick(dia, p) {
    const c = Q.curso(S.sel.curso); if (!c) return;
    if (S.hmask) { const k = `${dia}-${p}`; const m = new Set(c.mascara || []); m.has(k) ? m.delete(k) : m.add(k); DB.put('cursos', { ...c, mascara: [...m] }); return this.render(); }
    const enCelda = S.sesiones.find(s => s.dia === dia && this.cursosSesion(s).includes(String(c.id)) && p >= s.p && p < s.p + (s.len || 1));
    const hs = S.hsel;
    if (hs?.modo === 'unidad' && !enCelda) {
      const r = this.puedeUbicar(hs.key, dia, p, hs.len);
      const poner = () => { DB.put('sesiones', { id: newId('S'), u: hs.key, dia, p, len: hs.len }); const falta = this.pendientes().find(x => x.u.key === hs.key); if (!falta || falta.faltan <= 0) S.hsel = null; else S.hsel.len = Math.min(S.hsel.len, falta.faltan); this.render(); };
      if (r.ok) return poner();
      return ui.modal({ title: 'Hay choques en ese bloque', body: `<ul class="pl-lista">${r.motivos.map(m => `<li>${esc(m)}</li>`).join('')}</ul><p>¿Ubicar de todos modos? Quedará marcado en rojo hasta resolverlo.</p>`, okText: 'Ubicar igual', onOk: poner });
    }
    if (hs?.modo === 'sesion' && !enCelda) {
      const s = S.sesiones.find(x => x.id === hs.sid); if (!s) { S.hsel = null; return this.render(); }
      const mover = () => { DB.put('sesiones', { ...s, dia, p }); this.render(); };
      if (!s.u) return mover();
      const r = this.puedeUbicar(s.u, dia, p, s.len || 1, this.indice(new Set([s.id])));
      if (r.ok) return mover();
      return ui.modal({ title: 'Hay choques en ese bloque', body: `<ul class="pl-lista">${r.motivos.map(m => `<li>${esc(m)}</li>`).join('')}</ul><p>¿Mover de todos modos?</p>`, okText: 'Mover igual', onOk: mover });
    }
    if (enCelda) { S.hsel = hs?.modo === 'sesion' && hs.sid === enCelda.id ? null : { modo: 'sesion', sid: enCelda.id }; return this.render(); }
  },
  fijarSesion(id) { const s = S.sesiones.find(x => x.id === id); if (s) { DB.put('sesiones', { ...s, fijo: !s.fijo }); this.render(); } },
  quitarSesion(id) { DB.remove('sesiones', id); S.hsel = null; this.render(); },
  partirSesion(id) { const s = S.sesiones.find(x => x.id === id); if (!s) return; DB.put('sesiones', { ...s, len: 1 }); DB.put('sesiones', { ...s, id: newId('S'), p: s.p + 1, len: (s.len || 2) - 1, fijo: false }); this.render(); },
  vincularSesion(id, key) { const s = S.sesiones.find(x => x.id === id); if (!s || !key) return; const n = { ...s, u: key }; delete n.cursos; delete n.etiqueta; DB.put('sesiones', n); this.render(); },
  vaciarCurso(cid) {
    ui.confirm(`¿Quitar todos los bloques no fijos de ${Q.nombreCurso(cid)}? Los bloques compartidos (franjas) se quitan para todos sus cursos.`, () => { const n = DB.removeWhere('sesiones', s => !s.fijo && this.cursosSesion(s).includes(String(cid))); toast(`Se quitaron ${n} bloques.`); S.hsel = null; this.render(); }, 'Vaciar');
  },

  /** Marca como "sin clases" los últimos bloques de algunos días hasta que la capacidad calce con las horas del curso. */
  mascaraAuto(cid, silencioso = false) {
    const c = Q.curso(cid); if (!c) return;
    const P_ = this.periodosCurso(cid).length; const h = this.unidades().filter(u => u.cursos.includes(String(cid))).reduce((t, u) => t + u.horas, 0);
    let libres = 5 * P_ - h; const m = [];
    const orden = [4, 0, 3, 2, 1]; // viernes, lunes, jueves, miércoles, martes
    for (let fila = P_ - 1; fila >= 0 && libres > 0; fila--) for (const d of orden) { if (libres <= 0) break; m.push(`${d}-${fila}`); libres--; }
    DB.put('cursos', { ...c, mascara: m });
    if (!silencioso) { toast(h ? `${c.nombre}: ${m.length} bloques sin clases (${h} h de clases en ${5 * P_} bloques).` : `${c.nombre} no tiene asignaciones todavía.`); this.render(); }
  },

  // =================================================================
  // GENERADOR AUTOMÁTICO
  // =================================================================
  abrirGenerar() {
    const ciclos = [...new Set(S.cursos.map(c => c.ciclo).filter(Boolean))];
    ui.modal({ title: 'Generar horarios automáticamente', size: 'md', okText: 'Generar',
      body: `<div class="stack">
        ${field('Qué cursos', `<select id="gen-alc" class="input"><option value="todos">Todos los cursos</option>${ciclos.map(c => `<option value="ciclo:${esc(c)}">${esc(c)}</option>`).join('')}<option value="curso">Solo ${esc(Q.nombreCurso(S.sel.curso))}</option></select>`)}
        ${field('Qué hacer con lo ya ubicado', `<select id="gen-modo" class="input"><option value="completar">Mantenerlo y ubicar solo lo que falta</option><option value="rehacer">Rehacer (quitar lo no fijado y volver a generar)</option></select>`)}
        ${field('Tiempo de búsqueda', `<select id="gen-t" class="input"><option value="4">Rápido (4 s)</option><option value="12" selected>Normal (12 s)</option><option value="40">Intensivo (40 s)</option></select>`)}
        <label class="check"><input type="checkbox" id="gen-mask" checked><span>Calcular antes los bloques sin clases de los cursos que no los tengan</span></label>
        <p class="note">${ico('info')}Reglas: sin choques de curso, docente ni sala; respeta actividades no lectivas y bloqueos de cada docente; bloques dobles sin cruzar recreos; a lo más un bloque de la misma asignatura por día (si se puede); prefiere los primeros bloques del día y reparte la carga de cada docente.</p>
        <p class="note">${ico('pin')}Los bloques fijados nunca se mueven.</p></div>`,
      onOk: async () => {
        const alc = el('gen-alc').value, modo = el('gen-modo').value, t = +el('gen-t').value, mask = el('gen-mask').checked;
        let cursos = null;
        if (alc === 'curso') cursos = new Set([String(S.sel.curso)]);
        else if (alc.startsWith('ciclo:')) cursos = new Set(S.cursos.filter(c => c.ciclo === alc.slice(6)).map(c => String(c.id)));
        ui.close();
        if (mask) S.cursos.filter(c => (!cursos || cursos.has(String(c.id))) && !(c.mascara || []).length && c.jornada !== 'parv').forEach(c => this.mascaraAuto(c.id, true));
        await this.generar({ cursos, rehacer: modo === 'rehacer', segundos: t });
        return false;
      } });
  },

  async generar({ cursos = null, rehacer = false, segundos = 12 } = {}) {
    if (cursos && !(cursos instanceof Set)) cursos = new Set([...cursos].map(String));
    const enAlcance = u => !cursos || u.cursos.some(c => cursos.has(String(c)));
    if (rehacer) DB.removeWhere('sesiones', s => !s.fijo && s.u && enAlcance(this.unidad(s.u) || { cursos: [] }));
    const base = S.sesiones.filter(s => !(s.u && !this.unidad(s.u)));
    const us = this.unidades().filter(enAlcance);
    // bloques por ubicar
    const ubicadas = new Map(); base.forEach(s => { if (s.u) ubicadas.set(s.u, (ubicadas.get(s.u) || 0) + (s.len || 1)); });
    const tareas = [];
    us.forEach(u => { const falta = u.horas - (ubicadas.get(u.key) || 0); if (falta > 0) this.partir(falta, u.bloque).forEach(len => tareas.push({ u, len })); });
    if (!tareas.length) { toast('No hay nada pendiente por ubicar en esos cursos.'); return; }
    const progreso = this.progreso(`Generando horarios: ${tareas.length} bloques por ubicar…`);
    const limite = Date.now() + segundos * 1000;
    let mejor = null, intentos = 0;
    // dificultad: más cursos y docentes, docentes más cargados y bloques largos primero
    const cargaDoc = new Map(); us.forEach(u => u.docentes.forEach(d => cargaDoc.set(d, (cargaDoc.get(d) || 0) + u.horas)));
    const dif = t => t.u.cursos.length * 3 + t.u.docentes.length * 2 + Math.max(0, ...t.u.docentes.map(d => cargaDoc.get(d) || 0)) / 6 + t.len * 2 + (t.u.espacios.some(e => Q.espacio(e)?.tipo !== 'aula') ? 3 : 0);
    while (Date.now() < limite) {
      intentos++;
      const orden = tareas.map(t => ({ t, k: dif(t) + Math.random() * (intentos === 1 ? 0 : 4) })).sort((a, b) => b.k - a.k).map(x => x.t);
      const r = this._intento(base, orden);
      if (!mejor || r.faltan < mejor.faltan || (r.faltan === mejor.faltan && r.costo < mejor.costo)) mejor = r;
      progreso(`Intento ${intentos}: faltan ${mejor.faltan} h por ubicar`);
      if (mejor.faltan === 0 && intentos >= 3) break;
      await new Promise(res => setTimeout(res, 0));
    }
    progreso(null);
    DB.putMany('sesiones', mejor.nuevas);
    const msg = mejor.faltan ? `Se ubicaron ${mejor.nuevas.reduce((t, s) => t + s.len, 0)} h. Quedaron ${mejor.faltan} h sin lugar: revise "Por ubicar" en cada curso (suelen ser docentes con poca disponibilidad o salas especiales saturadas).` : `Listo: se ubicaron las ${mejor.nuevas.reduce((t, s) => t + s.len, 0)} h pendientes sin choques (${intentos} intentos).`;
    ui.modal({ title: 'Resultado del generador', body: `<p>${esc(msg)}</p>${mejor.sinLugar.length ? `<h3>Sin lugar</h3><ul class="pl-lista">${mejor.sinLugar.slice(0, 40).map(t => `<li>${esc(this.resumirCursos(t.u.cursos))} · ${esc(t.u.etiqueta)} (${t.len} h) · ${esc(t.u.docentes.map(d => Q.codDoc(d)).join(', '))}</li>`).join('')}</ul>` : ''}`, hideOk: true });
    this.render();
  },

  /** Un intento voraz con reparación simple. No modifica S: devuelve las sesiones nuevas. */
  _intento(base, tareas) {
    // estructuras de ocupación
    const curso = new Map(), doc = new Map(), sala = new Map(), udia = new Map(), cargaDia = new Map();
    const k2 = (a, b) => a + '|' + b;
    const push = (m, k, it) => { if (!m.has(k)) m.set(k, []); m.get(k).push(it); };
    const perCache = new Map(); const per = cid => { if (!perCache.has(cid)) perCache.set(cid, this.periodosCurso(cid)); return perCache.get(cid); };
    const paresCache = new Map(); const pares = jid => { if (!paresCache.has(jid)) paresCache.set(jid, this.paresJornada(jid)); return paresCache.get(jid); };
    const act = new Map(); S.docentes.forEach(d => act.set(String(d.id), this.actividadesDocente(d.id)));
    const registrar = (s, u, sign = 1) => {
      const pp = per(u ? u.cursos[0] : s.cursos?.[0]); const a = pp[s.p], b = pp[s.p + (s.len || 1) - 1]; if (!a || !b) return;
      const it = { ini: a.ini, fin: b.fin, s };
      const cs = u ? u.cursos : (s.cursos || []); const ds = u ? u.docentes : []; const es = u ? u.espacios : [];
      if (sign > 0) { cs.forEach(c => push(curso, k2(c, s.dia), it)); ds.forEach(d => { push(doc, k2(d, s.dia), it); cargaDia.set(k2(d, s.dia), (cargaDia.get(k2(d, s.dia)) || 0) + (s.len || 1)); }); es.forEach(e => push(sala, k2(e, s.dia), it)); if (u) udia.set(k2(u.key, s.dia), (udia.get(k2(u.key, s.dia)) || 0) + 1); }
      else { const quitar = (m, k) => { const l = m.get(k); if (l) m.set(k, l.filter(x => x.s !== s)); }; cs.forEach(c => quitar(curso, k2(c, s.dia))); ds.forEach(d => { quitar(doc, k2(d, s.dia)); cargaDia.set(k2(d, s.dia), (cargaDia.get(k2(d, s.dia)) || 0) - (s.len || 1)); }); es.forEach(e => quitar(sala, k2(e, s.dia))); if (u) udia.set(k2(u.key, s.dia), (udia.get(k2(u.key, s.dia)) || 0) - 1); }
    };
    base.forEach(s => registrar(s, s.u ? this.unidad(s.u) : null));
    const libre = (u, dia, p, len, estricto) => {
      const pp = per(u.cursos[0]); if (!pp[p] || !pp[p + len - 1]) return null;
      for (let k = 0; k + 1 < len; k++) if (pp[p + k].fin !== pp[p + k + 1].ini) return null;
      if (len === 2 && !pares(u.jornada).has(p)) return null;
      const ini = pp[p].ini, fin = pp[p + len - 1].fin; const bloq = [];
      for (const c of u.cursos) {
        const cu = Q.curso(c); const m = cu?.mascara || [];
        for (let k = 0; k < len; k++) if (m.includes(`${dia}-${p + k}`)) return null;
        for (const it of curso.get(k2(c, dia)) || []) if (it.ini < fin && ini < it.fin) bloq.push(it.s);
      }
      for (const d of u.docentes) {
        for (const it of doc.get(k2(d, dia)) || []) if (it.ini < fin && ini < it.fin) bloq.push(it.s);
        for (const a of act.get(String(d)) || []) if (a.dia === dia && a.ini < fin && ini < a.fin) return null;
      }
      for (const e of u.espacios) { const cap = Math.max(1, num(Q.espacio(e)?.capacidad) || 1); const l = (sala.get(k2(e, dia)) || []).filter(it => it.ini < fin && ini < it.fin); if (l.length >= cap) l.forEach(it => bloq.push(it.s)); }
      if (estricto && (udia.get(k2(u.key, dia)) || 0) > 0) return null;
      return { ini, fin, bloq: [...new Set(bloq)] };
    };
    const costo = (u, dia, p, len) => {
      let c = p * 0.6 + Math.random() * 0.8;
      u.docentes.forEach(d => { const carga = cargaDia.get(k2(d, dia)) || 0; c += carga * 0.25; const l = doc.get(k2(d, dia)) || []; if (l.length) { const pp = per(u.cursos[0]); const ini = pp[p].ini, fin = pp[p + len - 1].fin; const cerca = l.some(it => Math.abs(it.fin - ini) <= 15 || Math.abs(fin - it.ini) <= 15); c += cerca ? -1.2 : 0.8; } });
      if (len === 1 && pares(u.jornada).has(p)) c += 0.7; // evita partir un par libre
      if (len === 1 && p > 0 && !pares(u.jornada).has(p - 1) && pares(u.jornada).has(p)) c += 0;
      return c;
    };
    const nuevas = []; const sinLugar = []; let costoTotal = 0;
    const ubicar = (t) => {
      const u = t.u; const nP = per(u.cursos[0]).length; const sesionesU = this.partir(u.horas, u.bloque).length;
      for (const estricto of (sesionesU <= 5 ? [true, false] : [false])) {
        let mejor = null;
        for (let dia = 0; dia < 5; dia++) for (let p = 0; p < nP; p++) {
          const r = libre(u, dia, p, t.len, estricto); if (!r || r.bloq.length) continue;
          const c = costo(u, dia, p, t.len); if (!mejor || c < mejor.c) mejor = { dia, p, c };
        }
        if (mejor) { const s = { id: newId('S'), u: u.key, dia: mejor.dia, p: mejor.p, len: t.len }; registrar(s, u); nuevas.push(s); costoTotal += mejor.c + (estricto ? 0 : 3); return true; }
      }
      // reparación: sacar un bloque nuevo (no fijo, no previo) que estorba y reubicarlo en otro lugar
      for (let dia = 0; dia < 5; dia++) for (let p = 0; p < nP; p++) {
        const r = libre(u, dia, p, t.len, false); if (!r || r.bloq.length !== 1) continue;
        const otro = r.bloq[0]; if (!nuevas.includes(otro)) continue;
        const uo = this.unidad(otro.u); registrar(otro, uo, -1);
        const r2 = libre(u, dia, p, t.len, false);
        if (r2 && !r2.bloq.length) {
          const s = { id: newId('S'), u: u.key, dia, p, len: t.len }; registrar(s, u);
          let ok = null; const nPo = per(uo.cursos[0]).length;
          for (let d2 = 0; d2 < 5 && !ok; d2++) for (let p2 = 0; p2 < nPo && !ok; p2++) { const r3 = libre(uo, d2, p2, otro.len, false); if (r3 && !r3.bloq.length) ok = { d2, p2 }; }
          if (ok) { otro.dia = ok.d2; otro.p = ok.p2; registrar(otro, uo); nuevas.push(s); costoTotal += 5; return true; }
          registrar(s, u, -1);
        }
        registrar(otro, uo);
      }
      return false;
    };
    tareas.forEach(t => { if (!ubicar(t)) sinLugar.push(t); });
    return { nuevas, sinLugar, faltan: sinLugar.reduce((s, t) => s + t.len, 0), costo: costoTotal };
  },

  progreso(txt) {
    let b = el('pl-progreso');
    if (txt === null) { b?.remove(); return () => {}; }
    if (!b) { b = document.createElement('div'); b.id = 'pl-progreso'; b.className = 'pl-progreso'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    b.innerHTML = `<div class="spinner" aria-hidden="true"></div><p>${esc(txt)}</p>`;
    return t => { if (t === null) b.remove(); else { const p = b.querySelector('p'); if (p) p.textContent = t; } };
  },

  // =================================================================
  // OCUPACIÓN DE ESPACIOS
  // =================================================================
  vista_espacios() {
    const sedes = Q.sedes();
    const fSede = S.filtro.sedeOcu || '';
    const esp = fSede ? Q.espaciosDeSede(fSede) : Q.espacios();
    if (!S.sel.espacio || !esp.some(x => same(x.id, S.sel.espacio))) S.sel.espacio = esp[0]?.id;
    const e = Q.espacio(S.sel.espacio);
    const items = [];
    S.sesiones.forEach(s => { const u = s.u ? this.unidad(s.u) : null; if (!u || !u.espacios.includes(String(e?.id))) return; const iv = this.intervalo(s); if (iv) items.push({ dia: s.dia, ...iv, texto: `${this.resumirCursos(u.cursos)}\n${u.etiqueta}`, s }); });
    const propios = S.cursos.filter(c => same(c.sala, e?.id));
    const usoTot = items.reduce((t, i) => t + (i.fin - i.ini), 0) / 45;
    return `<header class="page__head"><div><h1>Ocupación de espacios</h1><p class="lede">Qué curso está en cada sala y recinto, bloque por bloque y por sede. Sirve para detectar salas compartidas entre jornadas.</p></div></header>
      <section class="panel"><div class="toolbar">
      ${sedes.length > 1 ? `<select class="input" onchange="S.filtro.sedeOcu=this.value; S.sel.espacio=''; P.render()" aria-label="Sede"><option value="">Todas las sedes</option>${options(sedes.map(sd => [sd.id, sd.nombre]), fSede)}</select>` : ''}
      <select class="input" onchange="S.sel.espacio=this.value; P.render()" aria-label="Espacio">${esp.map(x => `<option value="${esc(x.id)}" ${same(x.id, e?.id) ? 'selected' : ''}>${esc(x.nombre)} · ${esc(Q.nombreSede(x.sede))} (${esc((TIPOS_SALA.find(t => t[0] === x.tipo) || ['', x.tipo])[1])})</option>`).join('')}</select>
      <div class="chips">${chip(Q.nombreSede(e?.sede), 'neutral')}${chip(`Capacidad: ${e?.capacidad || 1} curso(s) a la vez`)}${chip(`Uso: ${fmtN(usoTot, 0)} h pedagógicas por semana`, 'ink')}${propios.length ? chip('Sala de ' + propios.map(c => c.nombre).join(', '), 'conv') : ''}</div></div>
      ${this.grillaTiempo(items, { vacio: 'Libre' })}</section>
      <section class="panel"><h2>${ico('layout-grid')}Resumen de espacios${fSede ? ' · ' + esc(Q.nombreSede(fSede)) : ''}</h2><div class="table-wrap"><table class="table table--dense"><thead><tr><th>Espacio</th><th>Sede</th><th>Tipo</th><th>Cursos que la tienen como sala</th>${DIAS_C.map(d => `<th class="t-num">${d}</th>`).join('')}<th class="t-num">Total</th></tr></thead><tbody>
      ${esp.map(x => { const porDia = [0, 0, 0, 0, 0]; S.sesiones.forEach(s => { const u = s.u ? this.unidad(s.u) : null; if (u && u.espacios.includes(String(x.id))) porDia[s.dia] += s.len || 1; }); return `<tr><td><button class="link-btn" onclick="S.sel.espacio='${esc(x.id)}'; P.render()">${esc(x.nombre)}</button></td><td class="small">${esc(Q.nombreSede(x.sede))}</td><td class="small">${esc((TIPOS_SALA.find(t => t[0] === x.tipo) || ['', x.tipo])[1])}</td><td class="small">${esc(S.cursos.filter(c => same(c.sala, x.id)).map(c => c.nombre).join(', ') || '—')}</td>${porDia.map(n => `<td class="t-num num">${n || ''}</td>`).join('')}<td class="t-num num"><strong>${porDia.reduce((a, b) => a + b, 0) || ''}</strong></td></tr>`; }).join('')}
      </tbody></table></div></section>`;
  },

  /** Grilla por horario real (minutos): filas = intervalos distintos, columnas = días. Para docentes y salas. */
  grillaTiempo(items, { vacio = '', claseItem = it => it.tipo || 'clase' } = {}) {
    if (!items.length) return empty('calendar-x', 'No hay bloques en este horario todavía.');
    const cortes = [...new Set(items.flatMap(i => [i.ini, i.fin]))].sort((a, b) => a - b);
    const filas = []; for (let i = 0; i + 1 < cortes.length; i++) filas.push([cortes[i], cortes[i + 1]]);
    const usadas = filas.filter(([a, b]) => items.some(i => i.ini < b && a < i.fin));
    let html = `<div class="table-wrap"><table class="pl-grid pl-grid--t"><thead><tr><th class="pl-grid__h">Hora</th>${DIAS.map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>`;
    const pinta = new Set();
    usadas.forEach(([a, b], fi) => {
      html += `<tr><th class="pl-grid__h num small">${fmtMin(a)}<br>${fmtMin(b)}</th>`;
      for (let d = 0; d < 5; d++) {
        if (pinta.has(`${d}-${fi}`)) continue;
        const aqui = items.filter(i => i.dia === d && i.ini < b && a < i.fin);
        if (!aqui.length) { html += `<td class="pl-cell pl-cell--v"><span class="pl-cell__d">${esc(vacio)}</span></td>`; continue; }
        // extender hacia abajo mientras sean los mismos ítems
        let span = 1; while (fi + span < usadas.length) { const [a2, b2] = usadas[fi + span]; const sig = items.filter(i => i.dia === d && i.ini < b2 && a2 < i.fin); if (sig.length === aqui.length && sig.every(x => aqui.includes(x))) { pinta.add(`${d}-${fi + span}`); span++; } else break; }
        const choque = aqui.filter(i => i.tipo === 'clase' || !i.tipo).length > 1 || (aqui.length > 1 && aqui.some(i => i.tipo === 'clase'));
        html += `<td rowspan="${span}" class="pl-cell pl-cell--s ${choque ? 'is-choque' : ''}" data-k="${esc(claseItem(aqui[0]))}">${aqui.map(i => `<span class="pl-cell__t prewrap">${esc(i.texto)}</span>${i.sala ? `<span class="pl-cell__d">${esc(i.sala)}</span>` : ''}`).join('<hr>')}</td>`;
      }
      html += '</tr>';
    });
    return html + '</tbody></table></div>';
  }
});
