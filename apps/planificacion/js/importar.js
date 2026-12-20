/*!
 * Planificación UTP · módulo de la Plataforma del Colegio Marina de Chile.
 */
'use strict';
// =====================================================================
// IMPORTAR PLANILLAS
// - DOTACIÓN 2027.xlsx: hoja SR (asignación curso × asignatura → docente y horas) y hoja "Carga 2027"
//   (datos y horas de contrato de cada docente, jefaturas 2027).
// - Horarios 2026 FINAL.xlsx (o el mismo formato para 2027): bloques "HORARIO DE CLASES" por curso.
// Todo se muestra antes de guardar.
// =====================================================================
const ALIAS_ASIG = {
  orientacion: 'ori', lenguaje: 'len', leng: 'len', lenguajeycomunicacion: 'len', ingles: 'ing', ingl: 'ing', matematica: 'mat', mat: 'mat',
  geo: 'geo', geometria: 'geo', taller3: 'ta3', taller1: 'ta1', taller2: 'ta2', taller: 'ta1', cienciasnaturales: 'cie', csnaturales: 'cie', ciencias: 'cie',
  historiaygeografia: 'his', historia: 'his', hist: 'his', historiageografiaycssociales: 'his', eductecnologica: 'tec', etec: 'tec', tecnologia: 'tec', tecnologico: 'tec',
  religion: 'rel', artesvisuales: 'art', avis: 'art', avisuales: 'art', artes: 'art', artesmusicales: 'mus', mus: 'mus', musica: 'mus',
  educfisica: 'efi', efis: 'efi', edfisica: 'efi', edfis: 'efi', educacionfisica: 'efi', educacionfisicaysalud: 'efi', fil: 'fil', filosofia: 'fil',
  biol: 'bio', biologia: 'bio', fis: 'fis', fisica: 'fis', quim: 'qui', quimica: 'qui', eciudadana: 'eci', educacionciudadana: 'eci',
  csciudadania: 'cci', cienciasparalaciudadania: 'cci', electivo: 'ele', stem: 'ta1', tallerreligion: 'rel', avisualesmusica: 'art'
};
const claveAsig = t => norm(t).replace(/[^a-z0-9]/g, '');
const asigDe = t => { const k = claveAsig(t); if (ALIAS_ASIG[k]) return ALIAS_ASIG[k]; const a = S.asignaturas.find(x => claveAsig(x.nombre) === k || claveAsig(x.corto) === k); return a ? a.id : ''; };
const idDocente = codigo => 'D-' + norm(codigo).replace(/[^a-z0-9]/g, '');
const esCodigo = v => typeof v === 'string' && (/^[A-ZÁÉÍÓÚÑ]+(\s[A-ZÁÉÍÓÚÑ]+)?\s?-\s?[A-ZÁÉÍÓÚÑ]{1,3}$/.test(v.trim()) || /^(profe|educad)/i.test(v.trim()) || S.docentes.some(d => norm(d.codigo) === norm(v)));
const celda = (rows, r, c) => (rows[r] && rows[r][c] !== undefined && rows[r][c] !== null) ? rows[r][c] : '';
const leerLibro = async file => { if (!window.XLSX) throw new Error('No se cargó la biblioteca de Excel. Revise su conexión a internet.'); const buf = await file.arrayBuffer(); return XLSX.read(buf, { type: 'array', cellDates: false }); };
const hojaExacta = (wb, nombre) => { const k = wb.SheetNames.find(n => norm(n) === norm(nombre)); return k ? XLSX.utils.sheet_to_json(wb.Sheets[k], { header: 1, raw: true, defval: '' }) : null; };
const hoja = (wb, nombre) => { const k = wb.SheetNames.find(n => norm(n) === norm(nombre)) || wb.SheetNames.find(n => norm(n).includes(norm(nombre))); return k ? XLSX.utils.sheet_to_json(wb.Sheets[k], { header: 1, raw: true, defval: '' }) : null; };

/** "1°A", "1ºB", "4° Medio C" → id de curso. seccion: 'B' (básica) o 'M' (media). */
function cursoIdDe(txt, seccion) {
  const t = String(txt || '').toUpperCase();
  if (/PRE\s*-?\s*K/.test(t) || /^NT1/.test(t)) return 'PK';
  if (/K[IÍ]NDER/.test(t) || /^NT2/.test(t)) return 'K';
  const m = t.match(/(\d)\s*[°ºO]?\s*(B[AÁ]SICO|MEDIO|B|M)?\s*([A-C])\b/);
  if (!m) return '';
  const sec = m[2] ? (m[2][0] === 'M' ? 'M' : 'B') : seccion;
  return `${m[1]}${sec}${m[3]}`;
}

Object.assign(P, {
  // ===================================================================
  // DOTACIÓN
  // ===================================================================
  async importarDotacion(file) {
    const wb = await leerLibro(file);
    // "Carga 2027" de la planilla original o "Carga {año}" de la exportación de esta utilidad (no confundir con "Carga PIE")
    const nCarga = wb.SheetNames.find(n => norm(n) === norm('Carga ' + S.anio)) || wb.SheetNames.find(n => /^carga\s+\d{4}$/.test(norm(n))) || wb.SheetNames.find(n => norm(n) === 'carga');
    const carga = nCarga ? hoja(wb, nCarga) : null;
    const sr = hoja(wb, 'SR'); const exp = hojaExacta(wb, 'Asignaciones');
    const nPie = wb.SheetNames.find(n => norm(n) === norm('PIE ' + S.anio)) || wb.SheetNames.find(n => /^pie\s+\d{4}$/.test(norm(n)));
    if (!sr && !carga && !exp) throw new Error('El archivo no tiene las hojas "SR", "Carga 2027" ni "Asignaciones".');
    const res = { docentes: new Map(), asignaciones: [], jefaturas: [], planes: {}, avisos: [], hojas: [], pie: [], pieCoord: null, tabla6535: null, conAsignaciones: false };
    if (carga) { this._leerCarga(carga, res); res.hojas.push(nCarga); }
    if (exp && norm(celda(exp, 0, 0)) === 'id') { this._leerAsignacionesExport(exp, res); res.hojas.push('Asignaciones'); res.conAsignaciones = true; }
    else if (sr) { this._leerSR(sr, res); res.hojas.push('SR'); }
    if (nPie) { this._leerPie(hoja(wb, nPie), res); res.hojas.push(nPie); }
    const cpie = hojaExacta(wb, 'Carga PIE'); if (cpie) { this._leerCargaPie(cpie, res); res.hojas.push('Carga PIE'); }
    const t65 = hojaExacta(wb, '6535'); if (t65) { this._leer6535(t65, res); if (res.tabla6535) res.hojas.push('6535'); }
    this._pareoArtesMusica(res);
    this._horasFranjas(res);
    if (carga && !res.jefaturas.length) res.avisos.push(`La columna "Jef ${String(S.anio).slice(2)}" de la hoja de carga está vacía: asigne las jefaturas en Cursos, salas y bloques.`);
    return res;
  },
  /** Hoja "Asignaciones" que escribe la exportación en formato DOTACIÓN: una fila por asignación, con franjas. */
  _leerAsignacionesExport(rows, res) {
    const head = rows[0].map(h => norm(h)); const ix = k => head.indexOf(k);
    const c = { id: ix('id'), cursos: ix('cursos'), asig: ix('asignatura'), doc: ix('docente'), horas: ix('horas'), tipo: ix('tipo'), franja: ix('franja'), hf: ix('horas franja'), nombre: ix('nombre'), bloque: ix('bloque'), esp: ix('espacio') };
    for (let r = 1; r < rows.length; r++) {
      const v = k => c[k] > -1 ? celda(rows, r, c[k]) : '';
      const cursos = String(v('cursos')).split(/[,;]\s*/).map(s => s.trim()).filter(Boolean); if (!cursos.length || !v('asig')) continue;
      const cod = String(v('doc')).trim(); let docente = '';
      if (cod) { const d = [...res.docentes.values()].find(x => same(x.id, cod) || norm(x.codigo) === norm(cod) || (!x.codigo && norm(x.nombre) === norm(cod))) || Q.docente(cod) || S.docentes.find(x => norm(x.codigo) === norm(cod)); docente = d ? d.id : this._docDe(cod, res); }
      const a = { id: String(v('id')) || newId('A'), cursos, asignatura: String(v('asig')).trim(), docente, horas: num(v('horas')), tipo: TIPOS_HORA.includes(String(v('tipo')).toUpperCase()) ? String(v('tipo')).toUpperCase() : 'SR' };
      if (v('franja')) a.franja = String(v('franja')); if (v('hf') !== '') a.horasFranja = num(v('hf'));
      if (v('nombre')) a.nombre = String(v('nombre')); if (v('bloque') !== '') a.bloque = num(v('bloque')); if (v('esp')) a.espacio = String(v('esp'));
      if (!Q.asig(a.asignatura)) res.avisos.push(`Asignatura desconocida "${a.asignatura}" (fila ${r + 1} de Asignaciones): créela en Cursos → Asignaturas.`);
      res.asignaciones.push(a);
    }
  },
  /** Docente por nombre completo (las hojas PIE no traen código): busca en la carga y en la utilidad; si no está, lo crea. */
  _docPorNombre(nombre, res) {
    const tok = s => norm(s).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(t => t.length > 2);
    const mios = tok(nombre); if (!mios.length) return null;
    const puntaje = d => { const sus = new Set(tok(d.nombre)); return mios.filter(t => sus.has(t)).length; };
    const cands = [...res.docentes.values(), ...S.docentes.filter(d => !res.docentes.has(d.id))].map(d => [d, puntaje(d)]).filter(x => x[1] >= Math.min(2, mios.length)).sort((a, b) => b[1] - a[1]);
    if (cands.length) { const d = res.docentes.get(cands[0][0].id) || { ...cands[0][0] }; res.docentes.set(d.id, d); return d; }
    const d = { id: idDocente(nombre), codigo: '', nombre: String(nombre).trim(), correo: '', depto: 'PIE', ciclo: '', otras: '', obs: '', horas: { srTit: 0, sepTit: 0, pieTit: 0, srCta: 0, sepCta: 0, pieCta: 0 }, vacante: false };
    res.docentes.set(d.id, d); return d;
  },
  /** Hoja "PIE 2027": RBD, AÑO, JEC, CURSO, NEET, NEEP, horas requeridas (G), profesor por NEET (H)… y el profesor en la columna O. */
  _leerPie(rows, res) {
    const hr = rows.findIndex(r => r.some(v => norm(v) === 'curso')); if (hr < 0) { res.avisos.push('La hoja PIE no tiene la columna CURSO: se omitió.'); return; }
    const head = rows[hr].map(h => norm(h)); const ix = (...ks) => { for (const k of ks) { const i = head.findIndex(h => h.startsWith(k)); if (i > -1) return i; } return -1; };
    const c = { jec: ix('jec'), curso: ix('curso'), neet: ix('matricula neet', 'neet'), neep: ix('matricula neep', 'neep'), req: ix('hrs. requeridas', 'horas requeridas'), hNeet: ix('profesor pie x neet'), ped: ix('hrs. ped'), contrato: ix('hrs. contrato'), prof: head.findIndex(h => h === 'profesor') };
    const cfg = DB.cfg(); const porNeep = num(cfg.piePorNeep ?? 3); let difRegla = 0;
    for (let r = hr + 1; r < rows.length; r++) {
      const v = k => c[k] > -1 ? celda(rows, r, c[k]) : '';
      const txt = String(v('curso')).trim(); if (!txt || /^total/i.test(txt)) continue;
      if (/coord/i.test(txt)) { res.pieCoord = { id: 'COORD', horas: num(v('contrato')) || 44 }; continue; }
      const cid = cursoIdDe(txt, /MEDIO/i.test(txt) ? 'M' : 'B'); if (!cid || !Q.curso(cid)) { res.avisos.push(`PIE: no se reconoció el curso "${txt}".`); continue; }
      const jec = /^s/i.test(norm(v('jec'))); const neep = num(v('neep'));
      const p = { id: cid, activo: true, jec, neet: num(v('neet')), neep };
      const base = num(v('req')) - neep * porNeep, hNeet = num(v('hNeet'));
      if (v('req') !== '' && base !== num(jec ? cfg.pieBaseJec ?? 10 : cfg.pieBaseSinJec ?? 7)) { p.base = base; difRegla++; }
      if (v('hNeet') !== '' && hNeet !== num(jec ? cfg.pieNeetJec ?? 8 : cfg.pieNeetSinJec ?? 6)) { p.hNeet = hNeet; difRegla++; }
      res.pie.push(p);
      const nombre = String(v('prof')).trim(); const ped = num(v('ped')) || (p.hNeet ?? num(jec ? cfg.pieNeetJec ?? 8 : cfg.pieNeetSinJec ?? 6)) + neep * porNeep;
      if (!res.conAsignaciones && ped > 0) {
        const d = nombre ? this._docPorNombre(nombre, res) : null;
        if (d && !d.depto) d.depto = 'PIE';
        res.asignaciones.push({ id: newId('A'), cursos: [cid], asignatura: 'pie', docente: d ? d.id : '', horas: ped, tipo: 'PIE' });
      }
    }
    // los cursos que no aparecen en la hoja quedan sin PIE
    Q.cursos().forEach(c => { if (!res.pie.some(p => same(p.id, c.id))) res.pie.push({ id: String(c.id), activo: false }); });
    if (difRegla) res.avisos.push(`PIE: ${difRegla} valores de la planilla no siguen la regla general (base ${cfg.pieBaseJec ?? 10}/${cfg.pieBaseSinJec ?? 7} h y profesor por NEET ${cfg.pieNeetJec ?? 8}/${cfg.pieNeetSinJec ?? 6} h según JEC). Se respetan y quedan marcados en amarillo en la vista PIE.`);
  },
  /** Hoja "Carga PIE": docente (nombre completo), horas titular (número o "CONTRATA"), contrata del año anterior y observaciones. */
  _leerCargaPie(rows, res) {
    const head = (rows[0] || []).map(h => norm(h)); const ix = k => head.findIndex(h => h.startsWith(k));
    const c = { doc: ix('docente'), tit: ix('horas tit'), cta: ix('contrata'), obs: head.length > 10 ? 10 : -1 };
    if (c.doc < 0) return;
    for (let r = 1; r < rows.length; r++) {
      const nombre = String(celda(rows, r, c.doc)).trim(); if (!nombre) continue;
      const d = this._docPorNombre(nombre, res); if (!d) continue;
      d.horas = d.horas || {}; if (!d.depto) d.depto = 'PIE';
      const tit = c.tit > -1 ? celda(rows, r, c.tit) : '', cta = c.cta > -1 ? num(celda(rows, r, c.cta)) : 0;
      // la hoja de carga general manda; Carga PIE completa lo que falte
      if (!num(d.horas.pieTit) && !num(d.horas.pieCta)) { d.horas.pieTit = typeof tit === 'number' ? tit : num(tit); d.horas.pieCta = cta; }
      if (d.contratoAnterior === undefined) d.contratoAnterior = (typeof tit === 'number' ? tit : 0) + cta;
      const obs = c.obs > -1 ? String(celda(rows, r, c.obs)).trim() : ''; if (obs && !String(d.obs || '').includes(obs)) d.obs = [d.obs, obs].filter(Boolean).join(' · ');
      if (/contrata/i.test(String(tit)) && !cta) res.avisos.push(`Carga PIE: ${d.nombre} figura a contrata sin horas: complete sus horas PIE en la ficha del docente.`);
    }
  },
  /** Hoja "6535": pares SR (aula) | Contrato. */
  _leer6535(rows, res) {
    const head = (rows[0] || []).map(h => norm(h)); const iSr = head.indexOf('sr'), iC = head.indexOf('contrato'); if (iSr < 0 || iC < 0) return;
    const t = {}; for (let r = 1; r < rows.length; r++) { const c = num(celda(rows, r, iC)), a = num(celda(rows, r, iSr)); if (c > 0 && a > 0 && String(celda(rows, r, iC)) !== '') t[Math.round(c)] = Math.round(a); }
    if (Object.keys(t).length >= 10) {
      res.tabla6535 = t;
      const dif = Object.keys(t).filter(k => TABLA_6535[k] !== undefined && TABLA_6535[k] !== t[k]);
      if (dif.length) res.avisos.push(`Tabla 65/35: la hoja "6535" difiere de la tabla por defecto en ${dif.map(k => `${k} h (${t[k]} en vez de ${TABLA_6535[k]})`).join(', ')}. Se usará la de la planilla.`);
    }
  },
  /** Cada franja dura lo que dura la mayoría de sus asignaciones (electivos de 6 h, plan diferenciado de 2 h); las distintas se informan. */
  _horasFranjas(res) {
    const fr = new Map(); res.asignaciones.forEach(a => { if (a.franja && !a.horasFranja && num(a.horas) > 0) { if (!fr.has(a.franja)) fr.set(a.franja, []); fr.get(a.franja).push(a); } });
    fr.forEach((xs, nombre) => {
      const cuenta = new Map(); xs.forEach(a => cuenta.set(num(a.horas), (cuenta.get(num(a.horas)) || 0) + 1));
      const moda = [...cuenta.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
      xs.forEach(a => { a.horasFranja = moda; });
      const distintas = xs.filter(a => num(a.horas) !== moda);
      if (distintas.length) res.avisos.push(`${nombre}: dura ${moda} h en el horario, pero ${distintas.map(a => `${a.nombre || Q.asig(a.asignatura)?.corto || a.asignatura}${a.docente ? ' (' + (res.docentes.get(a.docente)?.codigo || a.docente) + ')' : ''} tiene ${num(a.horas)} h`).join(', ')}. Revise en Asignación → Franjas y electivos.`);
    });
  },
  /** Artes 1,5 h + Música 1,5 h en un curso (alternadas): una franja de 3 h con ambos docentes, como "A. Visuales / Música" en los horarios. */
  _pareoArtesMusica(res) {
    const porCurso = new Map();
    res.asignaciones.forEach(a => { const cs = this.cursosDe(a); if (cs.length !== 1 || a.franja || !['art', 'mus'].includes(a.asignatura)) return; const k = cs[0]; if (!porCurso.has(k)) porCurso.set(k, []); porCurso.get(k).push(a); });
    let n = 0;
    porCurso.forEach((xs, cid) => {
      const art = xs.find(a => a.asignatura === 'art'), mus = xs.find(a => a.asignatura === 'mus');
      if (!art || !mus) return; const h = num(art.horas) + num(mus.horas);
      if (num(art.horas) % 1 === 0 && num(mus.horas) % 1 === 0) return;
      const nombre = `A. Visuales / Música ${Q.curso(cid)?.nombre || cid}`;
      art.franja = mus.franja = nombre; art.horasFranja = mus.horasFranja = Math.round(h); n++;
    });
    if (n) res.avisos.push(`${n} cursos tienen Artes y Música con horas fraccionadas (1,5 h): se agruparon en una franja "A. Visuales / Música" (suma de ambas horas) con los dos docentes. Cámbielo en Asignación si se organizan de otra forma.`);
  },

  _leerCarga(rows, res) {
    const head = rows[0].map(h => norm(h));
    const col = (...names) => { for (const n of names) { const i = head.indexOf(norm(n)); if (i > -1) return i; } return -1; };
    const ix = { cod: col('docente'), nom: col('docentes', 'nombre'), correo: col('correo'), jef: col('jef ' + String(S.anio).slice(2), 'jefatura ' + S.anio, 'jef 27', 'jefatura 2027', 'jef 2027'), sepF: col('horas sep'), ant: col(String(S.anio - 1), 'contrato anterior', '2026'), ciclo: col('ciclo'), depto: col('dept.', 'depto', 'departamento'), otras: col('otras'),
      srT: col('sr tit'), sepT: col('sep tit'), pieT: col('pie tit'), srC: col('sr cta ' + String(S.anio).slice(2), 'sr cta 27', 'sr cta'), sepC: col('sep cta ' + String(S.anio).slice(2), 'sep cta 27', 'sep cta'), pieC: col('pie cta ' + String(S.anio).slice(2), 'pie cta 27', 'pie cta'), obs: col('observaciones'), rut: col('rut') };
    if (ix.cod < 0) { res.avisos.push('La hoja de carga no tiene la columna "Docente" (código): se omitió.'); return; }
    for (let r = 1; r < rows.length; r++) {
      const cod = String(celda(rows, r, ix.cod)).trim(); if (!cod) continue;
      const v = k => ix[k] > -1 ? celda(rows, r, ix[k]) : '';
      const nombre = String(v('nom')).trim();
      const d = { id: idDocente(cod), codigo: norm(cod) === norm(nombre) && !esCodigo(cod) ? '' : cod.replace(/\s*-\s*/, '-'), nombre: nombre || cod, correo: String(v('correo')).trim(), depto: String(v('depto')).trim(), ciclo: String(v('ciclo')).trim(), otras: String(v('otras')).trim(), obs: String(v('obs')).trim(), rut: String(v('rut')).trim(),
        horas: { srTit: num(v('srT')), sepTit: num(v('sepT')), pieTit: num(v('pieT')), srCta: num(v('srC')), sepCta: num(v('sepC')), pieCta: num(v('pieC')) }, vacante: !nombre };
      if (ix.sepF > -1 && v('sepF') !== '') d.sepFunciones = num(v('sepF'));
      if (ix.ant > -1 && v('ant') !== '') d.contratoAnterior = num(v('ant'));
      // jefaturas de años anteriores ("Jef 25", "Jef 26"): historial
      const hist = {}; head.forEach((h, i) => { const m = h.match(/^jef (\d{2})$/); if (m && i !== ix.jef && String(celda(rows, r, i)).trim()) hist['20' + m[1]] = String(celda(rows, r, i)).trim(); });
      if (Object.keys(hist).length) d.jefHist = hist;
      res.docentes.set(d.id, d);
      const jef = String(v('jef')).trim();
      if (jef) { const cid = cursoIdDe(jef.replace(/^([BM])\s*(\d)([A-C])$/i, (m, s, n, l) => `${n}${s.toUpperCase()}${l}`), /^M/i.test(jef) ? 'M' : 'B'); if (cid) res.jefaturas.push({ curso: cid, docente: d.id, txt: jef }); else res.avisos.push(`No se reconoció la jefatura "${jef}" de ${d.nombre}.`); }
    }
  },

  _docDe(txt, res) {
    const cod = String(txt || '').trim(); if (!cod) return '';
    const id = idDocente(cod);
    if (!res.docentes.has(id) && !S.docentes.find(d => same(d.id, id))) res.docentes.set(id, { id, codigo: cod, nombre: cod, vacante: true, horas: {}, obs: 'Creado desde la hoja SR (no está en la hoja de carga): docente por contratar o código distinto.' });
    return id;
  },

  _leerSR(rows, res) {
    const nAsig = (txt, nivel) => { let a = asigDe(txt); if ((nivel === 3 || nivel === 4) && a === 'his') a = 'eci'; if ((nivel === 3 || nivel === 4) && a === 'bio') a = 'cci'; return a; };
    const headers = [];
    rows.forEach((row, r) => { const c0 = norm(row[0]); if ((c0 === 'cursos' || c0 === 'curso') && row.some(v => norm(v) === 'orientacion')) headers.push(r); });
    headers.forEach((hr, k) => {
      const seccion = k === 0 ? 'B' : 'M';
      const head = rows[hr]; const cols = []; let talleres = {};
      for (let c = 3; c < head.length; c++) {
        const t = String(head[c] || '').trim(); if (!t) continue;
        if (norm(t) === 'total' || norm(t) === 't') { for (let c2 = c + 1; c2 < head.length; c2++) { const a = asigDe(head[c2]); if (a === 'ta1' || a === 'ta2') talleres[a] = c2; } break; }
        cols.push({ c, txt: t });
      }
      for (let r = hr + 1; r < rows.length; r++) {
        const lab = String(rows[r][0] || '').trim(); if (!lab) continue;
        if (/sub\s*total|^total/i.test(lab)) break;
        const cid = cursoIdDe(lab, seccion); if (!cid) continue;
        const nivel = +cid[0]; res.planes[cid] = num(rows[r][2]);
        cols.forEach(({ c, txt }) => {
          const asig = nAsig(txt, seccion === 'M' ? nivel : 0); if (!asig) return;
          const docTxt = rows[r][c]; const h = num(rows[r][c + 1]);
          if (!docTxt && !h) return;
          const a = { id: newId('A'), cursos: [cid], asignatura: asig, horas: h, tipo: 'SR', docente: esCodigo(docTxt) ? this._docDe(docTxt, res) : '' };
          if (docTxt && !esCodigo(docTxt)) a.nombre = String(docTxt);
          if (talleres[asig] !== undefined) { const n = String(rows[r][talleres[asig]] || '').trim(); if (n && n !== '?') a.nombre = n; }
          res.asignaciones.push(a);
        });
      }
    });
    // Educación parvularia
    const rp = rows.findIndex(row => norm(row[0]).replace(/[^a-z]/g, '') === 'prekinder');
    if (rp > -1) {
      const h = rows[rp], t = rows[rp + 1] || [];
      for (let c = 4; c < h.length; c++) {
        const txt = String(h[c] || '').trim(); if (!txt) continue;
        if (/^NT[12]$/i.test(txt)) { const cid = txt.toUpperCase() === 'NT1' ? 'PK' : 'K'; if (t[c]) res.asignaciones.push({ id: newId('A'), cursos: [cid], asignatura: 'nt', horas: num(t[c + 1]) || 28, tipo: 'SR', docente: this._docDe(t[c], res) }); }
        else { const asig = asigDe(txt); if (asig && t[c]) ['PK', 'K'].forEach(cid => res.asignaciones.push({ id: newId('A'), cursos: [cid], asignatura: asig, horas: 2, tipo: 'SR', docente: this._docDe(t[c], res) })); }
      }
      res.avisos.push('Parvularia: Inglés y Educación Física se cargaron con 2 h por curso (la hoja SR no indica las horas). Revise en Asignación.');
    }
    // Formación diferenciada y electivos (3° y 4° medio)
    const hd = rows.findIndex((row, r) => r > (headers[1] || 0) && (norm(row[0]) === 'curso') && !row.some(v => norm(v) === 'orientacion'));
    if (hd > -1) {
      const head = rows[hd]; const cols = [];
      for (let c = 3; c < head.length; c++) { const t = String(head[c] || '').trim(); if (!t) continue; if (norm(t) === 't' || norm(t) === 'total') break; cols.push({ c, txt: t }); }
      const media34 = ['3MA', '3MB', '3MC', '4MA', '4MB', '4MC'];
      const electivos = [];
      for (let r = hd + 1; r < rows.length; r++) {
        const lab = String(rows[r][0] || '').trim(); if (/sub\s*total|^total/i.test(lab)) break; if (!lab) continue;
        const dif = lab.match(/^([34])\s*[°º]?$/);
        cols.forEach(({ c, txt }) => {
          const v = rows[r][c]; const h = num(rows[r][c + 1]);
          if (!v || typeof v !== 'string') return;
          const esDoc = esCodigo(v);
          if (!esDoc && !h) return;
          if (dif) {
            const n = dif[1]; const asig = asigDe(txt) || 'dif';
            res.asignaciones.push({ id: newId('A'), cursos: [`${n}MA`, `${n}MB`, `${n}MC`], asignatura: asig, horas: h, tipo: 'SR', docente: esDoc ? this._docDe(v, res) : '', franja: `Plan diferenciado ${n}° medio`, nombre: esDoc ? '' : v });
          } else if (/electiv/i.test(lab)) {
            const e = { id: newId('A'), cursos: [...media34], asignatura: 'ele', horas: h, tipo: 'SR', docente: esDoc ? this._docDe(v, res) : '', nombre: esDoc ? `Electivo (${txt})` : v };
            electivos.push(e);
          }
        });
      }
      this.agruparElectivos(electivos);
      res.asignaciones.push(...electivos);
      if (electivos.length) res.avisos.push(`${electivos.length} electivos de 3° y 4° medio se repartieron en franjas (Electivo 1, 2, 3…) sin repetir docente. Revise los nombres y las franjas en Asignación: la hoja SR no los indica de forma ordenada.`);
    }
    const sinDoc = res.asignaciones.filter(a => num(a.horas) > 0 && !a.docente).length;
    if (sinDoc) res.avisos.push(`${sinDoc} asignaciones con horas pero sin docente en la hoja SR.`);
    const sinHoras = res.asignaciones.filter(a => a.docente && !num(a.horas)).length;
    if (sinHoras) res.avisos.push(`${sinHoras} asignaciones con docente pero sin horas (por ejemplo, Matemática de 4° Medio C).`);
  },

  /** Reparte electivos en franjas simultáneas sin repetir docente en una misma franja. */
  agruparElectivos(lista, maxFranjas = 3) {
    const franjas = Array.from({ length: maxFranjas }, () => ({ docs: new Set(), n: 0 }));
    [...lista].sort((a, b) => num(b.horas) - num(a.horas)).forEach(e => {
      let i = franjas.map((f, k) => ({ f, k })).filter(x => !e.docente || !x.f.docs.has(e.docente)).sort((a, b) => a.f.n - b.f.n)[0]?.k;
      if (i === undefined) { franjas.push({ docs: new Set(), n: 0 }); i = franjas.length - 1; }
      franjas[i].docs.add(e.docente); franjas[i].n++; e.franja = `Electivo ${i + 1}`;
    });
  },

  abrirImportarDotacion(file) {
    if (!file) return;
    this.importarDotacion(file).then(res => {
      const nuevos = [...res.docentes.values()].filter(d => !Q.docente(d.id));
      const conAsig = res.asignaciones.length;
      ui.modal({ title: 'Importar DOTACIÓN', size: 'lg', okText: 'Guardar en la utilidad',
        body: `<div class="stack">
          <p>Hojas leídas: <strong>${esc(res.hojas.join(', '))}</strong></p>
          <div class="stats stats--4">
            <div class="stat"><span class="stat__num num">${res.docentes.size}</span><span class="stat__label">docentes (${nuevos.length} nuevos)</span></div>
            <div class="stat"><span class="stat__num num">${conAsig}</span><span class="stat__label">asignaciones</span></div>
            <div class="stat"><span class="stat__num num">${fmtN(res.asignaciones.reduce((s, a) => s + (a.franja && a.cursos.length > 1 ? 0 : num(a.horas)), 0), 0)}</span><span class="stat__label">horas de aula por curso</span></div>
            <div class="stat"><span class="stat__num num">${res.jefaturas.length}</span><span class="stat__label">jefaturas 2027</span></div></div>
          ${res.pie.length || res.tabla6535 ? `<p>${ico('puzzle')}PIE: <strong>${res.pie.filter(p => p.activo !== false).length} cursos</strong> (${res.pie.reduce((t, p) => t + num(p.neet), 0)} NEET, ${res.pie.reduce((t, p) => t + num(p.neep), 0)} NEEP), ${res.asignaciones.filter(a => a.asignatura === 'pie').length} asignaciones de apoyo PIE${res.pieCoord ? ', coordinación ' + res.pieCoord.horas + ' h' : ''}${res.tabla6535 ? '. Tabla 65/35 de la hoja "6535".' : '.'}</p>` : ''}
          ${res.avisos.length ? `<div class="pl-avisos">${res.avisos.map(a => `<p class="note">${ico('alert-triangle')}${esc(a)}</p>`).join('')}</div>` : ''}
          <label class="check"><input type="checkbox" id="imp-reemp" checked><span>Reemplazar las asignaciones que ya existen (recomendado al cargar la dotación completa)</span></label>
          <label class="check"><input type="checkbox" id="imp-doc" checked><span>Actualizar los datos de los docentes que ya existen (nombre, correo, horas de contrato)</span></label>
          <p class="note">${ico('info')}Los horarios ya armados se conservan. Si una asignación cambió, sus bloques quedan marcados para revisar.</p></div>`,
        onOk: () => {
          const reemp = el('imp-reemp').checked, actDoc = el('imp-doc').checked;
          const docs = [...res.docentes.values()].map(d => { const prev = Q.docente(d.id); return prev ? (actDoc ? { ...prev, ...d, bloqueos: prev.bloqueos || [], vacante: d.vacante && prev.vacante !== false ? d.vacante : prev.vacante && d.vacante } : prev) : d; });
          DB.putMany('docentes', docs);
          if (reemp) {
            // conservar los bloques ya ubicados: se reasignan a la nueva asignación equivalente (mismo curso y asignatura)
            const viejas = new Map(S.asignaciones.map(a => [a.id, a]));
            const nuevaPara = a => res.asignaciones.find(n => n.asignatura === a.asignatura && this.cursosDe(n).join() === this.cursosDe(a).join() && (n.franja || '') === (a.franja || ''));
            S.sesiones.forEach(s => { if (s.u?.startsWith('A:')) { const v = viejas.get(s.u.slice(2)); const n = v && nuevaPara(v); if (n) DB.put('sesiones', { ...s, u: 'A:' + n.id }); } });
            // si el archivo no trae PIE, se conservan las asignaciones de apoyo PIE que ya existen
            const conservar = res.conAsignaciones || res.pie.length ? [] : S.asignaciones.filter(a => a.asignatura === 'pie');
            DB.replaceCol('asignaciones', [...res.asignaciones, ...conservar]);
          } else DB.putMany('asignaciones', res.asignaciones);
          if (res.pie.length) DB.replaceCol('pie', [...res.pie, ...(res.pieCoord ? [{ ...(S.pie.find(p => p.id === 'COORD') || {}), ...res.pieCoord }] : S.pie.filter(p => p.id === 'COORD'))]);
          if (res.tabla6535) this.cfg('tabla6535', res.tabla6535, false);
          res.jefaturas.forEach(j => { const c = Q.curso(j.curso); if (c) DB.put('cursos', { ...c, jefe: j.docente }); });
          Object.entries(res.planes).forEach(([cid, h]) => { const c = Q.curso(cid); if (c && h) DB.put('cursos', { ...c, horasPlan: h }); });
          toast(`Dotación importada: ${docs.length} docentes y ${res.asignaciones.length} asignaciones.`);
          P.render();
        } });
    }).catch(e => toast(e.message, 'error'));
  },

  // ===================================================================
  // HORARIOS POR CURSO (formato "HORARIO DE CLASES")
  // ===================================================================
  async leerHorarios(file) {
    const wb = await leerLibro(file); const bloques = [];
    wb.SheetNames.forEach(nombre => {
      const ws = wb.Sheets[nombre];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: true });
      // celdas combinadas (bloques dobles): se copia el valor a todas las celdas del rango, salvo en los títulos
      (ws['!merges'] || []).forEach(m => {
        const v = (rows[m.s.r] || [])[m.s.c]; if (v === '' || v === undefined || m.e.c > m.s.c) return;
        for (let r = m.s.r; r <= m.e.r; r++) { rows[r] = rows[r] || []; rows[r][m.s.c] = v; }
      });
      rows.forEach((row, r) => row.forEach((v, c) => {
        if (!/HORARIO DE CLASES/i.test(String(v))) return;
        if (c > 0 && /HORARIO DE CLASES/i.test(String(row[c - 1]))) return; // celda combinada repetida
        const b = this._leerBloqueHorario(rows, r, c); if (b) { b.hoja = nombre; bloques.push(b); }
      }));
    });
    // un mismo curso en varias hojas (por ejemplo "5° a 8° Básicos" y "5° a 8° NUEVO"): se usa la última hoja
    const ultimo = new Map(); bloques.forEach(b => ultimo.set(b.curso, b));
    const repetidos = bloques.filter(b => ultimo.get(b.curso) !== b);
    const out = bloques.filter(b => ultimo.get(b.curso) === b);
    out.repetidos = repetidos.map(b => `${Q.nombreCurso(b.curso)} (hoja "${b.hoja}" reemplazada por "${ultimo.get(b.curso).hoja}")`);
    return out;
  },
  _leerBloqueHorario(rows, r, c) {
    const info = rows[r + 1] || []; let cursoTxt = '', sala = '', jefe = '';
    for (let k = Math.max(0, c - 1); k < c + 12; k++) {
      const t = String(info[k] || '').trim(); if (!t) continue;
      // el primero que aparece es el de este bloque (a la derecha puede empezar el bloque siguiente)
      if (/^SALA/i.test(t)) { if (!sala) sala = (t.match(/\d+/) || [''])[0]; }
      else if (/JEFE/i.test(t)) { if (!jefe) jefe = t.split(':').slice(1).join(':').trim(); }
      else if (!cursoTxt && cursoIdDe(t, /MEDIO/i.test(t) ? 'M' : 'B') && /(B[AÁ]SICO|MEDIO|K[IÍ]NDER|NT[12])/i.test(t)) cursoTxt = t;
    }
    const cid = cursoIdDe(cursoTxt, /MEDIO/i.test(cursoTxt) ? 'M' : 'B'); if (!cid) return null;
    let hr = -1, lu = -1;
    for (let k = r + 1; k < r + 4 && hr < 0; k++) (rows[k] || []).forEach((v, cc) => { if (cc >= c - 1 && norm(v) === 'lu' && lu < 0) { hr = k; lu = cc; } });
    if (hr < 0) return null;
    const celdas = []; const per = this.periodosCurso(cid);
    let seq = 0;
    for (let k = hr + 1; k < rows.length; k++) {
      const row = rows[k] || [];
      if (/HORARIO DE CLASES/i.test(String(row[lu] || '') + String(row[lu - 3] || '') + String(row[c] || ''))) break;
      let ini = row[lu - 2];
      if (typeof ini === 'string' && /^\s*\d{1,2}:\d{2}/.test(ini)) ini = toMin(ini) / 1440;
      const nper = row[lu - 3];
      if (typeof ini !== 'number' && !(typeof nper === 'number' && nper > 0)) { if (row.slice(lu, lu + 5).every(v => !v) && k > hr + 3 && (rows[k + 1] || []).slice(lu, lu + 5).every(v => !v)) break; continue; }
      let p = -1;
      if (typeof ini === 'number' && ini < 1) { const m = Math.round(ini * 1440); p = per.findIndex(x => Math.abs(x.ini - m) <= 2); }
      if (p < 0) p = seq;
      seq = p + 1;
      for (let d = 0; d < 5; d++) { const raw = String(row[lu + d] || '').trim(); const t = raw.replace(/\s+/g, ' '); if (t) celdas.push({ dia: d, p, txt: t, lin: raw.split(/\n+/).map(x => x.trim()).filter(Boolean) }); }
    }
    return { curso: cid, cursoTxt, sala, jefe, celdas };
  },

  abrirImportarHorarios(file) {
    if (!file) return;
    this.leerHorarios(file).then(bloques => {
      if (!bloques.length) throw new Error('No se encontraron horarios con el formato "HORARIO DE CLASES" en el archivo.');
      const plan = this.planImportHorario(bloques);
      ui.modal({ title: 'Importar horarios por curso', size: 'lg', okText: 'Importar horarios',
        body: `<div class="stack"><p>Se encontraron <strong>${bloques.length}</strong> horarios de curso.</p>
          <div class="table-wrap"><table class="table table--dense"><thead><tr><th>Curso</th><th>Hoja</th><th class="t-num">Bloques</th><th class="t-num">Vinculados</th><th class="t-num">Solo texto</th><th>Sala</th></tr></thead><tbody>
          ${plan.map(x => `<tr><td>${esc(Q.nombreCurso(x.curso))}</td><td class="small muted">${esc(x.hoja)}</td><td class="t-num num">${x.sesiones.length}</td><td class="t-num num">${x.sesiones.filter(s => s.u).length}</td><td class="t-num num">${x.sesiones.filter(s => !s.u).length}</td><td>${esc(x.sala ? 'Sala ' + x.sala : '—')}</td></tr>`).join('')}
          </tbody></table></div>
          ${bloques.repetidos?.length ? `<p class="note">${ico('copy')}Cursos repetidos en más de una hoja: se usa la última. ${esc(bloques.repetidos.join('; '))}.</p>` : ''}
          <p class="note">${ico('info')}"Vinculados" son bloques que se asociaron a una asignación de 2027 (curso y asignatura). Los de "solo texto" se ven en la grilla pero no ocupan a ningún docente: puede vincularlos después o reemplazarlos.</p>
          <label class="check"><input type="checkbox" id="imp-h-reemp" checked><span>Reemplazar el horario actual de esos cursos</span></label>
          <label class="check"><input type="checkbox" id="imp-h-sala" checked><span>Tomar la sala de cada curso desde el archivo</span></label>
          <label class="check"><input type="checkbox" id="imp-h-texto"><span>Importar también los bloques de solo texto</span></label></div>`,
        onOk: () => {
          const reemp = el('imp-h-reemp').checked, salas = el('imp-h-sala').checked, texto = el('imp-h-texto').checked;
          let n = 0;
          if (reemp) { const set = new Set(plan.map(x => String(x.curso))); DB.removeWhere('sesiones', s => { const cs = this.cursosSesion(s).map(String); return !s.fijo && cs.length && cs.every(c => set.has(c)); }); }
          plan.forEach(x => {
            const nuevas = x.sesiones.filter(s => s.u || texto);
            // franjas compartidas: no duplicar si otro curso ya trajo el mismo bloque
            nuevas.forEach(s => { if (s.u && S.sesiones.some(o => o.u === s.u && o.dia === s.dia && o.p === s.p)) return; DB.put('sesiones', s); n++; });
            if (salas && x.sala) { const e = S.espacios.find(sp => same(sp.id, 'S' + x.sala)) || DB.put('espacios', { id: 'S' + x.sala, nombre: 'Sala ' + x.sala, sede: SEDE_MATRIZ_ID, tipo: 'aula', capacidad: 1, orden: +x.sala }); const c = Q.curso(x.curso); if (c) DB.put('cursos', { ...c, sala: e.id }); }
          });
          toast(`Se importaron ${n} bloques de horario.`); P.render();
        } });
    }).catch(e => toast(e.message, 'error'));
  },

  /** Convierte las celdas leídas en sesiones: agrupa bloques dobles y vincula con las unidades (asignaciones). */
  planImportHorario(bloques) {
    const us = this.unidades();
    return bloques.map(b => {
      const pares = this.paresJornada(Q.curso(b.curso)?.jornada);
      const usadas = new Map();
      const unidadPara = (txt, lin = []) => {
        const fr = us.find(u => u.franja && u.cursos.includes(b.curso) && norm(u.franja) === norm(txt));
        if (fr) return fr;
        // formato exportado por esta utilidad: "Asignatura" + salto de línea + código del docente
        if (lin.length > 1) {
          // por nombre del taller; si hay dos iguales (por ejemplo, Taller 1 y Taller 2 "Fútbol"), el menos usado
          const porNombre = us.filter(u => u.cursos.includes(b.curso) && u.miembros.some(m => m.nombre && norm(m.nombre) === norm(lin[0])));
          if (porNombre.length) return porNombre.sort((x, y) => (usadas.get(x.key) || 0) / x.horas - (usadas.get(y.key) || 0) / y.horas)[0];
          const a1 = asigDe(lin[0]); const cods = norm(lin.slice(1).join(' '));
          const c1 = a1 && us.filter(u => u.cursos.includes(b.curso) && (u.asignatura === a1 || u.miembros.some(m => m.asignatura === a1)));
          if (c1 && c1.length) return c1.find(u => u.docentes.some(d => cods.includes(norm(Q.codDoc(d))))) || c1[0];
          txt = lin[0];
        }
        const e = txt.match(/^electivo\s*(\d)/i);
        if (e) return us.find(u => norm(u.franja) === norm('electivo ' + e[1]) && u.cursos.includes(b.curso));
        if (/\//.test(txt) || /taller\s*\/\s*religi/i.test(txt)) { const f = us.find(u => u.franja && u.cursos.includes(b.curso) && u.miembros.some(m => txt.toLowerCase().includes((Q.asig(m.asignatura)?.corto || '').toLowerCase().slice(0, 5)))); if (f) return f; }
        const a = asigDe(txt); if (!a) return null;
        const cand = us.filter(u => u.cursos.includes(b.curso) && (u.asignatura === a || u.miembros.some(m => m.asignatura === a)));
        cand.sort((x, y) => (usadas.get(x.key) || 0) / x.horas - (usadas.get(y.key) || 0) / y.horas || x.cursos.length - y.cursos.length);
        return cand[0] || null;
      };
      const sesiones = []; const celdas = [...b.celdas].sort((x, y) => x.dia - y.dia || x.p - y.p);
      for (let i = 0; i < celdas.length; i++) {
        const c = celdas[i]; const sig = celdas[i + 1];
        const doble = sig && sig.dia === c.dia && sig.p === c.p + 1 && sig.txt === c.txt && pares.has(c.p);
        const u = unidadPara(c.txt, c.lin);
        const s = { id: newId('S'), dia: c.dia, p: c.p, len: doble ? 2 : 1 };
        if (u) { s.u = u.key; usadas.set(u.key, (usadas.get(u.key) || 0) + s.len); } else { s.cursos = [b.curso]; s.etiqueta = c.txt; }
        sesiones.push(s); if (doble) i++;
      }
      return { curso: b.curso, hoja: b.hoja, sala: b.sala, sesiones };
    });
  }
});
