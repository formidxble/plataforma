#!/usr/bin/env node
/**
 * Empaqueta y sube los 3 proyectos de Google Apps Script con @google/clasp.
 *
 *   node scripts/deploy-gas.mjs build [api]   Arma los paquetes en packages/core-gas/.build/
 *   node scripts/deploy-gas.mjs push  [api]   Respalda el código remoto y sube el nuevo. NO cambia lo publicado en /exec
 *   node scripts/deploy-gas.mjs deploy [api] --cuenta-institucional
 *                                             Además publica la versión en la misma URL /exec
 *
 * "deploy" exige la marca --cuenta-institucional porque la app web se ejecuta como quien la publica: hacerlo desde una
 * cuenta personal dejaría los datos de estudiantes funcionando bajo esa cuenta. Con una cuenta personal: "push" y
 * luego Implementar > Administrar implementaciones > lápiz > Nueva versión desde la cuenta @andaliensur.cl.
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const GAS_DIR = path.join(ROOT, "packages", "core-gas");
const BUILD_DIR = path.join(GAS_DIR, ".build");
const TARGETS_LOCAL = path.join(GAS_DIR, ".gas-targets.local.json");
const TARGETS_EXAMPLE = path.join(GAS_DIR, "gas-targets.example.json");

const SPECS = {
  "api-material": {
    shared: ["BaseMaestra.gs", "AuthCore.gs", "SyncCore.gs"],
    entry: "apps/api-material/Code.gs",
  },
  "api-gestion": {
    shared: [],
    entry: "apps/api-gestion/Code.gs",
    extra: ["apps/api-gestion/ImportarGestionBD.gs", "apps/api-gestion/Planificacion.gs"],
  },
  "api-trayectoria": {
    shared: ["BaseMaestra.gs", "AuthCore.gs", "SyncCore.gs"],
    entry: "apps/api-trayectoria/Code.gs",
    extra: ["apps/api-trayectoria/Acciones.gs", "apps/api-trayectoria/Migracion.gs", "apps/api-trayectoria/V2.gs"],
  },
};

function buildBundle(name) {
  const spec = SPECS[name];
  if (!spec) throw new Error(`API desconocida: ${name}. Usa: ${Object.keys(SPECS).join(", ")}`);
  const outDir = path.join(BUILD_DIR, name);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  fs.copyFileSync(path.join(GAS_DIR, "appsscript.json"), path.join(outDir, "appsscript.json"));
  for (const file of spec.shared) {
    fs.copyFileSync(path.join(GAS_DIR, file), path.join(outDir, file));
  }
  fs.copyFileSync(path.join(GAS_DIR, spec.entry), path.join(outDir, "Code.gs"));
  for (const file of spec.extra || []) fs.copyFileSync(path.join(GAS_DIR, file), path.join(outDir, path.basename(file)));
  console.log(`✓ Paquete armado: packages/core-gas/.build/${name} (${spec.shared.length + 1 + (spec.extra || []).length} archivos .gs)`);
  return outDir;
}

function runClasp(args, cwd) {
  execFileSync("npx", ["--yes", "@google/clasp@3.4.1", ...args], {
    cwd,
    stdio: "inherit",
  });
}

// Archivos .gs/.js que este repositorio reemplaza. Cualquier otro archivo remoto detiene la subida.
const CONOCIDOS = new Set(
  ["Code", "Código", "Codigo", ...Object.values(SPECS).flatMap((s) => [...s.shared, ...(s.extra || [])].map((f) => path.basename(f, ".gs")))]
    .map((n) => n.normalize("NFC")),
);

/** Descarga lo que hay hoy en Apps Script, lo guarda como respaldo y conserva sus .html y su manifiesto. */
function respaldarRemoto(name, scriptId, dir, stamp) {
  const bak = path.join(GAS_DIR, ".respaldo", name, stamp.replace(/[: ]/g, "-"));
  fs.mkdirSync(bak, { recursive: true });
  fs.writeFileSync(path.join(bak, ".clasp.json"), JSON.stringify({ scriptId, rootDir: "." }, null, 2));
  runClasp(["pull"], bak);
  const remotos = fs.readdirSync(bak, { recursive: true }).map(String).filter((f) => f !== ".clasp.json" && fs.statSync(path.join(bak, f)).isFile());
  if (!remotos.includes("appsscript.json")) throw new Error(`No se pudo leer el proyecto remoto de ${name}; no se subió nada.`);
  const ajenos = remotos.filter((f) => /\.(gs|js)$/.test(f) && !CONOCIDOS.has(f.replace(/\.(gs|js)$/, "").normalize("NFC")));
  if (ajenos.length) throw new Error(`${name} tiene archivos que no están en el repositorio: ${ajenos.join(", ")}. No se subió nada; respaldo en ${bak}`);
  for (const f of remotos.filter((x) => x.endsWith(".html") || x === "appsscript.json")) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.copyFileSync(path.join(bak, f), path.join(dir, f));
  }
  console.log(`✓ Respaldo del código remoto: ${path.relative(ROOT, bak)} (${remotos.length} archivos)`);
}

function main() {
  const args = process.argv.slice(2);
  const institucional = args.includes("--cuenta-institucional");
  const [mode = "build", only] = args.filter((a) => !a.startsWith("--"));
  if (!["build", "push", "deploy"].includes(mode)) throw new Error(`Modo desconocido "${mode}". Usa "build", "push" o "deploy".`);
  if (mode === "deploy" && !institucional) {
    throw new Error('Para publicar agrega --cuenta-institucional (solo si clasp está conectado con @andaliensur.cl). Con una cuenta personal usa "push".');
  }
  const names = only ? [only] : Object.keys(SPECS);

  const builtDirs = {};
  for (const name of names) {
    builtDirs[name] = buildBundle(name);
  }

  if (mode === "build") return;

  if (!fs.existsSync(TARGETS_LOCAL)) {
    fs.copyFileSync(TARGETS_EXAMPLE, TARGETS_LOCAL);
    console.error(
      `\nSe creó ${path.relative(ROOT, TARGETS_LOCAL)}.\n` +
        `Completa los "scriptId" de cada Apps Script (Configuración del proyecto → ID de secuencia de comandos)\n` +
        `y vuelve a ejecutar el comando.\n`
    );
    process.exit(1);
  }

  const targets = JSON.parse(fs.readFileSync(TARGETS_LOCAL, "utf8"));
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");

  let omitidos = 0;
  for (const name of names) {
    const t = targets[name];
    if (!t || !t.scriptId || t.scriptId.startsWith("PEGA_AQUI")) {
      console.log(`↷ Omitiendo ${name} (falta scriptId en .gas-targets.local.json)`);
      omitidos++;
      continue;
    }
    const dir = builtDirs[name];
    fs.writeFileSync(
      path.join(dir, ".clasp.json"),
      JSON.stringify({ scriptId: t.scriptId, rootDir: "." }, null, 2)
    );
    console.log(`\n→ Respaldando ${name}...`);
    respaldarRemoto(name, t.scriptId, dir, stamp);
    console.log(`→ Subiendo ${name} (${t.scriptId})...`);
    runClasp(["push", "--force"], dir);
    if (mode === "push") {
      console.log(`✓ ${name}: código subido. Falta publicar la nueva versión desde la cuenta @andaliensur.cl.`);
      continue;
    }
    if (t.deploymentId) {
      console.log(`→ Actualizando implementación fija ${t.deploymentId} (misma URL /exec)...`);
      runClasp(["deploy", "-i", t.deploymentId, "-d", `Deploy automático ${stamp}`], dir);
    } else {
      console.log(`→ Creando nueva implementación para ${name}...`);
      runClasp(["deploy", "-d", `Deploy inicial ${stamp}`], dir);
    }
    console.log(`✓ ${name} actualizado.`);
  }
  if (omitidos) process.exitCode = 1;
}

try {
  main();
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
