# Trayectoria Escolar v2: diseño

Estado: diseño acordado con el colegio en diciembre de 2026; **etapa 1 implementada** (ver «Implementación»). Uso real: año escolar 2027.

## Implementación (etapa 1, diciembre 2026)
- **Servidor**: `packages/core-gas/apps/api-trayectoria/V2.gs`, en el mismo despliegue de api-trayectoria. `doPost` deriva toda acción `v2.*`: `v2.entrar`, `v2.inicio`, `v2.ficha`, `v2.curso`, `v2.registrar`, `v2.editar`, `v2.anular`, `v2.acuerdo`, `v2.salir`.
- **Datos**: pestaña `registros` de Registros_AAAA (`id, estudiante_id, curso, tipo, fecha, autor_id, sensible, estado, creado, actualizado, origen, datos_json`). Estudiantes, cursos y nómina desde Base_Maestra.
- **Perfil**: `00_Permisos.rol_trayectoria` acepta `gestion`, `convivencia`, `pie`, `profesor_jefe`, `asignatura`, `paradocente`, `funcionario`. Los roles anteriores se traducen (admin y lector → Gestión; editor → Convivencia, PIE o Gestión según el cargo; docente → se deduce de 06_Cursos y `cursos_asignados`). La versión anterior también entiende los perfiles nuevos.
- **Tipos de registro** (`V2_TIPOS`): entrevista, anotación positiva y negativa, atraso, inasistencia, justificación, enfermería, accidente escolar, carta de compromiso, protocolo, suspensión, observación e intervención PIE. Cada uno define campos, quién lo crea y su sensibilidad.
- **Página**: `apps/portal/src/modules/trayectoria/v2/` (React). Secciones Inicio (pendientes y registro rápido), Estudiantes (buscador y ficha en 4 pestañas), Cursos (resumen por estudiante y asistencia masiva) y Registrar (un formulario). Informes, administración y documentos siguen en la versión anterior, a un clic («Versión anterior»).
- **Demostración** sin servidor: agregar `?demo=1` a la dirección (datos ficticios en memoria).
- **Conversión v1 → v2**: `v2ConvertirSimular()` y `v2ConvertirEjecutar()` desde el editor de Apps Script. Lee intervenciones, enfermería, observaciones y la asistencia de las fichas; no duplica (cada registro guarda su `origen`).
- **Pendiente para etapas siguientes**: asistencia diaria completa (hoy solo ausencias y atrasos como registros), reuniones, ficha de curso, documentos con Google Docs, evaluaciones, informes, IA y correos a apoderados; cursos del profesor de asignatura desde los bloques de Gestión.

## Principios
1. **Tres plataformas que se comunican**: Material, Gestión y Trayectoria. Cada una tiene su propio despliegue de Apps Script y su propia pantalla. Comparten `Base_Maestra` y no se meten unas dentro de otras.
2. **Código nuevo**: se reimplementa la funcionalidad, no el código, los textos ni el diseño de la versión anterior (derecho moral de autor, Ley 17.336). Esto también reemplaza el `Acciones.gs` migrado.
3. **Menos pantallas y más tipos**: un registro con tipos en vez de una pantalla por tipo de registro.
4. **El servidor decide los permisos**: ocultar un botón no es un control de acceso.
5. **Sin modo sin conexión**: se prioriza la simplicidad.

## Qué se reutiliza de la plataforma
| Pieza | Origen | Uso en Trayectoria |
|---|---|---|
| Ingreso con Google y sesión | `AuthCore.gs`, `@mch/core-ui` | Igual que Material |
| Funcionarios y cursos | `Base_Maestra` (04_Funcionarios, 06_Cursos) | Jefaturas, equipo PIE |
| Cursos y asignaturas de cada docente | Gestión `08_Bloques_Docentes` (bloques de clase) | Alcance del profesor de asignatura |
| Ausencias y reemplazos | Gestión `03_Ausencias_Reemplazos` | Quien reemplaza hereda el acceso mientras dure la ausencia |
| Atención de apoderados | Bloques `APOD` del horario de Gestión | Horas disponibles para agendar entrevistas |
| Guardado, bitácora y JSON largo | `SyncCore.gs` (`abrirTabla_`, `ponerFila_`, `partirJson_`) | Igual |
| Interfaz | Portal React + `core-ui` | Nuevo módulo `apps/portal/src/modules/trayectoria` |

## Perfiles (fijos, por rol)
"Sensible" = el **detalle de las entrevistas marcadas como sensibles**. Quien no puede verlo solo ve que la entrevista se hizo (fecha, tipo y quién la hizo). "Lo académico" = **notas**. Enfermería se trata como Convivencia.

| Perfil | Ve | Edita |
|---|---|---|
| **Funcionario** (base de todos) | Todos los estudiantes, sin información sensible | Nada (solo sus propios registros si el rol lo permite) |
| **Profesor jefe** | Todo de su curso | Todo de su curso |
| **Profesor PIE** | Todo de sus cursos | Lo PIE de sus cursos |
| **Profesor de asignatura** | Todo de sus cursos (según horario de Gestión) | Solo lo de sus asignaturas |
| **Paradocente** | Todo de sus cursos | Como profesor jefe, salvo las notas |
| **Convivencia** (incluye enfermería) | Todo, incluido lo sensible | Convivencia y enfermería (incluido lo sensible) |
| **Gestión** | Todo | Todo |

Se guarda en `00_Permisos.rol_trayectoria` y los cursos se calculan desde `06_Cursos` y los bloques de Gestión, no a mano.

## Módulos
1. **Estudiantes y matrícula** (fuente principal = Base_Maestra)
   - Alta, baja, cambio de curso y retiro hechos por funcionarios en la plataforma.
   - Los datos que envían los apoderados en el formulario de matrícula llegan como **cambios propuestos** que un funcionario acepta o rechaza.
   - Ficha: identificación, familia y contactos, salud (sensible), PIE (sensible), historial de cursos.
2. **Registro** (un solo formulario y una línea de tiempo por estudiante)
   - Tipos: entrevista, anotación positiva o negativa, atraso, inasistencia, justificación o certificado, enfermería y accidente escolar, carta de compromiso, protocolo (confidencial), suspensión, observación, intervención PIE.
   - Cada tipo define sus campos, quién lo crea y si es sensible.
   - Registro masivo por curso (asistencia y atrasos) en pantalla móvil.
   - **Asistencia**: se ingresa en la plataforma, porque el medio oficial es el papel. Se exporta en un formato lo más cercano posible a la carga de SIGE (formato por investigar).
3. **Pendientes** (una bandeja por persona)
   - Acuerdos con responsable y plazo, entrevistas agendadas, secciones de ficha de curso asignadas, firmas por subir.
   - Reemplaza alertas, agenda, "mis acciones" y metas.
4. **Ficha de curso por año**
   - Secciones: trayectoria pedagógica, convivencia, riesgos, plan de curso, conclusiones.
   - Cada sección tiene responsable (aparece en Pendientes) y se guarda por separado, así nadie pisa el trabajo de otro.
   - Conserva la entrega de contexto agregado (sin estudiantes) a Material y Planificación.
5. **Evaluaciones**
   - Un importador genérico de resultados (DIA, dominio lector, condiciones, prebásica, SIMCE o propios) desde planilla o PDF.
   - Vista por curso, eje y estudiante.
6. **Reuniones**
   - Un solo tipo (de nivel, consejo de promoción u otra): invitados, asistencia con PIN, acta, acuerdos (que pasan a Pendientes) y cierre.
7. **Documentos**
   - Plantillas que crean un **Google Doc** en la carpeta del estudiante, ya completado con sus datos. Se edita en Google Docs y queda vinculado al estudiante.
   - El escaneado firmado se sube a la misma ficha. Sin editor dentro de la app.
   - A futuro: árbol de decisiones para armar planes reutilizando partes.
8. **Informes**
   - Un generador con filtros (curso, período, tipo de registro, funcionario) y exportación a PDF o planilla.
9. **IA**
   - Un único botón "Borrador con IA". Envía solo datos agregados o anonimizados, nunca nombres ni RUN.
10. **Correos**
    - Solo a apoderados (citaciones, entrevista no realizada, reagendamientos). A los funcionarios se les avisa dentro de la app, en Pendientes.
11. **Administración**
    - Bitácora, plantillas de correo y documentos, respaldo y cierre de año. Funcionarios, cursos y reemplazos se administran en Base_Maestra y Gestión.

## Cómo se reducen las opciones
Hoy Trayectoria muestra **30 entradas de menú**, **19 pestañas de Administración**, **8 pestañas en la ficha del estudiante** y **17 tipos de carga masiva**. Para quien registra una vez al día es demasiado; para quien administra, cuesta encontrar las cosas. La reducción va en dos fases.

**Fase 1 (ya en la plataforma actual, sin quitar ninguna función):**

| Antes | Ahora | Cómo |
|---|---|---|
| Menú lateral de 30 entradas | 6 secciones arriba: Inicio, Estudiantes, Registrar, Cursos, Informes, Administración | Barra superior igual a Gestión; al elegir una sección, sus opciones aparecen debajo (`js/menu-superior.js`). Quien tiene 6 opciones o menos (registro rápido) las ve todas, sin secciones. |
| 19 pestañas de Administración | 4 grupos: Personas y permisos (6), Datos e importación (4), Configuración (6), Año escolar y respaldo (3) | `js/admin-grupos.js`. Cada pestaña sigue siendo la misma, solo se agrupan. |

**Fase 2 (Trayectoria v2):**

| Antes | v2 | Qué se une |
|---|---|---|
| Registro rápido, entrevistas, enfermería, cartas, asistencia, evaluación prebásica (6 entradas) | **Registrar** (un formulario) | El tipo de registro define los campos; asistencia y atrasos por curso en pantalla móvil. |
| Panel, mis acciones, acuerdos, calendario, alertas, sin reportes (6) | **Inicio** + **Pendientes** | Una bandeja por persona con acuerdos, entrevistas agendadas, secciones asignadas y firmas por subir. |
| Traspaso, riesgos, día, consejo, reuniones, resumen de curso (6) | **Ficha de curso** + **Reuniones** | Secciones con responsable; un solo tipo de reunión con PIN, acta y acuerdos. |
| Reportes, informe de funcionario, presentaciones, auditoría (4) | **Informes** (un generador con filtros) | Mismo generador para PDF, planilla y presentación. |
| 8 pestañas de la ficha del estudiante | **4**: Resumen · Registros (línea de tiempo con filtros) · Apoyos (PIE, plan, riesgo) · Documentos | Las intervenciones, observaciones, enfermería y certificados pasan a ser tipos de registro en la misma línea de tiempo. |
| 17 cargas masivas | **1 importador** que reconoce el archivo | Detecta columnas (nómina, estudiantes, resultados DIA, dominio lector, SIMCE…) y muestra una vista previa antes de guardar. |
| Funcionarios, asignar cursos, acceso a cursos, profesores jefes y PIE en Trayectoria | **Se administran en Gestión** (Base_Maestra) | Trayectoria solo muestra el perfil; los cursos de cada docente salen de 06_Cursos y de los bloques de Gestión. |
| «Mi clave» y el ingreso con perfil y clave | **Solo Google** | Ya es así en el servidor nuevo. |

Resultado esperado de la fase 2: **6 secciones con 2 a 4 opciones cada una** (unas 18 pantallas en vez de ~75), y la ficha del estudiante en 4 pestañas.

## Datos (planillas)
- `Base_Maestra`:
  - `00_Estudiantes`: se amplía con familia y contacto.
  - `00_Matricula_Propuestas`: lo que envían los apoderados.
- `Registros_AAAA`:
  - `registros`: un registro por fila, con columnas nativas (`id, estudiante_id, curso, tipo, fecha, autor_id, sensible, estado`) y `datos_json` para los campos de cada tipo.
  - `asistencia`: estudiante, fecha, estado.
  - `fichas_salud_pie` (sensible) y `bitacora`.
- `Planes_AAAA`: `fichas_curso` (una fila por curso y sección), `reuniones`, `acuerdos`, `evaluaciones`, `resultados`.
- Carpeta `Evidencias_AAAA/<curso>/<estudiante>`: Google Docs y escaneados.

## Migración
1. La Trayectoria actual sigue funcionando mientras se construye la nueva.
2. Script de migración (`api-trayectoria/Migracion.gs`, ya disponible): lee la «Base Trayectoria Escolar» antigua (propiedad `TRAY_BASE_ANTIGUA_ID`) y la pasa a Base_Maestra y a las planillas del año. `migracionSimular()` muestra lo que haría sin escribir; `migracionEjecutar()` traspasa y se reanuda si se acerca al límite de 6 minutos. Solo agrega lo que falta: vincula funcionarios con la nómina (por correo o nombre), agrega a la nómina los que faltan, traduce las referencias y completa estudiantes y registros sin reemplazar nada. Cuando exista el modelo v2 (registros, fichas de curso), se agregará el paso que convierte esas colecciones.
3. Dos o tres días en paralelo para probar. Luego la nueva queda como oficial para 2027 y la anterior como consulta.

## Etapas
1. Base: perfiles y alcance en el servidor, estudiantes y matrícula, registro y línea de tiempo, bitácora.
2. Asistencia, Pendientes y reuniones.
3. Ficha de curso por año y documentos con Google Docs.
4. Evaluaciones, informes e IA.
5. Migración, marcha en paralelo y cambio.

## Textos dentro de la plataforma
Aunque los planes formales se terminan en Google Docs, la plataforma conserva sus campos de texto: desarrollo y acuerdos de cada registro, secciones de la ficha de curso, actas de reunión y un resumen de cada plan. Al crear el Google Doc, esos textos se copian a la plantilla. El documento queda vinculado al estudiante y su estado (borrador, firmado) se ve en la ficha.

## Decisiones de arquitectura
- **Se mantiene Apps Script + Sheets**: costo cero, los datos quedan en Google Workspace del colegio y alcanza de sobra para ~900 estudiantes y ~100 funcionarios.
- **Capa de datos aislada**: el servidor accede a las planillas solo a través de un módulo de repositorio (leer, guardar, borrar por colección). La página conversa con un contrato de API, no con planillas. Así, si algún día hace falta, se puede cambiar a una base de datos real (Firestore, Supabase/Postgres) sin rehacer la página.
- **Propiedad de los datos**: planillas y carpetas en una **unidad compartida del colegio**, no en la cuenta de una persona. Nadie edita las planillas directamente salvo Gestión, porque quien tiene la planilla abierta se salta los permisos de la app.
- **Cuándo migrar a una base de datos real**: si se suman otros colegios (SLEP), si una planilla pasa de ~2 millones de celdas, si se necesita tiempo real o muchas escrituras simultáneas, o si una auditoría de la Ley 21.719 lo exige.

## Por confirmar
- Formato de carga de asistencia que acepta SIGE (se deja para más adelante).
- La asignatura de cada bloque está en la planilla de base de datos de Gestión: confirmar columna al implementar.
