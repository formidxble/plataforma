# Guía de Instalación de la Base de Datos en Google Drive (`MCH-Plataforma`)

Esta guía crea **automáticamente** todas las carpetas y Google Sheets sharded en tu cuenta institucional `@andaliensur.cl` (900 estudiantes / 100 funcionarios).

---

## Paso 1: Crear toda la estructura en Drive con 1 clic (2 minutos)

1. Abre [https://script.google.com](https://script.google.com) con tu cuenta `@andaliensur.cl` y crea un proyecto nuevo llamado **`MCH-Instalador-BD`**.
2. Copia el contenido completo de [`packages/core-gas/InstalarDrive.gs`](../packages/core-gas/InstalarDrive.gs) en `Código.gs` y guarda.
3. En el menú superior selecciona la función **`instalarPlataformaCompleta`** y haz clic en **Ejecutar** (acepta los permisos de Drive y Hojas).
4. En **Registros de ejecución** aparecerán todos los IDs creados:
   - `MAESTRA_SHEET_ID` (`MCH-Plataforma/00_Maestra/Base_Maestra`)
   - `MATERIAL_SHEET_ID` (`MCH-Plataforma/01_Material/Planificaciones_2026`)
   - `GESTION_SHEET_ID` (`MCH-Plataforma/02_Gestion/Gestion_2026`)
   - `TRAY_REGISTROS_SHEET_ID` (`MCH-Plataforma/03_Trayectoria/Registros_2026`)
   - `TRAY_PLANES_SHEET_ID` (`MCH-Plataforma/03_Trayectoria/Planes_2026`)
   - `TRAY_EVIDENCIAS_FOLDER_ID` (`MCH-Plataforma/03_Trayectoria/Evidencias_2026/`)
5. *(Opcional)* Para traer tus funcionarios, cursos y calendario actual desde `Gestión-BD` sin tocar el archivo original, ejecuta la función **`migrarDesdeGestionBDActual`**.

---

## Paso 2: Publicar los 3 despliegues de Apps Script (90 ejecuciones simultáneas)

Cada despliegue es independiente y lee los mismos datos comunes desde `Base_Maestra`:

| Despliegue | Planilla contenedora | Archivos a pegar | Propiedades del Script |
| --- | --- | --- | --- |
| **`api-material`** | `Planificaciones_2026` | `BaseMaestra.gs`, `AuthCore.gs`, `SyncCore.gs`, `apps/api-material/Code.gs` | `MAESTRA_SHEET_ID`, `MATERIAL_SHEET_ID`, `GOOGLE_CLIENT_ID`, `DOMINIO` |
| **`api-gestion`** | `Gestion_2026` | `apps/api-gestion/Code.gs` | `MAESTRA_SHEET_ID`, `GOOGLE_CLIENT_ID` |
| **`api-trayectoria`** | `Registros_2026` | `BaseMaestra.gs`, `AuthCore.gs`, `SyncCore.gs`, `apps/api-trayectoria/Code.gs` | `MAESTRA_SHEET_ID`, `TRAY_REGISTROS_SHEET_ID`, `TRAY_PLANES_SHEET_ID`, `TRAY_EVIDENCIAS_FOLDER_ID`, `GOOGLE_CLIENT_ID`, `DOMINIO` |

En cada uno: **Implementar → Nueva implementación → Aplicación web** (*Ejecutar como: Yo* · *Quién tiene acceso: Cualquier persona*) y copia la URL `/exec`.

---

## Paso 3: Conectar las URLs en el Portal

- Abre **`https://formidxble.github.io/plataforma/`**.
- En las pestañas **Gestión** y **Trayectoria Escolar**, usa el botón **«Conexión Drive»** para pegar la URL `/exec` correspondiente (o déjala vacía para usar el modo local en Gestión / el backend actual de producción en Trayectoria).
