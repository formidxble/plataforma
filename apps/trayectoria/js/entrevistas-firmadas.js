// =====================================================================
// ENTREVISTAS FIRMADAS EN PAPEL (PDF escaneados) → Cargas masivas
// - Se suben uno o varios PDF con la «Ficha de entrevista con apoderado» firmada.
// - Cada ficha se separa, se reconoce al estudiante y se lee su contenido (texto del PDF o, si es
//   escaneado, el reconocimiento de texto de Google). Todo se puede corregir antes de guardar.
// - Se guarda como entrevista en la ficha del estudiante (con su contenido) y el PDF firmado queda
//   como respaldo vinculado a esa entrevista. La entrevista queda a nombre de quien la realizó,
//   no de quien la sube.
// =====================================================================
const EF_TIPO = 'Ficha de entrevista firmada';
Object.assign(app, {
  efAbrir() {
    ui.modal({ title: 'Entrevistas firmadas (PDF escaneados)', icon: 'file-check', tone: 'conv', size: 'md', hideOk: true, cancelText: 'Cerrar',
      body: `<div class="stack"><p class="modal__msg">Suba el PDF con la <strong>ficha de entrevista con apoderado ya firmada</strong> (puede traer varias entrevistas juntas o varios archivos). La plataforma separa cada ficha, reconoce al estudiante y lee lo conversado; usted lo revisa antes de guardar. La entrevista queda en la ficha del estudiante y el <strong>PDF firmado queda como respaldo</strong>.</p>
        <div id="ef-drop" class="drop-zone" tabindex="0" role="button" aria-label="Arrastre aquí los PDF de entrevistas o presione para elegirlos">${ico('file-up')}<strong>Arrastre aquí los PDF de las entrevistas</strong><span class="muted small">o presione para elegir los archivos</span></div>
        <p class="note">${ico('scan')}Si el PDF es escaneado (imagen), se usa el reconocimiento de texto de Google para leerlo. Si algo no se lee bien, lo corrige en la revisión.</p></div>` });
    const z = el('ef-drop'), pick = () => { ui.close(); this.pickFiles({ accept: '.pdf,application/pdf', onPick: f => this.efLeer(f) }); };
    z.onclick = pick; z.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
    z.ondragover = e => { e.preventDefault(); z.classList.add('is-over'); }; z.ondragleave = () => z.classList.remove('is-over');
    z.ondrop = e => { e.preventDefault(); const f = [...(e.dataTransfer.files || [])]; ui.close(); this.efLeer(f); };
  },

  /** Lee el contenido de una ficha de entrevista (texto del PDF o reconocido). */
  efParse(texto) {
    const T = String(texto || '').replace(/\s+/g, ' ').trim(), m = (re, i = 1) => { const x = T.match(re); return x ? x[i].trim() : ''; };
    const entre = (a, b) => { const x = T.match(new RegExp(a.source + '(.*?)' + b.source, 'i')); return x ? x[1].replace(/^[\s:.\-–]+/, '').trim() : ''; };
    const idx = T.search(/2\.\s*TIPO DE ENTREVISTA/i), ident = idx > 0 ? T.slice(0, idx) : T.slice(0, 900);
    const r = {
      ident, fecha: m(/Fecha\s*:?\s*(\d{4}-\d{2}-\d{2})/i) || this.fechaEnTexto(ident), hora: m(/Hora\s*:?\s*(\d{1,2}:\d{2})/i), curso: m(/Curso\s*:?\s*(\d{1,2}\s*°?\s*(?:B[aá]sico|Medio)\s*[A-D]?)/i),
      apoderado: m(/Nombre apoderado\s*\(?a?\)?\s*(.+?)\s+(?:Parentesco|Tel[eé]fono)/i), profesional: m(/Profesional que entrevista\s*(.+?)\s+(?:Cargo|Correo)/i),
      motivo: entre(/Descripci[oó]n del motivo\s*:?/i, /4\.\s*ANTECEDENTES/i), elementos: entre(/5\.\s*ELEMENTOS A CONSIDERAR/i, /6\.\s*DESARROLLO/i),
      desarrollo: entre(/6\.\s*DESARROLLO DE LA ENTREVISTA\s*\/?\s*OBSERVACIONES/i, /7\.\s*ACUERDOS/i), acuerdos: entre(/7\.\s*ACUERDOS Y COMPROMISOS\s*(?:Acuerdo\s*\/?\s*compromiso\s*Responsable\s*Plazo)?/i, /8\.\s*LINEAMIENTOS/i),
      proxima: m(/Fecha pr[oó]xima entrevista.{0,60}?(\d{4}-\d{2}-\d{2})/i)
    };
    const partes = [['Motivo', r.motivo], ['Elementos a considerar', r.elementos], ['Desarrollo de la entrevista', r.desarrollo], ['Acuerdos y compromisos', r.acuerdos]].filter(p => p[1]);
    r.contenido = partes.length ? partes.map(p => `${p[0]}: ${p[1]}`).join('\n\n') : T.slice(0, 3500);
    return r;
  },

  async efLeer(files) {
    files = (files || []).filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!files.length) return toast('Seleccione archivos PDF', 'error');
    const done = ui.busy('Leyendo las entrevistas', '');
    try {
      const lib = this.pdfjs(), pool = this.getStudents(), pages = [], sources = [];
      for (const [fi, f] of files.entries()) {
        const buf = await f.arrayBuffer(); sources.push({ name: f.name, bytes: new Uint8Array(buf.slice(0)) });
        const pdf = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
        for (let p = 1; p <= pdf.numPages; p++) {
          el('busy-msg').textContent = `${f.name}: página ${p} de ${pdf.numPages}`;
          const page = await pdf.getPage(p), text = (await page.getTextContent()).items.map(i => i.str).join(' ');
          const vp = page.getViewport({ scale: 1 }), v2 = page.getViewport({ scale: 170 / vp.width }), c = document.createElement('canvas'); c.width = v2.width; c.height = v2.height;
          await page.render({ canvasContext: c.getContext('2d'), viewport: v2 }).promise;
          pages.push({ fi, p: p - 1, page, text, thumb: c.toDataURL('image/jpeg', 0.7), hasText: text.replace(/\s/g, '').length > 30 });
        }
      }
      // Páginas escaneadas: reconocimiento de texto de Google (servidor)
      const esc_ = pages.filter(pg => !pg.hasText); let leidas = 0;
      if (esc_.length && window.APP_CONFIG?.API_URL) {
        for (const [k, pg] of esc_.entries()) {
          el('busy-title').textContent = 'Reconociendo texto en páginas escaneadas'; el('busy-msg').textContent = `Página ${k + 1} de ${esc_.length}. Puede tardar unos segundos por página.`;
          try {
            const vp = pg.page.getViewport({ scale: 1 }), v2 = pg.page.getViewport({ scale: Math.min(2.5, 1600 / vp.width) }), c = document.createElement('canvas'); c.width = v2.width; c.height = v2.height;
            await pg.page.render({ canvasContext: c.getContext('2d'), viewport: v2 }).promise;
            const r = await API.call('ocrPagina', { base64: c.toDataURL('image/jpeg', 0.8).split(',')[1] });
            if (r && r.texto && r.texto.replace(/\s/g, '').length > 30) { pg.text = r.texto; pg.hasText = true; leidas++; }
          } catch (e) { console.warn('OCR', e); }
        }
      }
      pages.forEach(pg => { pg.texto = String(pg.text || '').slice(0, 9000); pg.inicio = /FICHA\s+DE\s+ENTREVISTA/i.test(pg.texto); delete pg.page; delete pg.text; });
      State.ef = { files: sources, pages, porFicha: 2, ocr: { total: esc_.length, leidas }, grupos: [] };
      this.efAgrupar(true);
      done();
      ui.modal({ title: 'Revisar entrevistas firmadas', icon: 'file-check', tone: 'conv', size: 'xl', okText: 'Guardar entrevistas y respaldos', body: '<div id="ef-content"></div>', onOk: () => this.efGuardar() });
      this.efRender();
    } catch (e) { done(); console.error(e); toast('No se pudo leer el PDF: ' + e.message, 'error'); }
  },
  /** Marca dónde empieza cada ficha: donde se lee el título del formulario; si no se pudo leer, cada N páginas. */
  efAgrupar(inicial) {
    const S = State.ef, porArchivo = {};
    S.pages.forEach(pg => (porArchivo[pg.fi] = porArchivo[pg.fi] || []).push(pg));
    Object.values(porArchivo).forEach(list => {
      const hayTitulos = list.some(pg => pg.inicio);
      list.forEach((pg, i) => { if (!inicial && pg.manual) return; pg.start = i === 0 ? true : hayTitulos ? pg.inicio : (list.length > 3 && i % S.porFicha === 0); });
    });
    // Se reconstruyen los grupos conservando lo que la persona ya corrigió en cada uno
    const viejos = S.grupos || [], grupos = [];
    S.pages.forEach((pg, i) => { if (pg.start || !grupos.length || S.pages[i - 1].fi !== pg.fi) grupos.push({ pages: [] }); grupos[grupos.length - 1].pages.push(pg); });
    grupos.forEach(g => {
      const ant = viejos.find(v => v.pages[0] === g.pages[0]); if (ant && !inicial) { Object.assign(g, ant, { pages: g.pages }); return; }
      const texto = g.pages.map(p => p.texto).join(' \n '), r = this.efParse(texto), nombreArchivo = S.files[g.pages[0].fi].name;
      let est = r.ident ? this.studentInText(r.ident, this.getStudents()) : null;
      if (!est && texto.trim()) est = this.studentInText(texto, this.getStudents());
      if (!est && this.segGuess) est = this.segGuess(nombreArchivo);
      const u = r.profesional ? (State.users || []).find(x => this.jefeCoincide && this.jefeCoincide(r.profesional, x.name)) : null;
      Object.assign(g, { incluir: true, studentId: est ? String(est.id) : '', fecha: r.fecha && r.fecha <= today() ? r.fecha : (r.fecha || today()), hora: r.hora || '', apoderado: r.apoderado || '', profesional: u ? u.name : (r.profesional || State.currentUser.name), profesionalId: u ? String(u.id) : (r.profesional ? '' : String(State.currentUser.id)), proxima: r.proxima || '', contenido: r.contenido, leido: !!(r.motivo || r.desarrollo || r.elementos) });
    });
    S.grupos = grupos;
  },
  efToggle(pi) { const pg = State.ef.pages[pi]; pg.start = !pg.start; pg.manual = true; this.efAgrupar(false); this.efRender(); },
  efSet(gi, k, v) { State.ef.grupos[gi][k] = v; },
  efEstudiante(gi, v) {
    const r = this.resolveStudentText ? this.resolveStudentText(v) : { s: this.studentByLabel(v) };
    if (!String(v || '').trim()) { State.ef.grupos[gi].studentId = ''; return this.efRender(); }
    if (!r.s) { toast(r.varios ? `Hay ${r.varios} estudiantes que coinciden. Escriba también el apellido o elija de la lista.` : 'No se encontró ese estudiante. Escriba nombre y apellido, o el RUN.', 'error'); return this.efRender(); }
    State.ef.grupos[gi].studentId = String(r.s.id); this.efRender();
  },
  efProfesional(gi, id) { const g = State.ef.grupos[gi], u = (State.users || []).find(x => sameId(x.id, id)); g.profesionalId = u ? String(u.id) : ''; if (u) g.profesional = u.name; this.efRender(); },
  efVer(gi) {
    const S = State.ef, g = S.grupos[gi], f = S.files[g.pages[0].fi]; const url = URL.createObjectURL(new Blob([f.bytes], { type: 'application/pdf' }));
    window.open(url + '#page=' + (g.pages[0].p + 1), '_blank');
  },
  efRender() {
    const S = State.ef, G = S.grupos, listos = G.filter(g => g.incluir && g.studentId).length;
    const students = this.getStudents().filter(s => s.status !== 'blocked').sort((x, y) => (ALL_COURSES.indexOf(x.curso) - ALL_COURSES.indexOf(y.curso)) || x.name.localeCompare(y.name));
    const etiqueta = id => { const s = id ? State.rawStudents.find(x => sameId(x.id, id)) : null; return s ? this.studentLabel(s) : ''; };
    const usuarios = (State.users || []).filter(u => u.active !== false && !u.eliminado).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const escaneadas = S.pages.some(p => !p.hasText);
    el('ef-content').innerHTML = `
      <div class="stats stats--4"><div class="stat"><span class="stat__num num">${S.pages.length}</span><span class="stat__label">Páginas leídas</span></div><div class="stat" data-tone="warn"><span class="stat__num num">${G.length}</span><span class="stat__label">Entrevistas separadas</span></div><div class="stat" data-tone="conv"><span class="stat__num num">${listos}</span><span class="stat__label">Listas para guardar</span></div><div class="stat"><span class="stat__num num">${G.length - listos}</span><span class="stat__label">Por revisar</span></div></div>
      ${S.ocr.total ? `<p class="note">${ico('scan')}Se leyeron con reconocimiento de texto ${S.ocr.leidas} de ${S.ocr.total} página(s) escaneadas.${S.ocr.leidas < S.ocr.total ? ' En las demás, escriba usted el contenido.' : ''}</p>` : ''}
      ${escaneadas && !S.ocr.leidas ? `<div class="subpanel"><p class="small">${ico('scan')}No se pudo leer el texto de las páginas escaneadas (esto ocurre en modo de demostración o sin conexión con el servidor). Elija el estudiante y escriba lo conversado. ${fieldHtml('Páginas por entrevista (si el PDF trae varias)', `<select class="input" onchange="State.ef.porFicha=+this.value; app.efAgrupar(true); app.efRender()">${options([[1, '1 página'], [2, '2 páginas'], [3, '3 páginas'], [4, '4 páginas']], S.porFicha)}</select>`, 'field--inline')}</p></div>` : ''}
      <datalist id="ef-students">${students.map(s => `<option value="${esc(this.studentLabel(s))}">`).join('')}</datalist>
      <p class="muted small">La entrevista queda a nombre del <strong>profesional que la realizó</strong> (no de quien sube el archivo). Si esta entrevista ya fue contada en la planilla de «entrevistas anteriores a la plataforma», quedaría contada dos veces: en ese caso no la suba aquí.</p>
      <div class="stack">${G.map((g, gi) => `<article class="acta-group" data-ok="${!!(g.incluir && g.studentId)}">
        <div class="acta-group__pages">${g.pages.map(pg => { const pi = S.pages.indexOf(pg), primera = pi === 0 || S.pages[pi - 1].fi !== pg.fi; return `<figure class="acta-page"><button type="button" class="acta-thumb" title="Ver el PDF" onclick="app.efVer(${gi})"><img src="${pg.thumb}" alt="Página ${pg.p + 1}"><span class="acta-zoom">${ico('zoom-in')}</span></button><figcaption>p. ${pg.p + 1}</figcaption>${primera ? '' : `<button type="button" class="btn btn--sm" onclick="app.efToggle(${pi})">${pg.start ? `${ico('merge')}Unir con la anterior` : `${ico('scissors')}Separar aquí`}</button>`}</figure>`; }).join('')}</div>
        <div class="acta-group__form">
          <label class="check"><input type="checkbox" ${g.incluir ? 'checked' : ''} onchange="State.ef.grupos[${gi}].incluir=this.checked; app.efRender()"><span><strong>Entrevista ${gi + 1}</strong> · ${g.pages.length} página(s) · ${esc(S.files[g.pages[0].fi].name)}${g.leido ? ' · contenido leído del documento' : ''}</span></label>
          ${fieldHtml('Estudiante', `<input class="input" list="ef-students" value="${esc(etiqueta(g.studentId))}" placeholder="Escriba nombre o RUN..." autocomplete="off" onchange="app.efEstudiante(${gi}, this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault(); this.blur();}">`)}
          <div class="grid-3">${fieldHtml('Fecha de la entrevista', `<input type="date" class="input" value="${esc(g.fecha)}" max="${today()}" onchange="app.efSet(${gi},'fecha',this.value)">`)}${fieldHtml('Hora', `<input type="time" class="input" value="${esc(g.hora)}" onchange="app.efSet(${gi},'hora',this.value)">`)}${fieldHtml('Apoderado(a)', `<input class="input" value="${esc(g.apoderado)}" onchange="app.efSet(${gi},'apoderado',this.value.toUpperCase())">`)}</div>
          ${fieldHtml('Profesional que realizó la entrevista', `<select class="input" onchange="app.efProfesional(${gi}, this.value)"><option value="">${g.profesionalId ? 'Otro' : esc(g.profesional || 'Elija...')}</option>${usuarios.map(u => `<option value="${esc(u.id)}" ${sameId(u.id, g.profesionalId) ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>`)}
          ${fieldHtml('Contenido de la entrevista (corríjalo si es necesario)', `<textarea class="input" rows="6" onchange="app.efSet(${gi},'contenido',this.value)">${esc(g.contenido)}</textarea>`)}
        </div></article>`).join('')}</div>`;
    icons();
  },

  async efGuardar() {
    const S = State.ef, lista = S.grupos.filter(g => g.incluir && g.studentId);
    if (!lista.length) { toast('Asigne un estudiante al menos a una entrevista', 'error'); return false; }
    if (lista.some(g => !g.fecha)) { toast('Falta la fecha de alguna entrevista', 'error'); return false; }
    ui.close(); const done = ui.busy('Guardando entrevistas firmadas', ''); let ok = 0;
    try {
      await this.loadPdfLib(); const { PDFDocument } = PDFLib, src = {};
      for (const [n, g] of lista.entries()) {
        const s = this.getStudent(g.studentId); el('busy-msg').textContent = `${n + 1} de ${lista.length}: ${s.name}`;
        const fi = g.pages[0].fi; src[fi] = src[fi] || await PDFDocument.load(S.files[fi].bytes, { ignoreEncryption: true });
        const out = await PDFDocument.create(); (await out.copyPages(src[fi], g.pages.map(p => p.p))).forEach(p => out.addPage(p));
        const bytes = await out.save(), nombre = `${g.fecha}_Entrevista_firmada_${this.clean(s.name).replace(/\s+/g, '_')}.pdf`;
        const up = await API.call('upload', { folderName: `${s.curso} - ${s.name}`, fileName: nombre, mimeType: 'application/pdf', base64: this.u8ToBase64(bytes) });
        const ivId = Date.now() + n, evId = newId();
        await DB.save('interventions', { id: ivId, studentId: String(s.id), studentName: s.name, date: g.fecha, type: 'Entrevista Apoderado', professional: g.profesional || State.currentUser.name, professionalId: g.profesionalId || '', registradoPor: State.currentUser.name, registradoPorId: String(State.currentUser.id),
          background: g.contenido || 'Ficha de entrevista firmada en papel (ver el documento adjunto).', isPrivate: false, sharedWith: [], agreements: [], origen: 'papel_firmada',
          entrevista: { hora: g.hora || '', lugar: '', motivo: (this.efParse(g.contenido).motivo || '').slice(0, 300), citado: 'si', apoyo: [], participantes: [{ tipo: 'Estudiante', nombre: this.clean(s.name), relacion: s.curso || '', correo: '', telefono: '' }, ...(g.apoderado ? [{ tipo: 'Apoderado(a)', nombre: g.apoderado, relacion: '', correo: '', telefono: '' }] : [])], desarrollo: g.contenido || '', ...(g.proxima ? { proxima: { fecha: g.proxima, hora: '', con: '' } } : {}) },
          fichaFirmada: { evidenceId: String(evId), url: up.url, nombre, fecha: today() } });
        await DB.save('evidences', { id: evId, studentId: String(s.id), studentName: s.name, course: s.curso, date: g.fecha, type: EF_TIPO, cartaId: String(ivId), description: `Ficha de entrevista con apoderado firmada del ${fmtDate(g.fecha)}`, fileName: nombre, mimeType: 'application/pdf', uploaderId: String(State.currentUser.id), uploadedBy: State.currentUser.name, storage: 'drive', driveId: up.fileId, url: up.url, archivado: true, paginas: g.pages.length });
        ok++;
      }
      notice({ type: 'success', title: 'Entrevistas firmadas guardadas', msg: `${ok} entrevista(s) quedaron en la ficha de cada estudiante, con su contenido y el PDF firmado como respaldo.` });
    } catch (e) { console.error(e); notice({ type: ok ? 'warn' : 'error', title: ok ? 'Se guardó solo una parte' : 'No se guardaron las entrevistas', msg: e.message, items: [`Guardadas: ${ok} de ${lista.length}.`, 'Las ya guardadas no se pierden; puede volver a subir el PDF solo con las que faltan.'] }); }
    finally { done(); State.ef = null; this.render(); }
  },

  /** Botón «Ficha firmada» en la tarjeta de la entrevista (ficha del estudiante). */
  efFirmaBtn(r) {
    const ev = (State.rawEvidences || []).find(e => e.cartaId && sameId(e.cartaId, r.id) && e.type === EF_TIPO) || (r.fichaFirmada ? { id: r.fichaFirmada.evidenceId, url: r.fichaFirmada.url } : null);
    return ev ? ` <button type="button" class="btn btn--sm" title="Ver la ficha firmada" onclick="${ev.id ? `app.openEvidence(${jsq(ev.id)})` : `window.open(${jsq(ev.url)},'_blank')`}">${ico('file-check')}Ficha firmada</button>` : '';
  }
});

(() => {
  // Carga en «Cargas masivas»
  if (typeof CARGAS !== 'undefined' && !CARGAS.some(c => c.id === 'entfirmadas')) {
    CARGAS.push({ id: 'entfirmadas', cat: 'Enfermería y entrevistas', icon: 'file-check', t: 'Entrevistas firmadas en papel (PDF escaneados)', sirve: 'Sube la «Ficha de entrevista con apoderado» firmada y escaneada. Se separa cada ficha, se reconoce al estudiante, se lee lo conversado y se guarda como entrevista en su ficha, con el PDF firmado como respaldo.', archivo: 'PDF con una o varias fichas de entrevista firmadas (escaneadas o fotografiadas).', como: 'Se lee el nombre del estudiante, la fecha, el profesional y el contenido; usted revisa y corrige todo antes de guardar. La entrevista queda a nombre de quien la realizó.', queda: 'Ficha del estudiante (Entrevistas, con botón «Ficha firmada» y en Respaldos y archivos) y en todos los informes de entrevistas.', quien: a => hasAccess('agregar_entrevistas') || hasAccess('editar_fichas') || hasAccess('gestionar_usuarios'), pide: 'Quien registre entrevistas', run: 'efAbrir()', btn: 'Subir entrevistas firmadas' });
  }
  if (typeof CARGAS_QUE_TENGO !== 'undefined' && !CARGAS_QUE_TENGO.some(x => x[0] === 'entfirmadas')) CARGAS_QUE_TENGO.push(['entfirmadas', 'Ficha de entrevista firmada y escaneada (PDF)']);
})();
