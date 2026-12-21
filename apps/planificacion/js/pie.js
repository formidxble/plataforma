/*!
 * Planificación UTP · módulo de la Plataforma del Colegio Marina de Chile.
 */
'use strict';
// =====================================================================
// PIE (DECRETO 170): reemplaza las hojas "PIE 2027", "PIE sin JEC 2027" y "Carga PIE".
// Por curso: matrícula NEET y NEEP → horas requeridas, horas del docente diferencial,
// contrato (tabla 65/35) y horas de otros profesionales. Los docentes PIE se asignan
// como "Apoyo PIE en aula" (tipo PIE, no se ubica en la grilla: es co-docencia).
// Colección `pie`: { id: cursoId, activo, jec, neet, neep, base?, hNeet?, obs } y { id: 'COORD', docente, horas }.
// =====================================================================
Object.assign(P, {
  pieDoc(cid) { return S.pie.find(p => same(p.id, cid)) || { id: String(cid) }; },
  pieJec(c, p = this.pieDoc(c.id)) { return p.jec ?? (c.jornada === 'jec' || c.jornada === 'parv'); },
  /** Mismas columnas que la hoja "PIE 2027" (G a M). */
  pieCalculo(cid) {
    const cfg = DB.cfg(); const c = Q.curso(cid); const p = this.pieDoc(cid);
    const jec = c ? this.pieJec(c, p) : false; const activo = p.activo !== false;
    const neet = num(p.neet), neep = num(p.neep), porNeep = num(cfg.piePorNeep ?? 3);
    const baseRegla = num(jec ? cfg.pieBaseJec ?? 10 : cfg.pieBaseSinJec ?? 7), hNeetRegla = num(jec ? cfg.pieNeetJec ?? 8 : cfg.pieNeetSinJec ?? 6);
    const base = p.base !== undefined && p.base !== '' ? num(p.base) : baseRegla;
    const hNeet = p.hNeet !== undefined && p.hNeet !== '' ? num(p.hNeet) : hNeetRegla;
    const req = activo ? base + neep * porNeep : 0;              // G: horas requeridas (cronológicas)
    const hN = activo ? hNeet : 0, hP = activo ? neep * porNeep : 0; // H, I
    const ped = hN + hP;                                         // J: horas pedagógicas del docente diferencial
    const crono = ped * 45 / 60;                                 // K
    const contrato = ped ? contratoDeAula(ped) : 0;              // L
    const prof = activo ? req - crono : 0;                       // M: horas de otros profesionales
    const asigs = S.asignaciones.filter(a => a.asignatura === 'pie' && this.cursosDe(a).includes(String(cid)));
    const asignadas = asigs.reduce((s, a) => s + num(a.horas), 0);
    return { c, p, jec, activo, neet, neep, base, baseRegla, hNeet, hNeetRegla, req, hN, hP, ped, crono, contrato, prof, asigs, asignadas, falta: ped - asignadas };
  },
  pieTotales() {
    const filas = Q.cursos().map(c => this.pieCalculo(c.id));
    const t = k => filas.reduce((s, f) => s + num(f[k]), 0);
    return { filas, neet: t('neet'), neep: t('neep'), req: t('req'), ped: t('ped'), crono: t('crono'), contrato: t('contrato'), prof: t('prof'), asignadas: t('asignadas') };
  },
  /** Carga de cada docente PIE (hoja "Carga PIE"): cursos atendidos, horas de aula, contrato necesario y lo que tiene. */
  cargaPie() {
    const porDoc = new Map();
    S.asignaciones.filter(a => a.asignatura === 'pie' && a.docente && num(a.horas) > 0).forEach(a => {
      if (!porDoc.has(String(a.docente))) porDoc.set(String(a.docente), []); porDoc.get(String(a.docente)).push(a);
    });
    // docentes PIE sin cursos todavía (los de otras asignaturas con algunas horas PIE en su contrato se informan aparte)
    S.docentes.filter(d => d.depto === 'PIE').forEach(d => { if (!porDoc.has(String(d.id))) porDoc.set(String(d.id), []); });
    const coord = this.pieDoc('COORD');
    return [...porDoc.entries()].map(([id, xs]) => {
      const d = Q.docente(id); const aula = xs.reduce((s, a) => s + num(a.horas), 0);
      const esCoord = same(coord.docente, id); const coordH = esCoord ? num(coord.horas || 44) : 0;
      const cAula = aula ? contratoDeAula(aula) : 0; const excede = cAula === null;
      const necesario = excede ? null : cAula + coordH;
      const tit = num(d?.horas?.pieTit), cta = num(d?.horas?.pieCta);
      const otras = d ? Q.contrato(d) - tit - cta : 0;
      return { id, d, xs, aula, coordH, necesario, excede, tit, cta, otras, dif: excede ? null : tit + cta - necesario };
    }).sort((a, b) => String(a.d?.nombre || a.id).localeCompare(String(b.d?.nombre || b.id), 'es'));
  },

  vista_pie() {
    const T = this.pieTotales(); const cfg = DB.cfg();
    const tab = S.filtro.pie = S.filtro.pie || 'cursos';
    const tabs = `<div class="tabs" role="tablist">${[['cursos', 'Horas por curso (decreto 170)'], ['carga', 'Carga de docentes PIE']].map(([k, l]) => `<button class="tab" role="tab" aria-selected="${tab === k}" onclick="S.filtro.pie='${k}'; P.render()">${esc(l)}</button>`).join('')}</div>`;
    const head = `<header class="page__head"><div><h1>PIE (decreto 170)</h1><p class="lede">Reemplaza las hojas "PIE ${esc(S.anio)}", "PIE sin JEC" y "Carga PIE". Ingrese la matrícula NEET y NEEP de cada curso: las horas requeridas, las del docente diferencial y el contrato (tabla 65/35) se calculan solas. Las horas de apoyo en aula se asignan al docente PIE y suman en su carga y en la entrega.</p></div>
      <div class="row-actions"><button class="btn" onclick="P.nuevoDocentePie()">${ico('user-plus')}Docente PIE</button></div></header>`;
    const stats = `<div class="stats stats--4">
      <div class="stat"><span class="stat__num num">${fmtN(T.neet, 0)} / ${fmtN(T.neep, 0)}</span><span class="stat__label">estudiantes NEET / NEEP</span></div>
      <div class="stat"><span class="stat__num num">${fmtN(T.ped, 0)}</span><span class="stat__label">horas pedagógicas docente diferencial (${fmtN(T.asignadas, 0)} asignadas)</span></div>
      <div class="stat"><span class="stat__num num">${fmtN(T.contrato + num(this.pieDoc('COORD').horas ?? 44), 0)}</span><span class="stat__label">horas de contrato (incluye coordinación)</span></div>
      <div class="stat"><span class="stat__num num">${fmtN(T.prof, 1)}</span><span class="stat__label">horas cronológicas de otros profesionales</span></div></div>`;
    if (tab === 'carga') return head + tabs + stats + this.vistaCargaPie();
    const inp = (cid, k, v, w = 4) => `<input class="input input--sm num" style="width:${w}rem" type="number" min="0" step="1" value="${esc(v ?? '')}" onchange="P.pieSet(${jsq(cid)}, '${k}', this.value)">`;
    const coord = this.pieDoc('COORD');
    return head + tabs + stats + `<section class="panel"><div class="table-wrap pl-sticky-wrap"><table class="table table--dense pl-dense pl-pie">
      <thead><tr><th>Curso</th><th>PIE</th><th>JEC</th><th class="t-num">NEET</th><th class="t-num">NEEP</th><th class="t-num" title="Base + NEEP × ${esc(cfg.piePorNeep ?? 3)}">Hrs. requeridas</th><th class="t-num" title="Horas del profesor PIE por los NEET">Prof. x NEET</th><th class="t-num">Prof. x NEEP</th><th class="t-num">Hrs. ped. doc. dif.</th><th class="t-num">Hrs. crono.</th><th class="t-num">Contrato</th><th class="t-num" title="Horas requeridas − horas cronológicas del docente diferencial">Otros prof.</th><th>Docente PIE asignado</th></tr></thead><tbody>
      ${T.filas.map(f => { const c = f.c; const doc = f.asigs.map(a => `${esc(Q.nombreDoc(a.docente))} <span class="small">(${fmtN(a.horas)} h)</span>`).join('<br>');
        const reglaB = f.base !== f.baseRegla ? ` <span class="chip" data-tone="warn" title="Base distinta a la regla (${fmtN(f.baseRegla)})">base ${fmtN(f.base)}</span>` : '';
        const reglaH = f.hNeet !== f.hNeetRegla ? ` <span class="chip" data-tone="warn" title="Distinto a la regla (${fmtN(f.hNeetRegla)})">≠</span>` : '';
        return `<tr class="${f.activo ? '' : 'is-muted'}"><td><strong>${esc(c.nombre)}</strong></td>
          <td><input type="checkbox" aria-label="Curso con PIE" ${f.activo ? 'checked' : ''} onchange="P.pieSet(${jsq(c.id)}, 'activo', this.checked)"></td>
          <td><input type="checkbox" aria-label="Con JEC" ${f.jec ? 'checked' : ''} onchange="P.pieSet(${jsq(c.id)}, 'jec', this.checked)"></td>
          <td class="t-num">${inp(c.id, 'neet', f.p.neet)}</td><td class="t-num">${inp(c.id, 'neep', f.p.neep)}</td>
          <td class="t-num num">${fmtN(f.req)}${reglaB}</td><td class="t-num num">${fmtN(f.hN)}${reglaH}</td><td class="t-num num">${fmtN(f.hP)}</td>
          <td class="t-num num"><strong>${fmtN(f.ped)}</strong></td><td class="t-num num">${fmtN(f.crono, 2)}</td><td class="t-num num">${f.contrato === null ? '¿?' : fmtN(f.contrato)}</td><td class="t-num num">${fmtN(f.prof, 2)}</td>
          <td>${doc || (f.ped ? '<span class="small">Sin docente</span>' : '')}${f.ped && Math.abs(f.falta) > 0.01 ? ` ${chip(f.falta > 0 ? `faltan ${fmtN(f.falta)} h` : `sobran ${fmtN(-f.falta)} h`, 'proto')}` : ''}
            <button class="icon-btn icon-btn--sm" aria-label="Asignar docente PIE" onclick="P.editarPieCurso(${jsq(c.id)})">${ico('pencil')}</button></td></tr>`; }).join('')}
      <tr><td><strong>Coordinación PIE</strong></td><td colspan="9"></td><td class="t-num">${inp('COORD', 'horas', coord.horas ?? 44)}</td><td></td>
        <td><select class="input input--sm" aria-label="Coordinador/a PIE" onchange="P.pieSet('COORD', 'docente', this.value)"><option value="">Sin asignar</option>${options(Q.docentes().map(d => [d.id, d.nombre || d.codigo]), coord.docente)}</select></td></tr>
      </tbody><tfoot><tr><th>Total</th><th></th><th></th><th class="t-num num">${fmtN(T.neet, 0)}</th><th class="t-num num">${fmtN(T.neep, 0)}</th><th class="t-num num">${fmtN(T.req)}</th><th></th><th></th><th class="t-num num">${fmtN(T.ped)}</th><th class="t-num num">${fmtN(T.crono, 2)}</th><th class="t-num num">${fmtN(T.contrato + num(coord.horas ?? 44))}</th><th class="t-num num">${fmtN(T.prof, 2)}</th><th></th></tr></tfoot></table></div>
      <p class="note small">${ico('info')}Regla: horas requeridas = ${esc(cfg.pieBaseJec ?? 10)} (con JEC) o ${esc(cfg.pieBaseSinJec ?? 7)} (sin JEC) + ${esc(cfg.piePorNeep ?? 3)} por cada NEEP. Profesor PIE por NEET: ${esc(cfg.pieNeetJec ?? 8)} h con JEC, ${esc(cfg.pieNeetSinJec ?? 6)} h sin JEC. Contrato según la tabla 65/35 (editable en "Año, respaldo y plataforma"). Lo marcado en amarillo viene distinto de la regla en la planilla importada: ${S.pie.some(p => p.base !== undefined || p.hNeet !== undefined) ? `<button class="link-btn" onclick="P.pieAplicarRegla()">aplicar la regla a todos</button>` : 'no hay diferencias'}.</p>
      ${this.pieComparacionJec(T)}</section>`;
  },
  /** Lo que mostraba la hoja "PIE sin JEC": cuántas horas cambian si la básica queda sin JEC. */
  pieComparacionJec(T) {
    const cfg = DB.cfg(); const conJec = T.filas.filter(f => f.activo && f.jec); if (!conJec.length) return '';
    const dReq = conJec.length * (num(cfg.pieBaseJec ?? 10) - num(cfg.pieBaseSinJec ?? 7));
    const sinJec = conJec.map(f => { const ped = num(cfg.pieNeetSinJec ?? 6) + f.hP; return { ped, contrato: contratoDeAula(ped) || 0 }; });
    const dPed = conJec.reduce((s, f) => s + f.ped, 0) - sinJec.reduce((s, x) => s + x.ped, 0);
    const dCon = conJec.reduce((s, f) => s + num(f.contrato), 0) - sinJec.reduce((s, x) => s + x.contrato, 0);
    return `<p class="note small">${ico('scale')}Si los ${conJec.length} cursos marcados con JEC quedaran sin JEC: ${fmtN(dReq, 0)} horas requeridas menos, ${fmtN(dPed, 0)} horas pedagógicas menos del docente diferencial y ${fmtN(dCon, 0)} horas de contrato menos.</p>`;
  },
  vistaCargaPie() {
    const filas = this.cargaPie(); const ids = new Set(filas.map(f => f.id));
    const otrosPie = Q.docentes().filter(d => !ids.has(String(d.id)) && Q.contratoTipo(d, 'PIE') > 0);
    if (!filas.length) return `<section class="panel">${empty('users', 'No hay docentes PIE. Importe la DOTACIÓN (hojas PIE y Carga PIE) o agréguelos con "Docente PIE".')}</section>`;
    return `<section class="panel"><div class="table-wrap pl-sticky-wrap"><table class="table table--dense pl-dense"><thead><tr><th>Docente</th><th>Cursos (horas de apoyo)</th><th class="t-num">Aula PIE</th><th class="t-num" title="Contrato según tabla 65/35 para esas horas de aula, más coordinación">Contrato necesario</th><th class="t-num">PIE titular</th><th class="t-num">PIE contrata</th><th class="t-num">Otras horas</th><th class="t-num">Diferencia</th><th>Observaciones</th><th></th></tr></thead><tbody>
      ${filas.map(f => `<tr><td><strong>${esc(f.d?.nombre || f.id)}</strong>${f.d?.vacante ? ' ' + chip('vacante', 'warn') : ''}</td>
        <td class="small">${f.xs.map(a => `${esc(this.cursosDe(a).map(Q.nombreCurso).join(', '))} (${fmtN(a.horas)})`).join(' · ')}${f.coordH ? `${f.xs.length ? ' · ' : ''}Coordinación (${fmtN(f.coordH)})` : ''}${!f.xs.length && !f.coordH ? 'Sin cursos' : ''}</td>
        <td class="t-num num">${fmtN(f.aula)}</td><td class="t-num num">${f.excede ? chip('excede', 'proto') : fmtN(f.necesario)}</td><td class="t-num num">${f.tit ? fmtN(f.tit) : ''}</td><td class="t-num num">${f.cta ? fmtN(f.cta) : ''}</td><td class="t-num num">${f.otras ? fmtN(f.otras) : ''}</td>
        <td class="t-num num">${f.dif === null ? '' : f.dif ? chip((f.dif > 0 ? '+' : '') + fmtN(f.dif), f.dif < 0 ? 'proto' : 'warn') : chip('0', 'conv')}</td><td class="small">${esc(f.d?.obs || '')}</td>
        <td>${f.d ? `<button class="icon-btn icon-btn--sm" aria-label="Editar docente" onclick="P.editarDocente(${jsq(f.id)})">${ico('pencil')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      ${filas.some(f => f.excede) ? `<p class="note">${ico('alert-triangle')}"Excede": las horas de apoyo asignadas superan el máximo de aula de un contrato de 44 h (${maxAula(44)} h según la tabla 65/35). Reparta los cursos entre más docentes.</p>` : ''}
      ${otrosPie.length ? `<p class="note small">${ico('info')}Además, ${otrosPie.length} docentes de otras asignaturas tienen horas PIE en su contrato (${fmtN(otrosPie.reduce((t, d) => t + Q.contratoTipo(d, 'PIE'), 0))} h en total): ${esc(otrosPie.map(d => `${d.codigo || d.nombre} (${fmtN(Q.contratoTipo(d, 'PIE'))})`).join(', '))}.</p>` : ''}
      <p class="note small">${ico('info')}Diferencia = (PIE titular + PIE contrata) − contrato necesario. Negativa: faltan horas de contrato; positiva: quedan horas por asignar. Las horas de contrato se editan en la ficha del docente.</p></section>`;
  },
  pieSet(cid, k, v) {
    const doc = { ...this.pieDoc(cid) };
    if (k === 'activo' || k === 'jec') doc[k] = !!v;
    else if (k === 'docente') doc[k] = v;
    else doc[k] = v === '' ? '' : num(v);
    DB.put('pie', doc); this.render();
  },
  pieAplicarRegla() {
    ui.confirm('Se quitarán las bases y horas por NEET distintas de la regla que venían de la planilla. ¿Continuar?', () => {
      DB.putMany('pie', S.pie.map(p => { const n = { ...p }; delete n.base; delete n.hNeet; return n; })); this.render();
    }, 'Aplicar la regla');
  },
  /** Asigna uno o dos docentes PIE a un curso (co-docencia, no va a la grilla). */
  editarPieCurso(cid) {
    const f = this.pieCalculo(cid); const docs = Q.docentes();
    const filas = f.asigs.length ? f.asigs.map(a => ({ id: a.id, docente: a.docente, horas: num(a.horas) })) : [{ id: '', docente: '', horas: f.ped }];
    while (filas.length < 2) filas.push({ id: '', docente: '', horas: 0 });
    const pie = d => d.depto === 'PIE' || num(d.horas?.pieTit) || num(d.horas?.pieCta);
    const opts = sel => `<option value="">Sin docente</option><optgroup label="Docentes PIE">${options(docs.filter(pie).map(d => [d.id, d.nombre || d.codigo]), sel)}</optgroup><optgroup label="Otros">${options(docs.filter(d => !pie(d)).map(d => [d.id, d.nombre || d.codigo]), sel)}</optgroup>`;
    ui.modal({ title: `Apoyo PIE · ${Q.nombreCurso(cid)}`, size: 'lg',
      body: `<p>El curso requiere <strong>${fmtN(f.ped)} horas pedagógicas</strong> del docente diferencial (${fmtN(f.hN)} por NEET + ${fmtN(f.hP)} por NEEP).</p>
        ${filas.map((x, i) => `<div class="grid-2">${field(i ? 'Segundo docente (opcional)' : 'Docente PIE', `<select class="input" id="pc-d${i}" data-id="${esc(x.id)}">${opts(x.docente)}</select>`)}${field('Horas', `<input class="input num" type="number" min="0" step="1" id="pc-h${i}" value="${esc(x.horas || '')}">`)}</div>`).join('')}
        <p class="note small">${ico('info')}Se guardan como asignaciones "Apoyo PIE en aula" de tipo PIE: suman en la carga del docente y aparecen en la entrega de carga, pero no ocupan bloques en el horario del curso.</p>`,
      onOk: () => {
        filas.forEach((x, i) => {
          const d = el('pc-d' + i).value, h = num(el('pc-h' + i).value);
          if (!d || !h) { if (x.id) DB.remove('asignaciones', x.id); return; }
          const prev = x.id ? DB.get('asignaciones', x.id) : null;
          DB.put('asignaciones', { ...(prev || {}), id: x.id || newId('A'), asignatura: 'pie', cursos: [String(cid)], docente: d, horas: h, tipo: 'PIE' });
        });
        this.render();
      } });
  },
  nuevoDocentePie() {
    ui.modal({ title: 'Nuevo docente PIE', body: `<div class="stack">${field('Nombre completo', '<input class="input" id="np-n">')}${field('Código (opcional, como en la dotación)', '<input class="input" id="np-c" placeholder="APELLIDO-N">')}
      <div class="grid-2">${field('Horas PIE titular', '<input class="input num" type="number" min="0" id="np-t">')}${field('Horas PIE contrata', '<input class="input num" type="number" min="0" id="np-k">')}</div></div>`,
      onOk: () => {
        const n = el('np-n').value.trim(); if (!n) throw new Error('Escriba el nombre.');
        const cod = el('np-c').value.trim();
        const id = idDocente(cod || n); if (Q.docente(id)) throw new Error('Ya existe un docente con ese nombre o código.');
        DB.put('docentes', { id, codigo: cod, nombre: n, depto: 'PIE', horas: { srTit: 0, sepTit: 0, pieTit: num(el('np-t').value), srCta: 0, sepCta: 0, pieCta: num(el('np-k').value) }, bloqueos: [] });
        this.render();
      } });
  }
});
