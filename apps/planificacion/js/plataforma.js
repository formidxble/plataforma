/*!
 * Planificación UTP · Conexión con la Plataforma (Base_Maestra + Gestión).
 * Permite vincular IDs canónicos desde la plataforma y "Simular / Publicar"
 * la dotación, sedes, espacios, cursos, permisos y horarios hacia las bases operativas.
 */
'use strict';
Object.assign(P, {
  /** Convierte el nombre de ciclo de Planificación al formato canónico de Base_Maestra/Gestión. */
  cicloPlataforma(ciclo) {
    const k = norm(ciclo);
    if (/parvul|nt[12]/.test(k)) return 'E-Parvularia';
    if (/primer|1°?\s*ciclo|1ciclo/.test(k)) return 'Primer-Ciclo';
    if (/segundo|2°?\s*ciclo|2ciclo/.test(k)) return 'Segundo-Ciclo';
    if (/media/.test(k)) return 'E-Media';
    return ciclo || '';
  },

  /** Convierte un curso de Planificación al ID oficial de 06_Cursos (p. ej. "1° BÁSICO A"). */
  cursoIdPlataforma(c, mapaCursosPlat = null) {
    if (!c) return '';
    if (c.cursoIdPlat) return c.cursoIdPlat;
    const candidatos = [];
    if (c.id === 'PK') candidatos.push('PRE KÍNDER', 'PRE KINDER A', 'PRE-KÍNDER', 'PRE KINDER');
    else if (c.id === 'K') candidatos.push('KÍNDER', 'KINDER A', 'KINDER');
    else {
      const m = String(c.id).match(/^(\d)([BM])([A-Z])$/);
      if (m) candidatos.push(`${m[1]}° ${m[2] === 'B' ? 'BÁSICO' : 'MEDIO'} ${m[3]}`, `${m[1]}º ${m[2] === 'B' ? 'BÁSICO' : 'MEDIO'} ${m[3]}`);
    }
    candidatos.push(String(c.nombre || c.id).toUpperCase());
    if (mapaCursosPlat) {
      for (const cand of candidatos) {
        const hit = mapaCursosPlat.get(norm(cand).replace(/[º°]/g, '°'));
        if (hit) return hit;
      }
    }
    return candidatos[0];
  },

  /** Separa un nombre completo en { nombres, apellidos }. Soporta "APELLIDO1 APELLIDO2 NOMBRES" (DOTACIÓN) y "Nombres Apellidos". */
  splitNombrePlataforma(nombre) {
    const txt = String(nombre || '').trim().replace(/\s+/g, ' ');
    if (!txt) return { nombres: '', apellidos: '' };
    const partes = txt.split(' ');
    if (partes.length === 1) return { nombres: txt, apellidos: '' };
    const esTodoMayus = txt === txt.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(txt);
    const tc = s => s.toLowerCase().replace(/(^|\s|-)([a-záéíóúñ])/g, (m, a, b) => a + b.toUpperCase());
    if (esTodoMayus && partes.length >= 3) {
      // Formato DOTACIÓN: APELLIDO1 APELLIDO2 NOMBRE1 [NOMBRE2]
      return { apellidos: tc(partes.slice(0, 2).join(' ')), nombres: tc(partes.slice(2).join(' ')) };
    }
    if (esTodoMayus && partes.length === 2) {
      return { apellidos: tc(partes[0]), nombres: tc(partes[1]) };
    }
    const mitad = Math.max(1, partes.length - 2);
    return { nombres: partes.slice(0, mitad).join(' '), apellidos: partes.slice(mitad).join(' ') };
  },

  /** Mapea el tipo de evento de Planificación al código de 08_Bloques_Docentes en Gestión. */
  tipoEventoGestion(e) {
    const t = norm(e.tipo || ''), tit = norm(e.titulo || '');
    if (t === 'consejo' || /consejo/.test(tit)) return 'CONSEJO';
    if (/lineal/.test(tit)) return 'LINEAL';
    if (/depto|departamento/.test(tit)) return 'DEPTO';
    if (t === 'colaboracion' || /colab|pie/.test(tit)) return 'COLAB';
    if (t === 'colacion' || /colaci/.test(tit)) return 'COLACION';
    if (t === 'preparacion') return 'NOLECT';
    if (t === 'atencion' || /apoderad/.test(tit)) return 'APOD';
    return 'COORD';
  },

  /** Código de edificio en Gestión para una sede (Sede Matriz → ED_MATRIZ). */
  edificioDeSede(sedeId) {
    const sd = Q.sede(sedeId);
    if (!sd || same(sd.id, SEDE_MATRIZ_ID)) return sd?.edificioGestion || 'ED_MATRIZ';
    return sd.edificioGestion || sd.nombre || sd.id;
  },

  /**
   * Lee Base_Maestra y Gestión para vincular automáticamente func_id, curso_id y espacios existentes.
   * No borra nada: guarda los vínculos canónicos y ofrece traer espacios o funcionarios que falten.
   */
  async vincularConPlataforma(destinoGestionId = '') {
    if (!Nube.activa()) return toast('Conéctese primero con la plataforma para vincular los IDs.', 'error');
    const pr = this.progreso('Leyendo tablas de Base_Maestra y Gestión…');
    try {
      const plat = await Nube.leerPlataforma(destinoGestionId);
      const porCorreo = new Map();
      const porNombre = new Map();
      (plat.funcionarios || []).forEach(f => {
        if (f.email) porCorreo.set(norm(f.email), f);
        const full = norm([f.nombres, f.apellidos].filter(Boolean).join(' '));
        const inv = norm([f.apellidos, f.nombres].filter(Boolean).join(' '));
        if (full) porNombre.set(full, f);
        if (inv) porNombre.set(inv, f);
      });
      let vincDoc = 0;
      const docCambios = [];
      S.docentes.forEach(d => {
        if (d.vacante) return;
        const hit = (d.correo && porCorreo.get(norm(d.correo))) || porNombre.get(norm(d.nombre));
        if (hit && !same(d.funcId, hit.id)) {
          docCambios.push({ ...d, funcId: hit.id, correo: d.correo || hit.email || '' });
          vincDoc++;
        }
      });
      if (docCambios.length) DB.putMany('docentes', docCambios);

      // Vincular cursos
      const mapaCursos = new Map();
      (plat.cursos || []).forEach(c => mapaCursos.set(norm(c.id).replace(/[º°]/g, '°'), c.id));
      let vincCur = 0;
      const curCambios = [];
      S.cursos.forEach(c => {
        const hit = this.cursoIdPlataforma(c, mapaCursos);
        if (mapaCursos.has(norm(hit).replace(/[º°]/g, '°')) && !same(c.cursoIdPlat, hit)) {
          curCambios.push({ ...c, cursoIdPlat: hit });
          vincCur++;
        }
      });
      if (curCambios.length) DB.putMany('cursos', curCambios);

      // Vincular espacios existentes por nombre (y asegurar Sede Matriz si vienen de ED_MATRIZ o sin edificio)
      const espPorNom = new Map();
      (plat.espacios || []).forEach(e => espPorNom.set(norm(e.nombre), e));
      let vincEsp = 0;
      const espCambios = [];
      S.espacios.forEach(e => {
        const hit = espPorNom.get(norm(e.nombre));
        if (hit && !same(e.espacioIdPlat, hit.id)) {
          espCambios.push({ ...e, espacioIdPlat: hit.id, ubicacion: e.ubicacion || hit.ubicacion || '' });
          vincEsp++;
        }
      });
      if (espCambios.length) DB.putMany('espacios', espCambios);

      pr(null);
      const totalVinculados = S.docentes.filter(d => !d.vacante && d.funcId).length;
      const totalActivos = S.docentes.filter(d => !d.vacante).length;
      toast(`Vínculo listo: ${totalVinculados}/${totalActivos} docentes vinculados (${vincDoc} nuevos), ${vincCur} cursos y ${vincEsp} espacios enlazados.`);
      this.render();
      return plat;
    } catch (e) {
      pr(null);
      toast(e.message, 'error');
      return null;
    }
  },

  /**
   * Construye el payload normalizado para publicar hacia Base_Maestra y Gestión.
   * Protege privacidad: excluye vacantes y nunca envía RUT ni desglose titular/contrata a 04_Funcionarios.
   */
  construirPayloadPublicacion(platActual = null) {
    const funcsExist = platActual?.funcionarios || [];
    const cursosExist = platActual?.cursos || [];
    const espsExist = platActual?.espacios || [];

    const porCorreo = new Map(), porNombre = new Map();
    let maxNumF = 0;
    funcsExist.forEach(f => {
      const m = /^F(\d+)$/i.exec(String(f.id || ''));
      if (m) maxNumF = Math.max(maxNumF, +m[1]);
      if (f.email) porCorreo.set(norm(f.email), f);
      const full = norm([f.nombres, f.apellidos].filter(Boolean).join(' '));
      const inv = norm([f.apellidos, f.nombres].filter(Boolean).join(' '));
      if (full) porNombre.set(full, f);
      if (inv) porNombre.set(inv, f);
    });

    // 1. Mapa docenteId local → func_id canónico
    const funcIdDe = new Map();
    const funcionarios = [];
    Q.docentes().forEach(d => {
      if (d.vacante) return;
      const existente = (d.funcId && funcsExist.find(f => same(f.id, d.funcId))) ||
        (d.correo && porCorreo.get(norm(d.correo))) ||
        porNombre.get(norm(d.nombre));
      let fid = d.funcId || existente?.id || '';
      if (!fid) {
        maxNumF++;
        fid = 'F' + String(maxNumF).padStart(2, '0');
      }
      funcIdDe.set(String(d.id), fid);
      const carga = this.cargaDocente(d.id);
      const sp = this.splitNombrePlataforma(d.nombre || d.codigo);
      const lectivasCrono = Math.round(carga.crono * 10) / 10;
      const noLectivas = Math.max(0, Math.round((carga.contrato - lectivasCrono) * 10) / 10);
      funcionarios.push({
        id: fid,
        nombres: existente?.nombres || sp.nombres,
        apellidos: existente?.apellidos || sp.apellidos,
        estamento: existente?.estamento || 'Docente',
        departamento: d.depto || existente?.departamento || '',
        cargo: existente?.cargo || (d.depto === 'PIE' ? 'Educador/a Diferencial' : 'Docente'),
        horas_contrato: carga.contrato ? String(carga.contrato) : '',
        horas_lectivas: carga.aula ? String(carga.aula) : '',
        horas_no_lectivas: carga.contrato ? String(noLectivas) : '',
        email: (d.correo || existente?.email || '').trim().toLowerCase(),
        ciclo: this.cicloPlataforma(d.ciclo) || existente?.ciclo || ''
      });
    });

    // 2. Espacios (con edificio desde Sede; Sede Matriz → ED_MATRIZ)
    const espPorNom = new Map(espsExist.map(e => [norm(e.nombre), e]));
    const salaIdDe = new Map();
    const espacios = Q.espacios().map((e, idx) => {
      const hit = (e.espacioIdPlat && espsExist.find(x => same(x.id, e.espacioIdPlat))) || espPorNom.get(norm(e.nombre));
      const eid = e.espacioIdPlat || hit?.id || e.id;
      salaIdDe.set(String(e.id), eid);
      return {
        id: eid,
        nombre: e.nombre,
        edificio: this.edificioDeSede(e.sede),
        tipo: (TIPOS_SALA.find(t => t[0] === e.tipo)?.[1]) || e.tipo || 'Sala de clases',
        capacidad: String(e.capacidad || 1),
        ubicacion: e.ubicacion || '',
        reservable: e.reservable ? 'SI' : 'NO',
        orden: String(e.orden ?? idx + 1)
      };
    });

    // 3. Cursos
    const mapaCursos = new Map(cursosExist.map(c => [norm(c.id).replace(/[º°]/g, '°'), c.id]));
    const cursoIdDe = new Map();
    const cursos = Q.cursos().map((c, idx) => {
      const cid = this.cursoIdPlataforma(c, mapaCursos);
      cursoIdDe.set(String(c.id), cid);
      const pieAsigs = S.asignaciones.filter(a => a.asignatura === 'pie' && this.cursosDe(a).includes(String(c.id)) && a.docente);
      const pieIds = [...new Set(pieAsigs.map(a => funcIdDe.get(String(a.docente))).filter(Boolean))];
      const jor = Q.jornada(c.jornada);
      const iniJ = jor?.periodos?.[0]?.[0] ? toMin(jor.periodos[0][0]) : 8 * 60;
      const jornadaPlat = c.jornada === 'tarde' || iniJ >= 13 * 60 ? 'TARDE' : 'MANANA';
      return {
        id: cid,
        orden: String(c.orden ?? idx + 1),
        ciclo: this.cicloPlataforma(c.ciclo),
        jornada: jornadaPlat,
        sala_id: c.sala ? (salaIdDe.get(String(c.sala)) || c.sala) : '',
        profesor_jefe_id: (() => { const jf = Q.jefeCurso(c); return jf ? (funcIdDe.get(String(jf)) || '') : ''; })(),
        profesor_pie_id: pieIds[0] || '',
        equipo_pie_ids: pieIds.slice(1).join(',')
      };
    });

    // 4. Matriz fija semanal (reuniones institucionales desde S.eventos)
    const matriz = [];
    S.eventos.forEach(e => {
      const dias = e.dias?.length ? e.dias : [e.dia];
      const parts = S.docentes.filter(d => !d.vacante && this.eventoAplica(e, d)).map(d => funcIdDe.get(String(d.id))).filter(Boolean);
      const grupo = e.destino === 'todos' ? 'Todos' : String(e.destino || '').replace(/^(depto|ciclo):/, '');
      dias.forEach(dia => {
        matriz.push({
          id: `PLAN-M-${e.id}-${+dia + 1}`,
          categoria: 'REUNION_FIJA',
          dia: String(+dia + 1),
          ini: e.ini,
          fin: e.fin,
          titulo: e.titulo,
          grupo,
          sala_id: '',
          participantes_ids: parts.join(','),
          desde: '',
          hasta: '',
          sin: ''
        });
      });
    });

    // 5. Bloques docentes (08_Bloques_Docentes): clases + bloques no lectivos + reuniones
    const bloques = [];
    S.sesiones.forEach(s => {
      const iv = this.intervalo(s); if (!iv) return;
      const u = s.u ? this.unidad(s.u) : null;
      const ini = fmtMin(iv.ini), fin = fmtMin(iv.fin), dia = String(+s.dia + 1);
      if (u) {
        u.miembros.forEach(m => {
          const fid = m.docente ? (funcIdDe.get(String(m.docente)) || '') : '';
          const cs = this.cursosDe(m);
          const asigNom = m.nombre || Q.asig(m.asignatura)?.nombre || m.asignatura;
          const det = u.franja ? `${u.franja} · ${asigNom}` : asigNom;
          const sala = m.espacio ? (salaIdDe.get(String(m.espacio)) || m.espacio)
            : (cs.length === 1 && Q.curso(cs[0])?.sala ? (salaIdDe.get(String(Q.curso(cs[0]).sala)) || Q.curso(cs[0]).sala)
              : (u.espacios[0] ? (salaIdDe.get(String(u.espacios[0])) || u.espacios[0]) : ''));
          if (cs.length === 1) {
            const cid = cursoIdDe.get(String(cs[0])) || Q.nombreCurso(cs[0]);
            bloques.push({ id: `PL-C-${s.id}-${m.id}`, func_id: fid, dia, ini, fin, tipo: 'CLASE', curso_id: cid, detalle: det, sala_id: sala });
          } else {
            // Electivo / franja compartida: un bloque por docente con los cursos resumidos
            const c0 = cursoIdDe.get(String(cs[0])) || Q.nombreCurso(cs[0]);
            bloques.push({ id: `PL-F-${s.id}-${m.id}`, func_id: fid, dia, ini, fin, tipo: 'CLASE', curso_id: c0, detalle: `${det} (${this.resumirCursos(cs)})`, sala_id: sala });
          }
        });
      }
    });
    // Bloques no lectivos individuales por docente (Preparación, Colaboración, Colación, Co-docencia PIE, etc.)
    (S.bloquesDoc || []).forEach(b => {
      const fid = funcIdDe.get(String(b.docente)); if (!fid) return;
      const tipo = String(b.tipo || 'NOLECT').toUpperCase();
      const det = b.titulo || (TIPOS_BLOQUE_DOC.find(t => t[0] === tipo)?.[1] || tipo);
      bloques.push({
        id: `PL-B-${b.id}`,
        func_id: fid,
        dia: String(+b.dia + 1),
        ini: b.ini,
        fin: b.fin,
        tipo,
        curso_id: b.curso ? (cursoIdDe.get(String(b.curso)) || Q.nombreCurso(b.curso)) : '',
        detalle: det,
        sala_id: b.sala ? (salaIdDe.get(String(b.sala)) || b.sala) : ''
      });
    });
    // Eventos institucionales proyectados a bloques del docente
    S.eventos.forEach(e => {
      const dias = e.dias?.length ? e.dias : [e.dia];
      const tipo = this.tipoEventoGestion(e);
      S.docentes.filter(d => !d.vacante && this.eventoAplica(e, d)).forEach(d => {
        const fid = funcIdDe.get(String(d.id)); if (!fid) return;
        dias.forEach(dia => {
          bloques.push({
            id: `PL-E-${e.id}-${fid}-${+dia + 1}`,
            func_id: fid,
            dia: String(+dia + 1),
            ini: e.ini,
            fin: e.fin,
            tipo,
            curso_id: '',
            detalle: e.titulo,
            sala_id: ''
          });
        });
      });
    });

    // 6. Permisos (cursos_asignados por docente para Trayectoria v2)
    const permisos = [];
    Q.docentes().forEach(d => {
      if (d.vacante || !d.correo) return;
      const fid = funcIdDe.get(String(d.id)) || '';
      const misCursos = new Set();
      S.cursos.filter(c => same(Q.jefeCurso(c), d.id)).forEach(c => misCursos.add(cursoIdDe.get(String(c.id)) || c.nombre));
      S.asignaciones.filter(a => same(a.docente, d.id) && num(a.horas) > 0).forEach(a => this.cursosDe(a).forEach(cid => misCursos.add(cursoIdDe.get(String(cid)) || Q.nombreCurso(cid))));
      permisos.push({ email: d.correo.trim().toLowerCase(), func_id: fid, cursos_asignados: [...misCursos].join(', ') });
    });

    return { funcionarios, espacios, cursos, matriz, bloques, permisos };
  },

  /** Abre el asistente de Simulación y Publicación hacia Base_Maestra y Gestión. */
  abrirPublicarPlataforma() {
    if (!Nube.activa()) return toast('Conéctese primero con la plataforma (inicie sesión y abra Planificación desde Gestión).', 'error');
    const act = S.docentes.filter(d => !d.vacante).length;
    const vac = S.docentes.length - act;
    ui.modal({
      title: `Configurar la plataforma desde Planificación ${S.anio}`,
      size: 'lg',
      okText: 'Simular publicación (sin escribir)',
      body: `<p>Envía la configuración de <strong>${esc(S.anio)}</strong> a <code>Base_Maestra</code> y <code>Gestión</code>. Primero se ejecuta una <strong>simulación</strong> para revisar exactamente qué cambia antes de escribir.</p>
        <div class="stack">
          <label class="check"><input type="checkbox" id="pub-func" checked><span><strong>Nómina de funcionarios</strong> (<code>Base_Maestra → 04_Funcionarios</code>): ${act} docentes activos${vac ? ` (se omiten ${vac} vacantes; no se envía RUT ni desglose titular/contrata)` : ''}.</span></label>
          <label class="check"><input type="checkbox" id="pub-esp" checked><span><strong>Sedes y espacios físicos</strong> (<code>Gestión → 05_Espacios_Edificios</code>): ${S.espacios.length} espacios en ${S.sedes.length} sede(s).</span></label>
          <label class="check"><input type="checkbox" id="pub-cur" checked><span><strong>Cursos, salas, jefaturas y PIE</strong> (<code>Base_Maestra → 06_Cursos</code>): ${S.cursos.length} cursos.</span></label>
          <label class="check"><input type="checkbox" id="pub-mat" checked><span><strong>Actividades fijas semanales</strong> (<code>Gestión → 07_Matriz_Fija_Semanal</code>): ${S.eventos.length} actividades.</span></label>
          <label class="check"><input type="checkbox" id="pub-blq" ${S.sesiones.length || (S.bloquesDoc || []).length ? 'checked' : ''}><span><strong>Horarios completos de docentes</strong> (<code>Gestión → 08_Bloques_Docentes</code>): ${S.sesiones.length} bloques de clases + ${(S.bloquesDoc || []).length} bloques no lectivos.</span></label>
          <label class="check"><input type="checkbox" id="pub-perm"><span><strong>Cursos asignados en permisos</strong> (<code>Base_Maestra → 00_Permisos</code>): actualiza solo <code>cursos_asignados</code> para Trayectoria (no cambia roles).</span></label>
          <hr>
          <label class="check"><input type="checkbox" id="pub-reemp"><span>Al publicar horarios, marcar como eliminados los bloques antiguos de <code>08_Bloques_Docentes</code> que no existan en este año (recomendado al pasar de año).</span></label>
          ${field('ID de hoja Gestión de destino (opcional — vacío = la hoja Gestión conectada actualmente)', '<input class="input num" id="pub-dest" placeholder="Ej.: ID de Gestion_2027.gsheet si no desea tocar Gestion_2026">')}
        </div>
        <p class="note small">${ico('shield-check')}Los datos sensibles de dotación (RUT, titular/contrata, montos SEP/PIE y vacantes) permanecen solo en el módulo de Planificación.</p>`,
      onOk: async () => {
        const alcance = {
          funcionarios: el('pub-func').checked,
          espacios: el('pub-esp').checked,
          cursos: el('pub-cur').checked,
          matriz: el('pub-mat').checked,
          bloques: el('pub-blq').checked,
          permisos: el('pub-perm').checked
        };
        if (!Object.values(alcance).some(Boolean)) throw new Error('Marque al menos una tabla para publicar.');
        const reemplazarHorarios = el('pub-reemp').checked;
        const destinoGestionId = el('pub-dest').value.trim();
        const pr = this.progreso('Simulando cambios contra la plataforma…');
        try {
          const plat = await Nube.leerPlataforma(destinoGestionId);
          const datos = this.construirPayloadPublicacion(plat);
          const sim = await Nube.publicarPlataforma({ simular: true, alcance, reemplazarHorarios, destinoGestionId, datos });
          pr(null);
          setTimeout(() => this._mostrarResultadoSimulacion(sim, { alcance, reemplazarHorarios, destinoGestionId, datos }), 40);
        } catch (e) {
          pr(null);
          throw e;
        }
      }
    });
  },

  _mostrarResultadoSimulacion(sim, params) {
    const filas = Object.entries(sim.resumen || {}).map(([k, r]) => `<tr>
      <td><strong>${esc(r.hoja || k)}</strong><span class="cell-sub">${esc(r.destino || '')}</span></td>
      <td class="t-num num">${r.nuevas}</td><td class="t-num num">${r.actualizadas}</td><td class="t-num num">${r.eliminadas}</td><td class="t-num num">${r.sinCambios}</td>
      <td class="small">${(r.muestra || []).slice(0, 5).map(m => `<div>${esc(m)}</div>`).join('') || '—'}</td></tr>`).join('');
    ui.modal({
      title: `Simulación de publicación (${sim.totalCambios} cambios)`,
      size: 'lg',
      okText: sim.totalCambios ? `Confirmar y publicar (${sim.totalCambios} cambios)` : 'Cerrar',
      hideOk: !sim.totalCambios,
      body: `<p>${sim.totalCambios ? 'Revise el detalle antes de escribir en la plataforma. Nada se ha modificado todavía.' : 'La plataforma ya coincide exactamente con estos datos: no hay cambios por aplicar.'}</p>
        <div class="table-wrap"><table class="table table--dense"><thead><tr><th>Tabla</th><th class="t-num">Nuevas</th><th class="t-num">Cambian</th><th class="t-num">Eliminan</th><th class="t-num">Iguales</th><th>Muestra</th></tr></thead><tbody>${filas}</tbody></table></div>
        ${(sim.avisos || []).length ? `<div class="pl-avisos" style="margin-top:0.5rem">${sim.avisos.map(a => `<p class="note small">${ico('alert-triangle')}${esc(a)}</p>`).join('')}</div>` : ''}`,
      onOk: async () => {
        const pr = this.progreso('Publicando configuración en la plataforma…');
        try {
          const res = await Nube.publicarPlataforma({ simular: false, ...params });
          pr(null);
          toast(`Publicado en la plataforma: ${res.totalCambios} cambios aplicados (rev. ${res.rev}).`);
        } catch (e) {
          pr(null);
          throw e;
        }
      }
    });
  }
});
