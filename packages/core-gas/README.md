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
   - `GOOGLE_CLIENT_ID` = `32573029246-77gl0qesv05r3g18t0oolpiv3dlaru9i.apps.googleusercontent.com`
   - `DOMINIO` = `andaliensur.cl`
6. Ejecuta `instalarMaestra` y luego `instalarMaterial`.
7. Publica como **Aplicación web** (*Ejecutar como: Yo* · *Acceso: Cualquier persona*) y copia la URL `/exec`.
