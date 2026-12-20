/*!
 * Planificación UTP · módulo de la Plataforma del Colegio Marina de Chile.
 */
'use strict';
// =====================================================================
// PARÁMETROS DE HORARIO Y FET (https://lalescu.ro/liviu/fet/, software libre)
// - Exporta un archivo .fet con cursos, docentes, salas, actividades y restricciones.
// - El tiempo se modela en "tics" de 15 minutos (todas las jornadas en una sola grilla real):
//   así FET ve los choques entre jornadas con bloques distintos (mañana hasta 14:30, tarde desde 14:00).
//   Cada actividad dura los tics de sus bloques y solo puede empezar al inicio de un bloque de su jornada.
// - Importa el resultado (archivo *_data_and_timetable.fet o *_activities.xml) como bloques del horario.
// Colección `restricciones`: { id: 'main', ... } y { id: 'D:<docente>', maxDias, maxBloquesDia, maxHuecos }.
// =====================================================================
const DEF_RESTR = { id: 'main', maxHuecosDoc: 6, maxBloquesDiaDoc: 8, minDiasPeso: 95, huecosCurso: true, salas: true, pesoHuecosDoc: 100, maxCambiosSedeDia: 1 };
const LS_FET = anio => 'plan:fet:' + anio;
const xe = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

Object.assign(P, {
  restr() { return { ...DEF_RESTR, ...(S.restricciones.find(r => r.id === 'main') || {}) }; },
  restrDoc(id) { return S.restricciones.find(r => r.id === 'D:' + id) || { id: 'D:' + id }; },
  setRestr(k, v) { DB.put('restricciones', { ...this.restr(), [k]: v }); this.render(); },
  setRestrDoc(id, k, v) { const r = { ...this.restrDoc(id) }; if (v === '' || v === null) delete r[k]; else r[k] = num(v); DB.put('restricciones', r); },

  /** Grilla de tiempo común: inicio, tamaño del tic y conversión de minutos a tics. */
  fetTiempo() {
    const lim = []; S.jornadas.forEach(j => (j.periodos || []).forEach(([a, b]) => lim.push(toMin(a), toMin(b))));
    const t0 = Math.min(...lim), t1 = Math.max(...lim);
    const gcd = (a, b) => b ? gcd(b, a % b) : a;
    let tick = lim.reduce((g, m) => gcd(g, m - t0), 0) || 45;
    if ((t1 - t0) / tick > 60) tick = 15; // FET admite hasta 60 horas por día; los bloques de 40 min se redondean
    const tk = m => Math.round((m - t0) / tick);
    return { t0, t1, tick, tk, n: tk(t1), nombre: i => fmtMin(t0 + i * tick) };
  },
  /** Para una jornada y un largo (en bloques): duraciones posibles en tics y dónde puede empezar cada una. */
  fetInicios(jid, len, T) {
    const per = (Q.jornada(jid)?.periodos || []).map(([a, b]) => [toMin(a), toMin(b)]);
    const pares = this.paresJornada(jid); const out = new Map();
    for (let p = 0; p + len <= per.length; p++) {
      let ok = true; for (let k = 0; k + 1 < len; k++) if (per[p + k][1] !== per[p + k + 1][0]) ok = false;
      if (!ok || (len === 2 && !pares.has(p))) continue;
      const dur = T.tk(per[p + len - 1][1]) - T.tk(per[p][0]); if (dur <= 0) continue;
      if (!out.has(dur)) out.set(dur, []); out.get(dur).push(p);
    }
    return out; // Map(dur → [p…])
  },

  vista_parametros() {
    const R = this.restr(); const T = this.fetTiempo();
    const docs = Q.docentes().map(d => ({ d, c: this.cargaDocente(d.id) })).filter(x => x.c.aula > 0 || S.restricciones.some(r => r.id === 'D:' + x.d.id));
    const n = (k, l, ayuda, min = 0, max = 99) => field(l, `<input class="input num" type="number" min="${min}" max="${max}" value="${esc(R[k] ?? '')}" onchange="P.setRestr('${k}', this.value === '' ? '' : +this.value)"><span class="small">${esc(ayuda)}</span>`);
    const ind = (id, k, ph) => `<input class="input input--sm num" style="width:4.5rem" type="number" min="0" max="44" value="${esc(this.restrDoc(id)[k] ?? '')}" placeholder="${esc(ph)}" onchange="P.setRestrDoc(${jsq(id)}, '${k}', this.value)">`;
    const fet = this.fetResumen();
    return `<header class="page__head"><div><h1>Parámetros de horario y FET</h1><p class="lede">Las condiciones que debe cumplir el horario. Se usan para exportar a <strong>FET</strong> (programa libre de horarios) y traer de vuelta el resultado; también sirven de referencia para el generador propio.</p></div>
      <div class="row-actions"><button class="btn btn--primary" onclick="P.exportarFet()">${ico('file-down')}Exportar a FET (.fet)</button>
        <label class="btn">${ico('file-up')}Importar resultado de FET<input type="file" accept=".fet,.xml" multiple hidden onchange="P.importarFet(this.files); this.value=''"></label></div></header>
      <div class="grid-2">
        <section class="panel"><h2>${ico('sliders-horizontal')}Reglas generales</h2><div class="stack">
          ${n('maxHuecosDoc', 'Horas libres (ventanas) por semana, máximo por docente', 'Bloques de 45 min sin clase entre clases. Vacío = sin límite. Los recreos no cuentan.')}
          ${n('maxBloquesDiaDoc', 'Bloques de clase por día, máximo por docente', 'Vacío = sin límite.', 1, 14)}
          ${n('minDiasPeso', 'Repartir una asignatura en días distintos (importancia %)', '0 = no exigir; 95 = casi siempre; 100 = obligatorio (puede no tener solución).', 0, 100)}
          ${n('maxCambiosSedeDia', 'Cambios de sede por día, máximo por docente (si hay más de 1 sede)', 'Vacío = sin límite. El tiempo de traslado entre sedes se configura en Cursos → Sedes.', 0, 5)}
          <label class="check"><input type="checkbox" ${R.huecosCurso ? 'checked' : ''} onchange="P.setRestr('huecosCurso', this.checked)"><span>Los cursos no tienen horas libres entre clases</span></label>
          <label class="check"><input type="checkbox" ${R.salas ? 'checked' : ''} onchange="P.setRestr('salas', this.checked)"><span>Considerar salas y recintos (laboratorio, gimnasio, sala del curso)</span></label>
          <p class="note small">${ico('info')}Además, siempre: sin choques de curso, docente ni sala; jornadas y bloques sin clases de cada curso; actividades no lectivas y "no disponible" de cada docente; bloques dobles sin cruzar recreos; bloques fijados se respetan.</p></div></section>
        <section class="panel"><h2>${ico('workflow')}Cómo usar FET</h2>
          <ol class="steps"><li>Descargue FET desde <a href="https://lalescu.ro/liviu/fet/" target="_blank" rel="noopener">lalescu.ro/liviu/fet</a> (gratuito, Mac, Windows y Linux).</li>
            <li>Presione <strong>Exportar a FET</strong> y abra el archivo en FET (Archivo → Abrir).</li>
            <li>En FET: Horarios → Generar nuevo. Si no encuentra solución, baje la importancia o afloje reglas aquí y exporte de nuevo.</li>
            <li>FET guarda el resultado en la carpeta <code>fet-results/timetables/…</code>. Importe aquí el archivo <code>…_data_and_timetable.fet</code>.</li>
            <li>Revise choques en Horarios por curso: la utilidad compara con la hora real de cada jornada.</li></ol>
          <p class="small">${fet}</p>
          <p class="small">Grilla para FET: ${esc(T.n)} tramos de ${esc(T.tick)} min por día (${esc(fmtMin(T.t0))} a ${esc(fmtMin(T.t1))}). En FET cada clase de 45 min aparece como ${esc(Math.round(45 / T.tick))} tramos seguidos.</p></section></div>
      <section class="panel"><h2>${ico('user-cog')}Condiciones por docente</h2>
        <p class="small">Deje vacío para usar la regla general. Los horarios "no disponible" se editan en la ficha del docente.</p>
        <div class="table-wrap"><table class="table table--dense"><thead><tr><th>Docente</th><th class="t-num">Aula</th><th class="t-num">Días máx. por semana</th><th class="t-num">Bloques máx. por día</th><th class="t-num">Ventanas máx. por semana</th><th>No disponible</th><th></th></tr></thead><tbody>
        ${docs.map(x => `<tr><td>${esc(x.d.nombre || x.d.codigo)} <span class="small">${esc(x.d.codigo || '')}</span></td><td class="t-num num">${fmtN(x.c.aula)}</td>
          <td class="t-num">${ind(x.d.id, 'maxDias', '5')}</td><td class="t-num">${ind(x.d.id, 'maxBloquesDia', R.maxBloquesDiaDoc || '—')}</td><td class="t-num">${ind(x.d.id, 'maxHuecos', R.maxHuecosDoc ?? '—')}</td>
          <td class="small">${(x.d.bloqueos || []).length ? esc((x.d.bloqueos || []).map(b => `${DIAS_C[b.dia] || ''} ${b.ini}–${b.fin}`).join(', ')) : ''}</td>
          <td><button class="icon-btn icon-btn--sm" aria-label="Editar docente" onclick="P.editarDocente(${jsq(x.d.id)})">${ico('pencil')}</button></td></tr>`).join('') || `<tr><td colspan="7">${empty('users', 'No hay docentes con horas de aula.')}</td></tr>`}</tbody></table></div></section>`;
  },
  fetResumen() {
    try { const m = JSON.parse(localStorage.getItem(LS_FET(S.anio)) || 'null'); if (m?.fecha) return `Última exportación: ${fmtFecha(m.fecha.slice(0, 10))} ${m.fecha.slice(11, 16)}, ${Object.keys(m.acts || {}).length} actividades.`; } catch (e) { /* sin datos */ }
    return 'Todavía no se ha exportado a FET en este navegador.';
  },

  // ===================================================================
  // EXPORTAR
  // ===================================================================
  fetConstruir() {
    const R = this.restr(); const T = this.fetTiempo(); const us = this.unidades();
    const bt = Math.max(1, Math.round(45 / T.tick)); // tics por bloque de 45 min
    const avisos = [];
    // nombres únicos
    const nomDoc = new Map(), usados = new Set();
    S.docentes.forEach(d => { let n = String(d.codigo || d.nombre || d.id).trim(); if (usados.has(n)) n = `${n} (${d.id})`; usados.add(n); nomDoc.set(String(d.id), n); });
    const nomCurso = c => Q.curso(c)?.nombre || String(c);
    const subj = new Set();
    // actividades
    const acts = []; let id = 0; const tagsUsados = new Set();
    us.forEach(u => {
      if (!u.cursos.length) return;
      const fijas = S.sesiones.filter(s => s.u === u.key && s.fijo);
      const resto = u.horas - fijas.reduce((t, s) => t + (s.len || 1), 0);
      const partes = [];
      fijas.forEach(s => {
        const per = this.periodosCurso(u.cursos[0]); const a = per[s.p], b = per[s.p + (s.len || 1) - 1];
        if (!a || !b) return; partes.push({ len: s.len || 1, dur: T.tk(b.fin) - T.tk(a.ini), fijo: { dia: s.dia, tic: T.tk(a.ini) } });
      });
      const agregar = len => {
        const ops = this.fetInicios(u.jornada, len, T);
        if (!ops.size) { if (len > 1) { for (let k = 0; k < len; k++) agregar(1); } else avisos.push(`${u.etiqueta} (${u.cursos.map(nomCurso).join(', ')}): su jornada no tiene bloques donde ubicarla.`); return; }
        const [dur] = [...ops.entries()].sort((a, b) => b[1].length - a[1].length)[0];
        const tag = `${u.jornada}-${len}-${dur}`; tagsUsados.add(tag); partes.push({ len, dur, tag });
      };
      if (resto > 0) this.partir(resto, u.bloque).forEach(agregar);
      if (!partes.length) return;
      const subject = u.franja || Q.asig(u.asignatura)?.nombre || u.asignatura; subj.add(subject);
      const grupo = partes.length > 1 ? id + 1 : 0; const total = partes.reduce((t, x) => t + x.dur, 0); const ids = [];
      partes.forEach(x => { id++; ids.push(id); acts.push({ id, grupo, total, u, subject, ...x, docentes: u.docentes.map(d => nomDoc.get(String(d))).filter(Boolean), cursos: u.cursos.map(nomCurso) }); });
      if (ids.length > 1 && ids.length <= 5 && num(R.minDiasPeso) > 0) acts.push({ minDias: ids });
    });
    const reales = acts.filter(a => a.id);
    // tiempo: horas de FET = tics
    const horas = Array.from({ length: T.n }, (_, i) => T.nombre(i));
    const notAvail = []; // [tipo, nombre, [[dia, tic]…]]
    // cursos: fuera de su jornada, recreos y bloques sin clases
    Q.cursos().forEach(c => {
      if (!reales.some(a => a.cursos.includes(c.nombre))) return;
      const per = this.periodosCurso(c.id); const libres = [];
      for (let dia = 0; dia < 5; dia++) {
        const ok = new Set(); per.forEach(p => { if ((c.mascara || []).includes(`${dia}-${p.i}`)) return; for (let t = T.tk(p.ini); t < T.tk(p.fin); t++) ok.add(t); });
        for (let t = 0; t < T.n; t++) if (!ok.has(t)) libres.push([dia, t]);
      }
      notAvail.push(['Students', c.nombre, libres]);
      // capacidad: FET rechaza el archivo completo si a un curso no le caben sus clases
      const ocupa = reales.filter(a => a.cursos.includes(c.nombre)).reduce((t, a) => t + a.dur, 0), cabe = 5 * T.n - libres.length;
      if (ocupa > cabe) avisos.push(`${c.nombre}: tiene ${fmtN(ocupa / bt)} bloques de clase y su jornada solo ${fmtN(cabe / bt)}. FET no generará nada hasta corregirlo (horas de la asignación, jornada o bloques sin clases).`);
    });
    // docentes: no disponible y actividades no lectivas
    S.docentes.forEach(d => {
      if (!reales.some(a => a.docentes.includes(nomDoc.get(String(d.id))))) return;
      const set = new Set();
      this.actividadesDocente(d.id).forEach(a => {
        const dias = Number.isFinite(a.dia) ? [a.dia] : [0, 1, 2, 3, 4];
        dias.forEach(dia => { for (let t = 0; t < T.n; t++) { const ini = T.t0 + t * T.tick, fin = ini + T.tick; if (ini < a.fin && fin > a.ini) set.add(`${dia}-${t}`); } });
      });
      if (set.size) notAvail.push(['Teacher', nomDoc.get(String(d.id)), [...set].map(k => k.split('-').map(Number))]);
      // capacidad del docente por tipo de bloque (por ejemplo, más bloques dobles que espacios dobles libres en su jornada)
      const nom = nomDoc.get(String(d.id)); const porTag = new Map();
      reales.filter(a => a.tag && a.docentes.includes(nom)).forEach(a => porTag.set(a.tag, (porTag.get(a.tag) || 0) + 1));
      porTag.forEach((cuantas, tag) => {
        const [jid, len, dur] = tag.split('-'); const per = Q.jornada(jid)?.periodos || [];
        const libres = (this.fetInicios(jid, +len, T).get(+dur) || []).reduce((t, p) => { const t0 = T.tk(toMin(per[p][0])); for (let dia = 0; dia < 5; dia++) { let ok = true; for (let k = t0; k < t0 + +dur; k++) if (set.has(`${dia}-${k}`)) ok = false; if (ok) t++; } return t; }, 0);
        if (cuantas > libres) avisos.push(`${nom}: tiene ${cuantas} ${+len === 2 ? 'bloques dobles' : 'bloques de ' + len + ' h'} en la jornada ${Q.jornada(jid)?.nombre || jid}, pero esa jornada solo ofrece ${libres} espacios así en la semana (descontando sus actividades y horarios no disponibles). FET no encontrará solución: divida algún bloque doble en dos de 1 h (largo de bloque en la asignación) o reparta las horas.`);
      });
    });
    // recreos dentro de la jornada: se descuentan de las ventanas de los docentes
    const recreoTics = Math.max(0, ...S.jornadas.map(j => { const per = (j.periodos || []).map(([a, b]) => [T.tk(toMin(a)), T.tk(toMin(b))]); let r = 0; for (let i = 0; i + 1 < per.length; i++) r += Math.max(0, per[i + 1][0] - per[i][1]); return r; }));
    const maxGapsTics = g => g === '' || g === undefined || g === null ? null : Math.round(num(g) * bt + recreoTics * 5);
    // salas
    const salas = R.salas ? S.espacios.filter(e => reales.some(a => a.u.espacios.length === 1 && same(a.u.espacios[0], e.id))) : [];
    const multiSala = reales.filter(a => R.salas && a.u.espacios.length > 1).length;
    if (multiSala) avisos.push(`${multiSala} actividades usan varias salas a la vez (franjas): se exportan sin sala y la utilidad revisa las salas al importar.`);

    // ---------------- XML ----------------
    const L = []; const w = s => L.push(s);
    const tiempoNA = (lista) => lista.map(([dia, t]) => `<Not_Available_Time><Day>${xe(DIAS[dia])}</Day><Hour>${xe(horas[t])}</Hour></Not_Available_Time>`).join('');
    const cfg = DB.cfg();
    w('<?xml version="1.0" encoding="UTF-8"?>');
    w('<fet version="6.9.0">');
    w(`<Institution_Name>${xe(cfg.colegio || '')}</Institution_Name>`);
    w(`<Comments>${xe(`Exportado desde Planificación ${S.anio} el ${new Date().toLocaleString('es-CL')}. Cada tramo dura ${T.tick} min; una clase de 45 min = ${bt} tramos.`)}</Comments>`);
    w(`<Days_List><Number_of_Days>5</Number_of_Days>${DIAS.map(d => `<Day><Name>${xe(d)}</Name></Day>`).join('')}</Days_List>`);
    w(`<Hours_List><Number_of_Hours>${horas.length}</Number_of_Hours>${horas.map(h => `<Hour><Name>${xe(h)}</Name></Hour>`).join('')}</Hours_List>`);
    w(`<Subjects_List>${[...subj].sort().map(s => `<Subject><Name>${xe(s)}</Name><Comments></Comments></Subject>`).join('\n')}</Subjects_List>`);
    w(`<Activity_Tags_List>${[...tagsUsados].map(t => `<Activity_Tag><Name>${xe(t)}</Name><Printable>false</Printable><Comments></Comments></Activity_Tag>`).join('\n')}</Activity_Tags_List>`);
    const docsUsados = [...new Set(reales.flatMap(a => a.docentes))].sort();
    w(`<Teachers_List>${docsUsados.map(n => `<Teacher><Name>${xe(n)}</Name><Target_Number_of_Hours>0</Target_Number_of_Hours><Qualified_Subjects></Qualified_Subjects><Comments></Comments></Teacher>`).join('\n')}</Teachers_List>`);
    const cursosUsados = Q.cursos().filter(c => reales.some(a => a.cursos.includes(c.nombre)));
    w(`<Students_List>${cursosUsados.map(c => `<Year><Name>${xe(c.nombre)}</Name><Number_of_Students>0</Number_of_Students><Comments></Comments></Year>`).join('\n')}</Students_List>`);
    w('<Activities_List>');
    reales.forEach(a => w(`<Activity>${a.docentes.map(n => `<Teacher>${xe(n)}</Teacher>`).join('')}<Subject>${xe(a.subject)}</Subject>${a.tag ? `<Activity_Tag>${xe(a.tag)}</Activity_Tag>` : ''}${a.cursos.map(n => `<Students>${xe(n)}</Students>`).join('')}<Duration>${a.dur}</Duration><Total_Duration>${a.total}</Total_Duration><Id>${a.id}</Id><Activity_Group_Id>${a.grupo}</Activity_Group_Id><Active>true</Active><Comments>${xe(`plan|${a.u.key}|${a.len}|${a.fijo ? 1 : 0}`)}</Comments></Activity>`));
    w('</Activities_List>');
    const sedesEnUso = [...new Set(salas.map(e => Q.nombreSede(e.sede)))];
    w(`<Buildings_List>${sedesEnUso.map(n => `<Building><Name>${xe(n)}</Name><Comments></Comments></Building>`).join('\n')}</Buildings_List>`);
    w(`<Rooms_List>${salas.map(e => `<Room><Name>${xe(e.nombre)}</Name><Building>${xe(Q.nombreSede(e.sede))}</Building><Capacity>30000</Capacity><Virtual>false</Virtual><Comments></Comments></Room>`).join('\n')}</Rooms_List>`);
    const ok = '<Active>true</Active><Comments></Comments>';
    w('<Time_Constraints_List>');
    w(`<ConstraintBasicCompulsoryTime><Weight_Percentage>100</Weight_Percentage>${ok}</ConstraintBasicCompulsoryTime>`);
    notAvail.filter(x => x[2].length).forEach(([tipo, nombre, lista]) => {
      if (tipo === 'Students') w(`<ConstraintStudentsSetNotAvailableTimes><Weight_Percentage>100</Weight_Percentage><Students>${xe(nombre)}</Students><Number_of_Not_Available_Times>${lista.length}</Number_of_Not_Available_Times>${tiempoNA(lista)}${ok}</ConstraintStudentsSetNotAvailableTimes>`);
      else w(`<ConstraintTeacherNotAvailableTimes><Weight_Percentage>100</Weight_Percentage><Teacher>${xe(nombre)}</Teacher><Number_of_Not_Available_Times>${lista.length}</Number_of_Not_Available_Times>${tiempoNA(lista)}${ok}</ConstraintTeacherNotAvailableTimes>`);
    });
    // dónde puede empezar cada tipo de actividad (inicio de bloque de su jornada, sin cruzar recreos)
    [...tagsUsados].forEach(tag => {
      const [jid, len, dur] = tag.split('-'); const ps = this.fetInicios(jid, +len, T).get(+dur) || [];
      const per = (Q.jornada(jid)?.periodos || []); const starts = [];
      for (let dia = 0; dia < 5; dia++) ps.forEach(p => starts.push([dia, T.tk(toMin(per[p][0]))]));
      w(`<ConstraintActivitiesPreferredStartingTimes><Weight_Percentage>100</Weight_Percentage><Teacher_Name></Teacher_Name><Students_Name></Students_Name><Subject_Name></Subject_Name><Activity_Tag_Name>${xe(tag)}</Activity_Tag_Name><Number_of_Preferred_Starting_Times>${starts.length}</Number_of_Preferred_Starting_Times>${starts.map(([d, t]) => `<Preferred_Starting_Time><Preferred_Starting_Day>${xe(DIAS[d])}</Preferred_Starting_Day><Preferred_Starting_Hour>${xe(horas[t])}</Preferred_Starting_Hour></Preferred_Starting_Time>`).join('')}${ok}</ConstraintActivitiesPreferredStartingTimes>`);
    });
    reales.filter(a => a.fijo).forEach(a => w(`<ConstraintActivityPreferredStartingTime><Weight_Percentage>100</Weight_Percentage><Activity_Id>${a.id}</Activity_Id><Preferred_Day>${xe(DIAS[a.fijo.dia])}</Preferred_Day><Preferred_Hour>${xe(horas[a.fijo.tic])}</Preferred_Hour><Permanently_Locked>true</Permanently_Locked>${ok}</ConstraintActivityPreferredStartingTime>`));
    acts.filter(a => a.minDias).forEach(a => w(`<ConstraintMinDaysBetweenActivities><Weight_Percentage>${num(R.minDiasPeso)}</Weight_Percentage><Consecutive_If_Same_Day>true</Consecutive_If_Same_Day><Number_of_Activities>${a.minDias.length}</Number_of_Activities>${a.minDias.map(i => `<Activity_Id>${i}</Activity_Id>`).join('')}<MinDays>1</MinDays>${ok}</ConstraintMinDaysBetweenActivities>`));
    // ventanas: solo para docentes de un turno (quien trabaja mañana y tarde espera entre jornadas y FET lo contaría como ventana)
    const turno = jid => jid === 'tarde' || (Q.jornada(jid)?.periodos?.[0] && toMin(Q.jornada(jid).periodos[0][0]) >= 13 * 60) ? 'T' : 'M';
    const turnosDoc = new Map(); reales.forEach(a => a.docentes.forEach(n => { if (!turnosDoc.has(n)) turnosDoc.set(n, new Set()); turnosDoc.get(n).add(turno(a.u.jornada)); }));
    const unTurno = n => (turnosDoc.get(n)?.size || 0) === 1;
    const mixtos = docsUsados.filter(n => !unTurno(n));
    const conHuecosPropios = new Set(S.restricciones.filter(r => String(r.id).startsWith('D:') && r.maxHuecos !== undefined).map(r => nomDoc.get(String(r.id).slice(2))));
    const gG = maxGapsTics(R.maxHuecosDoc);
    if (gG !== null) docsUsados.filter(n => unTurno(n) && !conHuecosPropios.has(n)).forEach(n => w(`<ConstraintTeacherMaxGapsPerWeek><Weight_Percentage>${num(R.pesoHuecosDoc ?? 100)}</Weight_Percentage><Teacher_Name>${xe(n)}</Teacher_Name><Max_Gaps>${gG}</Max_Gaps>${ok}</ConstraintTeacherMaxGapsPerWeek>`));
    if (gG !== null && mixtos.length) avisos.push(`${mixtos.length} docentes hacen clases en la mañana y en la tarde: a ellos no se les limita las ventanas (${mixtos.slice(0, 8).join(', ')}${mixtos.length > 8 ? '…' : ''}). Puede fijarles un máximo propio en "Condiciones por docente".`);
    if (R.maxBloquesDiaDoc !== '' && R.maxBloquesDiaDoc != null) w(`<ConstraintTeachersMaxHoursDaily><Weight_Percentage>100</Weight_Percentage><Maximum_Hours_Daily>${Math.round(num(R.maxBloquesDiaDoc) * bt)}</Maximum_Hours_Daily>${ok}</ConstraintTeachersMaxHoursDaily>`);
    if (R.huecosCurso) w(`<ConstraintStudentsMaxGapsPerWeek><Weight_Percentage>100</Weight_Percentage><Max_Gaps>0</Max_Gaps>${ok}</ConstraintStudentsMaxGapsPerWeek>`);
    S.restricciones.filter(r => String(r.id).startsWith('D:')).forEach(r => {
      const n = nomDoc.get(String(r.id).slice(2)); if (!n || !docsUsados.includes(n)) return;
      if (r.maxDias) w(`<ConstraintTeacherMaxDaysPerWeek><Weight_Percentage>100</Weight_Percentage><Teacher_Name>${xe(n)}</Teacher_Name><Max_Days_Per_Week>${num(r.maxDias)}</Max_Days_Per_Week>${ok}</ConstraintTeacherMaxDaysPerWeek>`);
      if (r.maxBloquesDia) w(`<ConstraintTeacherMaxHoursDaily><Weight_Percentage>100</Weight_Percentage><Teacher_Name>${xe(n)}</Teacher_Name><Maximum_Hours_Daily>${Math.round(num(r.maxBloquesDia) * bt)}</Maximum_Hours_Daily>${ok}</ConstraintTeacherMaxHoursDaily>`);
      if (r.maxHuecos !== undefined) w(`<ConstraintTeacherMaxGapsPerWeek><Weight_Percentage>100</Weight_Percentage><Teacher_Name>${xe(n)}</Teacher_Name><Max_Gaps>${maxGapsTics(r.maxHuecos)}</Max_Gaps>${ok}</ConstraintTeacherMaxGapsPerWeek>`);
    });
    w('</Time_Constraints_List>');
    w('<Space_Constraints_List>');
    w(`<ConstraintBasicCompulsorySpace><Weight_Percentage>100</Weight_Percentage>${ok}</ConstraintBasicCompulsorySpace>`);
    if (R.salas) reales.filter(a => a.u.espacios.length === 1).forEach(a => { const e = Q.espacio(a.u.espacios[0]); if (e && salas.includes(e)) w(`<ConstraintActivityPreferredRoom><Weight_Percentage>100</Weight_Percentage><Activity_Id>${a.id}</Activity_Id><Room>${xe(e.nombre)}</Room><Permanently_Locked>${a.fijo ? 'true' : 'false'}</Permanently_Locked>${ok}</ConstraintActivityPreferredRoom>`); });
    if (R.salas && sedesEnUso.length > 1) {
      if (R.maxCambiosSedeDia !== '' && R.maxCambiosSedeDia != null) {
        w(`<ConstraintTeachersMaxBuildingChangesPerDay><Weight_Percentage>100</Weight_Percentage><Max_Building_Changes_Per_Day>${Math.max(0, Math.round(num(R.maxCambiosSedeDia)))}</Max_Building_Changes_Per_Day>${ok}</ConstraintTeachersMaxBuildingChangesPerDay>`);
      }
      const trasladoMin = Math.max(0, ...Q.sedes().map(sd => num(sd.trasladoMin)));
      const ticsTraslado = Math.ceil(trasladoMin / T.tick);
      if (ticsTraslado > 0) {
        w(`<ConstraintTeachersMinGapsBetweenBuildingChanges><Weight_Percentage>100</Weight_Percentage><Min_Gaps_Between_Building_Changes>${ticsTraslado}</Min_Gaps_Between_Building_Changes>${ok}</ConstraintTeachersMinGapsBetweenBuildingChanges>`);
      }
    }
    w('</Space_Constraints_List>');
    w('</fet>');
    const mapa = { fecha: new Date().toISOString(), tick: T.tick, t0: T.t0, acts: Object.fromEntries(reales.map(a => [a.id, [a.u.key, a.len, a.fijo ? 1 : 0]])) };
    return { xml: L.join('\n'), mapa, avisos, n: reales.length, horas: reales.reduce((t, a) => t + a.len, 0), docentes: docsUsados.length, cursos: cursosUsados.length };
  },
  exportarFet() {
    const r = this.fetConstruir();
    if (!r.n) return toast('No hay asignaciones para exportar. Importe la DOTACIÓN primero.', 'error');
    try { localStorage.setItem(LS_FET(S.anio), JSON.stringify(r.mapa)); } catch (e) { /* lleno */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.xml], { type: 'application/xml' })); a.download = `Horarios ${S.anio}.fet`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    ui.modal({ title: 'Archivo para FET', hideOk: true, body: `<p>Se exportaron <strong>${r.n} actividades</strong> (${r.horas} horas de clase) de ${r.cursos} cursos y ${r.docentes} docentes.</p>
      ${r.avisos.length ? `<div class="pl-avisos">${r.avisos.map(x => `<p class="note">${ico('alert-triangle')}${esc(x)}</p>`).join('')}</div>` : ''}
      <p class="small">Ábralo en FET, genere el horario y luego importe aquí el archivo <code>…_data_and_timetable.fet</code> que FET deja en la carpeta de resultados.</p>` });
    this.render();
  },

  // ===================================================================
  // IMPORTAR RESULTADO
  // ===================================================================
  async importarFet(files) {
    try {
      const textos = await Promise.all([...files].map(f => f.text()));
      let mapa = {}, colocadas = []; let T = this.fetTiempo();
      const guardado = (() => { try { return JSON.parse(localStorage.getItem(LS_FET(S.anio)) || 'null'); } catch (e) { return null; } })();
      const hijos = (n, tag) => [...n.children].filter(x => x.tagName === tag);
      const txt = (n, tag) => (hijos(n, tag)[0]?.textContent || '').trim();
      textos.forEach(t => {
        const doc = new DOMParser().parseFromString(t, 'application/xml');
        if (doc.getElementsByTagName('parsererror').length) throw new Error('Uno de los archivos no es XML válido.');
        const raiz = doc.documentElement;
        if (raiz.tagName === 'fet') {
          const al = hijos(raiz, 'Activities_List')[0];
          (al ? hijos(al, 'Activity') : []).forEach(a => { const c = txt(a, 'Comments').split('|'); if (c[0] === 'plan') mapa[txt(a, 'Id')] = [c[1], +c[2], +c[3]]; });
          const tc = hijos(raiz, 'Time_Constraints_List')[0];
          (tc ? hijos(tc, 'ConstraintActivityPreferredStartingTime') : []).forEach(c => colocadas.push({ id: txt(c, 'Activity_Id'), dia: txt(c, 'Preferred_Day'), hora: txt(c, 'Preferred_Hour') }));
        } else if (raiz.tagName === 'Activities_Timetable') {
          hijos(raiz, 'Activity').forEach(a => { if (txt(a, 'Day') && txt(a, 'Hour')) colocadas.push({ id: txt(a, 'Id'), dia: txt(a, 'Day'), hora: txt(a, 'Hour') }); });
        }
      });
      if (!Object.keys(mapa).length && guardado?.acts) mapa = guardado.acts;
      if (!Object.keys(mapa).length) throw new Error('No se reconocen las actividades. Importe el archivo "…_data_and_timetable.fet" (o el .xml junto con ese archivo).');
      if (!colocadas.length) throw new Error('El archivo no trae un horario generado. En FET, genere el horario y use el archivo de la carpeta de resultados.');
      // última ubicación de cada actividad (en el .fet de resultados puede haber restricciones previas repetidas)
      const porId = new Map(); colocadas.forEach(c => porId.set(String(c.id), c));
      const nuevas = [], problemas = []; const unidades = new Set();
      porId.forEach((c, id) => {
        const m = mapa[id]; if (!m) return; const [key, len, fijo] = m; unidades.add(key);
        if (fijo) return; // los bloques fijos ya están en la utilidad
        const u = this.unidad(key); if (!u) { problemas.push(`La actividad ${id} corresponde a una asignación que ya no existe.`); return; }
        const dia = DIAS.findIndex(d => norm(d) === norm(c.dia)); const min = toMin(c.hora);
        const p = this.periodosCurso(u.cursos[0]).findIndex(x => T.tk(x.ini) === T.tk(min));
        if (dia < 0 || p < 0) { problemas.push(`${u.etiqueta}: FET la puso el ${c.dia} a las ${c.hora}, que no coincide con un bloque de su jornada.`); return; }
        nuevas.push({ id: newId('S'), u: key, dia, p, len: len || 1, fijo: false });
      });
      const sinUbicar = Object.keys(mapa).filter(id => !porId.has(String(id)) && !mapa[id][2]).length;
      ui.modal({ title: 'Resultado de FET', okText: 'Reemplazar el horario', body: `<p>FET ubicó <strong>${nuevas.length} bloques</strong> de ${unidades.size} asignaciones.${sinUbicar ? ` ${sinUbicar} actividades quedaron sin ubicar (resultado parcial).` : ''}</p>
        ${problemas.length ? `<div class="pl-avisos">${problemas.slice(0, 12).map(x => `<p class="note">${ico('alert-triangle')}${esc(x)}</p>`).join('')}${problemas.length > 12 ? `<p class="small">…y ${problemas.length - 12} más.</p>` : ''}</div>` : ''}
        <p>Se reemplazan los bloques no fijados de esas asignaciones; los fijados se mantienen.</p>`,
        onOk: () => {
          DB.removeWhere('sesiones', s => !s.fijo && s.u && unidades.has(s.u));
          DB.putMany('sesiones', nuevas);
          const ch = this.analizar().choques.length;
          toast(ch ? `Horario de FET importado. Hay ${ch} choques por revisar (hora real entre jornadas o salas compartidas).` : 'Horario de FET importado sin choques.', ch ? 'warn' : 'ok');
          this.render();
        } });
    } catch (e) { console.error(e); toast(e.message, 'error'); }
  }
});
