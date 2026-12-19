# Plataforma Institucional — Colegio Marina de Chile

Monorepo unificado que consolida las tres aplicaciones del establecimiento sobre **Google Drive como base de datos** (con *sharding* por dominio y año escolar) y un portal único en **React + TypeScript + Vite** desplegado en GitHub Pages (`https://formidxble.github.io/plataforma/`).

## Estructura del repositorio

| Ruta | Descripción | Estado |
| --- | --- | --- |
| `packages/core-ui/` | Núcleo compartido de frontend (`@mch/core-ui`): login Google (`@andaliensur.cl`), barra superior de aplicaciones, cliente API con sync por `_rev` | Activo |
| `packages/core-gas/` | Núcleo compartido de Google Apps Script: `Base_Maestra.gsheet`, verificación de ID Token con caché y sync incremental (`_rev`) + 3 despliegues independientes | Activo |
| `apps/portal/` | Portal unificado con rutas `#/material`, `#/gestion`, `#/trayectoria` (piloto #1: Banco de Material y Planificación completo) | Piloto #1 activo |
| `apps/trayectorias-simce/` | Sub-aplicación Atlas Visual de Progresión Curricular SIMCE (se compila en `dist/trayectorias/`) | Activo |
| `data/` y `scripts/` | Catálogos curriculares MINEDUC y matrices SIMCE sanitizadas (**0 PII/NEE**) | Activo |
| `tools/ordenar-material/` | Herramienta local en Python para revisar y ordenar material hacia Google Drive | Activo |

## Desarrollo local

```bash
# 1. Instalar dependencias
npm install
npm --prefix apps/trayectorias-simce install

# 2. Levantar el portal en desarrollo
npm run dev

# 3. Verificar tipos y compilar todo (portal + trayectorias-simce)
npm run typecheck
npm run build:all
```

## Privacidad y Seguridad (Ley N° 21.719)
- Este repositorio **no contiene datos personales de estudiantes ni funcionarios**, ni claves privadas.
- Todos los datos vivos y archivos binarios permanecen en Google Drive institucional (`@andaliensur.cl`), detallados en [`docs/ARQUITECTURA_DRIVE.md`](./docs/ARQUITECTURA_DRIVE.md).
