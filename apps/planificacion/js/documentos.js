/*!
 * Planificación UTP · módulo de la Plataforma del Colegio Marina de Chile.
 */
'use strict';
// =====================================================================
// DOCUMENTOS: horario del docente (lectivo + no lectivo), entrega de carga,
// impresión y exportadores Excel (DOTACIÓN 2027, Horarios por curso,
// Entrega de carga 1 hoja/docente, Horario docente 1 hoja/docente formato VEGA).
// =====================================================================
const EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';

Object.assign(P, {
  // ===================================================================
  // ELEMENTOS COMUNES DE LOS DOCUMENTOS (mismo estilo .doc de la plataforma)
  // ===================================================================
  docEncabezado() {
    const c = DB.cfg();
    return `<table class="doc-header"><tr><td class="doc-header__l"><img src="../escudo.png" alt="" onerror="this.remove()"></td>
      <td class="doc-header__c"><h2>${esc(c.colegio)}</h2><p>RBD ${esc(c.rbd)} · ${esc(c.comuna)}</p><p>Unidad Técnico Pedagógica</p></td>
      <td class="doc-header__r"></td></tr></table>`;
  },
  selectorDocente(vista) {
    const docs = Q.docentes();
    if (!S.sel.docente || !Q.docente(S.sel.docente)) S.sel.docente = docs[0]?.id || '';
    const i = docs.findIndex(d => same(d.id, S.sel.docente));
    return `<div class="row-actions"><button class="icon-btn" aria-label="Anterior" ${i <= 0 ? 'disabled' : ''} onclick="S.sel.docente='${esc(docs[i - 1]?.id || '')}'; P.render()">${ico('chevron-left')}</button>
      <select class="input" aria-label="Docente" onchange="S.sel.docente=this.value; P.render()">${docs.map(d => `<option value="${esc(d.id)}" ${same(d.id, S.sel.docente) ? 'selected' : ''}>${esc(d.nombre || d.codigo)}${d.vacante ? ' (vacante)' : ''}</option>`).join('')}</select>
      <button class="icon-btn" aria-label="Siguiente" ${i < 0 || i >= docs.length - 1 ? 'disabled' : ''} onclick="S.sel.docente='${esc(docs[i + 1]?.id || '')}'; P.render()">${ico('chevron-right')}</button></div>`;
  },
  tablaContrato(d) {
    const h = d.horas || {}; const f = k => num(h[k]);
    const fila = (t, k) => `<tr><th>${t}</th><td>${fmtN(f(k + 'Tit')) || ''}</td><td>${fmtN(f(k + 'Cta')) || ''}</td><td><strong>${fmtN(f(k + 'Tit') + f(k + 'Cta')) || ''}</strong></td></tr>`;
    return `<table class="doc-table doc-table--center pl-doc-contrato"><thead><tr><th>Horas de contrato</th><th>Titular</th><th>Contrata</th><th>Total</th></tr></thead><tbody>
      ${fila('S.R. (subvención regular)', 'sr')}${fila('SEP', 'sep')}${fila('PIE', 'pie')}
      <tr><th>Total</th><td>${fmtN(f('srTit') + f('sepTit') + f('pieTit'))}</td><td>${fmtN(f('srCta') + f('sepCta') + f('pieCta'))}</td><td><strong>${fmtN(Q.contrato(d))}</strong></td></tr>
      ${d.contratoAnterior !== undefined ? `<tr><th>Contrato ${esc(S.anio - 1)}</th><td colspan="2"></td><td>${fmtN(d.contratoAnterior)}${Q.contrato(d) !== num(d.contratoAnterior) ? ` (${Q.contrato(d) > num(d.contratoAnterior) ? '+' : ''}${fmtN(Q.contrato(d) - num(d.contratoAnterior))})` : ''}</td></tr>` : ''}
      ${num(d.sepFunciones) ? `<tr><th>Horas SEP (dotación)</th><td colspan="2"></td><td>${fmtN(d.sepFunciones)}</td></tr>` : ''}</tbody></table>`;
  },
  /** Muestra un documento (o varios) solo para imprimir o guardar como PDF desde el navegador. */
  imprimir(html, titulo = 'Documento', opts = {}) {
    let box = el('pl-print');
    if (!box) { box = document.createElement('div'); box.id = 'pl-print'; document.body.appendChild(box); }
    box.innerHTML = html;
    let st = el('pl-print-page');
    if (st) st.remove();
    if (opts.oficio) {
      st = document.createElement('style');
      st.id = 'pl-print-page';
      st.textContent = '@page { size: 33cm 21.6cm; margin: 0.7cm; }';
      document.head.appendChild(st);
    }
    const t = document.title; document.title = titulo;
    document.body.classList.add('is-printing');
    const fin = () => { document.body.classList.remove('is-printing'); box.innerHTML = ''; document.title = t; el('pl-print-page')?.remove(); window.removeEventListener('afterprint', fin); };
    window.addEventListener('afterprint', fin);
    const imgs = [...box.querySelectorAll('img')].filter(i => !i.complete);
    Promise.all(imgs.map(i => new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 1500); }))).then(() => setTimeout(() => window.print(), 50));
  },

  /** Hoja oficio horizontal con la matriz de asignación (SR) de un ciclo completo (o franjas/electivos). */
  docAsignacionCiclo(ciclo) {
    const cfg = DB.cfg();
    const fecha = fmtFecha(hoy());
    if (ciclo === 'Franjas y electivos') {
      const fr = new Map(); S.asignaciones.filter(a => a.franja).forEach(a => { if (!fr.has(a.franja)) fr.set(a.franja, []); fr.get(a.franja).push(a); });
      const bloques = [...fr.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true })).map(([nombre, xs]) => `
        <h4 class="doc-h">${esc(nombre)} · ${esc(this.resumirCursos([...new Set(xs.flatMap(a => this.cursosDe(a)))]))}</h4>
        <table class="doc-table pl-oficio-tbl"><thead><tr><th>Electivo / Asignatura</th><th>Docente</th><th class="num" style="width:8%">Horas</th><th>Sala</th><th>Cursos</th></tr></thead><tbody>
          ${xs.map(a => `<tr><td>${esc(a.nombre || Q.asig(a.asignatura)?.nombre || a.asignatura)}</td><td>${esc(Q.nombreDoc(a.docente))}</td><td class="num">${fmtN(a.horas)}</td><td>${esc(Q.espacio(a.espacio)?.nombre || '')}</td><td>${esc(this.resumirCursos(this.cursosDe(a)))}</td></tr>`).join('')}
        </tbody></table>`).join('');
      return `<article class="doc pl-doc pl-doc--oficio">
        <header class="pl-oficio-head"><div><strong>${esc(cfg.colegio || 'Colegio Marina de Chile')}</strong> · UTP</div><div><strong>Asignación ${esc(cfg.anio)} · Franjas y electivos</strong></div><div>${esc(fecha)}</div></header>
        ${bloques || '<p class="doc-empty">Sin franjas registradas.</p>'}</article>`;
    }
    const cursos = Q.cursos().filter(c => c.ciclo === ciclo);
    const ids = new Set(cursos.map(c => String(c.id)));
    const delCiclo = S.asignaciones.filter(a => a.asignatura !== 'pie' && this.cursosDe(a).length === 1 && ids.has(this.cursosDe(a)[0]));
    const usadas = new Set(delCiclo.map(a => a.asignatura));
    const cols = Q.asignaturas().filter(a => usadas.has(a.id));
    const franjasCurso = c => S.asignaciones.filter(a => a.franja && this.cursosDe(a).includes(String(c)));
    const tieneFranjas = cursos.some(c => franjasCurso(c.id).length > 0);
    return `<article class="doc pl-doc pl-doc--oficio">
      <header class="pl-oficio-head"><div><strong>${esc(cfg.colegio || 'Colegio Marina de Chile')}</strong> · UTP</div><div><strong>Asignación de profesores ${esc(cfg.anio)} · ${esc(ciclo)}</strong></div><div>${esc(fecha)}</div></header>
      <table class="doc-table pl-oficio-tbl">
        <thead><tr><th>Curso</th>${cols.map(a => `<th>${esc(a.corto || a.nombre)}</th>`).join('')}${tieneFranjas ? '<th>Franjas</th>' : ''}<th class="num">Tot.</th><th class="num">Plan</th></tr></thead>
        <tbody>
          ${cursos.map(c => {
            const mis = delCiclo.filter(a => same(this.cursosDe(a)[0], c.id));
            const fr = franjasCurso(c.id);
            const frNoms = [...new Set(fr.map(a => a.franja))];
            const frH = frNoms.reduce((s, f) => s + (this.unidad('F:' + f)?.horas || 0), 0);
            const tot = mis.filter(a => !a.franja).reduce((s, a) => s + num(a.horas), 0) + frH;
            return `<tr><th class="pl-oficio-cur">${esc(c.nombre)}</th>${cols.map(col => {
              const xs = mis.filter(a => a.asignatura === col.id);
              const txt = xs.map(a => {
                const doc = Q.codDoc(a.docente) || 'SIN DOC.';
                const tag = a.tipo && a.tipo !== 'SR' ? ` ${a.tipo}` : '';
                const det = a.nombre ? ` (${a.nombre})` : '';
                return `<div class="${!a.docente ? 'is-sin' : ''}"><strong>${esc(doc)}</strong> ${fmtN(a.horas)}${esc(tag)}${esc(det)}</div>`;
              }).join('');
              return `<td>${txt}</td>`;
            }).join('')}${tieneFranjas ? `<td>${esc(frNoms.join(', '))}</td>` : ''}<td class="num"><strong>${fmtN(tot)}</strong></td><td class="num">${fmtN(c.horasPlan || 0)}</td></tr>`;
          }).join('')}
          <tr class="pl-oficio-tot"><th>Total</th>${cols.map(col => `<th class="num">${fmtN(delCiclo.filter(a => a.asignatura === col.id).reduce((s, a) => s + num(a.horas), 0))}</th>`).join('')}${tieneFranjas ? '<th></th>' : ''}<th class="num">${fmtN(delCiclo.reduce((s, a) => s + num(a.horas), 0))}</th><th></th></tr>
        </tbody>
      </table>
      <footer class="pl-prop-foot">Fecha: ${esc(fecha)} · Información propuesta sujeta a modificaciones.</footer>
    </article>`;
  },
  imprimirAsignacionCiclo(ciclo) {
    if (!S.cursos.length) return toast('No hay cursos registrados.', 'error');
    this.imprimir(this.docAsignacionCiclo(ciclo), `Asignación ${DB.cfg().anio} - ${ciclo}`, { oficio: true });
  },
  imprimirAsignacionTodos() {
    const ciclos = [...new Set(Q.cursos().map(c => c.ciclo))];
    if (!ciclos.length) return toast('No hay ciclos para imprimir.', 'error');
    const html = ciclos.map(c => this.docAsignacionCiclo(c)).join('');
    this.imprimir(html, `Asignación ${DB.cfg().anio} por ciclo`, { oficio: true });
  },

  /** Planilla imprimible de Docentes y carga (respeta el filtro activo en pantalla). */
  docDocentesCarga() {
    const cfg = DB.cfg();
    const fecha = fmtFecha(hoy());
    const f = S.filtro.doc || { q: '', est: '' };
    const q = norm(f.q);
    let lista = Q.docentes().map(d => {
      const c = this.cargaDocente(d.id);
      const req = c.aula ? contratoDeAula(c.aula) : 0;
      const excede = c.aula > 0 && req === null;
      return { d, c, req: excede ? Math.ceil(c.crono) : (req || 0), excede };
    });
    if (q) lista = lista.filter(x => norm(`${x.d.nombre} ${x.d.codigo} ${x.d.depto} ${x.d.ciclo}`).includes(q));
    if (f.est === 'sobre') lista = lista.filter(x => x.c.contrato && x.c.aula > x.c.max);
    if (f.est === 'bajo') lista = lista.filter(x => x.c.aula < x.c.max);
    if (f.est === 'vacante') lista = lista.filter(x => x.d.vacante);
    if (f.est === 'sin') lista = lista.filter(x => !x.c.aula);
    const filtrosTxt = [];
    const estNom = { sobre: 'Sobre el máximo', bajo: 'Con horas disponibles', sin: 'Sin horas de aula', vacante: 'Vacantes' }[f.est];
    if (estNom) filtrosTxt.push(estNom);
    if (f.q) filtrosTxt.push(`"${f.q}"`);
    const estTxt = x => x.d.vacante ? 'Vacante' : !x.c.contrato ? 'Sin contrato' : x.c.aula > x.c.max ? `+${fmtN(-x.c.dif)} sobre` : x.c.dif > 0 ? `${fmtN(x.c.dif)} disp.` : 'OK';
    const sum = fn => lista.reduce((t, x) => t + num(fn(x)), 0);
    return `<article class="doc pl-doc pl-doc--oficio">
      <header class="pl-oficio-head">
        <div><strong>${esc(cfg.colegio || 'Colegio Marina de Chile')}</strong> · UTP</div>
        <div><strong>Docentes y carga ${esc(cfg.anio)}${filtrosTxt.length ? ' · ' + esc(filtrosTxt.join(' · ')) : ''}</strong> (${lista.length})</div>
        <div>${esc(fecha)}</div>
      </header>
      <table class="doc-table pl-oficio-tbl">
        <thead><tr>
          <th class="num" style="width:3%">#</th><th>Docente</th>
          <th class="num">Hrs. Ped.</th><th class="num">Req. SR</th>
          <th class="num">SR</th><th class="num">SEP</th><th class="num">PIE</th><th class="num">Total</th>
          <th>Depto. · ciclo</th><th>Jefatura ${esc(cfg.anio)}</th><th>Estado</th>
        </tr></thead>
        <tbody>
          ${lista.map((x, i) => `<tr>
            <td class="num">${i + 1}</td>
            <td><strong>${esc(x.d.nombre || x.d.codigo)}</strong></td>
            <td class="num"><strong>${fmtN(x.c.aula)}</strong></td>
            <td class="num ${x.excede ? 'is-sin' : ''}">${x.req ? (x.excede ? `>${fmtN(x.req)}` : fmtN(x.req)) : ''}</td>
            <td class="num">${fmtN(Q.contratoTipo(x.d, 'SR')) || ''}</td>
            <td class="num">${fmtN(Q.contratoTipo(x.d, 'SEP')) || ''}</td>
            <td class="num">${fmtN(Q.contratoTipo(x.d, 'PIE')) || ''}</td>
            <td class="num"><strong>${fmtN(x.c.contrato)}</strong></td>
            <td>${esc([x.d.depto, x.d.ciclo].filter(Boolean).join(' · '))}</td>
            <td>${esc(Q.jefatura(x.d.id))}</td>
            <td class="${x.c.contrato && x.c.aula > x.c.max ? 'is-sin' : ''}">${esc(estTxt(x))}</td>
          </tr>`).join('')}
          <tr class="pl-oficio-tot">
            <th colspan="2" style="text-align:right">Total (${lista.length} docentes)</th>
            <th class="num">${fmtN(sum(x => x.c.aula))}</th>
            <th class="num">${fmtN(sum(x => x.req))}</th>
            <th class="num">${fmtN(sum(x => Q.contratoTipo(x.d, 'SR')))}</th>
            <th class="num">${fmtN(sum(x => Q.contratoTipo(x.d, 'SEP')))}</th>
            <th class="num">${fmtN(sum(x => Q.contratoTipo(x.d, 'PIE')))}</th>
            <th class="num">${fmtN(sum(x => x.c.contrato))}</th>
            <th colspan="3"></th>
          </tr>
        </tbody>
      </table>
      <footer class="pl-prop-foot">Fecha: ${esc(fecha)} · Información propuesta sujeta a modificaciones.</footer>
    </article>`;
  },
  imprimirDocentesCarga() {
    if (!S.docentes.length) return toast('No hay docentes para imprimir.', 'error');
    this.imprimir(this.docDocentesCarga(), `Docentes y carga ${DB.cfg().anio}`, { oficio: true });
  },

  // ===================================================================
  // HORARIO DEL DOCENTE (lectivo + bloques no lectivos + colación)
  // ===================================================================
  vista_docente() {
    if (!S.docentes.length) return `<header class="page__head"><div><h1>Horario del docente</h1></div></header><section class="panel">${empty('contact', 'Importe la DOTACIÓN o agregue docentes primero.')}</section>`;
    const sel = this.selectorDocente('docente'); const d = Q.docente(S.sel.docente);
    const an = this.analizar(); const choques = an.choques.filter(c => c.msg.includes(Q.nombreDoc(d.id)));
    const misBloques = this.bloquesDocDe(d.id);
    return `<header class="page__head"><div><h1>Horario del docente</h1><p class="lede">Formato "Horarios de docentes": horas de contrato, distribución 65/35, clases, bloques no lectivos (preparación, colaboración, colación) y cálculo de entrada, salida y horas trabajadas.</p></div>
      <div class="row-actions"><button class="btn" onclick="P.imprimir(P.docHorario(S.sel.docente), 'Horario ' + Q.nombreDoc(S.sel.docente))">${ico('printer')}Imprimir</button><button class="btn" onclick="P.imprimirTodos('horario')">${ico('printer')}Imprimir todos</button><button class="btn btn--primary" onclick="P.exportarHorariosDocentes()">${ico('file-spreadsheet')}Exportar Excel (1 hoja/docente)</button></div></header>
      <section class="panel"><div class="toolbar">${sel}<div class="row-actions">
        <button class="btn btn--sm btn--primary" onclick="P.editarBloqueDoc('${esc(d.id)}', '')">${ico('plus')}Bloque no lectivo / colación</button>
        <button class="btn btn--sm" onclick="P.autocompletarDocente('${esc(d.id)}')">${ico('sparkles')}Autocompletar no lectivas</button>
        <button class="btn btn--sm" onclick="P.editarDocente('${esc(d.id)}')">${ico('pencil')}Editar docente</button>
        <button class="btn btn--sm" onclick="P.ir('entrega')">${ico('file-signature')}Entrega de carga</button></div></div>
        ${choques.length ? `<ul class="pl-lista pl-lista--alerta">${choques.map(c => `<li>${chip(c.tipo, 'proto')} ${esc(c.msg)}</li>`).join('')}</ul>` : ''}
        ${misBloques.length ? `<div class="subpanel" style="margin-bottom:0.75rem"><div class="panel__head"><strong class="small">Bloques no lectivos individuales (${misBloques.length})</strong><button class="btn btn--sm btn--ghost" onclick="P.limpiarBloquesDoc('${esc(d.id)}')">${ico('eraser')}Limpiar todos</button></div>
          <div class="chips">${misBloques.map(b => `<span class="chip" data-tone="warn">${esc(DIAS_C[b.dia])} ${esc(b.ini)}–${esc(b.fin)} · ${esc(b.titulo || (TIPOS_BLOQUE_DOC.find(t => t[0] === b.tipo)?.[1] || b.tipo))} <button type="button" class="icon-btn icon-btn--sm" aria-label="Editar" onclick="P.editarBloqueDoc('${esc(d.id)}','${esc(b.id)}')">${ico('pencil')}</button><button type="button" class="icon-btn icon-btn--sm" aria-label="Quitar" onclick="DB.remove('bloquesDoc','${esc(b.id)}'); P.render()">${ico('x')}</button></span>`).join('')}</div></div>` : ''}
        <div class="pl-doc-wrap">${this.docHorario(d.id)}</div></section>`;
  },

  editarBloqueDoc(docId, id = '') {
    const b = id ? DB.get('bloquesDoc', id) : { docente: docId, dia: 0, ini: '13:30', fin: '14:00', tipo: 'NOLECT', titulo: 'Preparación', sala: '' };
    if (!b) return;
    ui.modal({
      title: id ? 'Editar bloque no lectivo' : `Nuevo bloque · ${Q.nombreDoc(docId)}`,
      body: `<div class="grid-2">
        ${field('Tipo de bloque (compatible con Gestión)', `<select class="input" id="bd-tipo" onchange="const t=TIPOS_BLOQUE_DOC.find(x=>x[0]===this.value); if(t && !el('bd-tit').dataset.edit) el('bd-tit').value=t[1];">${options(TIPOS_BLOQUE_DOC, b.tipo || 'NOLECT')}</select>`)}
        ${field('Etiqueta', `<input class="input" id="bd-tit" value="${esc(b.titulo || '')}" oninput="this.dataset.edit='1'" placeholder="Ej.: Preparación, Colación, Colaborativo PIE">`)}
        ${field('Día', `<select class="input" id="bd-dia">${DIAS.map((d, i) => `<option value="${i}" ${+b.dia === i ? 'selected' : ''}>${d}</option>`).join('')}${id ? '' : '<option value="todos">Lunes a Viernes</option>'}</select>`)}
        ${field('Sala / espacio (opcional)', `<select class="input" id="bd-sala"><option value="">—</option>${options(Q.espacios().map(e => [e.id, e.nombre]), b.sala || '')}</select>`)}
        ${field('Inicio', `<input type="time" class="input num" id="bd-ini" value="${esc(b.ini || '13:30')}">`)}
        ${field('Término', `<input type="time" class="input num" id="bd-fin" value="${esc(b.fin || '14:00')}">`)}</div>`,
      onOk: () => {
        const ini = el('bd-ini').value, fin = el('bd-fin').value;
        if (!ini || !fin || toMin(fin) <= toMin(ini)) throw new Error('La hora de término debe ser posterior al inicio.');
        const tipo = el('bd-tipo').value;
        const titulo = el('bd-tit').value.trim() || (TIPOS_BLOQUE_DOC.find(t => t[0] === tipo)?.[1] || tipo);
        const sala = el('bd-sala').value;
        const diaVal = el('bd-dia').value;
        if (diaVal === 'todos') {
          DB.putMany('bloquesDoc', [0, 1, 2, 3, 4].map(dia => ({ id: newId('BD'), docente: String(docId), dia, ini, fin, tipo, titulo, sala })));
        } else {
          DB.put('bloquesDoc', { id: id || newId('BD'), docente: String(docId), dia: +diaVal, ini, fin, tipo, titulo, sala });
        }
        toast('Bloque guardado.'); this.render();
      }
    });
  },
  autocompletarDocente(docId) {
    const n = this.autocompletarNoLectivasDocente(docId);
    toast(n ? `Se agregaron ${n} bloques (colación / preparación / colaboración).` : 'No fue necesario agregar bloques (ya está cubierto o sin huecos).');
    this.render();
  },
  limpiarBloquesDoc(docId) {
    ui.confirm(`¿Quitar todos los bloques no lectivos individuales de ${Q.nombreDoc(docId)}?`, () => {
      DB.removeWhere('bloquesDoc', b => same(b.docente, docId));
      this.render();
    }, 'Limpiar');
  },

  docHorario(id) {
    const d = Q.docente(id); if (!d) return '';
    const c = this.cargaDocente(id); const nl = this.noLectivas(id); const cfg = DB.cfg();
    const items = this.horarioDocente(id);
    const clases = items.filter(i => i.tipo === 'clase');
    const minClases = clases.reduce((t, i) => t + (i.fin - i.ini), 0);
    const jor = this.resumenJornadaDocente(id);
    const ubicadasPed = Math.round(minClases / 45 * 10) / 10;
    return `<article class="doc pl-doc">${this.docEncabezado()}
      <h1 class="doc-title">HORARIO DOCENTE ${esc(cfg.anio)}</h1>
      <table class="doc-kv"><tr><th>Nombre</th><td colspan="3"><strong>${esc(d.nombre || d.codigo)}</strong></td></tr>
        <tr><th>RUT</th><td>${esc(d.rut || '')}</td><th>Departamento</th><td>${esc(d.depto || '')}</td></tr>
        <tr><th>Jefatura</th><td>${esc(Q.jefatura(id) || '—')}</td><th>Ciclo</th><td>${esc(d.ciclo || '')}</td></tr></table>
      <div class="pl-doc-cols">${this.tablaContrato(d)}
        <table class="doc-table pl-doc-nl"><thead><tr><th colspan="2">Distribución de la base ${cfg.baseNoLectivas === 'total' ? 'total' : 'S.R.'} (${fmtN(nl.base)} h)</th></tr></thead><tbody>
          <tr><td>Horas de clase (pedagógicas)</td><td class="num">${fmtN(nl.aulaPed)}</td></tr>
          <tr><td>Horas de clase (cronológicas)</td><td class="num">${fmtHM(nl.clasesMin)}</td></tr>
          <tr><td>Recreos</td><td class="num">${fmtHM(nl.recreoMin)}</td></tr>
          <tr><td>Preparación de la enseñanza (${esc(cfg.prepPct)} %)</td><td class="num">${fmtHM(nl.prepMin)}</td></tr>
          <tr><td>Trabajo colaborativo y otras (${esc(100 - num(cfg.prepPct))} %)</td><td class="num">${fmtHM(nl.colabMin)}</td></tr></tbody></table></div>
      <h4 class="doc-h">Horario semanal</h4>
      ${this.grillaTiempo(items, { vacio: '' })}
      <table class="doc-table doc-table--center pl-doc-asis"><thead><tr><th></th>${DIAS.map(x => `<th>${x}</th>`).join('')}<th>Semana</th></tr></thead><tbody>
        <tr><th>Entrada</th>${jor.dias.map(x => `<td>${x ? fmtMin(x.entrada) : ''}</td>`).join('')}<td></td></tr>
        <tr><th>Salida</th>${jor.dias.map(x => `<td>${x ? fmtMin(x.salida) : ''}</td>`).join('')}<td></td></tr>
        <tr><th>Colación</th>${jor.dias.map(x => `<td>${x && x.colIni != null ? `${fmtMin(x.colIni)}–${fmtMin(x.colFin)}` : ''}</td>`).join('')}<td>${jor.totalColacion ? fmtHM(jor.totalColacion) : '0:00'}</td></tr>
        <tr><th>Horas trabajadas</th>${jor.dias.map(x => `<td>${x ? fmtHM(x.trabajadas) : ''}</td>`).join('')}<td><strong>${fmtHM(jor.totalTrabajadas)}</strong></td></tr></tbody></table>
      <p class="pl-doc-nota">Horas de clase en el horario: ${fmtN(ubicadasPed)} de ${fmtN(c.aula)} pedagógicas asignadas. Contrato: ${fmtN(c.contrato)} h cronológicas (${fmtHM(c.contrato * 60)} semanales). ${ubicadasPed < c.aula ? 'Hay horas asignadas que todavía no están en el horario.' : ubicadasPed > c.aula ? 'El horario incluye franjas compartidas (por ejemplo, Artes/Música alternadas o electivos), por eso supera las horas asignadas.' : ''}</p>
      ${this.firmas(['Docente', cfg.firmaUtp])}</article>`;
  },
  firmas(lista) { return `<div class="pl-firmas">${lista.map(t => `<div><span class="pl-firmas__l"></span>${esc(t)}</div>`).join('')}</div>`; },

  imprimirTodos(tipo) {
    const docs = Q.docentes().filter(d => !d.vacante && (tipo === 'entrega' ? this.cargaDocente(d.id).lista.length : true));
    if (!docs.length) return toast('No hay docentes para imprimir.', 'error');
    const html = docs.map(d => tipo === 'entrega' ? this.docEntrega(d.id) : this.docHorario(d.id)).join('');
    this.imprimir(html, tipo === 'entrega' ? `Entrega de carga ${DB.cfg().anio}` : `Horarios docentes ${DB.cfg().anio}`);
  },

  // ===================================================================
  // ENTREGA DE CARGA (reemplaza la hoja "Docentes" de DOTACIÓN)
  // ===================================================================
  vista_entrega() {
    const t = S.filtro.ent = S.filtro.ent || 'doc';
    const tabs = `<div class="tabs" role="tablist">${[['doc', 'Documento por docente'], ['tabla', 'Planilla consolidada']].map(([k, l]) => `<button class="tab" role="tab" aria-selected="${t === k}" onclick="S.filtro.ent='${k}'; P.render()">${l}</button>`).join('')}</div>`;
    const head = `<header class="page__head"><div><h1>Entrega de carga horaria ${esc(DB.cfg().anio)}</h1><p class="lede">Reemplaza la última hoja de DOTACIÓN: se arma sola desde la base de dotación y se imprime o exporta en Excel con <strong>un profesor por hoja</strong> listo para firma.</p></div>
      <div class="row-actions"><button class="btn" onclick="P.imprimirTodos('entrega')">${ico('printer')}Imprimir todas</button><button class="btn" onclick="P.exportarEntrega()">${ico('table-2')}Excel consolidado</button><button class="btn btn--primary" onclick="P.exportarEntregaPorDocente()">${ico('file-spreadsheet')}Excel (1 hoja por docente)</button></div></header>`;
    if (!S.docentes.length) return head + `<section class="panel">${empty('file-signature', 'Importe la DOTACIÓN o agregue docentes primero.')}</section>`;
    if (t === 'tabla') {
      const filas = Q.docentes().map(d => ({ d, c: this.cargaDocente(d.id) }));
      return head + tabs + `<section class="panel"><div class="table-wrap pl-sticky-wrap"><table class="table table--dense pl-dense"><thead><tr><th>Docente</th><th class="t-num">Contrato</th><th class="t-num">Máx. aula</th><th class="t-num">Aula</th><th class="t-num">Crono</th><th class="t-num">Dif.</th><th>Asignación</th><th>Otras funciones</th></tr></thead><tbody>
        ${filas.map(({ d, c }) => `<tr class="${d.vacante ? 'is-muted' : ''}"><td><button class="link-btn" onclick="S.sel.docente='${esc(d.id)}'; S.filtro.ent='doc'; P.render()">${esc(d.nombre || d.codigo)}</button><span class="cell-sub">${esc(d.codigo || '')}${Q.jefatura(d.id) ? ' · Jefatura ' + esc(Q.jefatura(d.id)) : ''}</span></td>
          <td class="t-num num">${fmtN(c.contrato)}</td><td class="t-num num">${c.max}</td><td class="t-num num">${fmtN(c.aula)}</td><td class="t-num num">${fmtN(c.crono)}</td><td class="t-num num" ${c.dif < 0 ? 'data-level="high"' : ''}>${fmtN(c.dif)}</td>
          <td class="small">${c.lista.map(a => esc(this.textoAsignacion(a))).join('<br>')}</td><td class="small">${esc(d.otras || '')}</td></tr>`).join('')}</tbody></table></div></section>`;
    }
    const sel = this.selectorDocente('entrega'); const d = Q.docente(S.sel.docente);
    return head + tabs + `<section class="panel"><div class="toolbar">${sel}<div class="row-actions"><button class="btn btn--sm" onclick="P.editarDocente('${esc(d.id)}')">${ico('pencil')}Editar docente y otras funciones</button><button class="btn btn--sm" onclick="P.imprimir(P.docEntrega(S.sel.docente), 'Entrega de carga ' + Q.nombreDoc(S.sel.docente))">${ico('printer')}Imprimir</button></div></div>
      <div class="pl-doc-wrap">${this.docEntrega(d.id)}</div></section>`;
  },
  docEntrega(id) {
    const d = Q.docente(id); if (!d) return '';
    const cfg = DB.cfg(); const c = this.cargaDocente(id);
    const filas = [...c.lista].sort((a, b) => (Q.curso(this.cursosDe(a)[0])?.orden ?? 99) - (Q.curso(this.cursosDe(b)[0])?.orden ?? 99) || (Q.asig(a.asignatura)?.orden ?? 99) - (Q.asig(b.asignatura)?.orden ?? 99));
    const cursosTxt = a => { const cs = this.cursosDe(a); return cs.length > 2 ? this.resumirCursos(cs) : cs.map(x => Q.nombreCurso(x)).join(', '); };
    const asigTxt = a => { const base = Q.asig(a.asignatura)?.nombre || a.asignatura; return a.nombre ? `${base} · ${a.nombre}` : base; };
    const sr = Q.contratoTipo(d, 'SR'), sep = Q.contratoTipo(d, 'SEP'), pie = Q.contratoTipo(d, 'PIE');
    return `<article class="doc pl-doc pl-doc--propuesta">
      <header class="pl-prop-head">
        <p class="pl-prop-col">${esc(cfg.colegio || 'Colegio Marina de Chile')}</p>
        <p class="pl-prop-utp">UTP</p>
        <h1 class="pl-prop-title">Propuesta ${esc(cfg.anio)}</h1>
      </header>
      <table class="doc-kv pl-prop-kv">
        <tr><th>Nombre</th><td><strong>${esc(d.nombre || d.codigo)}</strong></td></tr>
        <tr><th>Correo</th><td>${esc(d.correo || '')}</td></tr>
        <tr><th>Ciclo</th><td>${esc(d.ciclo || '')}</td></tr>
      </table>
      <h4 class="doc-h">Horas</h4>
      <table class="doc-table pl-prop-horas">
        <thead><tr><th>Tipo</th><th class="num" style="width:24%">Total</th></tr></thead>
        <tbody>
          <tr><td>SR</td><td class="num">${fmtN(sr)}</td></tr>
          <tr><td>SEP</td><td class="num">${fmtN(sep)}</td></tr>
          <tr><td>PIE</td><td class="num">${fmtN(pie)}</td></tr>
          <tr><th>Total</th><th class="num">${fmtN(c.contrato)}</th></tr>
        </tbody>
      </table>
      <h4 class="doc-h">Horas lectivas</h4>
      <table class="doc-table">
        <thead><tr><th>Curso</th><th>Asignatura</th><th class="num" style="width:16%">Horas</th></tr></thead>
        <tbody>
          ${filas.length ? filas.map(a => `<tr><td>${esc(cursosTxt(a))}</td><td>${esc(asigTxt(a))}</td><td class="num"><strong>${fmtN(a.horas)}</strong></td></tr>`).join('') : '<tr><td colspan="3" class="doc-empty">Sin horas lectivas asignadas.</td></tr>'}
          <tr><th colspan="2" style="text-align:right">Total</th><th class="num">${fmtN(c.aula)}</th></tr>
        </tbody>
      </table>
      <footer class="pl-prop-foot">Fecha de entrega: ${esc(fmtFecha(hoy()))} · Esta es información propuesta y puede sufrir modificaciones.</footer>
    </article>`;
  },

  // ===================================================================
  // EXCEL (ExcelJS se carga solo cuando se necesita)
  // ===================================================================
  async excel() {
    if (window.ExcelJS) return window.ExcelJS;
    await new Promise((ok, err) => { const s = document.createElement('script'); s.src = EXCELJS_URL; s.onload = ok; s.onerror = () => err(new Error('No se pudo cargar el generador de Excel. Revise la conexión a internet.')); document.head.appendChild(s); });
    return window.ExcelJS;
  },
  async descargar(wb, nombre) {
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  },
  _xl: {
    borde: { top: { style: 'thin', color: { argb: 'FF9A9A9A' } }, left: { style: 'thin', color: { argb: 'FF9A9A9A' } }, bottom: { style: 'thin', color: { argb: 'FF9A9A9A' } }, right: { style: 'thin', color: { argb: 'FF9A9A9A' } } },
    relleno: argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } }),
    centro: { vertical: 'middle', horizontal: 'center', wrapText: true }
  },
  _nombreHojaUnico(base, usados) {
    const limpio = String(base || 'Hoja').replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Hoja';
    let nom = limpio, n = 2;
    while (usados.has(nom.toLowerCase())) { nom = `${limpio.slice(0, 25)} ${n++}`; }
    usados.add(nom.toLowerCase());
    return nom;
  },
  async _conExcel(txt, fn) {
    const pr = this.progreso(txt);
    try { const X = await this.excel(); await fn(X); } catch (e) { console.error(e); toast(e.message, 'error'); } finally { pr(null); }
  },

  /** Texto de una celda del horario de curso: franja ("Electivo 1") o asignatura (+ código docente en modo UTP). */
  textoCeldaCurso(s, cid, conDocente = true) {
    const u = s.u ? this.unidad(s.u) : null;
    if (!u) return s.etiqueta || '';
    if (u.franja) return u.franja;
    const mios = u.miembros.filter(m => this.cursosDe(m).includes(String(cid)));
    const asig = [...new Set(mios.map(m => m.nombre || Q.asig(m.asignatura)?.corto || ''))].join(' / ');
    if (!conDocente) return asig;
    const docs = [...new Set(mios.map(m => Q.codDoc(m.docente)).filter(Boolean))].join(' / ');
    return docs ? `${asig}\n${docs}` : asig;
  },
  nombreCursoExport(c) {
    if (c.id === 'PK') return 'PRE KINDER';
    if (c.id === 'K') return 'KINDER';
    const m = String(c.id).match(/^(\d)([BM])([A-Z])$/);
    return m ? `${m[1]}º ${m[2] === 'B' ? 'BÁSICO' : 'MEDIO'} ${m[3]}` : c.nombre.toUpperCase();
  },

  /**
   * Horarios por curso:
   * - modo 'utp': un bloque por curso en vertical con código docente (100% reimportable).
   * - modo 'oficial': formato "Horarios 2026 FINAL.xlsx" (hojas "1° a 4° Básicos", "5° a 8° Básicos", "1° a 4° Medios",
   *   cursos de a 2 lado a lado, recreos y almuerzos explícitos, sin códigos internos).
   */
  exportarHorariosCursos(modo = 'utp') {
    return this._conExcel(`Preparando horarios por curso (${modo === 'oficial' ? 'formato colegio' : 'UTP'})…`, async X => {
      const cfg = DB.cfg(); const wb = new X.Workbook(); wb.creator = 'Planificación ' + cfg.anio;
      const { borde, relleno, centro } = this._xl;
      const pintarCurso = (ws, c, r0, c0, conDoc) => {
        const per = this.periodosCurso(c.id);
        const sp = Q.espacio(c.sala);
        const salaTxt = sp ? (S.sedes.length > 1 ? `${sp.nombre} (${Q.nombreSede(sp.sede)})` : sp.nombre).toUpperCase() : '';
        let r = r0;
        ws.mergeCells(r, c0, r, c0 + 7);
        const t = ws.getCell(r, c0); t.value = `${cfg.colegio.toUpperCase()} - HORARIO DE CLASES ${cfg.anio}`; t.font = { bold: true, size: 11 }; t.alignment = centro; t.fill = relleno('FFE8EEF2'); r++;
        ws.mergeCells(r, c0, r, c0 + 2); ws.getCell(r, c0).value = 'P.Jefe: ' + (c.jefe ? Q.nombreDoc(c.jefe) : ''); ws.getCell(r, c0).font = { size: 9.5 };
        ws.mergeCells(r, c0 + 3, r, c0 + 5); ws.getCell(r, c0 + 3).value = this.nombreCursoExport(c); ws.getCell(r, c0 + 3).font = { bold: true, size: 11 }; ws.getCell(r, c0 + 3).alignment = centro;
        ws.mergeCells(r, c0 + 6, r, c0 + 7); ws.getCell(r, c0 + 6).value = salaTxt; ws.getCell(r, c0 + 6).alignment = { horizontal: 'right', vertical: 'middle' }; ws.getCell(r, c0 + 6).font = { bold: true, size: 9.5 };
        r++;
        ['H', 'Inicio', 'Término', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi'].forEach((v, k) => {
          const cell = ws.getCell(r, c0 + k); cell.value = v; cell.font = { bold: true, size: 9.5 }; cell.fill = relleno('FFD9E2EC'); cell.border = borde; cell.alignment = centro;
        }); r++;
        const grilla = per.map(() => DIAS.map(() => null));
        S.sesiones.forEach(s => { if (!this.cursosSesion(s).map(String).includes(String(c.id))) return; for (let k = 0; k < (s.len || 1); k++) if (grilla[s.p + k]) grilla[s.p + k][s.dia] = { s, primero: k === 0, len: s.len || 1 }; });
        const filaPorPeriodo = [];
        per.forEach((p, i) => {
          if (modo === 'oficial' && i > 0 && per[i - 1].fin < p.ini) {
            const pausa = p.ini - per[i - 1].fin;
            const etq = pausa >= 25 ? 'ALMUERZO / COLACIÓN' : 'RECREO';
            ws.getRow(r).height = 16;
            ws.getCell(r, c0 + 1).value = per[i - 1].fin / 1440; ws.getCell(r, c0 + 2).value = p.ini / 1440;
            [c0 + 1, c0 + 2].forEach(k => { ws.getCell(r, k).numFmt = 'h:mm'; });
            ws.mergeCells(r, c0 + 3, r, c0 + 7); ws.getCell(r, c0 + 3).value = etq;
            for (let k = 0; k < 8; k++) { const cell = ws.getCell(r, c0 + k); cell.fill = relleno('FFF2F4F7'); cell.font = { italic: true, size: 8.5, color: { argb: 'FF555555' } }; cell.border = borde; cell.alignment = centro; }
            r++;
          }
          filaPorPeriodo[i] = r;
          ws.getRow(r).height = conDoc ? 30 : 24;
          ws.getCell(r, c0).value = i + 1; ws.getCell(r, c0 + 1).value = p.ini / 1440; ws.getCell(r, c0 + 2).value = p.fin / 1440;
          [c0 + 1, c0 + 2].forEach(k => { ws.getCell(r, k).numFmt = 'h:mm'; });
          for (let d = 0; d < 5; d++) {
            const g = grilla[i][d]; const cell = ws.getCell(r, c0 + 3 + d);
            if (g) cell.value = this.textoCeldaCurso(g.s, c.id, conDoc);
            else if ((c.mascara || []).includes(`${d}-${i}`)) cell.fill = relleno('FFEDEDED');
          }
          for (let k = 0; k < 8; k++) { const cell = ws.getCell(r, c0 + k); cell.border = borde; cell.alignment = centro; if (!cell.font) cell.font = { size: 9 }; }
          r++;
        });
        // combinar bloques dobles (si no hay recreo entre medio)
        per.forEach((_, i) => {
          for (let d = 0; d < 5; d++) {
            const g = grilla[i][d];
            if (g && g.primero && g.len > 1 && i + g.len <= per.length) {
              const rA = filaPorPeriodo[i], rB = filaPorPeriodo[i + g.len - 1];
              if (rB - rA === g.len - 1) { try { ws.mergeCells(rA, c0 + 3 + d, rB, c0 + 3 + d); } catch (e) { /* solapado */ } }
            }
          }
        });
        return r + 1;
      };

      if (modo === 'oficial') {
        const grupos = [
          ['1° a 4° Básicos', c => c.ciclo === 'Parvularia' || c.ciclo === 'Primer ciclo'],
          ['5° a 8° Básicos', c => c.ciclo === 'Segundo ciclo'],
          ['1° a 4° Medios', c => c.ciclo === 'Media']
        ];
        grupos.forEach(([hojaNom, pred]) => {
          const lista = Q.cursos().filter(pred); if (!lista.length) return;
          const ws = wb.addWorksheet(hojaNom, { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 1 } });
          const wBloq = [{ width: 4 }, { width: 7 }, { width: 7 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 }];
          ws.columns = [...wBloq, { width: 3 }, ...wBloq];
          let r = 1;
          for (let i = 0; i < lista.length; i += 2) {
            const r1 = pintarCurso(ws, lista[i], r, 1, false);
            const r2 = lista[i + 1] ? pintarCurso(ws, lista[i + 1], r, 10, false) : r1;
            r = Math.max(r1, r2) + 1;
          }
        });
        await this.descargar(wb, `Horarios ${cfg.anio} (Oficial).xlsx`);
      } else {
        const ciclos = [...new Set(Q.cursos().map(c => c.ciclo))];
        ciclos.forEach(ciclo => {
          const ws = wb.addWorksheet(ciclo.slice(0, 31), { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 1 } });
          ws.columns = [{ width: 5 }, { width: 8 }, { width: 8 }, ...DIAS.map(() => ({ width: 20 }))];
          let r = 1;
          Q.cursos().filter(c => c.ciclo === ciclo).forEach(c => { r = pintarCurso(ws, c, r, 1, true) + 1; });
        });
        await this.descargar(wb, `Horarios por curso ${cfg.anio} (UTP).xlsx`);
      }
    });
  },

  /**
   * LIBRO 2 (1 profesor por hoja): Horario Docente en formato "VEGA SANCHEZ KIMENA YANET.xlsx".
   * Incluye ficha, tabla de contrato, cálculo 65/35, doble grilla Jornada Mañana y Jornada Tarde
   * (clases + bloques no lectivos + reuniones + recreos), y cuadro de Entrada, Salida, Colación y Horas Trabajadas.
   */
  exportarHorariosDocentes() {
    return this._conExcel('Preparando horarios de docentes (1 hoja por docente)…', async X => {
      const cfg = DB.cfg(); const wb = new X.Workbook(); wb.creator = 'Planificación ' + cfg.anio;
      const { borde, relleno, centro } = this._xl;
      const usados = new Set();
      const jM = S.jornadas.find(j => j.id === 'manana') || S.jornadas.find(j => j.id === 'jec') || S.jornadas[0];
      const jT = S.jornadas.find(j => j.id === 'tarde');
      const perM = (jM?.periodos || []).map(([a, b], i) => ({ n: i + 1, a, b, ini: toMin(a), fin: toMin(b) }));
      const perT = (jT?.periodos || []).map(([a, b], i) => ({ n: i + 1, a, b, ini: toMin(a), fin: toMin(b) }));

      Q.docentes().filter(d => !d.vacante).forEach(d => {
        const nombre = this._nombreHojaUnico(d.codigo || d.nombre || 'Docente', usados);
        const ws = wb.addWorksheet(nombre, { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, paperSize: 1 } });
        ws.columns = [{ width: 5 }, { width: 9 }, { width: 9 }, ...DIAS.map(() => ({ width: 20 }))];
        const c = this.cargaDocente(d.id), nl = this.noLectivas(d.id), jor = this.resumenJornadaDocente(d.id);
        const items = this.horarioDocente(d.id).filter(x => x.tipo !== 'bloqueo');

        // Título
        ws.mergeCells(1, 1, 1, 8);
        const tit = ws.getCell(1, 1);
        tit.value = `HORARIOS DE DOCENTES AÑO ESCOLAR ${cfg.anio}`;
        tit.font = { bold: true, size: 13 }; tit.alignment = centro; tit.fill = relleno('FFE8EEF2');

        // Ficha docente
        const kv = (r, l1, v1, l2, v2) => {
          ws.mergeCells(r, 1, r, 2); ws.getCell(r, 1).value = l1; ws.getCell(r, 1).font = { bold: true };
          if (l2 !== undefined) {
            ws.mergeCells(r, 3, r, 5); ws.getCell(r, 3).value = v1;
            ws.getCell(r, 6).value = l2; ws.getCell(r, 6).font = { bold: true };
            ws.mergeCells(r, 7, r, 8); ws.getCell(r, 7).value = v2;
          } else {
            ws.mergeCells(r, 3, r, 8); ws.getCell(r, 3).value = v1;
          }
          for (let k = 1; k <= 8; k++) ws.getCell(r, k).border = borde;
        };
        kv(3, 'Colegio', `${cfg.colegio || ''} · ${cfg.comuna || ''}`);
        kv(4, 'Nombre', d.nombre || d.codigo); ws.getCell(4, 3).font = { bold: true };
        kv(5, 'RUT', d.rut || '', 'Código', d.codigo || '');
        kv(6, 'Departamento', d.depto || '', 'Jefatura', Q.jefatura(d.id) || '—');

        // Contrato SR / SEP / PIE / TOTAL
        const filaHdr = (r, arr, cols) => {
          arr.forEach((v, i) => {
            const [c1, c2] = cols[i]; if (c2 > c1) ws.mergeCells(r, c1, r, c2);
            const cell = ws.getCell(r, c1); cell.value = v; cell.font = { bold: true, size: 9.5 }; cell.fill = relleno('FFD9E2EC'); cell.alignment = centro;
          });
          for (let k = 1; k <= 8; k++) ws.getCell(r, k).border = borde;
        };
        const filaVal = (r, arr, cols) => {
          arr.forEach((v, i) => {
            const [c1, c2] = cols[i]; if (c2 > c1) ws.mergeCells(r, c1, r, c2);
            const cell = ws.getCell(r, c1); cell.value = v; cell.alignment = centro;
          });
          for (let k = 1; k <= 8; k++) ws.getCell(r, k).border = borde;
        };
        const cols5 = [[1, 3], [4, 4], [5, 5], [6, 6], [7, 8]];
        filaHdr(8, ['Tipo Horas', 'S.R.', 'SEP', 'PIE', 'TOTAL'], cols5);
        filaVal(9, ['Horas Contrato', Q.contratoTipo(d, 'SR'), Q.contratoTipo(d, 'SEP'), Q.contratoTipo(d, 'PIE'), c.contrato], cols5);
        ws.getCell(9, 1).font = { bold: true }; ws.getCell(9, 7).font = { bold: true };

        // Distribución 65/35
        const cols5b = [[1, 2], [3, 4], [5, 5], [6, 6], [7, 8]];
        filaHdr(11, ['Horas Clases Ped.', 'Horas Clases', 'Recreo', 'Colaboración', 'Preparación'], cols5b);
        filaVal(12, [c.aula, fmtHM(nl.clasesMin), fmtHM(nl.recreoMin), fmtHM(nl.colabMin), fmtHM(nl.prepMin)], cols5b);

        // Helper para pintar grilla de una jornada (Mañana o Tarde)
        let r = 14;
        const pintarJornada = (titulo, periodos, minIni, minFin) => {
          const usadosAqui = items.filter(x => x.ini < minFin && x.fin > minIni);
          ws.mergeCells(r, 1, r, 8);
          const th = ws.getCell(r, 1); th.value = titulo; th.font = { bold: true, size: 10 }; th.alignment = centro; th.fill = relleno('FFE8EEF2'); th.border = borde; r++;
          ['H', 'DESDE', 'HASTA', ...DIAS.map(x => x.toUpperCase())].forEach((v, k) => {
            const cell = ws.getCell(r, k + 1); cell.value = v; cell.font = { bold: true, size: 9 }; cell.fill = relleno('FFD9E2EC'); cell.border = borde; cell.alignment = centro;
          }); r++;
          const filasOrden = [];
          periodos.forEach((p, idx) => {
            if (idx > 0 && periodos[idx - 1].fin < p.ini) {
              const pIni = periodos[idx - 1].fin, pFin = p.ini;
              const enPausa = usadosAqui.filter(x => x.ini < pFin && pIni < x.fin);
              filasOrden.push({ etq: '', ini: pIni, fin: pFin, pausaSolo: !enPausa.length, nombrePausa: (pFin - pIni) >= 25 ? 'COLACIÓN' : 'RECREO' });
            }
            filasOrden.push({ etq: `${p.n}°`, ini: p.ini, fin: p.fin, pausaSolo: false });
          });
          const rowRefs = [];
          filasOrden.forEach(fl => {
            if (fl.pausaSolo) {
              ws.getRow(r).height = 15;
              ws.getCell(r, 2).value = fl.ini / 1440; ws.getCell(r, 3).value = fl.fin / 1440;
              [2, 3].forEach(k => { ws.getCell(r, k).numFmt = 'h:mm'; });
              ws.mergeCells(r, 4, r, 8); ws.getCell(r, 4).value = fl.nombrePausa;
              for (let k = 1; k <= 8; k++) { const cell = ws.getCell(r, k); cell.fill = relleno('FFF2F4F7'); cell.font = { italic: true, size: 8, color: { argb: 'FF666666' } }; cell.border = borde; cell.alignment = centro; }
              rowRefs.push({ r, fl, pausaSolo: true });
              r++; return;
            }
            ws.getRow(r).height = 26;
            ws.getCell(r, 1).value = fl.etq;
            ws.getCell(r, 2).value = fl.ini / 1440; ws.getCell(r, 3).value = fl.fin / 1440;
            [2, 3].forEach(k => { ws.getCell(r, k).numFmt = 'h:mm'; });
            for (let dd = 0; dd < 5; dd++) {
              const aqui = usadosAqui.filter(x => x.dia === dd && x.ini < fl.fin && fl.ini < x.fin);
              const cell = ws.getCell(r, 4 + dd);
              if (aqui.length) {
                cell.value = aqui.map(x => x.texto + (x.sala ? `\n${x.sala}` : '')).join('\n—\n');
                if (aqui.some(x => /colacion/i.test(String(x.tipo || '')))) cell.fill = relleno('FFEAECEF');
                else if (aqui.some(x => x.tipo !== 'clase')) cell.fill = relleno('FFFFF4D6');
              }
            }
            for (let k = 1; k <= 8; k++) { const cell = ws.getCell(r, k); cell.border = borde; cell.alignment = centro; cell.font = { size: 8.5 }; }
            rowRefs.push({ r, fl, pausaSolo: false });
            r++;
          });
          // Combinar celdas iguales contiguas en la misma columna
          for (let dd = 0; dd < 5; dd++) {
            let i = 0;
            while (i < rowRefs.length) {
              if (rowRefs[i].pausaSolo) { i++; continue; }
              const v = ws.getCell(rowRefs[i].r, 4 + dd).value;
              let j = i;
              if (v) {
                while (j + 1 < rowRefs.length && !rowRefs[j + 1].pausaSolo && rowRefs[j + 1].r === rowRefs[j].r + 1 && ws.getCell(rowRefs[j + 1].r, 4 + dd).value === v) j++;
              }
              if (j > i) { try { ws.mergeCells(rowRefs[i].r, 4 + dd, rowRefs[j].r, 4 + dd); } catch (e) { /* ok */ } }
              i = j + 1;
            }
          }
          r++;
        };

        if (perM.length) pintarJornada('JORNADA MAÑANA', perM, 0, 14 * 60);
        if (perT.length) pintarJornada('JORNADA TARDE', perT, 14 * 60, 24 * 60);

        // Cuadro de Entrada, Salida, Colación y Horas Trabajadas (formato VEGA SANCHEZ)
        const filaPie = (eti, vals, bold = false) => {
          ws.mergeCells(r, 1, r, 3); ws.getCell(r, 1).value = eti; ws.getCell(r, 1).font = { bold: true, size: 9 };
          vals.forEach((v, k) => { const cell = ws.getCell(r, 4 + k); cell.value = v; if (bold) cell.font = { bold: true, size: 9 }; });
          for (let k = 1; k <= 8; k++) { ws.getCell(r, k).border = borde; ws.getCell(r, k).alignment = centro; }
          r++;
        };
        filaPie('Entrada', jor.dias.map(x => x ? fmtMin(x.entrada) : ''));
        filaPie('Salida', jor.dias.map(x => x ? fmtMin(x.salida) : ''));
        filaPie('Colación', jor.dias.map(x => x && x.colIni != null ? `${fmtMin(x.colIni)}–${fmtMin(x.colFin)}` : ''));
        filaPie('Horas Colación', jor.dias.map(x => x ? fmtHM(x.colacionMin) : ''));
        filaPie('Horas Trabajadas', jor.dias.map(x => x ? fmtHM(x.trabajadas) : ''), true);
        ws.mergeCells(r, 1, r, 3); ws.getCell(r, 1).value = 'Total Semanal / Contrato'; ws.getCell(r, 1).font = { bold: true, size: 9.5 };
        ws.mergeCells(r, 4, r, 8); ws.getCell(r, 4).value = `${fmtHM(jor.totalTrabajadas)} trabajadas  /  ${fmtN(c.contrato)} h contrato (${fmtHM(c.contrato * 60)})`; ws.getCell(r, 4).font = { bold: true, size: 9.5 };
        for (let k = 1; k <= 8; k++) { ws.getCell(r, k).border = borde; ws.getCell(r, k).alignment = centro; ws.getCell(r, k).fill = relleno('FFE8EEF2'); }
        r += 3;
        ws.mergeCells(r, 1, r, 4); ws.getCell(r, 1).value = '_______________________________\n' + (d.nombre || 'Docente'); ws.getCell(r, 1).alignment = centro;
        ws.mergeCells(r, 5, r, 8); ws.getCell(r, 5).value = '_______________________________\n' + (cfg.firmaUtp || 'Jefe/a de UTP'); ws.getCell(r, 5).alignment = centro;
        ws.getRow(r).height = 30;
      });
      if (!wb.worksheets.length) throw new Error('No hay docentes para exportar.');
      await this.descargar(wb, `Horarios Docentes ${cfg.anio} (1 hoja por docente).xlsx`);
    });
  },

  /**
   * LIBRO 1 (1 profesor por hoja): Entrega de Carga Horaria individual.
   * Pestaña inicial "Resumen" + 1 pestaña por docente lista para imprimir y firmar.
   */
  exportarEntregaPorDocente() {
    return this._conExcel('Preparando entrega de carga (1 hoja por docente)…', async X => {
      const cfg = DB.cfg(); const wb = new X.Workbook(); wb.creator = 'Planificación ' + cfg.anio;
      const { borde, relleno, centro } = this._xl;
      const docs = Q.docentes().filter(d => !d.vacante);
      if (!docs.length) throw new Error('No hay docentes activos para exportar.');

      // 1. Pestaña Resumen
      const wr = wb.addWorksheet('Resumen', { views: [{ state: 'frozen', ySplit: 1 }] });
      const colsR = [['Código', 'cod', 14], ['Nombre', 'nom', 32], ['Departamento', 'dep', 16], ['Jefatura', 'jef', 14], ['Contrato', 'con', 9], ['Máx. aula', 'max', 9], ['Aula', 'aula', 9], ['Crono', 'cro', 8], ['Dif.', 'dif', 8], ['Otras funciones', 'otr', 30]];
      wr.columns = colsR.map(([header, key, width]) => ({ header, key, width }));
      const hr = wr.getRow(1); hr.font = { bold: true }; hr.eachCell(cell => { cell.fill = relleno('FFE8EEF2'); cell.border = borde; });
      docs.forEach(d => {
        const c = this.cargaDocente(d.id);
        const row = wr.addRow({ cod: d.codigo || '', nom: d.nombre || '', dep: d.depto || '', jef: Q.jefatura(d.id), con: c.contrato, max: c.max, aula: c.aula, cro: r1(c.crono), dif: c.dif, otr: d.otras || '' });
        if (c.dif < 0) row.getCell('dif').fill = relleno('FFFADBD8');
      });

      // 2. Una pestaña por docente (formato simplificado "Propuesta <año>")
      const usados = new Set(['resumen']);
      const izq = { vertical: 'middle', horizontal: 'left', wrapText: true };
      const fechaHoy = fmtFecha(hoy());
      docs.forEach(d => {
        const nomHoja = this._nombreHojaUnico(d.codigo || d.nombre || 'Docente', usados);
        const ws = wb.addWorksheet(nomHoja, { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, paperSize: 1 } });
        ws.columns = [{ width: 26 }, { width: 38 }, { width: 14 }];
        const c = this.cargaDocente(d.id);
        const sr = Q.contratoTipo(d, 'SR'), sep = Q.contratoTipo(d, 'SEP'), pie = Q.contratoTipo(d, 'PIE');

        ws.mergeCells(1, 1, 1, 3); ws.getCell(1, 1).value = cfg.colegio || 'Colegio Marina de Chile'; ws.getCell(1, 1).font = { bold: true, size: 12 }; ws.getCell(1, 1).alignment = izq;
        ws.mergeCells(2, 1, 2, 3); ws.getCell(2, 1).value = 'UTP'; ws.getCell(2, 1).font = { size: 10.5 }; ws.getCell(2, 1).alignment = izq;
        ws.mergeCells(4, 1, 4, 3); ws.getCell(4, 1).value = `Propuesta ${cfg.anio}`; ws.getCell(4, 1).font = { bold: true, size: 14 }; ws.getCell(4, 1).alignment = izq;

        const kv = (r, l, v, boldVal = false) => {
          ws.getCell(r, 1).value = l; ws.getCell(r, 1).font = { bold: true }; ws.getCell(r, 1).alignment = izq;
          ws.mergeCells(r, 2, r, 3); ws.getCell(r, 2).value = v; ws.getCell(r, 2).alignment = izq;
          if (boldVal) ws.getCell(r, 2).font = { bold: true };
          for (let k = 1; k <= 3; k++) ws.getCell(r, k).border = borde;
        };
        kv(6, 'Nombre', d.nombre || d.codigo, true);
        kv(7, 'Correo', d.correo || '');
        kv(8, 'Ciclo', d.ciclo || '');

        let r = 10;
        const putRow = (vals, hdr = false) => {
          vals.forEach((v, k) => {
            const cell = ws.getCell(r, k + 1); cell.value = v; cell.border = borde;
            cell.alignment = k === vals.length - 1 ? centro : izq;
            if (hdr) { cell.font = { bold: true }; cell.fill = relleno('FFD9E2EC'); }
          }); r++;
        };

        ws.mergeCells(r, 1, r, 3); ws.getCell(r, 1).value = 'Horas'; ws.getCell(r, 1).font = { bold: true, size: 11 }; ws.getCell(r, 1).alignment = izq; r++;
        ws.mergeCells(r, 1, r, 2); ws.getCell(r, 1).value = 'Tipo'; ws.getCell(r, 1).font = { bold: true }; ws.getCell(r, 1).fill = relleno('FFD9E2EC'); ws.getCell(r, 1).alignment = izq;
        ws.getCell(r, 3).value = 'Total'; ws.getCell(r, 3).font = { bold: true }; ws.getCell(r, 3).fill = relleno('FFD9E2EC'); ws.getCell(r, 3).alignment = centro;
        for (let k = 1; k <= 3; k++) ws.getCell(r, k).border = borde;
        r++;
        [['SR', sr], ['SEP', sep], ['PIE', pie], ['Total', c.contrato]].forEach(([lbl, val], idx) => {
          ws.mergeCells(r, 1, r, 2); ws.getCell(r, 1).value = lbl; ws.getCell(r, 1).alignment = izq;
          ws.getCell(r, 3).value = val; ws.getCell(r, 3).alignment = centro;
          if (idx === 3) { ws.getCell(r, 1).font = { bold: true }; ws.getCell(r, 3).font = { bold: true }; for (let k = 1; k <= 3; k++) ws.getCell(r, k).fill = relleno('FFE8EEF2'); }
          for (let k = 1; k <= 3; k++) ws.getCell(r, k).border = borde;
          r++;
        });

        r++;
        ws.mergeCells(r, 1, r, 3); ws.getCell(r, 1).value = 'Horas lectivas'; ws.getCell(r, 1).font = { bold: true, size: 11 }; ws.getCell(r, 1).alignment = izq; r++;
        putRow(['Curso', 'Asignatura', 'Horas'], true);
        const filas = [...c.lista].sort((a, b) => (Q.curso(this.cursosDe(a)[0])?.orden ?? 99) - (Q.curso(this.cursosDe(b)[0])?.orden ?? 99) || (Q.asig(a.asignatura)?.orden ?? 99) - (Q.asig(b.asignatura)?.orden ?? 99));
        if (filas.length) {
          filas.forEach(a => {
            const cs = this.cursosDe(a);
            const curTxt = cs.length > 2 ? this.resumirCursos(cs) : cs.map(x => Q.nombreCurso(x)).join(', ');
            const baseAsig = Q.asig(a.asignatura)?.nombre || a.asignatura;
            putRow([curTxt, a.nombre ? `${baseAsig} · ${a.nombre}` : baseAsig, num(a.horas)]);
          });
        } else {
          ws.mergeCells(r, 1, r, 3); ws.getCell(r, 1).value = 'Sin horas lectivas asignadas.'; ws.getCell(r, 1).border = borde; ws.getCell(r, 1).alignment = centro; r++;
        }
        ws.mergeCells(r, 1, r, 2); ws.getCell(r, 1).value = 'Total'; ws.getCell(r, 1).font = { bold: true }; ws.getCell(r, 1).alignment = { horizontal: 'right', vertical: 'middle' };
        ws.getCell(r, 3).value = c.aula; ws.getCell(r, 3).font = { bold: true }; ws.getCell(r, 3).alignment = centro;
        for (let k = 1; k <= 3; k++) { ws.getCell(r, k).border = borde; ws.getCell(r, k).fill = relleno('FFE8EEF2'); }

        r += 3;
        ws.mergeCells(r, 1, r, 3);
        ws.getCell(r, 1).value = `Fecha de entrega: ${fechaHoy} · Esta es información propuesta y puede sufrir modificaciones.`;
        ws.getCell(r, 1).font = { italic: true, size: 9.5, color: { argb: 'FF555555' } };
        ws.getCell(r, 1).alignment = izq;
      });

      await this.descargar(wb, `Entrega de Carga ${cfg.anio} (1 hoja por docente).xlsx`);
    });
  },

  /** Planilla consolidada de entrega de carga + detalle por asignación + diagnóstico. */
  exportarEntrega() {
    return this._conExcel('Preparando planilla consolidada de carga…', async X => {
      const cfg = DB.cfg(); const wb = new X.Workbook(); const { borde, relleno } = this._xl;
      const encabezar = (ws, cols) => { ws.columns = cols.map(([header, key, width]) => ({ header, key, width })); const h = ws.getRow(1); h.font = { bold: true }; h.alignment = { vertical: 'middle', wrapText: true }; h.eachCell(c => { c.fill = relleno('FFE8EEF2'); c.border = borde; }); ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } }; };
      const ws = wb.addWorksheet(`Entrega de carga ${cfg.anio}`);
      encabezar(ws, [['Código', 'cod', 14], ['Nombre', 'nom', 32], ['Correo', 'cor', 30], ['Departamento', 'dep', 16], ['Ciclo', 'cic', 14], [`Jefatura ${cfg.anio}`, 'jef', 14], ['SR tit.', 'srT', 7], ['SEP tit.', 'sepT', 7], ['PIE tit.', 'pieT', 7], ['SR cta.', 'srC', 7], ['SEP cta.', 'sepC', 7], ['PIE cta.', 'pieC', 7], ['Contrato', 'con', 9], ['Máx. aula', 'max', 9], ['Aula asignada', 'aula', 9], ['Crono', 'cro', 8], ['Diferencia', 'dif', 9], ['Asignación', 'asg', 70], ['Otras funciones', 'otr', 30], ['Observaciones', 'obs', 24]]);
      Q.docentes().forEach(d => {
        const c = this.cargaDocente(d.id); const h = d.horas || {};
        const row = ws.addRow({ cod: d.codigo, nom: d.nombre, cor: d.correo, dep: d.depto, cic: d.ciclo, jef: Q.jefatura(d.id), srT: num(h.srTit), sepT: num(h.sepTit), pieT: num(h.pieTit), srC: num(h.srCta), sepC: num(h.sepCta), pieC: num(h.pieCta), con: c.contrato, max: c.max, aula: c.aula, cro: r1(c.crono), dif: c.dif, asg: c.lista.map(a => this.textoAsignacion(a)).join(' | '), otr: d.otras || '', obs: [d.vacante ? 'VACANTE' : '', d.obs].filter(Boolean).join(' · ') });
        row.alignment = { vertical: 'top', wrapText: true };
        if (c.dif < 0) row.getCell('dif').fill = relleno('FFFADBD8');
        if (d.vacante) row.font = { italic: true, color: { argb: 'FF777777' } };
      });
      const tot = ws.addRow({ nom: 'TOTAL' }); tot.font = { bold: true };
      ['srT', 'sepT', 'pieT', 'srC', 'sepC', 'pieC', 'con', 'aula', 'cro'].forEach(k => { const col = ws.getColumn(k).letter; tot.getCell(k).value = { formula: `SUM(${col}2:${col}${tot.number - 1})` }; });
      const wd = wb.addWorksheet('Detalle por asignación');
      encabezar(wd, [['Curso(s)', 'cur', 26], ['Ciclo', 'cic', 14], ['Asignatura', 'asi', 28], ['Detalle / electivo', 'det', 26], ['Franja', 'fra', 14], ['Código docente', 'cod', 14], ['Docente', 'doc', 30], ['Tipo', 'tip', 6], ['Horas', 'hor', 7], ['Bloque', 'blo', 7], ['Sala', 'sal', 14], ['Ubicadas en horario', 'ubi', 10]]);
      const an = this.analizar();
      [...S.asignaciones].sort((a, b) => (Q.curso(this.cursosDe(a)[0])?.orden ?? 99) - (Q.curso(this.cursosDe(b)[0])?.orden ?? 99) || (Q.asig(a.asignatura)?.orden ?? 99) - (Q.asig(b.asignatura)?.orden ?? 99)).forEach(a => {
        const cs = this.cursosDe(a); const u = this.unidades().find(x => x.miembros.some(m => m.id === a.id));
        wd.addRow({ cur: cs.map(x => Q.nombreCurso(x)).join(', '), cic: Q.curso(cs[0])?.ciclo || '', asi: Q.asig(a.asignatura)?.nombre || a.asignatura, det: a.nombre || '', fra: a.franja || '', cod: Q.codDoc(a.docente), doc: a.docente ? Q.nombreDoc(a.docente) : '', tip: a.tipo || 'SR', hor: num(a.horas), blo: a.bloque ?? Q.asig(a.asignatura)?.bloque ?? '', sal: Q.espacio(a.espacio)?.nombre || (u ? u.espacios.map(e => Q.espacio(e)?.nombre).filter(Boolean).join(', ') : ''), ubi: u ? (an.horasUnidad.get(u.key) || 0) : '' });
      });
      const wg = wb.addWorksheet('Para revisar');
      encabezar(wg, [['Nivel', 'niv', 12], ['Observación', 'txt', 110]]);
      this.diagnostico().forEach(x => wg.addRow({ niv: x.nivel === 'proto' ? 'Importante' : x.nivel === 'warn' ? 'Revisar' : 'Dato', txt: x.txt }));
      await this.descargar(wb, `Entrega de carga ${cfg.anio} (Consolidado).xlsx`);
    });
  },

  /** Planilla completa con el formato DOTACIÓN 2027 (SR con resumen por ciclo/asignatura, Carga, PIE, PIE sin JEC, Carga PIE, Docentes, 6535, Sedes y Espacios, y Asignaciones reimportable). */
  exportarDotacion() {
    return this._conExcel('Preparando la DOTACIÓN…', async X => {
      const cfg = DB.cfg(); const A = S.anio, yy = String(A).slice(2); const wb = new X.Workbook(); const { borde, relleno } = this._xl;
      const encabezar = (ws, cols, fila = 1) => { ws.columns = cols.map(([header, key, width]) => ({ key, width })); const h = ws.getRow(fila); cols.forEach(([t], i) => { h.getCell(i + 1).value = t; }); h.font = { bold: true }; h.alignment = { vertical: 'middle', wrapText: true }; h.eachCell(c => { c.fill = relleno('FFE8EEF2'); c.border = borde; }); ws.views = [{ state: 'frozen', ySplit: fila }]; };
      // Léame
      const wl = wb.addWorksheet('Léame'); wl.getColumn(1).width = 110;
      [`DOTACIÓN ${A} · ${cfg.colegio || ''} · generada desde la base de datos de Planificación el ${fmtFecha(hoy())}`, '',
        'SR: asignación curso × asignatura por ciclo más resumen de horas requeridas por asignatura.',
        `Carga ${A}: horas de contrato (titular/contrata SR, SEP, PIE), aula asignada, crono y diferencia 65/35.`,
        `PIE ${A}, PIE sin JEC ${A} y Carga PIE: cálculo decreto 170, escenario comparativo sin JEC y carga de docentes PIE.`,
        'Docentes: asignación de cada docente en texto (reemplaza la hoja original sin fórmulas frágiles).',
        '6535: tabla de horas de aula máximas por horas de contrato.',
        'Sedes y Espacios: catálogo físico de sedes y salas del establecimiento.',
        'Asignaciones: una fila por asignación. Es la hoja que usa la utilidad al volver a importar este archivo (no cambie la columna "id").'].forEach((t, i) => { const c = wl.getCell(i + 1, 1); c.value = t; if (!i) c.font = { bold: true, size: 13 }; });

      // SR (cursos × asignaturas + cuadro resumen por asignatura)
      const cursos = Q.cursos(); const normales = S.asignaciones.filter(a => a.asignatura !== 'pie');
      const usadas = Q.asignaturas().filter(x => x.id !== 'pie' && normales.some(a => a.asignatura === x.id && !a.franja));
      const ws = wb.addWorksheet('SR');
      encabezar(ws, [['Curso', 'cur', 16], ['Ciclo', 'cic', 13], ...usadas.map(x => [x.corto || x.nombre, 'a_' + x.id, 13]), ['Franjas y electivos', 'fra', 34], ['Total', 'tot', 8], ['Plan', 'plan', 8]]);
      cursos.forEach(c => {
        const mis = normales.filter(a => this.cursosDe(a).includes(String(c.id)));
        const row = { cur: c.nombre, cic: c.ciclo || '', plan: num(c.horasPlan) || '' };
        usadas.forEach(x => { const xs = mis.filter(a => a.asignatura === x.id && !a.franja); if (xs.length) row['a_' + x.id] = xs.map(a => `${Q.codDoc(a.docente) || 'SIN DOCENTE'} ${fmtN(a.horas)}${a.tipo && a.tipo !== 'SR' ? ' ' + a.tipo : ''}`).join('\n'); });
        const fr = [...new Set(mis.filter(a => a.franja).map(a => a.franja))];
        row.fra = fr.map(f => `${f} (${fmtN(this.unidad('F:' + f)?.horas || 0)} h)`).join('\n');
        row.tot = mis.filter(a => !a.franja && this.cursosDe(a).length === 1).reduce((t, a) => t + num(a.horas), 0) + fr.reduce((t, f) => t + (this.unidad('F:' + f)?.horas || 0), 0);
        const r = ws.addRow(row); r.alignment = { vertical: 'top', wrapText: true };
        if (row.plan && row.tot !== row.plan) r.getCell('tot').fill = relleno('FFFFF2CC');
      });
      // Cuadro resumen de horas requeridas por asignatura al pie de SR
      ws.addRow({});
      const rRes = ws.addRow({ cur: 'RESUMEN POR ASIGNATURA', cic: 'Hrs. Plan', ['a_' + (usadas[0]?.id || 'len')]: 'Sin docente / Vac.', ['a_' + (usadas[1]?.id || 'mat')]: 'Hrs. Ctto. Req.' });
      rRes.font = { bold: true };
      this.resumenAsignaturas().forEach(x => {
        const fila = { cur: Q.asig(x.asig)?.nombre || x.asig, cic: x.horas };
        if (usadas[0]) fila['a_' + usadas[0].id] = x.sinDocente || 0;
        if (usadas[1]) fila['a_' + usadas[1].id] = r1(cronoDeAula(x.horas));
        ws.addRow(fila);
      });

      // Carga {año}
      const wc = wb.addWorksheet(`Carga ${A}`);
      const colsC = [['Docente', 'cod', 14], ['DOCENTES', 'nom', 32], ['Correo', 'cor', 30], ['Aula', 'aula', 7], ['Crono', 'cro', 7], [`Jef ${String(A - 2).slice(2)}`, 'j2', 8], [`Jef ${String(A - 1).slice(2)}`, 'j1', 8], [`Jef ${yy}`, 'j0', 12], ['Horas SEP', 'sepF', 7], ['Ciclo', 'cic', 10], ['Dept.', 'dep', 12], ['Otras', 'otr', 22],
        ['SR tit', 'srT', 6], ['SEP tit', 'sepT', 6], ['PIE tit', 'pieT', 6], [`SR cta ${yy}`, 'srC', 7], [`SEP cta ${yy}`, 'sepC', 7], [`PIE cta ${yy}`, 'pieC', 7], [A - 1, 'ant', 7], [A, 'con', 7], ['Dif.', 'dif', 6], ['Máx. aula', 'max', 7], ['Disponible aula', 'disp', 8], ['Observaciones', 'obs', 30]];
      encabezar(wc, colsC);
      const L = k => wc.getColumn(k).letter;
      Q.docentes().forEach(d => {
        const c = this.cargaDocente(d.id); const h = d.horas || {}; const hist = d.jefHist || {};
        const r = wc.addRow({ cod: d.codigo || d.nombre, nom: d.nombre, cor: d.correo, aula: c.aula, j2: hist[A - 2] || '', j1: hist[A - 1] || '', j0: Q.jefatura(d.id), sepF: d.sepFunciones ?? '', cic: d.ciclo, dep: d.depto, otr: d.otras || '',
          srT: num(h.srTit) || '', sepT: num(h.sepTit) || '', pieT: num(h.pieTit) || '', srC: num(h.srCta) || '', sepC: num(h.sepCta) || '', pieC: num(h.pieCta) || '', ant: d.contratoAnterior ?? '', max: c.max, obs: [d.vacante ? 'VACANTE' : '', d.obs].filter(Boolean).join(' · ') });
        const n = r.number;
        r.getCell('cro').value = { formula: `ROUND(((${L('aula')}${n}*45)/0.65)/60,1)` };
        r.getCell('con').value = { formula: `SUM(${['srT', 'sepT', 'pieT', 'srC', 'sepC', 'pieC'].map(k => L(k) + n).join(',')})`, result: c.contrato };
        r.getCell('dif').value = d.contratoAnterior !== undefined ? { formula: `${L('con')}${n}-${L('ant')}${n}` } : '';
        r.getCell('disp').value = { formula: `${L('max')}${n}-${L('aula')}${n}`, result: c.dif };
        if (c.dif < 0) r.getCell('disp').fill = relleno('FFFADBD8');
        if (d.vacante) r.font = { italic: true, color: { argb: 'FF777777' } };
      });
      const tc = wc.addRow({ nom: 'TOTAL' }); tc.font = { bold: true };
      ['aula', 'srT', 'sepT', 'pieT', 'srC', 'sepC', 'pieC', 'ant', 'con'].forEach(k => { tc.getCell(k).value = { formula: `SUM(${L(k)}2:${L(k)}${tc.number - 1})` }; });

      // PIE {año} y PIE sin JEC {año}
      const colsPie = [['RBD', 'rbd', 7], ['AÑO', 'anio', 7], ['JEC', 'jec', 6], ['CURSO', 'cur', 16], ['MATRÍCULA NEET', 'neet', 10], ['MATRÍCULA NEEP', 'neep', 10], ['HRS. REQUERIDAS DTO. 170', 'req', 11], ['Profesor PIE x NEET', 'hn', 10], ['Profesor PIE x NEEP', 'hp', 10], ['HRS. PED. DOCENTE DIF.', 'ped', 10], ['HRS. CRONO. DOCENTE DIF.', 'cro', 10], ['HRS. CONTRATO DOCENTE DIF.', 'con', 10], ['HRS. CRONO. PROFES. POR CURSO', 'prof', 11], ['', 'x', 3], ['Profesor', 'doc', 34]];
      const T = this.pieTotales();
      const coord = this.pieDoc('COORD');
      const llenarPie = (nombreHoja, sinJec) => {
        const wp = wb.addWorksheet(nombreHoja);
        wp.getCell('A1').value = sinJec ? `PROYECCIÓN PIE SIN JEC ${A} · DECRETO 170` : `PROYECCIÓN PIE ${A} · DECRETO 170`; wp.getCell('A1').font = { bold: true, size: 13 };
        encabezar(wp, colsPie, 3);
        T.filas.filter(f => f.activo).forEach(f => {
          const jec = sinJec ? false : f.jec;
          const base = sinJec ? num(cfg.pieBaseSinJec ?? 7) : f.base;
          const hN = sinJec ? num(cfg.pieNeetSinJec ?? 6) : f.hN;
          const hP = f.hP;
          const req = base + hP;
          const ped = hN + hP;
          const cro = ped * 45 / 60;
          const con = ped ? (contratoDeAula(ped) ?? '') : 0;
          const prof = req - cro;
          wp.addRow({ rbd: num(cfg.rbd) || cfg.rbd, anio: A, jec: jec ? 'Sí' : 'No', cur: f.c.id === 'PK' ? 'NT1A' : f.c.id === 'K' ? 'NT2-A' : this.nombreCursoExport(f.c), neet: f.neet, neep: f.neep, req, hn: hN, hp: hP, ped, cro, con, prof, doc: f.asigs.map(a => Q.nombreDoc(a.docente)).join(' / ') });
        });
        wp.addRow({ rbd: num(cfg.rbd) || cfg.rbd, anio: A, cur: 'COORD. PIE', con: num(coord.horas ?? 44), doc: coord.docente ? Q.nombreDoc(coord.docente) : '' });
        const tp = wp.addRow({ cur: 'TOTAL' }); tp.font = { bold: true };
        ['neet', 'neep', 'req', 'ped', 'con', 'prof'].forEach(k => { const l = wp.getColumn(k).letter; tp.getCell(k).value = { formula: `SUM(${l}4:${l}${tp.number - 1})` }; });
      };
      llenarPie(`PIE ${A}`, false);
      llenarPie(`PIE sin JEC ${A}`, true);

      // Carga PIE
      const wq = wb.addWorksheet('Carga PIE');
      encabezar(wq, [['Docente', 'doc', 34], ['Curso 1', 'c1', 14], ['Aula 1', 'a1', 7], ['Curso 2', 'c2', 22], ['Aula 2', 'a2', 7], ['Coordinación', 'coo', 9], [`Contrato ${yy}`, 'nec', 9], ['Horas Titular', 'tit', 9], ['Contrata', 'cta', 9], ['Diferencia', 'dif', 9], ['Observaciones', 'obs', 40]]);
      this.cargaPie().forEach(f => {
        const [x1, ...resto] = f.xs;
        const r = wq.addRow({ doc: f.d?.nombre || f.id, c1: x1 ? this.cursosDe(x1).map(Q.nombreCurso).join(', ') : '', a1: x1 ? num(x1.horas) : '', c2: resto.map(a => this.cursosDe(a).map(Q.nombreCurso).join(', ')).join(', '), a2: resto.length ? resto.reduce((t, a) => t + num(a.horas), 0) : '', coo: f.coordH || '', nec: f.excede ? 'EXCEDE' : f.necesario, tit: f.tit || (f.cta ? 'CONTRATA' : ''), cta: f.cta || '', dif: f.dif ?? '', obs: f.d?.obs || '' });
        if (f.dif !== null && f.dif < 0) r.getCell('dif').fill = relleno('FFFADBD8');
      });

      // Docentes (entrega en texto)
      const wd = wb.addWorksheet('Docentes');
      encabezar(wd, [['Docente', 'cod', 14], ['Nombre', 'nom', 32], ['Contrato', 'con', 8], ['Aula', 'aula', 7], ['Jefatura', 'jef', 12], ['Asignación', 'asg', 90], ['Otras funciones', 'otr', 30]]);
      Q.docentes().forEach(d => { const c = this.cargaDocente(d.id); wd.addRow({ cod: d.codigo || '', nom: d.nombre, con: c.contrato, aula: c.aula, jef: Q.jefatura(d.id), asg: c.lista.map(a => this.textoAsignacion(a)).join('\n'), otr: d.otras || '' }).alignment = { vertical: 'top', wrapText: true }; });

      // 6535
      const w6 = wb.addWorksheet('6535'); encabezar(w6, [['SR', 'sr', 8], ['Contrato', 'con', 10]]);
      const t65 = tabla6535(); Object.keys(t65).map(Number).sort((a, b) => b - a).forEach(k => w6.addRow({ sr: t65[k], con: k }));

      // Sedes y Espacios
      const wse = wb.addWorksheet('Sedes y Espacios');
      encabezar(wse, [['ID', 'id', 12], ['Sede', 'sed', 22], ['Espacio', 'nom', 26], ['Tipo', 'tip', 22], ['Ubicación', 'ubi', 20], ['Capacidad', 'cap', 10], ['Cursos asignados', 'cur', 28]]);
      Q.espacios().forEach(e => wse.addRow({ id: e.id, sed: Q.nombreSede(e.sede), nom: e.nombre, tip: (TIPOS_SALA.find(t => t[0] === e.tipo)?.[1]) || e.tipo, ubi: e.ubicacion || '', cap: e.capacidad || 1, cur: S.cursos.filter(c => same(c.sala, e.id)).map(c => c.nombre).join(', ') }));

      // Asignaciones (para volver a importar)
      const wa = wb.addWorksheet('Asignaciones');
      encabezar(wa, [['id', 'id', 14], ['cursos', 'cursos', 12], ['asignatura', 'asignatura', 10], ['docente', 'docente', 16], ['horas', 'horas', 7], ['tipo', 'tipo', 6], ['franja', 'franja', 26], ['horas franja', 'hf', 8], ['nombre', 'nombre', 22], ['bloque', 'bloque', 7], ['espacio', 'espacio', 10], ['Curso(s)', 'ncur', 24], ['Asignatura (nombre)', 'nasi', 26], ['Docente (nombre)', 'ndoc', 30]]);
      [...S.asignaciones].sort((a, b) => (Q.curso(this.cursosDe(a)[0])?.orden ?? 99) - (Q.curso(this.cursosDe(b)[0])?.orden ?? 99) || (Q.asig(a.asignatura)?.orden ?? 99) - (Q.asig(b.asignatura)?.orden ?? 99)).forEach(a => {
        wa.addRow({ id: a.id, cursos: this.cursosDe(a).join(', '), asignatura: a.asignatura, docente: a.docente ? Q.codDoc(a.docente) : '', horas: num(a.horas), tipo: a.tipo || 'SR', franja: a.franja || '', hf: a.horasFranja ?? '', nombre: a.nombre || '', bloque: a.bloque ?? '', espacio: a.espacio || '', ncur: this.cursosDe(a).map(Q.nombreCurso).join(', '), nasi: Q.asig(a.asignatura)?.nombre || a.asignatura, ndoc: a.docente ? Q.nombreDoc(a.docente) : '' });
      });
      ['ncur', 'nasi', 'ndoc'].forEach(k => { wa.getColumn(k).font = { color: { argb: 'FF777777' } }; });
      await this.descargar(wb, `DOTACIÓN ${A}.xlsx`);
    });
  }
});

// =====================================================================
// INICIO
// =====================================================================
document.addEventListener('DOMContentLoaded', () => {
  DB.load();
  try { const v = sessionStorage.getItem('plan2027:vista'); if (v && VISTAS.some(x => x[0] === v)) S.vista = v; } catch (e) { /* bloqueado */ }
  P.render();
  Nube.sincronizarInicio().then(r => {
    if (r === 'bajado') { toast(`Datos de ${S.anio} traídos de la plataforma.`); P.render(); }
    else if (r === 'servidor-vacio') toast(`La plataforma todavía no tiene datos de ${S.anio}. Use "Subir todo" en Año, respaldo y plataforma.`);
    else P.marcarEstado();
  }).catch(e => toast(e.message, 'error'));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !el('p-modal').hidden) ui.close(); });
});
