// =====================================================================
// BUSCADOR «¿QUÉ DESEA HACER?» (arriba del menú lateral, atajo Ctrl+K o «/»)
// - Escribe lo que quiere hacer ("agendar entrevista", "crear usuario", "cambiar mi clave"...)
//   o el nombre de un estudiante, y lo lleva directo al lugar.
// - Solo ofrece lo que esa persona puede usar (según su menú).
// - Al llegar, marca en el menú lateral dónde quedó, para que no se pierda.
// =====================================================================
(() => {
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const adminTab = id => () => { State.adminTab = id; app.navigate('admin'); setTimeout(() => { if (!document.querySelector(`#admin-tabs [onclick*="'${id}'"]`)) toast('Esta opción no está disponible para su perfil', 'error'); }, 150); };
  const nav = id => () => app.navigate(id);

  // t: qué hace · r: dónde queda · k: palabras que la describen · m: opción del menú lateral que lo contiene · go: acción
  const ACCIONES = [
    ['Registrar una anotación, atraso o inasistencia', 'Registro rápido', 'registrar anotacion atraso inasistencia falta observacion positiva negativa anotar', 'Registro rápido', nav('quick')],
    ['Registrar una entrevista', 'Registro rápido', 'registrar entrevista apoderado estudiante conversacion reunion nueva', 'Registro rápido', nav('quick')],
    ['Registrar atención de enfermería', 'Enfermería', 'enfermeria atencion salud accidente seguro escolar enfermo', 'Enfermería', nav('enfermeria')],
    ['Pasar asistencia / registrar inasistencias', 'Asistencia', 'asistencia inasistencia pasar lista ausente mensual', 'Asistencia', nav('asistencia')],
    ['Agendar una entrevista', 'Calendario de entrevistas', 'agendar agenda entrevista cita citar apoderado calendario fecha hora', 'Calendario de entrevistas', () => app.calAbrir()],
    ['Ver mi calendario de entrevistas', 'Calendario de entrevistas', 'calendario entrevistas feriados dias libres agenda', 'Calendario de entrevistas', () => app.calAbrir()],
    ['Ver todas las entrevistas por curso o por funcionario', 'Registro de entrevistas', 'entrevistas registro profesor jefe cursos cuantas entrevistas informe papel plataforma', 'Registro de entrevistas', nav('entrevistas_reg')],
    ['Subir entrevistas firmadas en papel (PDF escaneado)', 'Cargas masivas › Entrevistas firmadas', 'subir cargar entrevista firmada papel escaneada pdf ficha respaldo firma', 'Cargas masivas', () => { app.navigate('cargas'); setTimeout(() => app.efAbrir(), 200); }],
    ['Ver mis acuerdos pendientes (aviso)', 'Aviso de acuerdos', 'acuerdos pendientes cumplir recordatorio aviso mis acuerdos tareas por hacer', '', () => app.acuMostrar(true)],
    ['Ver fichas sin curso (asignar curso este año o el siguiente)', 'Directorio escolar › Fichas sin curso', 'fichas sin curso matricula prematricula asignar curso año siguiente rut cambiado migracion', 'Directorio escolar', () => app.navigate('fichas_sin_curso')],
    ['Subir evaluaciones de Pre-Kínder y Kínder (Excel por semestre)', 'Cargas masivas › Evaluaciones de Pre-básica', 'prebasica prekinder kinder pre kinder evaluacion niveles logro excel semestre educadora', 'Cargas masivas', () => { app.navigate('cargas'); setTimeout(() => app.preAbrirCarga(), 200); }],
    ['Ingresar la evaluación de Pre-Kínder y Kínder (L, ML, PL)', 'Menú › Evaluación Pre-básica', 'evaluacion prebasica prekinder kinder ingresar evaluar L ML PL NE logrado docente educadora nota', 'Evaluación Pre-básica', () => app.navigate('evaluacion_pre')],
    ['Imprimir informes de evaluación de Pre-básica', 'Directorio escolar › Evaluación Pre-básica', 'informe evaluacion prekinder kinder imprimir curso pre basica', 'Imprimir y reportes', () => app.preInformesCurso()],
    ['Presentación del consejo de promoción para los docentes', 'Consejo de promoción', 'consejo promocion presentacion docentes ppt', 'Consejo de promoción', nav('consejo')],
    ['Hacer una carta de compromiso', 'Cartas de compromiso', 'carta compromiso apoderado asistencia academico conducta reforzamiento word firmar', 'Cartas de compromiso', nav('cartas_fmt')],
    ['Ver mis acciones registradas', 'Mis acciones', 'mis acciones registros que he hecho editar mis registros', 'Mis acciones', nav('mine')],
    ['Ver una ficha de estudiante o un curso', 'Directorio escolar', 'ficha estudiante curso listado alumno directorio buscar alumno', 'Directorio escolar', nav('courses')],
    ['Ficha de traspaso de un curso', 'Ficha de traspaso', 'traspaso ficha cambio de profesor jefe curso', 'Ficha de traspaso', () => app.openCoursePicker('traspaso')],
    ['Ver riesgos del curso', 'Riesgos del curso', 'riesgo repitencia desercion curso riesgos', 'Riesgos del curso', () => app.openCoursePicker('riesgos')],
    ['Ver alertas preventivas', 'Alertas preventivas', 'alertas preventivas aviso derivar', 'Alertas preventivas', nav('alerts')],
    ['Consejo de promoción', 'Consejo de promoción', 'consejo promocion repitencia nivel decision', 'Consejo de promoción', nav('consejo')],
    ['Programa PIE y repitencia', 'Programa PIE', 'pie integracion plan apoyo individual repitencia', 'Programa PIE', nav('pie')],
    ['Reuniones de nivel y actas', 'Reuniones de nivel', 'reunion nivel acta reuniones consejo profesores', 'Reuniones de nivel', nav('reuniones')],
    ['Resultados DIA y dominio lector', 'Resultados DIA y Dominio lector', 'dia diagnostico integral dominio lector lectura resultados', 'Resultados DIA y Dominio lector', () => app.openCoursePicker('dia')],
    ['Resumen por cursos', 'Resumen por cursos', 'resumen cursos estadistica graficos', 'Resumen por cursos', nav('course_summary')],
    ['Estudiantes sin reportes', 'Estudiantes sin reportes', 'sin reportes sin registros estudiantes olvidados', 'Estudiantes sin reportes', nav('sin_reportes')],
    ['Imprimir o descargar un informe', 'Imprimir y reportes', 'imprimir reporte informe descargar pdf word excel', 'Imprimir y reportes', nav('reportes')],
    ['Crear una presentación', 'Crear presentaciones', 'presentacion ppt powerpoint diapositivas', 'Crear presentaciones', nav('presentaciones')],
    ['Subir notas, inasistencias, matrícula o certificados', 'Cargas masivas', 'subir cargar notas certificado inasistencias matricula excel pdf importar sige', 'Cargas masivas', nav('cargas')],
    ['Ver mi informe de funcionario', 'Reportes funcionario', 'reporte funcionario informe mensual actividad', 'Reportes funcionario', () => app.openStaffReportModal()],
    ['Ver la bitácora (quién hizo qué)', 'Bitácora', 'bitacora auditoria ingresos modificaciones eliminaciones historial', 'Bitácora', nav('audit')],
    ['Abrir el manual de uso', 'Manual de uso', 'manual ayuda como se usa instrucciones infografia', 'Manual de uso', () => app.abrirManual()],
    ['Cambiar mi clave', 'Mi clave (abajo del menú)', 'cambiar clave contrasena password', '', () => app.changeMyPassword()],
    ['Cerrar sesión', 'Abajo del menú', 'cerrar sesion salir logout', '', () => app.logout()],
    // Administración
    ['Crear o editar funcionarios y claves', 'Administración › Funcionarios', 'crear usuario funcionario docente clave contrasena perfil correo permisos funciones', 'Administración', adminTab('users')],
    ['Dar acceso a cursos a un funcionario', 'Administración › Acceso a cursos', 'acceso cursos permisos ver curso', 'Administración', adminTab('access')],
    ['Asignar cursos a un profesor o ciclo', 'Administración › Asignar cursos', 'asignar cursos profesor jefe ciclo persona inspector psicologo', 'Administración', adminTab('asignar')],
    ['Firmas y funciones (directora, UTP, inspectores...)', 'Administración › Firmas y funciones', 'firmas funciones directora utp coordinadora inspector orientador cartas firmantes', 'Administración', adminTab('firmas')],
    ['Ver o editar los correos que se envían', 'Administración › Correos', 'correo plantilla email apoderado docente recordatorio no responder', 'Administración', adminTab('correos')],
    ['Feriados y días libres', 'Calendario de entrevistas › Feriados', 'feriado libre dia no lectivo vacaciones', 'Calendario de entrevistas', () => app.calAbrir()],
    ['Metas de entrevistas', 'Administración › Metas de entrevistas', 'meta entrevistas objetivo cumplimiento exento', 'Administración', adminTab('metas')],
    ['Cambiar año escolar', 'Administración › Año escolar', 'anio ano escolar cierre nuevo promover curso', 'Administración', adminTab('anio')],
    ['Cambiar nombre, logos e IA', 'Administración › Nombre, logos e IA', 'logo nombre colegio insignia imagen inteligencia artificial ia', 'Administración', adminTab('logo')],
    ['Cargar estudiantes de forma masiva', 'Administración › Carga masiva', 'carga masiva estudiantes matricula nomina', 'Administración', adminTab('students')],
    ['Traspasar datos desde Firebase (solo complementa)', 'Administración › Traspasar datos', 'firebase traspasar traspaso migrar datos antiguos respaldo complementar base de datos', 'Administración', adminTab('migration')],
    ['Descargar o restaurar un respaldo', 'Administración › Respaldo', 'respaldo backup copia seguridad descargar restaurar', 'Administración', adminTab('respaldo')],
    ['Ver el espacio de almacenamiento (Drive)', 'Administración › Almacenamiento', 'espacio drive almacenamiento archivos lleno', 'Administración', adminTab('espacio')],
    ['Actualizar datos desde las fichas de matrícula (dirección, apoderados, correos)', 'Administración › Fichas de matrícula', 'fichas matricula direccion apoderado correo actualizar sincronizar vincular base de datos domicilio', 'Administración', adminTab('fichas')],
    ['Normativas para la IA', 'Administración › Normativas IA', 'normativa reglamento convivencia protocolo ia documentos', 'Administración', adminTab('knowledge')]
  ].map(([t, r, k, m, go]) => ({ t, r, k, m, go, nt: norm(t), nk: norm(t + ' ' + r + ' ' + k) }));

  const menuTiene = label => !label || [...document.querySelectorAll('#nav-menu .nav__item')].some(b => norm(b.textContent) === norm(label));
  const itemMenu = label => [...document.querySelectorAll('#nav-menu .nav__item')].find(b => norm(b.textContent) === norm(label));

  /** Marca en el menú lateral dónde quedó la persona. */
  function marcar(label) {
    document.querySelectorAll('.nav__item--guia').forEach(x => x.classList.remove('nav__item--guia'));
    const b = itemMenu(label); if (!b) return;
    b.classList.add('nav__item--guia'); b.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    setTimeout(() => b.classList.remove('nav__item--guia'), 4500);
  }

  function estudiantes(q) {
    if (q.length < 3 || !(typeof hasAccess === 'function' && hasAccess('ver_fichas'))) return [];
    const toks = q.split(/\s+/).filter(Boolean), soloDig = x => String(x || '').replace(/[^0-9kK]/g, '').toLowerCase();
    const curso = s => (app.courseNameOf ? app.courseNameOf(s) : s.curso) || '';
    // Se busca por nombre, RUN (también anteriores), curso, apoderado, correo, teléfono y dirección
    return (State.rawStudents || []).filter(s => s.status !== 'retired' && !s.eliminado).map(s => { const c = s.contacto || {};
      return { s, n: norm([s.name, s.rut, s.id, (s.rutesAnteriores || []).join(' '), curso(s), c.apoderado, c.email, c.telefono, c.telefono2, s.direccion, s.comuna].join(' ')) + ' ' + soloDig([s.rut, s.id, ...(s.rutesAnteriores || [])].join(' ')) }; })
      .filter(x => toks.every(t => x.n.includes(norm(t)) || (soloDig(t).length >= 4 && x.n.includes(soloDig(t))))).slice(0, 6).map(({ s }) => { const c = s.contacto || {};
        return {
          t: app.formatStudentName ? app.formatStudentName(app.clean ? app.clean(s.name) : s.name) : s.name,
          r: [curso(s) || 'Sin curso', s.rut, c.apoderado ? 'Apoderado(a): ' + c.apoderado : '', c.telefono, c.email].filter(Boolean).join(' · '), est: true, m: 'Directorio escolar',
          go: () => app.irAFicha ? app.irAFicha(s.id) : app.navigate('student_detail')
        }; });
  }

  function buscar(texto) {
    const q = norm(texto); if (!q) return [];
    const toks = q.split(/\s+/).filter(Boolean);
    const acc = ACCIONES.filter(a => menuTiene(a.m)).map(a => {
      if (!toks.every(t => a.nk.includes(t))) return null;
      let p = 0; toks.forEach(t => { if (a.nt.includes(t)) p += 3; if (a.nt.startsWith(t)) p += 2; }); return { a, p };
    }).filter(Boolean).sort((x, y) => y.p - x.p).slice(0, 7).map(x => x.a);
    return acc.concat(estudiantes(q));
  }

  let res = [], sel = 0;
  function pintar() {
    const box = document.getElementById('bus-res'); if (!box) return;
    const q = document.getElementById('bus-in').value.trim();
    if (!q) { box.hidden = true; box.innerHTML = ''; return; }
    res = buscar(q); sel = 0;
    box.hidden = false;
    box.innerHTML = res.length ? res.map((x, i) => `<button type="button" role="option" class="bus__op${i === 0 ? ' is-sel' : ''}" data-i="${i}"><span class="bus__t">${esc(x.t)}</span><span class="bus__r">${esc(x.r)}</span></button>`).join('')
      : '<p class="bus__vacio">No encontré nada con eso. Pruebe con otra palabra, por ejemplo «entrevista», «clave», «curso» o el nombre de un estudiante.</p>';
  }
  function ir(i) {
    const x = res[i]; if (!x) return;
    const q = document.getElementById('bus-in'); q.value = ''; q.blur(); pintar();
    try { x.go(); } catch (e) { console.error(e); toast('No se pudo abrir esa opción', 'error'); return; }
    toast('Lo llevé a: ' + x.r);
    setTimeout(() => marcar(x.m), 250);
    document.body.classList.remove('nav-open');
  }
  function mover(d) {
    const ops = [...document.querySelectorAll('#bus-res .bus__op')]; if (!ops.length) return;
    sel = (sel + d + ops.length) % ops.length; ops.forEach((o, i) => o.classList.toggle('is-sel', i === sel)); ops[sel].scrollIntoView({ block: 'nearest' });
  }

  function montar() {
    const body = document.querySelector('.side__body'); if (!body) return;
    if (document.getElementById('bus')) return;
    body.insertAdjacentHTML('afterbegin', `<div id="bus" class="bus" role="search">
      <label class="bus__box">${ico('search')}<input id="bus-in" type="search" class="bus__in" autocomplete="off" placeholder="¿Qué desea hacer?" title="Escriba lo que quiere hacer o el nombre, RUN, apoderado, correo o teléfono de un estudiante. Atajo: Ctrl + K" aria-label="Buscar qué hacer o un estudiante (nombre, RUN, apoderado, correo o teléfono)" aria-controls="bus-res"></label>
      <p class="bus__ayuda">Busque una acción o un estudiante (nombre, RUN, apoderado, correo, teléfono)</p>
      <div id="bus-res" class="bus__res" role="listbox" hidden></div></div>`);
    icons();
    const inp = document.getElementById('bus-in'), box = document.getElementById('bus-res');
    inp.addEventListener('input', pintar);
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); mover(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); mover(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); ir(sel); } else if (e.key === 'Escape') { inp.value = ''; pintar(); inp.blur(); }
    });
    box.addEventListener('mousedown', e => { const b = e.target.closest('.bus__op'); if (b) { e.preventDefault(); ir(+b.dataset.i); } });
    inp.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
    inp.addEventListener('focus', pintar);
  }

  document.addEventListener('keydown', e => {
    const tag = (e.target.tagName || '').toLowerCase(), escribiendo = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
    if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !escribiendo)) {
      const inp = document.getElementById('bus-in'); if (!inp || !State.currentUser) return;
      e.preventDefault(); document.body.classList.add('nav-open'); inp.focus(); inp.select();
    }
  });

  const r0 = app.renderNav;
  app.renderNav = function () { const r = r0.apply(this, arguments); montar(); return r; };
  Object.assign(app, { busAbrir() { const i = document.getElementById('bus-in'); if (i) { document.body.classList.add('nav-open'); i.focus(); } } });
})();
