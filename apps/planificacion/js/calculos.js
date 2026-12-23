/*!
 * Planificación UTP · módulo de la Plataforma del Colegio Marina de Chile.
 */
'use strict';
// =====================================================================
// CÁLCULOS: unidades de horario, choques, carga docente y horario del docente
// Unidad = lo que se ubica en la grilla. Una asignación (curso + asignatura + docente) es una unidad;
// varias asignaciones con la misma "franja" (p. ej. Electivo 1, Artes/Música) forman UNA unidad que
// ocurre al mismo tiempo para todos sus cursos y ocupa a todos sus docentes.
// =====================================================================
Object.assign(P, {
  /** Cursos de una asignación (compatibilidad: "curso" único o lista "cursos"). */
  cursosDe(a) { return Array.isArray(a.cursos) && a.cursos.length ? a.cursos.map(String) : (a.curso ? [String(a.curso)] : []); },

  /** Divide las horas en bloques: 7 h con bloque 2 → [2, 2, 2, 1]. */
  partir(horas, bloque) {
    const h = Math.round(num(horas)); const b = Math.max(1, Math.round(num(bloque) || 2)); const out = [];
    let r = h; while (r > 0) { const x = Math.min(b, r); out.push(x); r -= x; }
    return out;
  },

  /** Jornada (periodos en minutos) de un curso. */
  periodosCurso(cursoId) {
    const c = Q.curso(cursoId); const j = Q.jornada(c?.jornada);
    return (j?.periodos || []).map(([a, b], i) => ({ i, ini: toMin(a), fin: toMin(b), txt: `${a}–${b}` }));
  },
  /** Pares de periodos contiguos alineados (1-2, 3-4…): donde puede ir un bloque doble. */
  paresJornada(jid) {
    const per = (Q.jornada(jid)?.periodos || []).map(([a, b]) => [toMin(a), toMin(b)]);
    const out = new Set();
    for (let i = 0; i + 1 < per.length; i += 2) if (per[i][1] === per[i + 1][0]) out.add(i);
    return out;
  },

  /** Unidades a partir de las asignaciones (se recalcula cuando cambian los datos). */
  unidades() {
    const firma = S.asignaciones.length + ':' + S.asignaciones.reduce((m, a) => Math.max(m, a._upd || 0), 0) + ':' + S.asignaturas.reduce((m, a) => Math.max(m, a._upd || 0), 0) + ':' + S.cursos.reduce((m, a) => Math.max(m, a._upd || 0), 0) + ':' + S.espacios.reduce((m, a) => Math.max(m, a._upd || 0), 0);
    if (this._uFirma === firma && this._u) return this._u;
    const map = new Map();
    S.asignaciones.forEach(a => {
      const asig = Q.asig(a.asignatura); const h = num(a.horas);
      if (h <= 0 || !asig || num(a.bloque ?? asig.bloque) === 0 && !a.franja) return; // jornada completa (educadora): no va a la grilla
      const key = a.franja ? 'F:' + a.franja : 'A:' + a.id;
      let u = map.get(key);
      if (!u) { u = { key, franja: a.franja || '', miembros: [], cursos: new Set(), docentes: new Set(), horas: 0, bloque: num(a.bloque ?? asig.bloque) || 2 }; map.set(key, u); }
      u.miembros.push(a);
      this.cursosDe(a).forEach(c => u.cursos.add(c));
      if (a.docente) u.docentes.add(String(a.docente));
      u.horas = Math.max(u.horas, a.franja && a.horasFranja ? num(a.horasFranja) : h);
      if (a.franja && a.bloque) u.bloque = num(a.bloque);
    });
    const out = [...map.values()].map(u => {
      u.cursos = [...u.cursos]; u.docentes = [...u.docentes]; u.horas = Math.round(u.horas); // la grilla usa horas enteras
      const c0 = Q.curso(u.cursos[0]); u.jornada = c0?.jornada || 'manana';
      const a0 = u.miembros[0];
      u.etiqueta = u.franja || (a0.nombre ? `${Q.cortoAsig(a0.asignatura)}: ${a0.nombre}` : Q.cortoAsig(a0.asignatura));
      u.asignatura = u.franja ? (new Set(u.miembros.map(m => m.asignatura)).size === 1 ? a0.asignatura : 'ele') : a0.asignatura;
      u.espacios = this.espaciosUnidad(u);
      return u;
    });
    this._u = out; this._uFirma = firma; this._uMap = new Map(out.map(u => [u.key, u]));
    return out;
  },
  unidad(key) { this.unidades(); return this._uMap.get(key); },

  /** Salas que ocupa una unidad: la indicada en la asignación, la especial de la asignatura o la sala del curso. */
  espaciosUnidad(u) {
    const out = [];
    u.miembros.forEach(a => {
      let e = a.espacio;
      if (!e) { const asig = Q.asig(a.asignatura); if (asig && asig.sala && asig.sala !== 'aula') e = S.espacios.find(x => x.tipo === asig.sala)?.id; }
      if (!e) { const cs = this.cursosDe(a); if (cs.length === 1) e = Q.curso(cs[0])?.sala; }
      if (e && !out.includes(String(e))) out.push(String(e));
    });
    return out;
  },

  /** Intervalo de una sesión (minutos) según la jornada de su primer curso. */
  intervalo(s) {
    const cursoId = s.u ? this.unidad(s.u)?.cursos?.[0] : s.cursos?.[0];
    const per = this.periodosCurso(cursoId); const a = per[s.p]; const b = per[s.p + (s.len || 1) - 1] || a;
    return a ? { ini: a.ini, fin: b.fin } : null;
  },
  cursosSesion(s) { return s.u ? (this.unidad(s.u)?.cursos || []) : (s.cursos || []); },
  docentesSesion(s) { return s.u ? (this.unidad(s.u)?.docentes || []) : (s.docentes || []); },
  etiquetaSesion(s) { return s.u ? (this.unidad(s.u)?.etiqueta || '(asignación eliminada)') : (s.etiqueta || 'Bloque'); },

  /** Actividades no lectivas, bloques individuales del docente y bloqueos (por día). */
  bloquesDocDe(docId) {
    return (S.bloquesDoc || []).filter(b => same(b.docente, docId)).sort((a, b) => a.dia - b.dia || toMin(a.ini) - toMin(b.ini));
  },
  actividadesDocente(docId) {
    const d = Q.docente(docId); const out = [];
    (d?.bloqueos || []).forEach(b => out.push({ dia: +b.dia, ini: toMin(b.ini), fin: toMin(b.fin), titulo: b.motivo || 'No disponible', tipo: 'bloqueo' }));
    S.eventos.forEach(e => { if (this.eventoAplica(e, d)) (e.dias?.length ? e.dias : [e.dia]).forEach(dia => out.push({ dia: +dia, ini: toMin(e.ini), fin: toMin(e.fin), titulo: e.titulo, tipo: e.tipo, evento: e.id })); });
    this.bloquesDocDe(docId).forEach(b => {
      const eti = b.titulo || (TIPOS_BLOQUE_DOC.find(t => t[0] === b.tipo)?.[1] || b.tipo || 'No lectivo');
      out.push({ dia: +b.dia, ini: toMin(b.ini), fin: toMin(b.fin), titulo: eti, tipo: b.tipo || 'NOLECT', sala: b.sala ? Q.espacio(b.sala)?.nombre || '' : '', bloqueDocId: b.id, esBloqueDoc: true });
    });
    return out;
  },
  eventoAplica(e, d) {
    if (!d) return false;
    const dest = e.destino || 'todos';
    if (dest === 'todos') return !d.vacante;
    if (dest === 'lista') return (e.docentes || []).map(String).includes(String(d.id));
    if (dest.startsWith('depto:')) return norm(d.depto) === norm(dest.slice(6));
    if (dest.startsWith('ciclo:')) return norm(d.ciclo) === norm(dest.slice(6));
    return false;
  },

  /**
   * Analiza el horario completo: ocupación por curso, docente y sala, y choques.
   * Devuelve { porSesion: Map(id → [motivos]), choques: [...], horasUnidad: Map(key → horas ubicadas) }.
   */
  analizar() {
    this.unidades();
    const res = { porSesion: new Map(), choques: [], horasUnidad: new Map() };
    const marca = (sids, motivo) => sids.forEach(id => { if (!res.porSesion.has(id)) res.porSesion.set(id, []); res.porSesion.get(id).push(motivo); });
    const rec = { curso: new Map(), docente: new Map(), sala: new Map() };
    const add = (m, k, dia, it) => { const key = k + '|' + dia; if (!m.has(key)) m.set(key, []); m.get(key).push(it); };
    S.sesiones.forEach(s => {
      const iv = this.intervalo(s); if (!iv) { marca([s.id], 'Fuera de la jornada del curso'); return; }
      if (s.u && !this.unidad(s.u)) marca([s.id], 'La asignación de este bloque ya no existe');
      const it = { ...iv, sid: s.id };
      this.cursosSesion(s).forEach(c => add(rec.curso, c, s.dia, it));
      this.docentesSesion(s).forEach(d => add(rec.docente, d, s.dia, it));
      (s.u ? this.unidad(s.u)?.espacios || [] : (s.espacio ? [s.espacio] : [])).forEach(e => add(rec.sala, e, s.dia, it));
      if (s.u) res.horasUnidad.set(s.u, (res.horasUnidad.get(s.u) || 0) + (s.len || 1));
      // máscara del curso (bloques que el curso no usa)
      this.cursosSesion(s).forEach(c => { const cu = Q.curso(c); for (let k = 0; k < (s.len || 1); k++) if ((cu?.mascara || []).includes(`${s.dia}-${s.p + k}`)) marca([s.id], `${cu.nombre}: bloque marcado como sin clases`); });
    });
    const traslape = (lista, cap, tipo, nombre) => {
      lista.sort((a, b) => a.ini - b.ini);
      for (let i = 0; i < lista.length; i++) {
        const grupo = [lista[i]];
        for (let j = i + 1; j < lista.length && lista[j].ini < lista[i].fin; j++) grupo.push(lista[j]);
        if (grupo.length > cap) {
          const ids = [...new Set(grupo.map(g => g.sid))]; if (ids.length <= cap) continue;
          const msg = `${nombre} tiene ${ids.length} bloques a la vez`;
          marca(ids, msg); res.choques.push({ tipo, msg, sids: ids });
        }
      }
    };
    rec.curso.forEach((l, k) => { const [c, dia] = k.split('|'); traslape(l, 1, 'Curso', `${Q.nombreCurso(c)} (${DIAS[dia]})`); });
    rec.docente.forEach((l, k) => { const [d, dia] = k.split('|'); traslape(l, 1, 'Docente', `${Q.nombreDoc(d)} (${DIAS[dia]})`); });
    rec.sala.forEach((l, k) => { const [e, dia] = k.split('|'); const sp = Q.espacio(e); traslape(l, Math.max(1, num(sp?.capacidad) || 1), 'Sala', `${sp?.nombre || e} (${DIAS[dia]})`); });
    // Actividades no lectivas y bloqueos del docente
    const actCache = new Map();
    rec.docente.forEach((l, k) => {
      const [d, dia] = k.split('|');
      if (!actCache.has(d)) actCache.set(d, this.actividadesDocente(d));
      actCache.get(d).filter(a => a.dia === +dia).forEach(a => {
        const ids = l.filter(it => it.ini < a.fin && a.ini < it.fin).map(it => it.sid);
        if (ids.length) { const msg = `Docente: ${Q.nombreDoc(d)} tiene "${a.titulo}" (${fmtMin(a.ini)}–${fmtMin(a.fin)}, ${DIAS[dia]})`; marca(ids, msg); res.choques.push({ tipo: 'Actividad', msg, sids: ids }); }
      });
    });
    // dedupe choques por mensaje
    const vistos = new Set(); res.choques = res.choques.filter(c => { const k = c.msg + c.sids.join(','); if (vistos.has(k)) return false; vistos.add(k); return true; });
    return res;
  },

  /** Horas pendientes de ubicar por unidad. */
  pendientes(analisis = this.analizar()) {
    return this.unidades().map(u => ({ u, ubicadas: analisis.horasUnidad.get(u.key) || 0 })).filter(x => x.ubicadas !== x.u.horas).map(x => ({ ...x, faltan: x.u.horas - x.ubicadas }));
  },

  // =================================================================
  // CARGA DOCENTE
  // =================================================================
  cargaDocente(docId) {
    const lista = S.asignaciones.filter(a => same(a.docente, docId) && num(a.horas) > 0);
    const porTipo = { SR: 0, SEP: 0, PIE: 0 };
    lista.forEach(a => { porTipo[TIPOS_HORA.includes(a.tipo) ? a.tipo : 'SR'] += num(a.horas); });
    const aula = porTipo.SR + porTipo.SEP + porTipo.PIE;
    const d = Q.docente(docId);
    const contrato = Q.contrato(d);
    const sr = Q.contratoTipo(d, 'SR');
    const sep = Q.contratoTipo(d, 'SEP');
    const pie = Q.contratoTipo(d, 'PIE');
    const max = maxAula(contrato);
    const maxSr = maxAula(sr);
    const difSr = maxSr - porTipo.SR;
    // Para SEP siempre son todas disponibles (sin pasar por la tabla 65/35)
    const dispSep = sep;
    const maxPie = maxAula(pie);
    const difPie = maxPie - porTipo.PIE;
    return { lista, porTipo, aula, crono: cronoDeAula(aula), contrato, sr, sep, pie, max, dif: max - aula, maxSr, difSr, dispSep, maxPie, difPie };
  },
  /** Texto "Básica 7°A – Matemática (7 h)" como la hoja "Docentes" original, pero con el nombre del curso de la plataforma. */
  textoAsignacion(a) {
    const cursos = this.cursosDe(a).map(c => Q.nombreCurso(c));
    const cur = cursos.length > 3 ? `${cursos.length} cursos (${a.franja || 'grupo'})` : cursos.join(', ');
    const asig = Q.asig(a.asignatura)?.nombre || a.asignatura;
    return `${cur} · ${asig}${a.nombre ? ': ' + a.nombre : ''} (${fmtN(a.horas)} h${a.tipo && a.tipo !== 'SR' ? ' ' + a.tipo : ''})`;
  },

  /** No lectivas según el formato "HORARIOS DE DOCENTES": recreo, preparación (40 %) y colaboración (60 %). */
  noLectivas(docId) {
    const cfg = DB.cfg(); const d = Q.docente(docId); const c = this.cargaDocente(docId);
    const base = cfg.baseNoLectivas === 'total' ? c.contrato : Q.contratoTipo(d, 'SR');
    const clasesMin = c.aula * 45; const recreoMin = c.aula * num(cfg.recreoMin || 4.737);
    const resto = Math.max(0, base * 60 - clasesMin - recreoMin);
    const prep = resto * num(cfg.prepPct || 40) / 100;
    return { base, aulaPed: c.aula, clasesMin, recreoMin, prepMin: prep, colabMin: resto - prep, restoMin: resto };
  },

  /** Bloques del horario de un docente (clases + actividades), con día, inicio, fin y texto. */
  horarioDocente(docId) {
    const items = [];
    S.sesiones.forEach(s => {
      if (!this.docentesSesion(s).map(String).includes(String(docId))) return;
      const iv = this.intervalo(s); if (!iv) return;
      const u = s.u ? this.unidad(s.u) : null;
      let texto, sala = '';
      if (u) {
        const mio = u.miembros.filter(m => same(m.docente, docId));
        const asigTxt = [...new Set(mio.map(m => m.nombre || Q.asig(m.asignatura)?.corto || ''))].join(' / ');
        const cursos = [...new Set(mio.flatMap(m => this.cursosDe(m)))];
        const cursosTxt = cursos.length > 2 ? this.resumirCursos(cursos) : cursos.map(c => Q.nombreCurso(c)).join(', ');
        texto = `${cursosTxt}\n${u.franja ? u.franja + (asigTxt ? ': ' + asigTxt : '') : asigTxt}`;
        sala = mio.map(m => m.espacio).filter(Boolean).map(e => Q.espacio(e)?.nombre).join(', ') || u.espacios.map(e => Q.espacio(e)?.nombre).filter(Boolean).join(', ');
      } else texto = `${this.cursosSesion(s).map(c => Q.nombreCurso(c)).join(', ')}\n${s.etiqueta || ''}`;
      items.push({ dia: s.dia, ini: iv.ini, fin: iv.fin, texto, sala, tipo: 'clase', sid: s.id });
    });
    this.actividadesDocente(docId).forEach(a => items.push({ dia: a.dia, ini: a.ini, fin: a.fin, texto: a.esBloqueDoc && (a.tipo === 'NOLECT' || a.tipo === 'COLAB') ? a.titulo : `${a.titulo}\n(${fmtMin(a.ini)} – ${fmtMin(a.fin)})`, sala: a.sala || '', tipo: a.tipo, bloqueDocId: a.bloqueDocId || '', evento: a.evento || '' }));
    return items.sort((a, b) => a.dia - b.dia || a.ini - b.ini);
  },
  /** Resumen diario de jornada laboral del docente (formato VEGA SANCHEZ): entrada, salida, colación y horas trabajadas. */
  resumenJornadaDocente(docId) {
    const items = this.horarioDocente(docId);
    const dias = DIAS.map((_, k) => {
      const xs = items.filter(i => i.dia === k && i.tipo !== 'bloqueo');
      if (!xs.length) return null;
      const entrada = Math.min(...xs.map(i => i.ini));
      const salida = Math.max(...xs.map(i => i.fin));
      const cols = xs.filter(i => String(i.tipo || '').toUpperCase() === 'COLACION' || String(i.tipo || '').toLowerCase() === 'colacion');
      const colacionMin = cols.reduce((t, c) => t + Math.max(0, c.fin - c.ini), 0);
      const colIni = cols.length ? Math.min(...cols.map(c => c.ini)) : null;
      const colFin = cols.length ? Math.max(...cols.map(c => c.fin)) : null;
      const trabajadas = Math.max(0, (salida - entrada) - colacionMin);
      return { entrada, salida, colIni, colFin, colacionMin, perm: salida - entrada, trabajadas };
    });
    const totalTrabajadas = dias.reduce((t, x) => t + (x ? x.trabajadas : 0), 0);
    const totalColacion = dias.reduce((t, x) => t + (x ? x.colacionMin : 0), 0);
    const totalPerm = dias.reduce((t, x) => t + (x ? x.perm : 0), 0);
    return { dias, totalTrabajadas, totalColacion, totalPerm };
  },
  /** Sugiere colación (13:30-14:00 en días de jornada completa) y bloques de Preparación/Colaboración en huecos libres. */
  autocompletarNoLectivasDocente(docId) {
    const d = Q.docente(docId); if (!d) return 0;
    const nl = this.noLectivas(docId);
    const items = this.horarioDocente(docId);
    const ocupados = (dia, ini, fin) => items.some(x => x.dia === dia && x.ini < fin && ini < x.fin) ||
      nuevos.some(x => x.dia === dia && toMin(x.ini) < fin && ini < toMin(x.fin));
    const nuevos = [];
    // 1. Colación 13:30-14:00 en días donde el docente tiene actividad en la mañana (<13:30) y en la tarde (>=14:00)
    for (let dia = 0; dia < 5; dia++) {
      const xs = items.filter(x => x.dia === dia && x.tipo !== 'bloqueo');
      const tieneM = xs.some(x => x.ini < 13 * 60 + 30);
      const tieneT = xs.some(x => x.fin > 14 * 60);
      const yaCol = xs.some(x => /colacion/i.test(String(x.tipo || '')));
      if (tieneM && tieneT && !yaCol && !ocupados(dia, 13 * 60 + 30, 14 * 60)) {
        nuevos.push({ id: newId('BD'), docente: String(docId), dia, ini: '13:30', fin: '14:00', tipo: 'COLACION', titulo: 'Colación' });
      }
    }
    // 2. Minutos ya ubicados en bloques no lectivos o reuniones
    const minYaPrep = this.bloquesDocDe(docId).filter(b => b.tipo === 'NOLECT').reduce((t, b) => t + Math.max(0, toMin(b.fin) - toMin(b.ini)), 0);
    const minYaColab = this.bloquesDocDe(docId).filter(b => b.tipo === 'COLAB').reduce((t, b) => t + Math.max(0, toMin(b.fin) - toMin(b.ini)), 0) +
      items.filter(x => x.evento && !/colacion/i.test(String(x.tipo || ''))).reduce((t, x) => t + Math.max(0, x.fin - x.ini), 0);
    let faltaPrep = Math.max(0, Math.round(nl.prepMin - minYaPrep));
    let faltaColab = Math.max(0, Math.round(nl.colabMin - minYaColab));
    // Ventanas candidatas (bloques estándar de 45 min dentro de los días en que ya viene el docente)
    const tramosBase = [
      ['08:00', '08:45'], ['08:45', '09:30'], ['09:45', '10:30'], ['10:30', '11:15'],
      ['11:30', '12:15'], ['12:15', '13:00'], ['13:00', '13:45'],
      ['14:00', '14:45'], ['14:45', '15:30'], ['15:45', '16:30'], ['16:30', '17:15'],
      ['17:30', '18:15'], ['18:15', '19:00']
    ];
    for (let dia = 0; dia < 5 && (faltaPrep >= 30 || faltaColab >= 30); dia++) {
      const xs = items.filter(x => x.dia === dia && x.tipo !== 'bloqueo');
      if (!xs.length) continue;
      const minD = Math.min(...xs.map(x => x.ini)), maxD = Math.max(...xs.map(x => x.fin));
      // primero huecos internos, luego adyacentes
      const cand = tramosBase.map(([a, b]) => ({ a, b, ini: toMin(a), fin: toMin(b) }))
        .filter(t => !ocupados(dia, t.ini, t.fin))
        .sort((x, y) => {
          const ix = x.ini >= minD && x.fin <= maxD ? 0 : 1;
          const iy = y.ini >= minD && y.fin <= maxD ? 0 : 1;
          return ix - iy || Math.abs(x.ini - minD) - Math.abs(y.ini - minD);
        });
      for (const t of cand) {
        if (faltaPrep >= 30) {
          nuevos.push({ id: newId('BD'), docente: String(docId), dia, ini: t.a, fin: t.b, tipo: 'NOLECT', titulo: 'Preparación' });
          faltaPrep -= (t.fin - t.ini);
        } else if (faltaColab >= 30) {
          nuevos.push({ id: newId('BD'), docente: String(docId), dia, ini: t.a, fin: t.b, tipo: 'COLAB', titulo: 'Colaboración' });
          faltaColab -= (t.fin - t.ini);
        }
      }
    }
    if (nuevos.length) DB.putMany('bloquesDoc', nuevos);
    return nuevos.length;
  },
  /** "3° Medio A, B y C" en vez de la lista completa. */
  resumirCursos(ids) {
    const grupos = {};
    ids.map(i => Q.curso(i)).filter(Boolean).forEach(c => { const m = c.nombre.match(/^(.*\s)([A-Z])$/); const k = m ? m[1].trim() : c.nombre; (grupos[k] = grupos[k] || []).push(m ? m[2] : ''); });
    return Object.entries(grupos).map(([k, ls]) => ls.filter(Boolean).length ? `${k} ${ls.join('')}` : k).join(' · ');
  },

  /** Resumen por asignatura: horas del plan asignadas, por ciclo. */
  resumenAsignaturas() {
    const out = new Map();
    S.asignaciones.forEach(a => {
      const h = num(a.horas); if (h <= 0) return;
      const k = a.asignatura; if (!out.has(k)) out.set(k, { asig: k, horas: 0, sinDocente: 0, porCiclo: {} });
      const o = out.get(k); o.horas += h; if (!a.docente || Q.docente(a.docente)?.vacante) o.sinDocente += h;
      const ciclo = Q.curso(this.cursosDe(a)[0])?.ciclo || '—'; o.porCiclo[ciclo] = (o.porCiclo[ciclo] || 0) + h;
    });
    return [...out.values()].sort((a, b) => (Q.asig(a.asig)?.orden ?? 99) - (Q.asig(b.asig)?.orden ?? 99));
  },

  /** Problemas de datos para revisar (diagnóstico). */
  diagnostico() {
    const out = [];
    // horas que van a la grilla vs. bloques disponibles de la jornada
    S.cursos.forEach(c => {
      const req = this.unidades().filter(u => u.cursos.includes(String(c.id))).reduce((t, u) => t + u.horas, 0);
      const cap = this.periodosCurso(c.id).length * 5 - (c.mascara || []).length;
      if (req > cap) out.push({ nivel: 'proto', txt: `${c.nombre}: ${req} h por ubicar y su jornada (${Q.jornada(c.jornada)?.nombre || c.jornada}) tiene ${cap} bloques. Cambie la jornada del curso (por ejemplo, a JEC) o ajuste las horas.` });
    });
    S.asignaciones.forEach(a => {
      if (num(a.horas) > 0 && !a.docente) out.push({ nivel: 'warn', txt: `Sin docente: ${this.textoAsignacion(a)}` });
      if (a.docente && !Q.docente(a.docente)) out.push({ nivel: 'proto', txt: `Docente inexistente (${a.docente}) en ${this.textoAsignacion(a)}` });
      if (a.docente && !(num(a.horas) > 0)) out.push({ nivel: 'proto', txt: `Asignación sin horas: ${Q.nombreDoc(a.docente)} en ${this.cursosDe(a).map(c => Q.nombreCurso(c)).join(', ')} · ${Q.asig(a.asignatura)?.nombre || a.asignatura}` });
    });
    S.docentes.forEach(d => {
      const c = this.cargaDocente(d.id);
      if (d.vacante && c.aula) out.push({ nivel: 'warn', txt: `${d.nombre || d.codigo}: ${fmtN(c.aula)} h de aula sin docente contratado (vacante)` });
      else if (c.contrato && c.aula > c.max) out.push({ nivel: 'proto', txt: `${d.nombre || d.codigo}: ${fmtN(c.aula)} h de aula superan el máximo de ${c.max} h para ${fmtN(c.contrato)} h de contrato (65/35)` });
      else if (!c.contrato && c.aula) out.push({ nivel: 'warn', txt: `${d.nombre || d.codigo}: tiene ${fmtN(c.aula)} h de aula pero no tiene horas de contrato registradas` });
      if (d.correo && d.nombre) { const ap = norm(d.nombre).split(/\s+/)[0]; if (ap && ap.length > 3 && !norm(d.correo).includes(ap) && !norm(d.correo).includes(norm(d.nombre).split(/\s+/).slice(-1)[0])) out.push({ nivel: 'neutral', txt: `${d.nombre}: el correo ${d.correo} no parece corresponder al nombre` }); }
    });
    const correos = {}; S.docentes.forEach(d => { if (d.correo) (correos[norm(d.correo)] = correos[norm(d.correo)] || []).push(d.nombre || d.codigo); });
    Object.entries(correos).filter(([, l]) => l.length > 1).forEach(([c, l]) => out.push({ nivel: 'warn', txt: `Correo repetido (${c}): ${l.join(', ')}` }));
    S.cursos.forEach(c => {
      const h = S.asignaciones.filter(a => this.cursosDe(a).includes(String(c.id))).reduce((s, a) => s + (a.franja ? 0 : num(a.horas)), 0);
      if (!Q.jefeCurso(c) && c.ciclo !== undefined) out.push({ nivel: 'neutral', txt: `${c.nombre}: sin profesor/a jefe ${S.anio}` });
      if (!c.sala) out.push({ nivel: 'neutral', txt: `${c.nombre}: sin sala asignada` });
      if (h === 0) out.push({ nivel: 'neutral', txt: `${c.nombre}: no tiene asignaciones` });
    });
    return out;
  }
});
