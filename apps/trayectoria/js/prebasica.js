// =====================================================================
// PRE-BÁSICA (PRE-KÍNDER Y KÍNDER): EVALUACIÓN POR NIVELES DE LOGRO
// - No hay notas ni repitencia: se evalúan objetivos de aprendizaje (OA) con L, ML, PL o NE por semestre.
// - Se suben los Excel del 1° y 2° semestre (una hoja por curso, ámbitos y núcleos, estudiantes en columnas).
// - Cada estudiante tiene su pestaña «Evaluación Pre-básica» con la evolución y un análisis con IA.
// - Se imprimen informes formales (por estudiante o de todo el curso).
// Guardado: en el estudiante solo van los niveles (una letra por OA); los textos de ámbitos, núcleos y
// objetivos se guardan una vez en la configuración (catálogo), para no hacer pesada la base de datos.
// =====================================================================
const PRE_NIV = { L: ['Logrado', '#1f7a4d', '#e3f4ea'], M: ['Medianamente logrado', '#8a6d00', '#fff3cf'], P: ['Por lograr', '#b42318', '#fde8e6'], N: ['No evaluado', '#5b6478', '#eceff4'] };
const PRE_COD = { L: 'L', ML: 'M', PL: 'P', NE: 'N' }, PRE_SIG = { L: 'L', M: 'ML', P: 'PL', N: 'NE' }, PRE_PUNT = { L: 3, M: 2, P: 1 };
const PRE_SEM = { s1: 'Primer semestre', s2: 'Segundo semestre' };
const preNorm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-ZÑ0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

Object.assign(app, {
  preEsCurso(c) { return CON_PRE.test(String(c || '')); },
  prePuede() { return hasAccess('editar_fichas') || hasAccess('gestionar_usuarios') || hasAccess('configurar_sistema') || hasAccess('agregar_entrevistas'); },
  preCatalogos() { return (State.variables && State.variables.preCatalogos) || {}; },
  /** Códigos de curso de Pre-básica que existen en la plataforma. */
  preCursos() { const set = new Set([...ALL_COURSES, ...(State.rawCoursesDB || []).map(c => c.name), ...State.rawStudents.map(s => this.courseNameOf(s))].filter(c => c && this.preEsCurso(c))); return [...set]; },

  // ---------------- LECTURA DEL EXCEL ----------------
  async preCargarXlsx() {
    if (window.XLSX) return; try { await Libs.cargar('xlsx'); return; } catch (e) { /* prueba la fuente alternativa */ }
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar el lector de Excel. Revise su conexión.')); document.head.appendChild(s); });
  },
  /** Interpreta una hoja: título, educadora, periodo, y por cada ámbito los OA con el nivel de cada estudiante. */
  preParsearHoja(ws, nombreHoja) {
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }), cel = (r, i) => String((rows[r] || [])[i] ?? '').trim();
    let nivel = '', educadora = '', periodo = '';
    for (let r = 0; r < Math.min(rows.length, 8); r++) { const t = cel(r, 1); let m; if ((m = t.match(/^NIVEL:\s*(.+)/i))) nivel = m[1]; else if ((m = t.match(/^EDUCADORA:\s*(.+)/i))) educadora = m[1]; else if ((m = t.match(/^PERIODO:\s*(.+)/i))) periodo = m[1]; }
    const mp = periodo.match(/(PRIMER|SEGUNDO|1\S*|2\S*)\s+SEMESTRE\s+(\d{4})/i), sem = mp ? (/^(PRIMER|1)/i.test(mp[1]) ? 's1' : 's2') : '', anio = mp ? mp[2] : (periodo.match(/\d{4}/) || [''])[0];
    const nt = /SEGUNDO NIVEL|NT2|K[IÍ]NDER/i.test(nivel) && !/PRE/i.test(nivel) ? 'NT2' : 'NT1', est = new Map(), cat = [];
    let nucleo = '';
    // Segunda pasada: encabezados de estudiantes y filas de objetivos
    let cols = [], iAmb = '';
    for (let r = 0; r < rows.length; r++) {
      const b = cel(r, 1), m = b.match(/^[ÁA]MBITO:\s*(.+)/i);
      if (m) { iAmb = m[1].trim(); nucleo = ''; cols = []; continue; }
      if (/^N[ÚU]CLEO$/i.test(b)) { cols = []; for (let c = 10; c < (rows[r] || []).length; c++) { const v = cel(r, c); if (!v || /^N[º°][A-Z]{2}$/i.test(v)) break; cols.push({ c, nombre: v }); } cols.forEach(x => { if (!est.has(x.nombre)) est.set(x.nombre, new Map()); }); continue; }
      if (!cols.length || !iAmb) continue;
      const oa = cel(r, 2), ind = cel(r, 3);
      if (b) nucleo = b;
      if (!oa && !ind) continue;
      const clave = `${iAmb}|${nucleo}|${oa}|${ind.slice(0, 40)}`;
      if (!cat.some(x => x.k === clave)) cat.push({ k: clave, a: iAmb, n: nucleo, o: oa, i: ind });
      cols.forEach(x => { const v = cel(r, x.c).toUpperCase(); if (PRE_COD[v]) est.get(x.nombre).set(clave, PRE_COD[v]); });
    }
    return { hoja: nombreHoja, nivel, nt, educadora, periodo, sem, anio, catalogo: cat, estudiantes: [...est.entries()].map(([nombre, mp2]) => ({ nombre, niveles: mp2 })).filter(e => e.niveles.size) };
  },
  /** Estudiante de la plataforma para un nombre del Excel («Jahir Cartone»): todas sus palabras deben estar en el nombre. */
  preBuscarEstudiante(nombre, curso) {
    const A = preNorm(nombre).split(' ').filter(w => w.length > 1); if (A.length < 1) return null;
    const pool = State.rawStudents.filter(s => s.status !== 'blocked'), enCurso = pool.filter(s => this.courseNameOf(s) === curso);
    const buscar = lista => { const hits = lista.filter(s => { const B = new Set(preNorm(s.name).split(' ')); return A.every(w => B.has(w)); }); return hits.length === 1 ? hits[0] : null; };
    return buscar(enCurso) || buscar(pool.filter(s => this.preEsCurso(this.courseNameOf(s))));
  },
  preCursoPorDefecto(h) {
    const cs = this.preCursos(), letra = (String(h.hoja).trim().slice(-1) || '').toUpperCase();
    const base = cs.filter(c => h.nt === 'NT1' ? /pre/i.test(c) : !/pre/i.test(c) && /k[ií]nder/i.test(c));
    return base.find(c => new RegExp(`\\b${letra}$`).test(c.trim())) || base[0] || cs[0] || '';
  },
  preAbrirCarga() { this.pickFiles({ accept: '.xlsx,.xls', onPick: f => this.preLeer(f) }); },
  async preLeer(files) {
    files = files.filter(f => /\.xlsx?$/i.test(f.name)); if (!files.length) return toast('Seleccione archivos de Excel (.xlsx)', 'error');
    const done = ui.busy('Leyendo las evaluaciones', '');
    try {
      await this.preCargarXlsx(); const hojas = [];
      for (const f of files) { const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }); wb.SheetNames.forEach(n => { const h = this.preParsearHoja(wb.Sheets[n], n); if (h.estudiantes.length && h.catalogo.length) hojas.push({ ...h, archivo: f.name }); }); }
      if (!hojas.length) throw new Error('No se encontraron evaluaciones en el archivo. Debe tener el formato «Ámbito / Núcleo / OA / Indicador» con los estudiantes en columnas.');
      hojas.forEach(h => { h.curso = this.preCursoPorDefecto(h); h.filas = h.estudiantes.map(e => { const s = this.preBuscarEstudiante(e.nombre, h.curso); return { ...e, sid: s ? String(s.id) : '', incluir: true }; }); if (!h.sem) h.sem = 's1'; if (!h.anio) h.anio = String(this.conAnio()); });
      State.pre = { hojas }; done();
      ui.modal({ title: 'Evaluaciones de Pre-básica: revisar antes de guardar', icon: 'baby', tone: 'conv', size: 'xl', okText: 'Guardar evaluaciones', body: '<div id="pre-rev"></div>', onOk: () => this.preGuardar() });
      this.preRender();
    } catch (e) { done(); console.error(e); notice({ type: 'error', title: 'No se pudo leer el archivo', msg: e.message }); }
  },
  preRender() {
    const P = State.pre, cursos = this.preCursos();
    const lista = State.rawStudents.filter(s => s.status !== 'blocked' && this.preEsCurso(this.courseNameOf(s)));
    el('pre-rev').innerHTML = `<datalist id="pre-est">${lista.map(s => `<option value="${esc(this.studentLabel(s))}">`).join('')}</datalist>
      ${P.hojas.map((h, hi) => {
        const ok = h.filas.filter(f => f.incluir && f.sid).length;
        return `<section class="panel"><div class="panel__head"><h2>${ico('table')}${esc(h.hoja)} · ${esc(h.nt === 'NT1' ? 'Pre-Kínder (NT1)' : 'Kínder (NT2)')}</h2>${chip(`${ok} de ${h.filas.length} listos`, ok === h.filas.length ? 'conv' : 'warn')}</div>
          <p class="muted small">${esc(h.archivo)} · Educadora: ${esc(h.educadora || '-')} · ${h.catalogo.length} objetivos de aprendizaje evaluados</p>
          <div class="grid-3">${fieldHtml('Curso en la plataforma', `<select class="input" onchange="app.preCambiarCurso(${hi}, this.value)">${cursos.length ? options(cursos, h.curso) : '<option value="">No hay cursos de Pre-básica</option>'}</select>`)}
            ${fieldHtml('Semestre', `<select class="input" onchange="State.pre.hojas[${hi}].sem=this.value">${options([['s1', 'Primer semestre'], ['s2', 'Segundo semestre']], h.sem)}</select>`)}
            ${fieldHtml('Año', `<input class="input" type="number" min="2020" max="2100" value="${esc(h.anio)}" onchange="State.pre.hojas[${hi}].anio=this.value">`)}</div>
          <div class="table-wrap"><table class="table table--dense"><thead><tr><th>Incluir</th><th>Nombre en el Excel</th><th>Estudiante en la plataforma</th><th class="t-num">OA evaluados</th><th class="t-num">% logrado</th></tr></thead><tbody>
            ${h.filas.map((f, fi) => { const v = [...f.niveles.values()], l = v.filter(x => x === 'L').length, ev = v.filter(x => x !== 'N').length, s = f.sid ? State.rawStudents.find(x => sameId(x.id, f.sid)) : null;
              return `<tr><td><input type="checkbox" ${f.incluir ? 'checked' : ''} onchange="State.pre.hojas[${hi}].filas[${fi}].incluir=this.checked; app.preRender()"></td><td>${esc(f.nombre)}</td>
              <td><input class="input input--sm" list="pre-est" value="${esc(s ? this.studentLabel(s) : '')}" placeholder="Elija al estudiante" onchange="app.preAsignar(${hi}, ${fi}, this.value)">${s ? '' : '<span class="cell-sub field__error">Sin asignar</span>'}</td>
              <td class="t-num num">${ev}</td><td class="t-num num">${ev ? Math.round(l / ev * 100) : 0} %</td></tr>`; }).join('')}</tbody></table></div></section>`; }).join('')}
      <p class="note">${ico('info')}Si vuelve a subir el mismo semestre de un curso, se reemplaza. El estudiante no se crea: si no aparece, agréguelo antes desde Fichas sin curso o la carga de matrícula.</p>`;
    icons();
  },
  preCambiarCurso(hi, curso) { const h = State.pre.hojas[hi]; h.curso = curso; h.filas.forEach(f => { const s = this.preBuscarEstudiante(f.nombre, curso); if (s) f.sid = String(s.id); }); this.preRender(); },
  preAsignar(hi, fi, v) { const s = this.studentByLabel(v); State.pre.hojas[hi].filas[fi].sid = s ? String(s.id) : ''; this.preRender(); },
  async preGuardar() {
    const P = State.pre, nuevoCat = { ...this.preCatalogos() }, ops = []; let n = 0;
    const vistos = {};
    P.hojas.forEach(h => {
      const hs = h.catalogo.map(x => x.k).join('~').split('').reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 5381).toString(36), ck = `${h.nt}|${h.anio}|${h.sem}|${h.catalogo.length}|${hs}`;
      nuevoCat[ck] = h.catalogo.map(({ a, n: nn, o, i }) => ({ a, n: nn, o, i }));
      h.filas.filter(f => f.incluir && f.sid).forEach(f => {
        const s = State.rawStudents.find(x => sameId(x.id, f.sid)); if (!s) return;
        const base = vistos[f.sid] || JSON.parse(JSON.stringify(s.evaluacionPre || {})); vistos[f.sid] = base;
        base[h.anio] = base[h.anio] || {};
        base[h.anio][h.sem] = { cat: ck, p: h.catalogo.map(x => f.niveles.get(x.k) || 'N').join(''), nt: h.nt, curso: h.curso, educadora: h.educadora, archivo: h.archivo, fecha: today(), por: State.currentUser.name };
        n++;
      });
    });
    Object.keys(vistos).forEach(sid => ops.push({ col: 'students', id: sid, data: { evaluacionPre: vistos[sid] }, merge: true }));
    if (!ops.length) { toast('Asigne al menos un estudiante', 'error'); return false; }
    ui.close(); const done = ui.busy('Guardando evaluaciones', `${n} evaluación(es)`);
    try { await DB.saveVars({ preCatalogos: nuevoCat }); await DB.batch(ops); notice({ type: 'success', title: 'Evaluaciones de Pre-básica guardadas', msg: `${n} evaluación(es) quedaron en la ficha de ${ops.length} estudiante(s), en su pestaña «Evaluación Pre-básica».`, actions: [['Imprimir informes del curso', () => this.preInformesCurso()]] }); this.render(); }
    catch (e) { notice({ type: 'error', title: 'No se guardaron las evaluaciones', msg: e.message }); }
    finally { done(); State.pre = null; }
  },

  // ---------------- DATOS DE UN ESTUDIANTE ----------------
  /** Evaluación del estudiante en un año, con los OA expandidos desde el catálogo. */
  preDatos(s, anio) {
    const ev = (s.evaluacionPre || {})[anio] || {}, cats = this.preCatalogos(), out = { anio, analisis: ev.analisis || null, sems: {} };
    ['s1', 's2'].forEach(k => { const e = ev[k]; if (!e || !cats[e.cat]) return; out.sems[k] = { ...e, items: cats[e.cat].map((c, i) => ({ ...c, v: e.p[i] || 'N' })) }; });
    return out;
  },
  preAnios(s) { return Object.keys(s.evaluacionPre || {}).sort().reverse(); },
  /** Resumen por ámbito: cantidad por nivel y % logrado (de lo evaluado). */
  preResumen(items) {
    const por = {}; items.forEach(x => { const o = por[x.a] = por[x.a] || { a: x.a, L: 0, M: 0, P: 0, N: 0, t: 0 }; o[x.v]++; o.t++; });
    return Object.values(por).map(o => { const ev = o.L + o.M + o.P; return { ...o, ev, pctL: ev ? Math.round(o.L / ev * 100) : 0, pct: { L: o.t ? o.L / o.t * 100 : 0, M: o.t ? o.M / o.t * 100 : 0, P: o.t ? o.P / o.t * 100 : 0, N: o.t ? o.N / o.t * 100 : 0 } }; });
  },
  /** Cambio de cada OA entre el 1° y el 2° semestre. */
  preEvolucion(d) {
    const a = d.sems.s1, b = d.sems.s2; if (!a || !b) return null;
    const mapa = new Map(a.items.map(x => [x.a + '|' + x.n + '|' + x.o, x.v])), res = { mejoro: [], igual: [], bajo: [], sinDato: [] };
    b.items.forEach(x => { const v1 = mapa.get(x.a + '|' + x.n + '|' + x.o), p1 = PRE_PUNT[v1], p2 = PRE_PUNT[x.v]; const it = { ...x, antes: v1 }; if (!p1 || !p2) res.sinDato.push(it); else if (p2 > p1) res.mejoro.push(it); else if (p2 < p1) res.bajo.push(it); else res.igual.push(it); });
    return res;
  },
  preFlecha(v1, v2) { const p1 = PRE_PUNT[v1], p2 = PRE_PUNT[v2]; if (!p1 || !p2) return ['·', '#5b6478', 'Sin comparación']; return p2 > p1 ? ['▲', '#1f7a4d', 'Avanzó'] : p2 < p1 ? ['▼', '#b42318', 'Retrocedió'] : ['●', '#8a6d00', 'Se mantiene']; },
  preChip(v) { const [t, c, f] = PRE_NIV[v] || PRE_NIV.N; return `<span style="display:inline-block;min-width:30px;text-align:center;padding:2px 7px;border-radius:10px;font-weight:700;font-size:.85em;color:${c};background:${f};border:1px solid ${c}33" title="${t}">${PRE_SIG[v] || 'NE'}</span>`; },
  /** Análisis automático (sin IA): describe la evolución con los datos. */
  preAnalisisLocal(d) {
    const ult = d.sems.s2 || d.sems.s1; if (!ult) return null;
    const res = this.preResumen(ult.items), ev = this.preEvolucion(d), lg = res.filter(r => r.ev).sort((a, b) => b.pctL - a.pctL);
    const fort = lg.filter(r => r.pctL >= 70).map(r => `${r.a}: ${r.pctL} % de los objetivos evaluados están logrados`);
    const apoyo = [...new Set(ult.items.filter(x => x.v === 'P').map(x => `${x.n} (${x.o})`))].slice(0, 6);
    const resumen = [`Con la evaluación de ${d.sems.s2 ? 'ambos semestres' : 'el primer semestre'} del año ${d.anio}, sus resultados más altos están en ${lg.slice(0, 2).map(r => `${r.a} (${r.pctL} % logrado)`).join(' y ') || 'los ámbitos evaluados'}.`,
      ev ? `Entre el primer y el segundo semestre ${ev.mejoro.length} objetivo(s) avanzaron, ${ev.igual.length} se mantienen y ${ev.bajo.length} retrocedieron.` : 'Aún no hay evaluación del segundo semestre para comparar la evolución.',
      apoyo.length ? `Hay ${ult.items.filter(x => x.v === 'P').length} objetivo(s) por lograr que requieren apoyo.` : 'No hay objetivos por lograr en la última evaluación.'].join(' ');
    return { resumen, fortalezas: fort, apoyos: apoyo, familia: ['Conversar con el estudiante sobre lo que ya logra y celebrarlo.', 'Practicar en casa, con juegos breves y diarios, los objetivos que están por lograr.'], ia: false, fecha: today(), por: State.currentUser.name };
  },
  async preAnalizarIA(sid, anio) {
    const s = this.getStudent(sid), d = s && this.preDatos(s, anio); if (!d || !Object.keys(d.sems).length) return;
    const guardar = async a => { const base = JSON.parse(JSON.stringify(s.evaluacionPre || {})); base[anio] = base[anio] || {}; base[anio].analisis = a; await DB.patch('students', String(sid), { evaluacionPre: base }); this.renderTab_evaluacionpre(); };
    if (API.demo || !State.variables.aiConfigured) { const a = this.preAnalisisLocal(d); await guardar(a); return toast(API.demo ? 'En modo de demostración se generó un análisis automático (sin IA).' : 'Falta la API Key de IA: se generó un análisis automático.'); }
    const ok = await this.iaConsent('Niveles de logro por ámbito y por objetivo de aprendizaje del estudiante en el 1° y 2° semestre (sin nombre, RUN ni datos de contacto).'); if (!ok) return;
    AI.run('Analizando la evolución', 'La IA revisa los niveles de logro de ambos semestres...', async () => {
      const ev = this.preEvolucion(d), cortar = x => ({ ambito: x.a, nucleo: x.n, objetivo: x.o, indicador: String(x.i).slice(0, 140), antes: PRE_SIG[x.antes] || null, ahora: PRE_SIG[x.v] });
      const datos = { nivel: (d.sems.s2 || d.sems.s1).nt === 'NT1' ? 'Pre-Kínder (NT1)' : 'Kínder (NT2)', ambitos: Object.fromEntries(Object.entries(d.sems).map(([k, e]) => [PRE_SEM[k], this.preResumen(e.items).map(r => ({ ambito: r.a, logrado: r.L, medianamente_logrado: r.M, por_lograr: r.P, no_evaluado: r.N }))])),
        avanzaron: ev ? ev.mejoro.slice(0, 10).map(cortar) : [], retrocedieron: ev ? ev.bajo.slice(0, 10).map(cortar) : [], por_lograr_ultimo_semestre: (d.sems.s2 || d.sems.s1).items.filter(x => x.v === 'P').slice(0, 12).map(x => ({ ambito: x.a, nucleo: x.n, objetivo: x.o, indicador: String(x.i).slice(0, 140) })) };
      const res = await API.call('ai', { motivo: 'Análisis de evolución individual (Pre-básica)', json: true, prompt: `Eres educadora de párvulos y psicopedagoga en un colegio público de Chile. Con los niveles de logro de un estudiante de ${datos.nivel} (L = logrado, ML = medianamente logrado, PL = por lograr, NE = no evaluado), redacta un ANÁLISIS DE SU EVOLUCIÓN INDIVIDUAL entre el primer y el segundo semestre, con un tono formal, positivo y cercano, apto para entregar a la familia.
Reglas: usa SOLO los datos entregados; no inventes hechos; no hagas diagnósticos; no menciones nombres; destaca avances y fortalezas, nombra los ámbitos y núcleos donde necesita apoyo y qué hacer; español de Chile.
DATOS (JSON): ${JSON.stringify(datos).slice(0, 8000)}
Devuelve SOLO un JSON: {"resumen": "2 a 4 oraciones sobre la evolución general", "fortalezas": ["3 a 5 frases"], "apoyos": ["2 a 5 frases con objetivos o núcleos que requieren apoyo"], "familia": ["2 a 4 sugerencias concretas y simples para la familia"]}` });
      const j = res.json || {}; await guardar({ resumen: j.resumen || '', fortalezas: j.fortalezas || [], apoyos: j.apoyos || [], familia: j.familia || [], ia: true, fecha: today(), por: State.currentUser.name });
      toast('Análisis listo. Revíselo antes de imprimir el informe.');
    });
  },
  async preGuardarAnalisis(sid, anio) {
    const s = this.getStudent(sid), t = id => (el(id)?.value || '').trim(), lineas = id => t(id).split('\n').map(x => x.trim()).filter(Boolean);
    const base = JSON.parse(JSON.stringify(s.evaluacionPre || {})); base[anio] = base[anio] || {}; const prev = base[anio].analisis || {};
    base[anio].analisis = { ...prev, resumen: t('pre-an-res'), fortalezas: lineas('pre-an-for'), apoyos: lineas('pre-an-apo'), familia: lineas('pre-an-fam'), editado: today(), por: State.currentUser.name };
    try { await DB.patch('students', String(sid), { evaluacionPre: base }); toast('Análisis guardado'); this.renderTab_evaluacionpre(); } catch (e) { toast(e.message, 'error'); }
  },

  // ---------------- PESTAÑA DEL ESTUDIANTE ----------------
  renderTab_evaluacionpre() {
    const s = this.current(); if (!s) return;
    const anios = this.preAnios(s), anio = (State.preAnio && anios.includes(State.preAnio)) ? State.preAnio : (anios[0] || ''), d = anio ? this.preDatos(s, anio) : null;
    const puede = this.prePuede();
    if (!d || !Object.keys(d.sems).length) return this.panel(`${this.panelHead('Evaluación Pre-básica', 'baby', puede ? `<button class="btn btn--sm" onclick="app.preAbrirCarga()">${ico('upload')}Subir evaluaciones (Excel)</button>` : '')}${empty('baby', 'Aún no hay evaluaciones cargadas. Suba los Excel del primer y segundo semestre en Cargas masivas.', 'conv')}`);
    const ult = d.sems.s2 || d.sems.s1, ev = this.preEvolucion(d), res1 = d.sems.s1 ? this.preResumen(d.sems.s1.items) : [], res2 = d.sems.s2 ? this.preResumen(d.sems.s2.items) : [];
    const barra = r => r ? `<div class="pre-bar" title="Logrado ${r.L} · Medianamente ${r.M} · Por lograr ${r.P} · No evaluado ${r.N}">${['L', 'M', 'P', 'N'].map(k => r.pct[k] ? `<i style="width:${r.pct[k]}%;background:${PRE_NIV[k][1]}"></i>` : '').join('')}</div><span class="pre-bar__t">${r.pctL} % logrado</span>` : '<span class="muted small">Sin dato</span>';
    const ambitos = [...new Set(ult.items.map(x => x.a))];
    const an = d.analisis;
    this.panel(`${this.panelHead('Evaluación Pre-básica', 'baby', `<div class="row-actions">${anios.length > 1 ? `<select class="input input--sm" aria-label="Año" onchange="State.preAnio=this.value; app.renderTab_evaluacionpre()">${options(anios, anio)}</select>` : ''}<button class="btn btn--sm" onclick="app.prePrint(${jsq(s.id)}, ${jsq(anio)})">${ico('printer')}Imprimir informe</button><button class="btn btn--sm" onclick="app.preInformesCurso(${jsq(this.courseNameOf(s))})">${ico('files')}Informes del curso</button>${puede ? `<button class="btn btn--sm" onclick="app.preAbrirCarga()">${ico('upload')}Subir evaluaciones</button>` : ''}</div>`)}
      <div class="chips">${chip(ult.nt === 'NT1' ? 'Pre-Kínder (NT1)' : 'Kínder (NT2)', 'conv')}${d.sems.s1 ? chip('1° semestre cargado', 'obs', 'check') : chip('Falta 1° semestre', 'warn')}${d.sems.s2 ? chip('2° semestre cargado', 'obs', 'check') : chip('Falta 2° semestre', 'warn')}${ult.educadora ? chip('Educadora: ' + ult.educadora, 'neutral', 'user') : ''}<span class="muted small">Pre-básica no tiene notas ni repitencia: se evalúa por niveles de logro.</span></div>
      <div class="pre-leyenda">${['L', 'M', 'P', 'N'].map(k => `<span>${this.preChip(k)} ${PRE_NIV[k][0]}</span>`).join('')}</div>
      <h3 class="hub-h">${ico('bar-chart-3')}Logro por ámbito</h3>
      <div class="table-wrap"><table class="table table--dense"><thead><tr><th>Ámbito</th><th>1° semestre</th><th>2° semestre</th></tr></thead><tbody>${ambitos.map(a => `<tr><td><strong>${esc(a)}</strong></td><td>${barra(res1.find(r => r.a === a))}</td><td>${barra(res2.find(r => r.a === a))}</td></tr>`).join('')}</tbody></table></div>
      ${ev ? `<div class="stats stats--4"><div class="stat" data-tone="conv"><span class="stat__num num">${ev.mejoro.length}</span><span class="stat__label">Objetivos que avanzaron</span></div><div class="stat"><span class="stat__num num">${ev.igual.length}</span><span class="stat__label">Se mantienen</span></div><div class="stat" data-tone="proto"><span class="stat__num num">${ev.bajo.length}</span><span class="stat__label">Retrocedieron</span></div><div class="stat" data-tone="warn"><span class="stat__num num">${ult.items.filter(x => x.v === 'P').length}</span><span class="stat__label">Por lograr (último semestre)</span></div></div>` : ''}
      <h3 class="hub-h">${ico('sparkles')}Análisis de la evolución individual</h3>
      <div class="row-actions"><button class="btn btn--primary btn--sm" onclick="app.preAnalizarIA(${jsq(s.id)}, ${jsq(anio)})">${ico('sparkles')}${an ? 'Volver a analizar' : 'Analizar evolución con IA'}</button><span class="muted small">Usa solo los niveles de logro, sin nombre ni RUN.</span></div>
      ${an ? `<div class="stack">${fieldHtml('Resumen', `<textarea id="pre-an-res" class="input" rows="3">${esc(an.resumen || '')}</textarea>`)}<div class="grid-3">${fieldHtml('Fortalezas (una por línea)', `<textarea id="pre-an-for" class="input" rows="5">${esc((an.fortalezas || []).join('\n'))}</textarea>`)}${fieldHtml('Apoyos sugeridos', `<textarea id="pre-an-apo" class="input" rows="5">${esc((an.apoyos || []).join('\n'))}</textarea>`)}${fieldHtml('Sugerencias para la familia', `<textarea id="pre-an-fam" class="input" rows="5">${esc((an.familia || []).join('\n'))}</textarea>`)}</div>
        <div class="row-actions"><button class="btn btn--sm" onclick="app.preGuardarAnalisis(${jsq(s.id)}, ${jsq(anio)})">${ico('save')}Guardar cambios</button><span class="muted small">${an.ia ? 'Redactado con IA' : 'Análisis automático'} el ${fmtDate(an.fecha)} por ${esc(an.por || '')}. Revíselo antes de imprimir.</span></div></div>` : `<p class="muted small">Presione el botón para generar un análisis de la evolución del estudiante entre el primer y el segundo semestre.</p>`}
      <h3 class="hub-h">${ico('list-checks')}Detalle por objetivo de aprendizaje</h3>
      ${ambitos.map(a => `<details class="pre-amb" ${ambitos.length === 1 ? 'open' : ''}><summary><strong>${esc(a)}</strong></summary><div class="table-wrap"><table class="table table--dense"><thead><tr><th>Núcleo</th><th>OA</th><th>Indicador</th><th>1° sem.</th><th>2° sem.</th><th>Evolución</th></tr></thead><tbody>
        ${ult.items.filter(x => x.a === a).map(x => { const v1 = d.sems.s1 && (d.sems.s1.items.find(y => y.a === x.a && y.n === x.n && y.o === x.o) || {}).v, v2 = d.sems.s2 && (d.sems.s2.items.find(y => y.a === x.a && y.n === x.n && y.o === x.o) || {}).v, f = this.preFlecha(v1, v2);
          return `<tr><td class="small">${esc(x.n)}</td><td class="small">${esc(x.o)}</td><td class="small">${esc(x.i)}</td><td>${v1 ? this.preChip(v1) : '-'}</td><td>${v2 ? this.preChip(v2) : '-'}</td><td title="${f[2]}" style="color:${f[1]};font-weight:700">${d.sems.s1 && d.sems.s2 ? f[0] : ''}</td></tr>`; }).join('')}</tbody></table></div></details>`).join('')}`);
  },

  // ---------------- INFORMES IMPRESOS ----------------
  prePrint(sid, anio) { State.selectedStudentId = sid; State.export.tempPreAnio = anio; State.export.tempPreCurso = ''; this.openExportModal('pre_informe'); },
  preInformesCurso(curso) {
    const conDatos = [...new Set(State.rawStudents.filter(s => s.evaluacionPre && Object.keys(s.evaluacionPre).length).map(s => this.courseNameOf(s)))];
    if (!conDatos.length) return notice({ type: 'info', title: 'Aún no hay evaluaciones cargadas', msg: 'Suba primero los Excel de Pre-básica en Cargas masivas.' });
    const anios = [...new Set(State.rawStudents.flatMap(s => Object.keys(s.evaluacionPre || {})))].sort().reverse();
    ui.modal({ title: 'Informes de evaluación del curso', icon: 'files', tone: 'conv', size: 'sm', okText: 'Continuar',
      body: `<div class="stack"><p class="modal__msg">Se imprime un informe formal por cada estudiante del curso, con todos sus niveles de logro, y una hoja resumen del curso.</p>${fieldHtml('Curso', `<select id="pre-ic-curso" class="input">${options(conDatos, curso && conDatos.includes(curso) ? curso : conDatos[0])}</select>`)}${fieldHtml('Año', `<select id="pre-ic-anio" class="input">${options(anios, anios[0])}</select>`)}</div>`,
      onOk: () => { State.export.tempPreCurso = el('pre-ic-curso').value; State.export.tempPreAnio = el('pre-ic-anio').value; setTimeout(() => this.openExportModal('pre_curso'), 50); } });
  },
  /** Informe para la familia en DOS hojas: 1) resumen visual con firmas; 2) detalle por objetivo. Estilos en línea. */
  preInformeHtml(s, anio) {
    let cc = 0; // nivel de compactación de la hoja 1 (se ajusta solo si el contenido no cabe)
    const d = this.preDatos(s, anio), ult = d.sems.s2 || d.sems.s1; if (!ult) return '';
    const NAVY = '#172f57', GOLD = '#e3b341', INK = '#1d2a44', ev = this.preEvolucion(d), res1 = d.sems.s1 ? this.preResumen(d.sems.s1.items) : [], res2 = d.sems.s2 ? this.preResumen(d.sems.s2.items) : [], resU = this.preResumen(ult.items), ambitos = [...new Set(ult.items.map(x => x.a))];
    const nombre = this.formatStudentName(s.name), p0 = nombre.split(' ')[0] || '', primer = p0.charAt(0) + p0.slice(1).toLowerCase();
    const evaluados = ult.items.filter(x => x.v !== 'N'), logrados = evaluados.filter(x => x.v === 'L').length, pctG = evaluados.length ? Math.round(logrados / evaluados.length * 100) : 0;
    const an = d.analisis || this.preAnalisisLocal(d) || {}, nivel = ult.nt === 'NT1' ? 'Primer Nivel de Transición · Pre-Kínder' : 'Segundo Nivel de Transición · Kínder';
    const COL = { L: '#1f7a4d', M: '#c68a00', P: '#c0392b', N: '#8a93a6' };
    const barra = (r, alto = 13) => r ? `<div style="display:flex;height:${alto}px;border-radius:${alto / 2}px;overflow:hidden;background:#e6e9ef">${['L', 'M', 'P', 'N'].map(k => r.pct[k] ? `<div style="width:${r.pct[k]}%;background:${COL[k]}"></div>` : '').join('')}</div>` : `<div style="height:${alto}px;border-radius:${alto / 2}px;background:#e6e9ef"></div>`;
    const pct = (arr, a) => { const r = arr.find(x => x.a === a); return r ? r.pctL : null; };
    const flecha = (p1, p2) => p1 === null || p2 === null ? '' : p2 > p1 ? `<span style="color:#1f7a4d;font-weight:700">▲ +${p2 - p1} puntos</span>` : p2 < p1 ? `<span style="color:#c0392b;font-weight:700">▼ ${p2 - p1} puntos</span>` : '<span style="color:#8a6d00;font-weight:700">● se mantiene</span>';
    const tarjeta = (a, i) => { const p1 = pct(res1, a), p2 = pct(res2, a), u = pct(resU, a), r = resU.find(x => x.a === a); return `<td style="width:33.3%;padding:0 4px;vertical-align:top"><div style="border:1px solid #d9deea;border-top:5px solid ${[GOLD, '#2f7d6b', '#c0392b'][i % 3]};border-radius:10px;padding:11px 13px;background:#fff;text-align:left">
        <div style="font-size:8pt;font-weight:700;letter-spacing:.5px;color:#5b6478">ÁMBITO ${i + 1}</div><div style="font-size:10pt;font-weight:700;color:${NAVY};min-height:34px;line-height:1.2">${esc(a)}</div>
        <div style="font-size:25pt;font-weight:800;color:${NAVY};line-height:1.1;margin:3px 0 2px">${u === null ? '-' : u + ' %'}</div><div style="font-size:8pt;color:#5b6478;margin-bottom:4px">de los objetivos evaluados, logrados</div>
        ${barra(r, 14)}<div style="font-size:8.5pt;margin-top:5px;color:${INK}">${p1 !== null ? `1° sem. ${p1} %` : ''}${p1 !== null && p2 !== null ? ' → ' : ''}${p2 !== null ? `2° sem. ${p2} %` : ''}</div><div style="font-size:9pt;margin-top:2px">${flecha(p1, p2)}</div></div></td>`; };
    // Fortalezas, apoyos y ayuda en casa: franjas horizontales con etiquetas que fluyen a lo ancho (sin columnas angostas)
    const corto = (x, n) => { x = String(x || '').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
    const franja = (titulo, color, fondo, arr, vacio, n) => `<tr><td style="width:19%;background:${fondo};color:${color};border-left:6px solid ${color};font-weight:800;font-size:10pt;padding:9px 11px;border-radius:8px 0 0 8px;vertical-align:middle;text-align:left">${titulo}</td><td style="background:${fondo};padding:8px 14px;border-radius:0 8px 8px 0;text-align:left;vertical-align:middle">${arr && arr.length ? arr.slice(0, cc ? 2 : 3).map(x => `<span style="display:inline-block;margin:3px 7px 3px 0;padding:4px 11px;border-radius:13px;background:#fff;border:1px solid ${color}55;color:${INK};font-size:9.4pt;line-height:1.3">${esc(corto(x, cc ? Math.round(n * 0.8) : n))}</span>`).join('') : `<span style="font-size:8.8pt;color:#5b6478">${vacio}</span>`}</td></tr><tr><td colspan="2" style="height:5px;padding:0"></td></tr>`;
    // Detalle: texto COMPLETO de cada indicador, repartido en las hojas 2 y 3 con cortes calculados midiendo el alto real (sin huecos) y firmas siempre acompañadas.
    const sigs = (State.export.customSignatures || []).filter(x => x.checked);
    const firmas = sigs.length ? `<table style="width:100%;table-layout:fixed;border-collapse:collapse;margin-top:14px"><tr>${sigs.slice(0, 3).map(x => `<td style="padding:0 16px;text-align:center;vertical-align:bottom"><div style="border-top:1px solid ${NAVY};padding-top:5px;margin-top:40px"><strong style="font-size:10pt">${esc(x.name) || '&nbsp;'}</strong><br><span style="font-size:8.8pt;color:#5b6478">${esc(x.role)}</span></div></td>`).join('')}</tr></table>` : '';
    const COLS = [GOLD, '#2f7d6b', '#c0392b'], resAmb = Object.fromEntries(resU.map(r => [r.a, r]));
    const colg = '<colgroup><col style="width:15%"><col style="width:61%"><col style="width:8%"><col style="width:8%"><col style="width:8%"></colgroup>';
    const gruposDe = a => { const its = ult.items.filter(x => x.a === a), gs = []; its.forEach(x => { const g = gs[gs.length - 1]; if (g && g[0].n === x.n) g.push(x); else gs.push([x]); }); return gs; };
    const tabla = (g, z, fs) => `<table class="doc-table doc-table--pre" style="font-size:${fs}pt;table-layout:fixed;width:100%;margin:0;border-top:0">${colg}<tbody>${g.map((x, i) => { const v1 = d.sems.s1 && (d.sems.s1.items.find(y => y.a === x.a && y.n === x.n && y.o === x.o) || {}).v, v2 = d.sems.s2 && (d.sems.s2.items.find(y => y.a === x.a && y.n === x.n && y.o === x.o) || {}).v, f = this.preFlecha(v1, v2);
      return `<tr style="background:${(z + i) % 2 ? '#fbfaf5' : '#fff'}">${i === 0 ? `<td rowspan="${g.length}" style="font-weight:700;background:#fff7e3;color:${NAVY}">${esc(x.n)}</td>` : ''}<td><strong style="color:${NAVY}">${esc(x.o)}</strong> ${esc(x.i)}</td><td style="text-align:center">${v1 ? this.preChip(v1) : '-'}</td><td style="text-align:center">${v2 ? this.preChip(v2) : '-'}</td><td style="text-align:center;color:${f[1]};font-weight:700;font-size:11pt">${d.sems.s1 && d.sems.s2 ? f[0] : ''}</td></tr>`; }).join('')}</tbody></table>`;
    const encab = (a, cont, fs) => { const i = ambitos.indexOf(a), r = resAmb[a] || {}; return `<div style="display:flex;align-items:center;margin:12px 0 0;background:#fffaf0;padding:6px 10px;border-radius:6px 6px 0 0;border:1px solid #ecd9a6;border-left:6px solid ${COLS[i % 3]}"><div style="flex:1;font-weight:800;color:${NAVY};font-size:${fs + 3}pt;text-align:left">${esc(a)}${cont ? ' <span style="font-weight:600;font-size:' + (fs + 1) + 'pt;color:#5b6478">(continuación)</span>' : ''}</div><div style="font-size:${fs + 0.5}pt;color:#444">${r.pctL ?? '-'} % logrado · ${r.L || 0} L · ${r.M || 0} ML · ${r.P || 0} PL</div></div><table class="doc-table doc-table--pre" style="font-size:${fs}pt;table-layout:fixed;width:100%;margin:0">${colg}<thead><tr>${['Núcleo', 'Lo que se evalúa', '1° sem.', '2° sem.', 'Avance'].map(h => `<th style="background:#f6efd9;color:${NAVY}">${h}</th>`).join('')}</tr></thead></table>`; };
    const todos = ambitos.flatMap(a => { let z = 0; return gruposDe(a).map(g => { const o = { a, g, z }; z += g.length; return o; }); });
    // Alto real (px) de cada grupo, del encabezado de ámbito y de las firmas, medidos con el mismo ancho de la hoja
    const medir = fs => { const w = document.createElement('div'); w.className = 'doc doc-pre-inf'; w.style.cssText = 'position:absolute;left:-9999px;top:0;width:703px;background:#fff'; w.innerHTML = `<div data-h>${encab(ambitos[0], false, fs)}</div><div data-f>${firmas}</div>${todos.map(o => `<div data-g>${tabla(o.g, o.z, fs)}</div>`).join('')}`; document.body.appendChild(w);
      const r = { head: w.querySelector('[data-h]').offsetHeight + 12, firm: firmas ? w.querySelector('[data-f]').offsetHeight + 8 : 0, gs: [...w.querySelectorAll('[data-g]')].map(n => n.offsetHeight + 1) }; w.remove(); return r; };
    const paginar = fs => {
      const m = medir(fs), PRES = 925, TIT = 34, paginas = [[]]; let usado = TIT, ultAmb = '';
      todos.forEach((o, k) => { const h = m.gs[k], enc = o.a !== ultAmb, need = h + (enc ? m.head : 0);
        if (usado + need > PRES && paginas[paginas.length - 1].length) { paginas.push([]); usado = 0; const cont = o.a === ultAmb; paginas[paginas.length - 1].push({ ...o, enc: true, cont }); usado += h + m.head; }
        else { paginas[paginas.length - 1].push({ ...o, enc, cont: false }); usado += need; }
        ultAmb = o.a; });
      const ultima = paginas[paginas.length - 1];
      if (m.firm && usado + m.firm > PRES && ultima.length) { const it = ultima.pop(); paginas.push([{ ...it, enc: true, cont: it.z > 0 && true }]); if (!ultima.length) paginas.splice(paginas.length - 2, 1); }
      return paginas;
    };
    let fsU = 7, paginas = null; for (const fs of (ult.items.length <= 36 ? [9, 8.6, 8.2, 7.8, 7.4, 7] : [8.6, 8.2, 7.8, 7.4, 7])) { paginas = paginar(fs); fsU = fs; if (paginas.length <= 2) break; }
    const detalleHtml = paginas.map((pag, pi) => { const ultPag = pi === paginas.length - 1; return `${pi === 0 ? `<div style="page-break-before:always;font-size:12pt;font-weight:800;color:${NAVY};margin:0;text-align:left">Detalle por ámbito y objetivo de aprendizaje · ${esc(corto(nombre, 40))}</div>` : `<div style="page-break-before:always;font-size:9pt;color:#5b6478;margin:0;text-align:left">${esc(corto(nombre, 40))} · detalle (continuación)</div>`}${pag.map((it, k) => { const esUlt = ultPag && k === pag.length - 1; return (it.enc ? encab(it.a, it.cont || (it.z > 0 && k === 0 && pi > 0), fsU) : '') + `<div class="doc-avoid">${tabla(it.g, it.z, fsU)}${esUlt ? firmas : ''}</div>`; }).join('')}`; }).join('');    const armar = conDet => `<div class="doc-pre-inf">
      <table style="width:100%;border-collapse:collapse;margin:0 0 8px"><tr><td style="background:#fffaf0;border:1px solid #ecd9a6;border-left:7px solid ${GOLD};border-radius:12px 0 0 12px;padding:12px 16px;text-align:left"><div style="color:#a86400;font-size:8.5pt;letter-spacing:1.5px;font-weight:700">INFORME DE APRENDIZAJES · EDUCACIÓN PARVULARIA ${esc(anio)}</div>
        <div style="color:${NAVY};font-size:19pt;font-weight:800;line-height:1.15;margin:2px 0 3px">${esc(nombre)}</div><div style="color:#4a5568;font-size:10pt">${esc(this.courseNameOf(s))} · ${esc(nivel)} · RUT ${esc(s.rut || '-')}<br>Educadora: ${esc(ult.educadora || '-')} · Evaluaciones: ${[d.sems.s1 && '1° semestre', d.sems.s2 && '2° semestre'].filter(Boolean).join(' y ')}</div></td>
        <td style="width:23%;background:#fff;border:1px solid #ecd9a6;border-left:1px dashed #ecd9a6;border-radius:0 12px 12px 0;text-align:center;padding:10px"><div style="color:#a86400;font-size:27pt;font-weight:800;line-height:1">${pctG} %</div><div style="color:#444;font-size:8.5pt;margin-top:3px">de los objetivos evaluados<br>están logrados</div></td></tr></table>
      <p style="margin:8px 0 12px;font-size:10.8pt;color:${INK};line-height:1.5">Estimada familia: este informe cuenta cómo ha aprendido <strong>${esc(primer)}</strong> en el año ${esc(anio)}, en los ámbitos de la Educación Parvularia. ${ev ? `Entre el primer y el segundo semestre, <strong style="color:#1f7a4d">${ev.mejoro.length} objetivo(s) avanzaron</strong>${ev.bajo.length ? ` y ${ev.bajo.length} requieren más apoyo` : ''}.` : 'Aún no se cuenta con el segundo semestre para mostrar su evolución.'}</p>
      <table style="width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0;margin:0 -4px 12px"><tr>${ambitos.map(tarjeta).join('')}</tr></table>
      ${an.resumen && cc < 2 ? `<div style="border:1px solid #d9deea;border-radius:10px;padding:7px 12px;background:#fafbfe;margin:0 0 8px;text-align:left"><div style="font-weight:800;color:${NAVY};font-size:10pt;margin-bottom:2px">Cómo ha evolucionado</div><div style="font-size:10pt;line-height:1.5;color:${INK}">${esc(corto(an.resumen, cc ? 230 : 330))}</div></div>` : ''}
      <table style="width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0">${franja('★ Sus fortalezas', '#1f7a4d', '#eef8f2', an.fortalezas, 'Seguiremos observando y celebrando sus logros.', 80)}${franja('Lo que estamos fortaleciendo', '#a86400', '#fff7e3', an.apoyos, 'Por ahora no hay objetivos por lograr: ¡excelente trabajo!', 60)}${franja('Cómo ayudar en casa', '#2a5db0', '#eef3fc', an.familia, 'Converse con su hijo(a) sobre lo que aprende y celebre sus avances.', 95)}</table>
      <div style="border-radius:8px;background:#f4f6fa;padding:6px 12px;font-size:8.8pt;color:${INK};margin:2px 0 0;text-align:left"><strong>Cómo leer los niveles:</strong> ${['L', 'M', 'P', 'N'].map(k => `${this.preChip(k)} <strong>${PRE_NIV[k][0]}</strong>`).join(' &nbsp;·&nbsp; ')}<br><span style="color:#5b6478">Logrado: lo hace con autonomía · Medianamente logrado: con apoyo ocasional · Por lograr: todavía lo está aprendiendo · Avance: <span style="color:#1f7a4d;font-weight:700">▲ mejoró</span> · <span style="color:#8a6d00;font-weight:700">● igual</span> · <span style="color:#c0392b;font-weight:700">▼ bajó</span></span></div>
      ${conDet ? detalleHtml : ''}
    </div>`;
    // La hoja 1 debe caber SIEMPRE: se mide y, si hace falta, se compacta (menos etiquetas, resumen más corto)
    const mw = document.createElement('div'); mw.className = 'doc doc-pre-inf'; mw.style.cssText = 'position:absolute;left:-9999px;top:0;width:703px;background:#fff'; document.body.appendChild(mw);
    for (cc = 0; cc < 3; cc++) { mw.innerHTML = armar(false); if (mw.offsetHeight <= 785) break; }
    mw.remove(); if (cc > 2) cc = 2;
    return armar(true);
  }});

Object.assign(app.REPORTS, {
  pre_informe() {
    const s = app.current(), anio = State.export.tempPreAnio || String(app.conAnio());
    return { filename: `Informe_evaluacion_${String(s.name).replace(/\s+/g, '_')}_${anio}.pdf`, title: 'INFORME DE APRENDIZAJES', student: true, info: false,
      body: `<div class="doc-pre-wrap">${app.preInformeHtml(s, anio)}</div>` };
  },
  pre_curso() {
    const curso = State.export.tempPreCurso, anio = State.export.tempPreAnio;
    const est = State.rawStudents.filter(s => app.courseNameOf(s) === curso && ((s.evaluacionPre || {})[anio] && Object.keys(app.preDatos(s, anio).sems).length)).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const pct = (d, k) => { if (!d.sems[k]) return '-'; const it = d.sems[k].items.filter(x => x.v !== 'N'); return it.length ? Math.round(it.filter(x => x.v === 'L').length / it.length * 100) + ' %' : '-'; };
    const filas = est.map((s, i) => { const d = app.preDatos(s, anio), ev = app.preEvolucion(d); return [i + 1, `<strong>${esc(app.formatStudentName(s.name))}</strong>`, pct(d, 's1'), pct(d, 's2'), ev ? `${ev.mejoro.length} ▲ · ${ev.bajo.length} ▼` : '-']; });
    return { filename: `Informes_evaluacion_${String(curso).replace(/\s+/g, '_')}_${anio}.pdf`, title: `INFORMES DE EVALUACIÓN · ${String(curso).toUpperCase()} · ${anio}`, student: false,
      body: `<div class="doc-pre-wrap"><p><strong>Curso:</strong> ${esc(curso)} · <strong>Año:</strong> ${esc(anio)} · <strong>Estudiantes evaluados:</strong> ${est.length}</p>
        ${docH('Resumen del curso: porcentaje de objetivos logrados')}${docTable(['N°', 'Estudiante', '1° semestre', '2° semestre', 'Evolución (objetivos)'], filas, 'Sin evaluaciones.', 'doc-table--center')}
        <p class="doc-muted">Porcentaje de objetivos logrados sobre los evaluados. ▲ objetivos que avanzaron · ▼ que retrocedieron entre semestres.</p>
        ${est.map(s => `<div style="page-break-before:always">${app.preInformeHtml(s, anio)}</div>`).join('')}</div>` };
  }
});

(() => {
  // Pestaña en la ficha de los estudiantes de Pre-básica (o con evaluaciones cargadas)
  const et = app.extraTabs;
  app.extraTabs = function () {
    const base = et ? et.apply(this, arguments) : [], s = this.current && this.current();
    return s && (this.preEsCurso(this.courseNameOf(s)) || s.evaluacionPre) ? [...base, ['evaluacionpre', 'Evaluación Pre-básica', 'conv']] : base;
  };
  // Firmas del informe: educadora y UTP
  const oe = app.openExportModal;
  app.openExportModal = function (ctx) {
    oe.apply(this, arguments);
    if (ctx === 'pre_informe' || ctx === 'pre_curso') {
      const s = ctx === 'pre_informe' ? this.current() : State.rawStudents.find(x => this.courseNameOf(x) === State.export.tempPreCurso && x.evaluacionPre), anio = State.export.tempPreAnio, d = s && this.preDatos(s, anio), ult = d && (d.sems.s2 || d.sems.s1);
      State.export.customSignatures = [{ id: newId(), role: 'EDUCADORA DE PÁRVULOS', name: String((ult && ult.educadora) || '').toUpperCase(), checked: true }, { id: newId(), role: 'DIRECTORA', name: String((this.firmaNombre && this.firmaNombre('DIRECTORA')) || '').toUpperCase(), checked: true }, { id: newId(), role: 'UNIDAD TÉCNICO PEDAGÓGICA (UTP)', name: String((this.firmaNombre && this.firmaNombre('UTP')) || '').toUpperCase(), checked: false }];
      this.renderCustomSignatures();
      // Las firmas van en la primera hoja del informe (siempre en dos hojas): se oculta la opción «firmas al final»
      const c = el('export-sig'); if (c) { c.checked = false; if (c.closest('label')) c.closest('label').hidden = true; }
      const sel = el('signature-selector'); if (sel) { sel.hidden = false; const h = sel.querySelector('h4'); if (h) h.textContent = 'Firmas del informe (segunda hoja)'; }
    }
  };
  // ---------------- PÁGINA «EVALUACIÓN PRE-BÁSICA» (menú lateral): las docentes ingresan L, ML, PL o NE ----------------
  Object.assign(app, {
    preEvalua() { return !this.isQuickOnly() && (hasAccess('agregar_entrevistas') || hasAccess('editar_fichas') || hasAccess('gestionar_usuarios') || hasAccess('configurar_sistema')); },
    preVe() { return this.preEvalua() || hasAccess('ver_fichas'); },
    preNtDe(curso) { return /pre/i.test(String(curso)) ? 'NT1' : 'NT2'; },
    /** Lista de objetivos (catálogo) que corresponde al nivel: la del mismo año y semestre si existe; si no, la más reciente. */
    preCatalogoPara(nt, anio, sem) {
      const cats = this.preCatalogos(), ks = Object.keys(cats).filter(k => k.startsWith(nt + '|'));
      const pt = k => { const [, a, s] = k.split('|'); return (a === String(anio) && s === sem ? 4e6 : 0) + (a === String(anio) ? 2e6 : 0) + (+a || 0) * 10 + (s === 's2' ? 1 : 0); };
      return ks.sort((a, b) => pt(b) - pt(a))[0] || '';
    },
    renderEvaluacionPre() {
      const body = el('evp-body'); if (!body) return;
      const f = State.evp = State.evp || { curso: '', anio: String(this.conAnio()) };
      let cursos = this.preCursos(); const mis = this.myCourses ? this.myCourses() : null; if (mis && cursos.some(c => mis.includes(c))) cursos = cursos.filter(c => mis.includes(c));
      if (!cursos.includes(f.curso)) f.curso = cursos[0] || '';
      const puede = this.preEvalua(), est = State.rawStudents.filter(s => s.status !== 'blocked' && this.courseNameOf(s) === f.curso).sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
      const cat = f.curso ? this.preCatalogoPara(this.preNtDe(f.curso), f.anio, 's1') : '', nItems = cat ? this.preCatalogos()[cat].length : 0;
      const estado = e => { if (!e) return chip('Sin evaluar', 'warn'); const ev = e.items.filter(x => x.v !== 'N'), pl = ev.length ? Math.round(ev.filter(x => x.v === 'L').length / ev.length * 100) : 0; return `${chip(`${pl} % logrado`, 'conv', 'check')}<span class="cell-sub">${ev.length} de ${e.items.length} objetivos</span>`; };
      const filas = est.map((s, i) => { const d = this.preDatos(s, f.anio), hayAlguno = Object.keys(d.sems).length > 0;
        return `<tr><td class="num">${i + 1}</td><td><strong>${esc(this.formatStudentName(s.name))}</strong></td><td>${estado(d.sems.s1)}</td><td>${estado(d.sems.s2)}</td>
          <td class="t-actions">${puede && cat ? `<button type="button" class="btn btn--sm btn--primary" onclick="app.preEvaluar(${jsq(s.id)})">${ico('pencil')}${hayAlguno ? 'Editar' : 'Evaluar'}</button> ` : ''}${hayAlguno ? `<button type="button" class="btn btn--sm" onclick="app.prePrint(${jsq(s.id)}, ${jsq(f.anio)})">${ico('printer')}Informe</button> ` : ''}<button type="button" class="btn btn--sm btn--ghost" onclick="app.openStudent(${jsq(s.id)})">Ficha</button></td></tr>`; }).join('');
      body.innerHTML = `<header class="page__head"><div><h1>Evaluación Pre-básica</h1><p class="lede">Evalúe a cada estudiante de Pre-Kínder y Kínder tocando una opción (L, ML, PL o NE), con los dos semestres en la misma pantalla. También puede subir el Excel. Luego imprima el informe para la familia.</p></div></header>
        <section class="panel"><div class="filters">
          ${fieldHtml('Curso', `<select class="input" onchange="State.evp.curso=this.value; app.renderEvaluacionPre()">${cursos.length ? options(cursos, f.curso) : '<option value="">No hay cursos de Pre-básica</option>'}</select>`)}
          ${fieldHtml('Año', `<input class="input" type="number" min="2020" max="2100" value="${esc(f.anio)}" onchange="State.evp.anio=this.value; app.renderEvaluacionPre()">`)}</div>
          <div class="row-actions">${this.prePuede() ? `<button type="button" class="btn" onclick="app.preAbrirCarga()">${ico('upload')}Subir evaluaciones (Excel)</button>` : ''}<button type="button" class="btn" onclick="app.preInformesCurso(${jsq(f.curso)})">${ico('printer')}Imprimir o descargar informes del curso</button></div></section>
        <section class="panel"><div class="panel__head"><h2>${ico('baby')}${esc(f.curso || 'Sin curso')} · ${esc(f.anio)}</h2></div>
          ${f.curso && !cat ? `<p class="note" data-tone="warn">${ico('alert-triangle')}<span>Aún no hay una lista de objetivos para ${this.preNtDe(f.curso) === 'NT1' ? 'Pre-Kínder' : 'Kínder'}. Suba una vez el Excel de evaluación (aunque tenga pocos estudiantes) y desde ahí las docentes podrán ingresar las evaluaciones directamente.</span></p>` : (puede ? `<p class="muted small">Se evalúan ${nItems} objetivos de aprendizaje. Pulse «Evaluar» en cada estudiante: verá el 1° y el 2° semestre juntos.</p>` : `<p class="muted small">Su perfil permite ver las evaluaciones, no ingresarlas.</p>`)}
          <div class="table-wrap"><table class="table"><thead><tr><th>N°</th><th>Estudiante</th><th>1° semestre</th><th>2° semestre</th><th class="t-actions"></th></tr></thead><tbody>${filas || `<tr><td colspan="5">${empty('baby', 'No hay estudiantes en este curso.')}</td></tr>`}</tbody></table></div></section>`;
      icons();
    },
    /** Ventana de evaluación: cada objetivo con botones L / ML / PL / NE, el 1° y el 2° semestre lado a lado. */
    preEvaluar(sid) {
      const s = this.getStudent(sid) || State.rawStudents.find(x => sameId(x.id, sid)), f = State.evp; if (!s || !f) return;
      const cats = this.preCatalogos(), ev = (s.evaluacionPre || {})[f.anio] || {};
      const key = [ev.s2, ev.s1].map(e => e && cats[e.cat] ? e.cat : '').find(Boolean) || this.preCatalogoPara(this.preNtDe(f.curso), f.anio, 's2'); if (!key) return toast('No hay lista de objetivos: suba primero un Excel', 'error');
      const items = cats[key], sig = x => `${x.a}|${x.n}|${x.o}`;
      // Valores ya guardados de cada semestre, alineados con esta lista de objetivos (aunque el semestre se haya cargado con otra lista)
      const previo = k => { const e = ev[k], c = e && cats[e.cat]; if (!c) return null; const m = new Map(c.map((x, i) => [sig(x), e.p[i] || 'N'])); return items.map(x => m.get(sig(x)) || 'N'); };
      const v1 = previo('s1'), v2 = previo('s2');
      State.pev = { sid: String(s.id), key, n: items.length, existia: { s1: !!ev.s1, s2: !!ev.s2 } };
      const pills = (sem, i, val) => `<span class="pre-pills" role="radiogroup" aria-label="${sem === 's1' ? '1° semestre' : '2° semestre'}">${['L', 'M', 'P', 'N'].map(k => `<label class="pre-pill"><input type="radio" name="pe-${sem}-${i}" value="${k}" ${val === k ? 'checked' : ''}><span class="pp-${k}" title="${PRE_NIV[k][0]}">${PRE_SIG[k]}</span></label>`).join('')}</span>`;
      let amb = '', nuc = '';
      const filas = items.map((x, i) => { let h = '';
        if (x.a !== amb) { amb = x.a; nuc = ''; h += `<div class="pre-ev-amb"><strong>${esc(x.a)}</strong><span class="pre-ev-bulk"><small>1° sem.:</small>${['L', 'M', 'P', 'N'].map(k => `<button type="button" class="pre-mini pp-${k}" onclick="app.preEvTodos(${jsq(x.a)}, 's1', '${k}')" title="Marcar todo el ámbito en 1° semestre">${PRE_SIG[k]}</button>`).join('')}<small>2° sem.:</small>${['L', 'M', 'P', 'N'].map(k => `<button type="button" class="pre-mini pp-${k}" onclick="app.preEvTodos(${jsq(x.a)}, 's2', '${k}')" title="Marcar todo el ámbito en 2° semestre">${PRE_SIG[k]}</button>`).join('')}</span></div>`; }
        if (x.n !== nuc) { nuc = x.n; h += `<div class="pre-ev-nuc">${esc(x.n)}</div>`; }
        return h + `<div class="pre-ev-row" data-a="${esc(x.a)}" data-i="${i}"><div class="pre-ev-txt"><strong>${esc(x.o)}</strong> ${esc(x.i)}</div><div class="pre-ev-sems"><div><small>1° sem.</small>${pills('s1', i, v1 ? v1[i] : 'N')}</div><div><small>2° sem.</small>${pills('s2', i, v2 ? v2[i] : 'N')}</div></div></div>`; }).join('');
      ui.modal({ title: `Evaluar a ${this.formatStudentName(s.name)}`, icon: 'pencil', tone: 'conv', size: 'xl', okText: 'Guardar evaluación',
        body: `<div class="stack"><p class="modal__msg">${esc(f.curso)} · año ${esc(f.anio)}. Toque una opción por objetivo y semestre: <strong>L</strong> Logrado · <strong>ML</strong> Medianamente logrado · <strong>PL</strong> Por lograr · <strong>NE</strong> No evaluado. Un semestre que deje todo en NE no se guarda.</p>
          <div class="row-actions"><button type="button" class="btn btn--sm" onclick="app.preEvCopiar()">${ico('copy')}Copiar el 1° semestre al 2°</button></div>
          <div class="pre-ev" style="max-height:60vh;overflow:auto">${filas}</div></div>`,
        onOk: () => this.preEvGuardar() });
    },
    preEvTodos(amb, sem, k) { document.querySelectorAll('.pre-ev-row').forEach(r => { if (r.dataset.a === amb) { const inp = r.querySelector(`input[name="pe-${sem}-${r.dataset.i}"][value="${k}"]`); if (inp) inp.checked = true; } }); },
    preEvCopiar() { document.querySelectorAll('.pre-ev-row').forEach(r => { const v = (r.querySelector(`input[name="pe-s1-${r.dataset.i}"]:checked`) || {}).value; if (v) { const t = r.querySelector(`input[name="pe-s2-${r.dataset.i}"][value="${v}"]`); if (t) t.checked = true; } }); toast('Copiado: revise y ajuste el 2° semestre'); },
    async preEvGuardar() {
      const { sid, key, n, existia } = State.pev || {}, f = State.evp, s = State.rawStudents.find(x => sameId(x.id, sid)); if (!s) return;
      const leer = sem => Array.from({ length: n }, (_, i) => (document.querySelector(`input[name="pe-${sem}-${i}"]:checked`) || {}).value || 'N').join('');
      const base = JSON.parse(JSON.stringify(s.evaluacionPre || {})); base[f.anio] = base[f.anio] || {}; let guardados = 0;
      ['s1', 's2'].forEach(sem => {
        const p = leer(sem); if (!/[LMP]/.test(p) && !existia[sem]) return; // semestre sin ninguna evaluación: no se crea
        const ant = base[f.anio][sem] || {}, otro = base[f.anio][sem === 's1' ? 's2' : 's1'] || {};
        base[f.anio][sem] = { ...ant, cat: key, p, nt: this.preNtDe(f.curso), curso: f.curso, educadora: ant.educadora || otro.educadora || State.currentUser.name, manual: true, fecha: today(), por: State.currentUser.name }; guardados++;
      });
      if (!guardados) { toast('No hay ninguna evaluación marcada', 'error'); return false; }
      const done = ui.busy('Guardando evaluación', '');
      try { await DB.patch('students', String(sid), { evaluacionPre: base }); toast('Evaluación guardada'); }
      catch (e) { done(); notice({ type: 'error', title: 'No se guardó', msg: e.message }); return false; }
      done(); this.renderEvaluacionPre();
    }
  });
  app.RENDERERS.evaluacion_pre = 'renderEvaluacionPre';
  const nv0 = app.renderNav;
  app.renderNav = function () {
    const r = nv0.apply(this, arguments), nav = el('nav-menu'); if (!nav) return r;
    nav.querySelectorAll('[data-pre-nav]').forEach(x => x.remove());
    if (!app.preVe() || !app.preCursos().length) return r;
    const btns = [...nav.querySelectorAll('button.nav__item')], b = btns.find(x => /navigate\('enfermeria'\)/.test(x.getAttribute('onclick') || '')) || btns.find(x => /navigate\('courses'\)/.test(x.getAttribute('onclick') || '')) || btns[0]; if (!b) return r;
    b.insertAdjacentHTML('afterend', `<button type="button" class="nav__item" data-pre-nav ${State.currentView === 'evaluacion_pre' ? 'aria-current="page"' : ''} onclick="app.navigate('evaluacion_pre')">${ico('baby')}<span>Evaluación Pre-básica</span></button>`);
    icons(); return r;
  };
  // «Imprimir y reportes»: acceso directo a los informes de Pre-Kínder y Kínder (por estudiante o del curso completo)
  const rr = app.renderReportes;
  app.renderReportes = function () {
    const out = rr.apply(this, arguments), body = el('rpt-body'); if (!body || body.querySelector('[data-pre-rpt]')) return out;
    const conDatos = State.rawStudents.filter(s => s.evaluacionPre && Object.keys(s.evaluacionPre).length), cursos = [...new Set(conDatos.map(s => this.courseNameOf(s)))];
    body.insertAdjacentHTML('beforeend', `<section class="panel" data-pre-rpt><div class="panel__head"><h2>${ico('baby')}Informes de aprendizaje de Pre-Kínder y Kínder</h2></div>
      <p class="muted">Informe formal para la familia de cada estudiante (hasta 3 hojas, con firmas). ${conDatos.length ? `Hay evaluaciones cargadas de ${conDatos.length} estudiante(s) en ${cursos.map(esc).join(', ')}.` : 'Aún no hay evaluaciones cargadas: súbalas primero.'}</p>
      <div class="row-actions"><button type="button" class="btn btn--primary" onclick="app.preInformesCurso()">${ico('printer')}Imprimir o descargar informes del curso</button>
        <button type="button" class="btn" onclick="app.preElegirEstudiante()">${ico('user')}Informe de un estudiante</button>
        ${this.prePuede && this.prePuede() ? `<button type="button" class="btn" onclick="app.preAbrirCarga()">${ico('upload')}Subir evaluaciones (Excel)</button>` : ''}</div></section>`);
    icons(); return out;
  };
  app.preElegirEstudiante = function () {
    const l = State.rawStudents.filter(s => s.evaluacionPre && Object.keys(s.evaluacionPre).length).sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
    if (!l.length) return notice({ type: 'info', title: 'Aún no hay evaluaciones cargadas', msg: 'Suba primero los Excel de Pre-básica en Cargas masivas.' });
    ui.modal({ title: 'Informe de un estudiante', icon: 'user', tone: 'conv', size: 'sm', okText: 'Continuar',
      body: `<div class="stack">${fieldHtml('Estudiante', `<select id="pre-es-sel" class="input">${l.map(s => `<option value="${esc(s.id)}">${esc(this.formatStudentName(s.name))} · ${esc(this.courseNameOf(s))}</option>`).join('')}</select>`)}</div>`,
      onOk: () => { const id = el('pre-es-sel').value, s = State.rawStudents.find(x => sameId(x.id, id)), an = this.preAnios(s)[0]; setTimeout(() => this.prePrint(String(id), an), 50); } });
  };
  // Carga en «Cargas masivas»
  if (typeof CARGAS !== 'undefined' && !CARGAS.some(c => c.id === 'prebasica')) {
    CARGAS.push({ id: 'prebasica', cat: 'Notas y aprendizajes', icon: 'baby', t: 'Evaluaciones de Pre-básica (Excel por semestre)', sirve: 'Carga la evaluación por niveles de logro (L, ML, PL, NE) de Pre-Kínder y Kínder, del primer y del segundo semestre. Permite ver la evolución de cada estudiante, analizarla con IA e imprimir informes formales (por estudiante o de todo el curso). Pre-básica no tiene notas ni repitencia.', archivo: 'Excel de evaluación por semestre: una hoja por curso, con ámbitos, núcleos, objetivos (OA) e indicadores, y los estudiantes en columnas.', como: 'Se reconoce el curso, el semestre y a cada estudiante por su nombre; usted revisa y corrige antes de guardar. Si vuelve a subir un semestre, se reemplaza.', queda: 'Ficha del estudiante (pestaña «Evaluación Pre-básica») e informes imprimibles.', quien: a => a.prePuede(), pide: 'Quien edite fichas', run: 'preAbrirCarga()', btn: 'Subir evaluaciones de Pre-básica' });
  }
  if (typeof CARGAS_QUE_TENGO !== 'undefined' && !CARGAS_QUE_TENGO.some(x => x[0] === 'prebasica')) CARGAS_QUE_TENGO.push(['prebasica', 'Evaluación de Pre-Kínder o Kínder (Excel por semestre)']);
})();
