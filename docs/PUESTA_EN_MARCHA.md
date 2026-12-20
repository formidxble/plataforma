# Puesta en marcha: datos 2026 en la plataforma nueva

Todo se hace con la cuenta **@andaliensur.cl**, en el editor de Apps Script de cada proyecto (script.google.com). El código ya está subido; nada de esto modifica las planillas de origen (Gestión-BD ni la Base Trayectoria Escolar antigua).

Cómo ejecutar una función: abre el proyecto → arriba, en la lista de funciones, elige la función → **Ejecutar** → mira el resultado en **Registro de ejecución**. La primera vez Google pide permisos: acéptalos.

## 0. Antes de empezar (una vez)
1. Comprueba que la cuenta andaliensur puede abrir estas planillas. Si no, pide a su dueño (datosmarina@) que se las comparta como lector:
   - **Gestión-BD** (Gestión anterior).
   - **Base Trayectoria Escolar** (Trayectoria anterior).
   - Carpeta de Drive **«Respaldos Convivencia - Marina de Chile»** (evidencias antiguas).
2. En **api-gestion** → ⚙️ Configuración del proyecto → Propiedades del script, verifica que exista:
   - `MAESTRA_SHEET_ID` = `1Ooau7cTqYJ1dfU_WGU-DYPWldCs6q8C29-Zsh6LeNfE` (Base_Maestra). Sin esta propiedad la nómina quedaría solo en Gestión y Trayectoria no la vería.
3. En **api-trayectoria** → Propiedades del script, agrega:
   - `TRAY_BASE_ANTIGUA_ID` = `1j3PaoKoPrSi_6cx-IlgoTCGtw_Zk1eFAm7nuij8b9g8`.

## 1. Gestión: importar la base 2026 (proyecto api-gestion)
1. Ejecuta `importarGestionSimular`. Revisa el informe: cifras por pestaña, avisos de correos duplicados o códigos que no calzan.
2. Ejecuta `importarGestionEjecutar`.
3. Abre la plataforma → Gestión y revisa la nómina, el horario y el calendario.
4. Mientras las dos Gestiones convivan, ejecuta `instalarImportacionDiaria` (repite la importación cada noche). Para detenerla: `quitarImportacionDiaria`.

Reglas: manda Gestión-BD; lo editado en la plataforma nueva después de la última importación se conserva y aparece en el informe; nunca se borra lo que solo existe en la plataforma nueva.

## 2. Publicar las nuevas versiones (los 3 proyectos)
En **api-gestion**, **api-trayectoria** y **api-material**: Implementar → Gestionar implementaciones → lápiz ✏️ → Versión: **Nueva versión** → Implementar. La URL /exec no cambia.

Hazlo después del paso 1.1: así los permisos nuevos (la importación nocturna) ya están aceptados.

## 3. Trayectoria: traer la base antigua (proyecto api-trayectoria)
Fuera del horario de clases (mientras corre, bloquea la escritura).
1. Ejecuta `migracionSimular` y revisa el informe: cuántos funcionarios se vinculan con la nómina y cuántos quedarían como nuevos. Si muchos quedan como nuevos, faltan correos en la nómina: corrígelos en Gestión y vuelve a simular.
2. Ejecuta `migracionEjecutar` y repítelo hasta que diga **«Migración terminada»**.
3. Ejecuta `v2ConvertirSimular` y luego `v2ConvertirEjecutar` (pasa entrevistas, enfermería, observaciones, atrasos e inasistencias al formato de Trayectoria v2).

Para actualizar durante la marcha en paralelo: `migracionReiniciar` → `migracionEjecutar` (hasta «terminada») → `v2ConvertirEjecutar`. Trae lo nuevo y completa campos vacíos; no reemplaza lo ya traído.

## 4. Perfiles de Trayectoria v2 (opcional)
En Base_Maestra → `00_Permisos`, columna `rol_trayectoria`: `gestion`, `convivencia`, `pie`, `profesor_jefe`, `asignatura`, `paradocente` o `funcionario`. Si se deja vacío, el perfil se deduce del cargo y de 06_Cursos (jefaturas y equipo PIE). Los cursos del profesor de asignatura se escriben en `cursos_asignados`.

Ojo: con la nómina importada, toda persona con correo institucional puede entrar a las tres plataformas con el perfil básico. Para bloquear a alguien: `activo` = NO o el rol `sin_acceso` en 00_Permisos.

## 5. Probar
- Entra a Trayectoria con cuentas de distintos perfiles (jefe, PIE, convivencia, funcionario) y revisa qué ve cada una.
- Sin servidor, la v2 se puede revisar con datos ficticios agregando `?demo=1` a la dirección.

## 6. Planificación (base de dotación, sedes, horarios y entrega de carga)
Módulo de uso exclusivo de Administración/UTP en `/planificacion/`. Se abre desde Gestión con el ícono de calendario de la barra superior (solo administradores) y usa la misma sesión de Google de la plataforma.

1. En el proyecto **api-gestion** → Configuración del proyecto → Propiedades del script:
   - Agrega `PLANIFICACION_CORREOS` con los correos autorizados, separados por coma. Esa cuenta también debe poder entrar a Gestión.
   - *(Recomendado)* Agrega `DOTACION_SHEET_ID` con el ID del libro dedicado `04_Dotacion/Dotacion_UTP.gsheet` (lo crea automáticamente `InstalarDrive.gs` o una hoja vacía de Drive). Si no se configura, guarda como respaldo en pestañas ocultas `plan<año>_<colección>` de Gestión.
2. Publica una **nueva versión** de **api-gestion** (Implementar → Gestionar implementaciones → editar → Nueva versión).
3. Entra a la plataforma → Gestión → ícono de calendario. En «Año, respaldo y plataforma» debería decir conectado.
4. **Sedes, espacios y bloques:** en *Cursos, sedes y bloques* todos los espacios comienzan en **Sede Matriz**; puedes agregar sedes adicionales, mover o crear salas por sede y editar visualmente los bloques horarios de cada jornada.
5. **Configurar la plataforma desde Dotación:** en *Resumen* o *Año, respaldo y plataforma*, usa **Vincular IDs** (enlaza con `Base_Maestra`) y **Simular y publicar** para actualizar nómina (`04_Funcionarios`, sin exponer RUT ni vacantes), sedes/espacios (`05_Espacios_Edificios`), cursos (`06_Cursos`), matriz de reuniones (`07_Matriz_Fija_Semanal`), horarios docentes completos (`08_Bloques_Docentes`) y `cursos_asignados` en `00_Permisos`. Puedes indicar el ID de `Gestion_2027` para publicar 2027 sin tocar `Gestion_2026`.
6. **Exportadores Excel:**
   - **DOTACIÓN 2027** (`SR` con resumen, `Carga`, `PIE`, `PIE sin JEC`, `Carga PIE`, `Docentes`, `6535`, `Sedes y Espacios` y `Asignaciones` reimportable).
   - **Horarios por curso** (versión **Oficial** por ciclo o versión **UTP** con códigos docentes).
   - **Entrega de Carga (1 profesor por hoja)** y **Horario Docente (1 profesor por hoja)** en dos libros separados.

La sesión de Google dura una hora: si vence, vuelve a la plataforma, entra de nuevo y abre Planificación desde Gestión en la misma pestaña. Los cambios hechos mientras tanto quedan en el navegador y se suben al reconectar.
