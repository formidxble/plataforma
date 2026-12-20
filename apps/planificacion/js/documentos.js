/*!
 * Planificación UTP · módulo de la Plataforma del Colegio Marina de Chile.
 */
'use strict';
// =====================================================================
// DOCUMENTOS: horario del docente, entrega de carga, impresión y planillas Excel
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
  imprimir(html, titulo = 'Documento') {
    let box = el('pl-print');
    if (!box) { box = document.createElement('div'); box.id = 'pl-print'; document.body.appendChild(box); }
    box.innerHTML = html;
    const t = document.title; document.title = titulo;
    document.body.classList.add('is-printing');
    const fin = () => { document.body.classList.remove('is-printing'); box.innerHTML = ''; document.title = t; window.removeEventListener('afterprint', fin); };
    window.addEventListener('afterprint', fin);
    // esperar a que carguen los logos
    const imgs = [...box.querySelectorAll('img')].filter(i => !i.complete);
    Promise.all(imgs.map(i => new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 1500); }))).then(() => setTimeout(() => window.print(), 50));
  },

  // ===================================================================
  // HORARIO DEL DOCENTE
  // ===================================================================
  vista_docente() {
    if (!S.docentes.length) return `<header class="page__head"><div><h1>Horario del docente</h1></div></header><section class="panel">${empty('contact', 'Importe la DOTACIÓN o agregue docentes primero.')}</section>`;
    const sel = this.selectorDocente('docente'); const d = Q.docente(S.sel.docente);
    const an = this.analizar(); const choques = an.choques.filter(c => c.msg.includes(Q.nombreDoc(d.id)));
    return `<header class="page__head"><div><h1>Horario del docente</h1><p class="lede">Mismo formato de "Horarios de docentes": horas de contrato, distribución de horas no lectivas (recreos, preparación y colaboración) y el horario semanal con clases y actividades.</p></div>
      <div class="row-actions"><button class="btn" onclick="P.imprimir(P.docHorario(S.sel.docente), 'Horario ' + Q.nombreDoc(S.sel.docente))">${ico('printer')}Imprimir</button><button class="btn" onclick="P.imprimirTodos('horario')">${ico('printer')}Imprimir todos</button><button class="btn btn--primary" onclick="P.exportarHorariosDocentes()">${ico('file-spreadsheet')}Exportar Excel</button></div></header>
      <section class="panel"><div class="toolbar">${sel}<div class="row-actions"><button class="btn btn--sm" onclick="P.editarDocente('${esc(d.id)}')">${ico('pencil')}Editar docente</button><button class="btn btn--sm" onclick="P.ir('entrega')">${ico('file-signature')}Entrega de carga</button></div></div>
        ${choques.length ? `<ul class="pl-lista pl-lista--alerta">${choques.map(c => `<li>${chip(c.tipo, 'proto')} ${esc(c.msg)}</li>`).join('')}</ul>` : ''}
        <div class="pl-doc-wrap">${this.docHorario(d.id)}</div></section>`;
  },
  docHorario(id) {
    const d = Q.docente(id); if (!d) return '';
    const c = this.cargaDocente(id); const nl = this.noLectivas(id); const cfg = DB.cfg();
    const items = this.horarioDocente(id);
    const clases = items.filter(i => i.tipo === 'clase');
    const minClases = clases.reduce((t, i) => t + (i.fin - i.ini), 0);
    // asistencia por día: entrada, salida y permanencia
    const dias = DIAS.map((_, k) => { const xs = items.filter(i => i.dia === k && i.tipo !== 'bloqueo'); if (!xs.length) return null; const e = Math.min(...xs.map(i => i.ini)), s = Math.max(...xs.map(i => i.fin)); return { e, s, perm: s - e }; });
    const permTot = dias.reduce((t, x) => t + (x ? x.perm : 0), 0);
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
        <tr><th>Entrada</th>${dias.map(x => `<td>${x ? fmtMin(x.e) : ''}</td>`).join('')}<td></td></tr>
        <tr><th>Salida</th>${dias.map(x => `<td>${x ? fmtMin(x.s) : ''}</td>`).join('')}<td></td></tr>
        <tr><th>Permanencia</th>${dias.map(x => `<td>${x ? fmtHM(x.perm) : ''}</td>`).join('')}<td><strong>${fmtHM(permTot)}</strong></td></tr></tbody></table>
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
    const head = `<header class="page__head"><div><h1>Entrega de carga horaria ${esc(DB.cfg().anio)}</h1><p class="lede">Reemplaza la última hoja de DOTACIÓN: se arma sola desde la asignación (sin fórmulas que se rompan) y se imprime con firmas para la toma de conocimiento.</p></div>
      <div class="row-actions"><button class="btn" onclick="P.imprimirTodos('entrega')">${ico('printer')}Imprimir todas</button><button class="btn btn--primary" onclick="P.exportarEntrega()">${ico('file-spreadsheet')}Exportar planilla</button></div></header>`;
    if (!S.docentes.length) return head + `<section class="panel">${empty('file-signature', 'Importe la DOTACIÓN o agregue docentes primero.')}</section>`;
    if (t === 'tabla') {
      const filas = Q.docentes().map(d => ({ d, c: this.cargaDocente(d.id) }));
      return head + tabs + `<section class="panel"><div class="table-wrap"><table class="table table--dense"><thead><tr><th>Docente</th><th class="t-num">Contrato</th><th class="t-num">Máx. aula</th><th class="t-num">Aula</th><th class="t-num">Crono</th><th class="t-num">Dif.</th><th>Asignación</th><th>Otras funciones</th></tr></thead><tbody>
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
    const noLect = Math.max(0, c.contrato - c.crono);
    return `<article class="doc pl-doc">${this.docEncabezado()}
      <h1 class="doc-title">ENTREGA DE CARGA HORARIA ${esc(cfg.anio)}</h1>
      <table class="doc-kv"><tr><th>Nombre</th><td colspan="3"><strong>${esc(d.nombre || d.codigo)}</strong></td></tr>
        <tr><th>RUT</th><td>${esc(d.rut || '')}</td><th>Correo</th><td>${esc(d.correo || '')}</td></tr>
        <tr><th>Departamento</th><td>${esc(d.depto || '')}</td><th>Ciclo</th><td>${esc(d.ciclo || '')}</td></tr>
        <tr><th>Jefatura ${esc(cfg.anio)}</th><td colspan="3">${esc(Q.jefatura(id) || 'No tiene')}</td></tr></table>
      <p class="doc-pre">${esc(String(cfg.textoEntrega || '').replace(/\{anio\}/g, cfg.anio))}</p>
      ${this.tablaContrato(d)}
      <h4 class="doc-h">Horas lectivas (de aula)</h4>
      <table class="doc-table"><thead><tr><th>Curso(s)</th><th>Asignatura</th><th>Detalle</th><th style="width:12%">Tipo</th><th style="width:10%">Horas</th></tr></thead><tbody>
        ${filas.length ? filas.map(a => `<tr><td>${esc(cursosTxt(a))}</td><td>${esc(Q.asig(a.asignatura)?.nombre || a.asignatura)}</td><td>${esc([a.nombre, a.franja].filter(Boolean).join(' · '))}</td><td>${esc(a.tipo || 'SR')}</td><td class="num"><strong>${fmtN(a.horas)}</strong></td></tr>`).join('') : '<tr><td colspan="5" class="doc-empty">Sin horas de aula asignadas.</td></tr>'}
        <tr><th colspan="4" style="text-align:right">Total horas pedagógicas de aula</th><th class="num">${fmtN(c.aula)}</th></tr></tbody></table>
      <table class="doc-table doc-table--center"><thead><tr><th>Contrato</th><th>Máximo de aula (65/35)</th><th>Horas de aula</th><th>Equivalente cronológico</th><th>Horas no lectivas</th><th>Jefatura</th></tr></thead>
        <tbody><tr><td>${fmtN(c.contrato)}</td><td>${c.max}</td><td><strong>${fmtN(c.aula)}</strong></td><td>${fmtN(c.crono)}</td><td>${fmtN(noLect)}</td><td>${Q.jefatura(id) ? 'Sí' : 'No'}</td></tr></tbody></table>
      ${c.porTipo.SEP || c.porTipo.PIE ? `<p class="pl-doc-nota">Horas de aula por financiamiento: S.R. ${fmtN(c.porTipo.SR)} · SEP ${fmtN(c.porTipo.SEP)} · PIE ${fmtN(c.porTipo.PIE)}.</p>` : ''}
      <h4 class="doc-h">Otras funciones y horas no lectivas asignadas</h4>
      <div class="doc-box pl-doc-otras">${esc(d.otras || '—')}</div>
      ${d.obs ? `<p class="pl-doc-nota">Observaciones: ${esc(d.obs)}</p>` : ''}
      <p class="pl-doc-nota">Fecha de entrega: ____ / ____ / ${esc(cfg.anio - 1)} · Recibí conforme y tomo conocimiento de mi carga horaria.</p>
      ${this.firmas([d.nombre || 'Docente', cfg.firmaUtp, cfg.firmaDir])}</article>`;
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
  async _conExcel(txt, fn) {
    const pr = this.progreso(txt);
    try { const X = await this.excel(); await fn(X); } catch (e) { console.error(e); toast(e.message, 'error'); } finally { pr(null); }
  },

  /** Texto de una celda del horario de curso: franja ("Electivo 1") o asignatura + código del docente. */
  textoCeldaCurso(s, cid) {
    const u = s.u ? this.unidad(s.u) : null;
    if (!u) return s.etiqueta || '';
    if (u.franja) return u.franja;
    const mios = u.miembros.filter(m => this.cursosDe(m).includes(String(cid)));
    const asig = [...new Set(mios.map(m => m.nombre || Q.asig(m.asignatura)?.corto || ''))].join(' / ');
    const docs = [...new Set(mios.map(m => Q.codDoc(m.docente)).filter(Boolean))].join(' / ');
    return docs ? `${asig}\n${docs}` : asig;
  },
  nombreCursoExport(c) {
    if (c.id === 'PK') return 'PRE KINDER';
    if (c.id === 'K') return 'KINDER';
    const m = String(c.id).match(/^(\d)([BM])([A-Z])$/);
    return m ? `${m[1]}º ${m[2] === 'B' ? 'BÁSICO' : 'MEDIO'} ${m[3]}` : c.nombre.toUpperCase();
  },

  /** Horarios por curso con el formato del colegio (un bloque por curso, una hoja por ciclo). Se puede volver a importar. */
  exportarHorariosCursos() {
    return this._conExcel('Preparando planilla de horarios por curso…', async X => {
      const cfg = DB.cfg(); const wb = new X.Workbook(); wb.creator = 'Planificación ' + cfg.anio;
      const { borde, relleno, centro } = this._xl;
      const ciclos = [...new Set(Q.cursos().map(c => c.ciclo))];
      ciclos.forEach(ciclo => {
        const ws = wb.addWorksheet(ciclo.slice(0, 31), { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 1 } });
        ws.columns = [{ width: 5 }, { width: 8 }, { width: 8 }, ...DIAS.map(() => ({ width: 20 }))];
        let r = 1;
        Q.cursos().filter(c => c.ciclo === ciclo).forEach(c => {
          const per = this.periodosCurso(c.id);
          ws.mergeCells(r, 1, r, 8); const t = ws.getCell(r, 1); t.value = `${cfg.colegio.toUpperCase()} - HORARIO DE CLASES ${cfg.anio}`; t.font = { bold: true, size: 12 }; t.alignment = centro; r++;
          ws.mergeCells(r, 1, r, 3); ws.getCell(r, 1).value = 'P.Jefe: ' + (c.jefe ? Q.nombreDoc(c.jefe) : '');
          ws.mergeCells(r, 4, r, 6); ws.getCell(r, 4).value = this.nombreCursoExport(c); ws.getCell(r, 4).font = { bold: true, size: 12 }; ws.getCell(r, 4).alignment = centro;
          ws.mergeCells(r, 7, r, 8); ws.getCell(r, 7).value = Q.espacio(c.sala)?.nombre?.toUpperCase() || ''; ws.getCell(r, 7).alignment = { horizontal: 'right' };
          r++;
          const hdr = ws.getRow(r); ['H', 'Inicio', 'Término', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi'].forEach((v, k) => { const cell = hdr.getCell(k + 1); cell.value = v; cell.font = { bold: true }; cell.fill = relleno('FFE8EEF2'); cell.border = borde; cell.alignment = centro; }); r++;
          const grilla = per.map(() => DIAS.map(() => null));
          S.sesiones.forEach(s => { if (!this.cursosSesion(s).map(String).includes(String(c.id))) return; for (let k = 0; k < (s.len || 1); k++) if (grilla[s.p + k]) grilla[s.p + k][s.dia] = { s, primero: k === 0, len: s.len || 1 }; });
          const r0 = r;
          per.forEach((p, i) => {
            const row = ws.getRow(r); row.height = 30;
            row.getCell(1).value = i + 1; row.getCell(2).value = p.ini / 1440; row.getCell(3).value = p.fin / 1440;
            [2, 3].forEach(k => { row.getCell(k).numFmt = 'h:mm'; });
            for (let d = 0; d < 5; d++) { const g = grilla[i][d]; const cell = row.getCell(4 + d); if (g) cell.value = this.textoCeldaCurso(g.s, c.id); else if ((c.mascara || []).includes(`${d}-${i}`)) cell.fill = relleno('FFEDEDED'); }
            for (let k = 1; k <= 8; k++) { row.getCell(k).border = borde; row.getCell(k).alignment = centro; }
            r++;
          });
          // combinar bloques dobles
          per.forEach((_, i) => { for (let d = 0; d < 5; d++) { const g = grilla[i][d]; if (g && g.primero && g.len > 1 && i + g.len <= per.length) { try { ws.mergeCells(r0 + i, 4 + d, r0 + i + g.len - 1, 4 + d); } catch (e) { /* solapado */ } } } });
          r += 2;
        });
      });
      await this.descargar(wb, `Horarios por curso ${cfg.anio}.xlsx`);
    });
  },

  /** Horario de cada docente (una hoja por docente) con el formato "Horarios de docentes". */
  exportarHorariosDocentes() {
    return this._conExcel('Preparando horarios de docentes…', async X => {
      const cfg = DB.cfg(); const wb = new X.Workbook(); const { borde, relleno, centro } = this._xl;
      const usados = new Set();
      Q.docentes().filter(d => !d.vacante).forEach(d => {
        let nombre = (d.codigo || d.nombre || 'Docente').replace(/[\\/?*[\]:]/g, ' ').slice(0, 28); while (usados.has(nombre)) nombre += '_'; usados.add(nombre);
        const ws = wb.addWorksheet(nombre, { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1 } });
        ws.columns = [{ width: 13 }, ...DIAS.map(() => ({ width: 22 }))];
        const c = this.cargaDocente(d.id), nl = this.noLectivas(d.id);
        const put = (r, vals, bold) => { const row = ws.getRow(r); vals.forEach((v, k) => { row.getCell(k + 1).value = v; if (bold) row.getCell(k + 1).font = { bold: true }; }); return row; };
        ws.mergeCells(1, 1, 1, 6); ws.getCell(1, 1).value = `${cfg.colegio.toUpperCase()} · HORARIO DOCENTE ${cfg.anio}`; ws.getCell(1, 1).font = { bold: true, size: 13 }; ws.getCell(1, 1).alignment = centro;
        put(3, ['Nombre', d.nombre || d.codigo]); put(4, ['RUT', d.rut || '']); put(5, ['Departamento', d.depto || '']); put(6, ['Jefatura', Q.jefatura(d.id) || '']);
        [3, 4, 5, 6].forEach(r => { ws.getCell(r, 1).font = { bold: true }; ws.mergeCells(r, 2, r, 6); });
        put(8, ['Tipo horas', 'S.R.', 'SEP', 'PIE', 'TOTAL'], true); put(9, ['Contrato', Q.contratoTipo(d, 'SR'), Q.contratoTipo(d, 'SEP'), Q.contratoTipo(d, 'PIE'), c.contrato]);
        put(11, ['Horas clase ped.', c.aula, 'Clases', fmtHM(nl.clasesMin), 'Recreo', fmtHM(nl.recreoMin)]); put(12, ['Preparación', fmtHM(nl.prepMin), 'Colaboración', fmtHM(nl.colabMin), 'Base', nl.base]);
        [8, 9, 11, 12].forEach(r => { for (let k = 1; k <= 6; k++) ws.getCell(r, k).border = borde; });
        // grilla por horario real
        const items = this.horarioDocente(d.id);
        const cortes = [...new Set(items.flatMap(i => [i.ini, i.fin]))].sort((a, b) => a - b);
        let r = 14; put(r, ['Hora', ...DIAS], true).eachCell(cell => { cell.fill = relleno('FFE8EEF2'); cell.border = borde; cell.alignment = centro; }); r++;
        const r0 = r; const filas = [];
        for (let i = 0; i + 1 < cortes.length; i++) if (items.some(x => x.ini < cortes[i + 1] && cortes[i] < x.fin)) filas.push([cortes[i], cortes[i + 1]]);
        filas.forEach(([a, b], fi) => {
          const row = ws.getRow(r0 + fi); row.height = 28; row.getCell(1).value = `${fmtMin(a)} - ${fmtMin(b)}`;
          for (let dd = 0; dd < 5; dd++) { const aqui = items.filter(x => x.dia === dd && x.ini < b && a < x.fin); const cell = row.getCell(2 + dd); if (aqui.length) { cell.value = aqui.map(x => x.texto + (x.sala ? `\n${x.sala}` : '')).join('\n—\n'); if (aqui.some(x => x.tipo !== 'clase')) cell.fill = relleno('FFFFF4D6'); } }
          for (let k = 1; k <= 6; k++) { row.getCell(k).border = borde; row.getCell(k).alignment = centro; }
        });
        // combinar celdas iguales hacia abajo
        for (let dd = 0; dd < 5; dd++) { let i = 0; while (i < filas.length) { const v = ws.getCell(r0 + i, 2 + dd).value; let j = i; if (v) { const ids = items.filter(x => x.dia === dd && x.ini < filas[i][1] && filas[i][0] < x.fin); while (j + 1 < filas.length && ws.getCell(r0 + j + 1, 2 + dd).value === v && items.filter(x => x.dia === dd && x.ini < filas[j + 1][1] && filas[j + 1][0] < x.fin).every(x => ids.includes(x))) j++; } if (j > i) ws.mergeCells(r0 + i, 2 + dd, r0 + j, 2 + dd); i = j + 1; } }
        r = r0 + filas.length + 1;
        const ent = DIAS.map((_, k) => { const xs = items.filter(i => i.dia === k && i.tipo !== 'bloqueo'); return xs.length ? [Math.min(...xs.map(i => i.ini)), Math.max(...xs.map(i => i.fin))] : null; });
        put(r, ['Entrada', ...ent.map(x => x ? fmtMin(x[0]) : '')]); put(r + 1, ['Salida', ...ent.map(x => x ? fmtMin(x[1]) : '')]); put(r + 2, ['Permanencia', ...ent.map(x => x ? fmtHM(x[1] - x[0]) : '')]);
        for (let k = 0; k < 3; k++) { ws.getCell(r + k, 1).font = { bold: true }; for (let q = 1; q <= 6; q++) { ws.getCell(r + k, q).border = borde; ws.getCell(r + k, q).alignment = centro; } }
      });
      if (!wb.worksheets.length) throw new Error('No hay docentes para exportar.');
      await this.descargar(wb, `Horarios docentes ${cfg.anio}.xlsx`);
    });
  },

  /** Planilla consolidada de entrega de carga + detalle por asignación + diagnóstico. Sin fórmulas frágiles. */
  exportarEntrega() {
    return this._conExcel('Preparando planilla de carga…', async X => {
      const cfg = DB.cfg(); const wb = new X.Workbook(); const { borde, relleno } = this._xl;
      const encabezar = (ws, cols) => { ws.columns = cols.map(([header, key, width]) => ({ header, key, width })); const h = ws.getRow(1); h.font = { bold: true }; h.alignment = { vertical: 'middle', wrapText: true }; h.eachCell(c => { c.fill = relleno('FFE8EEF2'); c.border = borde; }); ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } }; };
      // 1. Entrega de carga (una fila por docente)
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
      // las asignaciones en columnas separadas (como la hoja original, pero sin SPLIT)
      // 2. Detalle por asignación (sirve para el otro programa de horarios)
      const wd = wb.addWorksheet('Detalle por asignación');
      encabezar(wd, [['Curso(s)', 'cur', 26], ['Ciclo', 'cic', 14], ['Asignatura', 'asi', 28], ['Detalle / electivo', 'det', 26], ['Franja', 'fra', 14], ['Código docente', 'cod', 14], ['Docente', 'doc', 30], ['Tipo', 'tip', 6], ['Horas', 'hor', 7], ['Bloque', 'blo', 7], ['Sala', 'sal', 14], ['Ubicadas en horario', 'ubi', 10]]);
      const an = this.analizar();
      [...S.asignaciones].sort((a, b) => (Q.curso(this.cursosDe(a)[0])?.orden ?? 99) - (Q.curso(this.cursosDe(b)[0])?.orden ?? 99) || (Q.asig(a.asignatura)?.orden ?? 99) - (Q.asig(b.asignatura)?.orden ?? 99)).forEach(a => {
        const cs = this.cursosDe(a); const u = this.unidades().find(x => x.miembros.some(m => m.id === a.id));
        wd.addRow({ cur: cs.map(x => Q.nombreCurso(x)).join(', '), cic: Q.curso(cs[0])?.ciclo || '', asi: Q.asig(a.asignatura)?.nombre || a.asignatura, det: a.nombre || '', fra: a.franja || '', cod: Q.codDoc(a.docente), doc: a.docente ? Q.nombreDoc(a.docente) : '', tip: a.tipo || 'SR', hor: num(a.horas), blo: a.bloque ?? Q.asig(a.asignatura)?.bloque ?? '', sal: Q.espacio(a.espacio)?.nombre || (u ? u.espacios.map(e => Q.espacio(e)?.nombre).filter(Boolean).join(', ') : ''), ubi: u ? (an.horasUnidad.get(u.key) || 0) : '' });
      });
      // 3. Diagnóstico
      const wg = wb.addWorksheet('Para revisar');
      encabezar(wg, [['Nivel', 'niv', 12], ['Observación', 'txt', 110]]);
      this.diagnostico().forEach(x => wg.addRow({ niv: x.nivel === 'proto' ? 'Importante' : x.nivel === 'warn' ? 'Revisar' : 'Dato', txt: x.txt }));
      await this.descargar(wb, `Entrega de carga ${cfg.anio}.xlsx`);
    });
  },
  /** Planilla con el formato de DOTACIÓN (SR, Carga, PIE, Carga PIE, Docentes, 6535) y la hoja "Asignaciones", que se puede volver a importar. */
  exportarDotacion() {
    return this._conExcel('Preparando la DOTACIÓN…', async X => {
      const cfg = DB.cfg(); const A = S.anio, yy = String(A).slice(2); const wb = new X.Workbook(); const { borde, relleno, centro } = this._xl;
      const encabezar = (ws, cols, fila = 1) => { ws.columns = cols.map(([header, key, width]) => ({ key, width })); const h = ws.getRow(fila); cols.forEach(([t], i) => { h.getCell(i + 1).value = t; }); h.font = { bold: true }; h.alignment = { vertical: 'middle', wrapText: true }; h.eachCell(c => { c.fill = relleno('FFE8EEF2'); c.border = borde; }); ws.views = [{ state: 'frozen', ySplit: fila }]; };
      // Léame
      const wl = wb.addWorksheet('Léame'); wl.getColumn(1).width = 110;
      [`DOTACIÓN ${A} · ${cfg.colegio || ''} · generada por la utilidad de Planificación el ${fmtFecha(hoy())}`, '',
        'SR: asignación curso × asignatura (código del docente y horas). Solo para leer: los cambios se hacen en la utilidad.',
        `Carga ${A}: horas de contrato, aula asignada y diferencia por docente (mismas columnas que "Carga 2027").`,
        `PIE ${A} y Carga PIE: cálculo del decreto 170 y carga de los docentes PIE.`,
        'Docentes: asignación de cada docente en texto (lo que antes armaba la hoja "Docentes").',
        '6535: tabla de horas de aula máximas por horas de contrato.',
        'Asignaciones: una fila por asignación. Es la hoja que usa la utilidad al volver a importar este archivo (no cambie la columna "id").'].forEach((t, i) => { const c = wl.getCell(i + 1, 1); c.value = t; if (!i) c.font = { bold: true, size: 13 }; });
      // SR (cursos × asignaturas)
      const cursos = Q.cursos(); const normales = S.asignaciones.filter(a => a.asignatura !== 'pie');
      const usadas = Q.asignaturas().filter(x => x.id !== 'pie' && normales.some(a => a.asignatura === x.id && !a.franja));
      const ws = wb.addWorksheet('SR');
      encabezar(ws, [['Curso', 'cur', 16], ...usadas.map(x => [x.corto || x.nombre, 'a_' + x.id, 13]), ['Franjas y electivos', 'fra', 34], ['Total', 'tot', 8], ['Plan', 'plan', 8]]);
      cursos.forEach(c => {
        const mis = normales.filter(a => this.cursosDe(a).includes(String(c.id)));
        const row = { cur: c.nombre, plan: num(c.horasPlan) || '' };
        usadas.forEach(x => { const xs = mis.filter(a => a.asignatura === x.id && !a.franja); if (xs.length) row['a_' + x.id] = xs.map(a => `${Q.codDoc(a.docente) || 'SIN DOCENTE'} ${fmtN(a.horas)}${a.tipo && a.tipo !== 'SR' ? ' ' + a.tipo : ''}`).join('\n'); });
        const fr = [...new Set(mis.filter(a => a.franja).map(a => a.franja))];
        row.fra = fr.map(f => `${f} (${fmtN(this.unidad('F:' + f)?.horas || 0)} h)`).join('\n');
        row.tot = mis.filter(a => !a.franja && this.cursosDe(a).length === 1).reduce((t, a) => t + num(a.horas), 0) + fr.reduce((t, f) => t + (this.unidad('F:' + f)?.horas || 0), 0);
        const r = ws.addRow(row); r.alignment = { vertical: 'top', wrapText: true };
        if (row.plan && row.tot !== row.plan) r.getCell('tot').fill = relleno('FFFFF2CC');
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
      // PIE {año}
      const wp = wb.addWorksheet(`PIE ${A}`);
      wp.getCell('A1').value = `PROYECCIÓN PIE ${A} · DECRETO 170`; wp.getCell('A1').font = { bold: true, size: 13 };
      encabezar(wp, [['RBD', 'rbd', 7], ['AÑO', 'anio', 7], ['JEC', 'jec', 6], ['CURSO', 'cur', 16], ['MATRÍCULA NEET', 'neet', 10], ['MATRÍCULA NEEP', 'neep', 10], ['HRS. REQUERIDAS DTO. 170', 'req', 11], ['Profesor PIE x NEET', 'hn', 10], ['Profesor PIE x NEEP', 'hp', 10], ['HRS. PED. DOCENTE DIF.', 'ped', 10], ['HRS. CRONO. DOCENTE DIF.', 'cro', 10], ['HRS. CONTRATO DOCENTE DIF.', 'con', 10], ['HRS. CRONO. PROFES. POR CURSO', 'prof', 11], ['', 'x', 3], ['Profesor', 'doc', 34]], 3);
      const T = this.pieTotales();
      T.filas.filter(f => f.activo).forEach(f => wp.addRow({ rbd: num(cfg.rbd) || cfg.rbd, anio: A, jec: f.jec ? 'Sí' : 'No', cur: f.c.id === 'PK' ? 'NT1A' : f.c.id === 'K' ? 'NT2-A' : this.nombreCursoExport(f.c), neet: f.neet, neep: f.neep, req: f.req, hn: f.hN, hp: f.hP, ped: f.ped, cro: f.crono, con: f.contrato ?? '', prof: f.prof, doc: f.asigs.map(a => Q.nombreDoc(a.docente)).join(' / ') }));
      const coord = this.pieDoc('COORD');
      wp.addRow({ rbd: num(cfg.rbd) || cfg.rbd, anio: A, cur: 'COORD. PIE', con: num(coord.horas ?? 44), doc: coord.docente ? Q.nombreDoc(coord.docente) : '' });
      const tp = wp.addRow({ cur: 'TOTAL' }); tp.font = { bold: true };
      ['neet', 'neep', 'req', 'ped', 'con', 'prof'].forEach(k => { const l = wp.getColumn(k).letter; tp.getCell(k).value = { formula: `SUM(${l}4:${l}${tp.number - 1})` }; });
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
  // con la sesión de la plataforma (misma pestaña): la base de la plataforma es la copia oficial
  Nube.sincronizarInicio().then(r => {
    if (r === 'bajado') { toast(`Datos de ${S.anio} traídos de la plataforma.`); P.render(); }
    else if (r === 'servidor-vacio') toast(`La plataforma todavía no tiene datos de ${S.anio}. Use "Subir todo" en Año, respaldo y plataforma.`);
    else P.marcarEstado();
  }).catch(e => toast(e.message, 'error'));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !el('p-modal').hidden) ui.close(); });
});
