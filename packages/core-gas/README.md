# `packages/core-gas` — Backend compartido en Google Apps Script

Este paquete implementa la arquitectura de **3 despliegues independientes de Apps Script** (90 ejecuciones simultáneas en total) leyendo una sola fuente de verdad (`Base_Maestra.gsheet`) en tu Google Drive `@andaliensur.cl`.

## Archivos compartidos (se incluyen en cada despliegue)
- `BaseMaestra.gs`: esquema de `Base_Maestra.gsheet` (`00_Variables`, `00_Permisos`, `04_Funcionarios`, `06_Cursos`, `00_Estudiantes`) + caché en `CacheService`.
- `AuthCore.gs`: verificación de Google ID Token (`@andaliensur.cl`) con caché de 20 minutos (sin leer Sheets en cada request).
- `SyncCore.gs`: tablas con columnas nativas + `_rev / _del / _por` + sincronización incremental `sync(sinceRev)`.

## Pasos de instalación (Piloto #1: `api-material`)
1. En tu Drive `@andaliensur.cl`, crea la carpeta `MCH-Plataforma/` con subcarpetas `00_Maestra/` y `01_Material/`.
2. Dentro de `00_Maestra/`, crea una Google Sheet llamada `Base_Maestra` y anota su ID.
3. Dentro de `01_Material/`, crea una Google Sheet llamada `Planificaciones_2026` y abre **Extensiones > Apps Script**.
4. Pega (o sube con `clasp`) `BaseMaestra.gs`, `AuthCore.gs`, `SyncCore.gs` y `apps/api-material/Code.gs`.
5. En **Configuración del proyecto > Propiedades del script**, agrega:
   - `MAESTRA_SHEET_ID` = ID de `Base_Maestra`
   - `MATERIAL_SHEET_ID` = ID de `Planificaciones_2026`
   - `GOOGLE_CLIENT_ID` = `869577008731-caerolmm4ch1gj1sprhmibkifljajll1.apps.googleusercontent.com`
   - `DOMINIO` = `andaliensur.cl`
6. Ejecuta `instalarMaestra` y luego `instalarMaterial`.
7. Publica como **Aplicación web** (*Ejecutar como: Yo* · *Acceso: Cualquier persona*) y copia la URL `/exec`.

## Actualizar el código (clasp con cuenta personal)
El colegio no permite clasp en `@andaliensur.cl`. Las planillas se comparten como Editor con una cuenta personal que solo **sube** código:

1. `npm run test:gas`
2. `npm run gas:push` (o `npm run gas:push -- api-trayectoria`): respalda el código remoto en `.respaldo/` y sube el nuevo. Lo publicado en `/exec` no cambia.
3. Desde `@andaliensur.cl`: **Implementar > Administrar implementaciones > lápiz > Nueva versión > Implementar**.

No publiques desde la cuenta personal: la app web se ejecuta como quien la publica.

## Permisos de Trayectoria Escolar (`00_Permisos`)
- `rol_trayectoria`: `admin`, `editor`, `docente`, `lector` (solo lectura) o `sin_acceso`.
- `cursos_asignados`: cursos separados por coma, o `*` para todos. Vacío en un `docente` = solo los cursos donde figura en `06_Cursos` (jefatura, PIE, equipo PIE).
- Quien está en la nómina y no tiene fila entra como `docente` con esa misma regla.
- Los cambios tardan hasta 5 minutos.

## Dónde quedan los datos del estudiante
`Base_Maestra/00_Estudiantes` guarda identificación, curso y contacto. La ficha completa (PIE, salud, notas) va en `Registros_AAAA/fichas`.

## Funciones de Trayectoria en `apps/api-trayectoria/Acciones.gs`
Todas las acciones del backend anterior están migradas, con el alcance por curso aplicado también a fotos, documentos, certificados y fichas de matrícula. Necesitan estas Propiedades del Script:
- `TRAY_EVIDENCIAS_FOLDER_ID`: carpeta de fotos, documentos, certificados y respaldos de cierre de año (obligatoria para subir archivos).
- `FICHAS_SHEET_ID`: planilla «Fichas de Matrícula» (hoja `Fichas`), compartida con la cuenta que publica.
- Opcionales: `CORREO_CONTACTO` (si falta, el correo de quien publica), `NOMBRE_REMITENTE`, `LOGO_CORREO_URL`, `CLAVE_PLANIFICACION` (se crea con `crearClavePlanificacion`).
- Las API Keys de IA se agregan desde Administración > IA; no se escriben a mano ni van al repositorio.

Diferencias con el backend anterior:
- El ingreso es solo con Google: `changePassword` y `{CLAVE}` en los avisos responden con un mensaje.
- Funcionarios y cursos se editan en Base_Maestra: importar o restaurar los omite.
- Reiniciar fichas de traspaso y autorizar a otros lo hace quien tiene `acceso_total` (antes, una cuenta fija).
- Los reemplazos de funcionarios (`reemplazaA`) todavía no se aplican al calcular permisos.
