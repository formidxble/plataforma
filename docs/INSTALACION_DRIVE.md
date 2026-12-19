# Guía de Instalación de la Base de Datos en Google Drive (`MCH-Plataforma`)

Esta guía crea **automáticamente** todas las carpetas y Google Sheets sharded en tu cuenta institucional `@andaliensur.cl` (900 estudiantes / 100 funcionarios).

---

## Paso 1: Crear toda la estructura en Drive con 1 clic (2 minutos)

1. Abre [https://script.google.com](https://script.google.com) con tu cuenta `@andaliensur.cl` y crea un proyecto nuevo llamado **`MCH-Instalador-BD`**.
2. Copia el contenido completo de [`packages/core-gas/InstalarDrive.gs`](../packages/core-gas/InstalarDrive.gs) en `Código.gs` y guarda.
3. En el menú superior selecciona la función **`instalarPlataformaCompleta`** y haz clic en **Ejecutar** (acepta los permisos de Drive y Hojas).
4. En **Registros de ejecución** (y también guardados en la pestaña **`00_Variables`** de `Base_Maestra`) aparecerán todos los IDs creados:
   - `MAESTRA_SHEET_ID` (`MCH-Plataforma/00_Maestra/Base_Maestra`)
   - `MATERIAL_SHEET_ID` (`MCH-Plataforma/01_Material/Planificaciones_2026`)
   - `GESTION_SHEET_ID` (`MCH-Plataforma/02_Gestion/Gestion_2026`)
   - `TRAY_REGISTROS_SHEET_ID` (`MCH-Plataforma/03_Trayectoria/Registros_2026`)
   - `TRAY_PLANES_SHEET_ID` (`MCH-Plataforma/03_Trayectoria/Planes_2026`)
   - `TRAY_EVIDENCIAS_FOLDER_ID` (`MCH-Plataforma/03_Trayectoria/Evidencias_2026/`)
5. *(Opcional)* Para traer tus funcionarios, cursos y calendario actual desde `Gestión-BD` sin tocar el archivo original, ejecuta la función **`migrarDesdeGestionBDActual`**.

---

## Paso 2: Publicar los 3 despliegues de Apps Script (90 ejecuciones simultáneas)

Ten abierta la pestaña **`00_Variables`** de `Base_Maestra` para copiar los IDs exactos.

> **Nota:** No necesitas hacer los 3 el mismo día. Puedes partir con **`api-material`** o **`api-gestion`**, y dejar **`api-trayectoria`** para cuando decidas migrar los datos de Trayectoria Escolar (mientras tanto Trayectoria sigue operando con su backend actual).

### A. Despliegue 1: `api-material` (Banco de Material y Planificación)

1. Abre en Drive la planilla **`MCH-Plataforma / 01_Material / Planificaciones_2026`**.
2. Menú superior: **Extensiones → Apps Script**.
3. En el panel izquierdo (*Archivos*), deja **4 archivos**:
   - **`Código.gs`**: borra lo que trae y pega [`packages/core-gas/apps/api-material/Code.gs`](../packages/core-gas/apps/api-material/Code.gs).
   - Botón **`+` → Secuencia de comandos** → nombre **`BaseMaestra`** → pega [`packages/core-gas/BaseMaestra.gs`](../packages/core-gas/BaseMaestra.gs).
   - Botón **`+` → Secuencia de comandos** → nombre **`AuthCore`** → pega [`packages/core-gas/AuthCore.gs`](../packages/core-gas/AuthCore.gs).
   - Botón **`+` → Secuencia de comandos** → nombre **`SyncCore`** → pega [`packages/core-gas/SyncCore.gs`](../packages/core-gas/SyncCore.gs).
   - Guarda todo (`⌘S`).
4. Configura **Propiedades del Script**:
   - Barra izquierda → ícono de **engranaje ⚙️ (Configuración del proyecto)** → **Propiedades de la secuencia de comandos** → **Agregar propiedad**:
     - `MAESTRA_SHEET_ID` → *(valor de `00_Variables`)*
     - `MATERIAL_SHEET_ID` → *(valor de `00_Variables`)*
     - `GOOGLE_CLIENT_ID` → `869577008731-caerolmm4ch1gj1sprhmibkifljajll1.apps.googleusercontent.com`
     - `DOMINIO` → `andaliensur.cl`
   - Haz clic en **Guardar propiedades de secuencia de comandos**.
5. Publica como **Aplicación web**:
   - Arriba a la derecha: **Implementar → Nueva implementación**.
   - Engranaje junto a *Seleccionar tipo* → **Aplicación web**.
   - **Descripción**: `api-material v1`
   - **Ejecutar como**: **Yo** *(tu cuenta `@andaliensur.cl`)*
   - **Quién tiene acceso**: **Cualquier persona** *(seguro: el backend valida el token de Google `@andaliensur.cl` y la tabla `00_Permisos`)*.
   - Haz clic en **Implementar**, autoriza permisos y **copia la URL `/exec`**.

### B. Despliegue 2: `api-gestion` (Gestión Institucional)

Solo requiere **1 archivo**:

1. Abre en Drive **`MCH-Plataforma / 02_Gestion / Gestion_2026`** → **Extensiones → Apps Script**.
2. En **`Código.gs`**, borra lo que trae y pega [`packages/core-gas/apps/api-gestion/Code.gs`](../packages/core-gas/apps/api-gestion/Code.gs). Guarda (`⌘S`).
3. Ve a **⚙️ Configuración del proyecto → Propiedades de la secuencia de comandos** y agrega:
   - `MAESTRA_SHEET_ID` → *(ID de `Base_Maestra`)*
   - `GOOGLE_CLIENT_ID` → `869577008731-caerolmm4ch1gj1sprhmibkifljajll1.apps.googleusercontent.com`
   - Guarda.
4. Vuelve al editor (`< >`), selecciona la función **`instalar`** arriba y presiona **Ejecutar** (una sola vez).
5. **Implementar → Nueva implementación → Aplicación web** (*Ejecutar como: Yo* · *Quién tiene acceso: Cualquier persona*) → **copia la URL `/exec`**.

### C. Despliegue 3: `api-trayectoria` (Trayectoria Escolar shardeada)

1. Abre en Drive **`MCH-Plataforma / 03_Trayectoria / Registros_2026`** → **Extensiones → Apps Script**.
2. Deja **4 archivos** (con el botón **`+` → Secuencia de comandos**):
   - **`Código.gs`** ← [`packages/core-gas/apps/api-trayectoria/Code.gs`](../packages/core-gas/apps/api-trayectoria/Code.gs)
   - **`BaseMaestra`** ← [`packages/core-gas/BaseMaestra.gs`](../packages/core-gas/BaseMaestra.gs)
   - **`AuthCore`** ← [`packages/core-gas/AuthCore.gs`](../packages/core-gas/AuthCore.gs)
   - **`SyncCore`** ← [`packages/core-gas/SyncCore.gs`](../packages/core-gas/SyncCore.gs)
   - Guarda todo (`⌘S`).
3. En **⚙️ Configuración del proyecto → Propiedades de la secuencia de comandos**, agrega:
   - `MAESTRA_SHEET_ID`
   - `TRAY_REGISTROS_SHEET_ID`
   - `TRAY_PLANES_SHEET_ID`
   - `TRAY_EVIDENCIAS_FOLDER_ID`
   - `GOOGLE_CLIENT_ID` = `869577008731-caerolmm4ch1gj1sprhmibkifljajll1.apps.googleusercontent.com`
   - `DOMINIO` = `andaliensur.cl`
4. **Implementar → Nueva implementación → Aplicación web** (*Ejecutar como: Yo* · *Quién tiene acceso: Cualquier persona*) → **copia la URL `/exec`**.

> **Cómo actualizar código en el futuro sin cambiar la URL `/exec`:** usa **Implementar → Administrar implementaciones → ícono de lápiz ✏️ → Versión: Nueva versión → Implementar**.

---

## Paso 3: Conectar las URLs en el Portal

- Abre **`https://formidxble.github.io/plataforma/`**.
- En las pestañas **Gestión** y **Trayectoria Escolar**, usa el botón **«Conexión Drive»** para pegar la URL `/exec` correspondiente (o déjala vacía para usar el modo local en Gestión / el backend actual de producción en Trayectoria).
