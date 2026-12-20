# Arquitectura de Base de Datos en Google Drive (Sharding)

Diseñada para **900 estudiantes y 100 funcionarios** usando 100% Google Drive + 3 despliegues independientes de Google Apps Script (**90 ejecuciones simultáneas en total**).

## Carpeta raíz en Google Drive (`MCH-Plataforma/`)

```text
Drive (@andaliensur.cl) / MCH-Plataforma/
├── 00_Maestra/
│   └── Base_Maestra.gsheet          ← Fuente única de verdad (funcionarios, cursos, estudiantes, permisos, variables)
├── 01_Material/
│   ├── Planificaciones_2026.gsheet  ← Planificaciones docentes y solicitudes de reubicación
│   └── (enlace a carpeta existente mch-material/archivos/, ID 1xw20x9I5jbkHiRSrDEIB1PMBI3KTL_tu)
├── 02_Gestion/
│   └── Gestion_2026.gsheet          ← Evolución de Gestión-BD (18G7XKc5rfJYTVpZD4AOObVcXYrkpp-P_UabbJlSv1AE)
├── 03_Trayectoria/                  ← Acceso estricto (Ley N° 21.719)
│   ├── Registros_2026.gsheet        ← Intervenciones, enfermería, asistencia, observaciones
│   ├── Planes_2026.gsheet           ← Planes de apoyo, traspasos, riesgos, reuniones, DIA
│   └── Evidencias_2026/             ← Certificados, actas firmadas, declaraciones de accidente
└── 04_Dotacion/                     ← Acceso exclusivo Administración / UTP (PLANIFICACION_CORREOS)
    └── Dotacion_UTP.gsheet          ← Base de dotación, sedes, PIE, contratos, horarios borrador (propiedad DOTACION_SHEET_ID)
```

## Principios técnicos
1. **Fuente única de verdad**: un cambio en funcionarios (`04_Funcionarios`), cursos (`06_Cursos`) o estudiantes (`00_Estudiantes`) en `Base_Maestra.gsheet` impacta a las 3 apps inmediatamente.
2. **Dotación como plano de control (solo Admin/UTP)**: `04_Dotacion/Dotacion_UTP.gsheet` guarda los datos contractuales confidenciales (RUT, titular/contrata, SR/SEP/PIE, vacantes, borradores por año) separados de la base operativa, y desde Planificación configura `Base_Maestra` (`04_Funcionarios`, `06_Cursos`, `cursos_asignados` en `00_Permisos`) y `Gestion_<año>` (`05_Espacios_Edificios`, `07_Matriz_Fija_Semanal`, `08_Bloques_Docentes`) mediante simulación previa y publicación controlada.
2. **Columnas nativas + `_rev`**: todas las tablas usan columnas reales y control de revisión (`_rev`, `_del`, `_por`) para sincronización incremental (`sync(sinceRev)`), evitando descargas monolíticas (`getAll`).
3. **Caché en servidor (`CacheService`)**: los permisos y tokens de Google se cachean para evitar lecturas a Sheets en cada petición HTTP.
4. **3 despliegues de Apps Script**: `api-material`, `api-gestion` y `api-trayectoria` comparten código desde `packages/core-gas/`, pero corren en proyectos Apps Script separados para no competir por el límite de 30 ejecuciones simultáneas.
