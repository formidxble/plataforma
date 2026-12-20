#!/usr/bin/env node
/**
 * Empaqueta y despliega automáticamente los 3 proyectos de Google Apps Script
 * (api-material, api-gestion, api-trayectoria) usando @google/clasp sin cambiar las URLs /exec.
 *
 * Uso:
 *   node scripts/deploy-gas.mjs build                    # Solo arma los 3 paquetes en packages/core-gas/.build/
 *   node scripts/deploy-gas.mjs deploy                   # Sube y publica nueva versión en los 3 Apps Script
 *   node scripts/deploy-gas.mjs deploy api-trayectoria   # Sube y publica solo uno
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
  },
  "api-trayectoria": {
    shared: ["BaseMaestra.gs", "AuthCore.gs", "SyncCore.gs"],
    entry: "apps/api-trayectoria/Code.gs",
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
  console.log(`✓ Paquete armado: packages/core-gas/.build/${name} (${spec.shared.length + 1} archivos .gs)`);
  return outDir;
}

function runClasp(args, cwd) {
  execFileSync("npx", ["--yes", "@google/clasp", ...args], {
    cwd,
    stdio: "inherit",
  });
}

function main() {
  const [mode = "build", only] = process.argv.slice(2);
  const names = only ? [only] : Object.keys(SPECS);

  const builtDirs = {};
  for (const name of names) {
    builtDirs[name] = buildBundle(name);
  }

  if (mode === "build") return;
  if (mode !== "deploy") {
    throw new Error(`Modo desconocido "${mode}". Usa "build" o "deploy".`);
  }

  if (!fs.existsSync(TARGETS_LOCAL)) {
    fs.copyFileSync(TARGETS_EXAMPLE, TARGETS_LOCAL);
    console.error(
      `\nSe creó ${path.relative(ROOT, TARGETS_LOCAL)}.\n` +
        `Completa los "scriptId" de cada Apps Script (Configuración del proyecto → ID de secuencia de comandos)\n` +
        `y vuelve a ejecutar: npm run gas:deploy\n`
    );
    process.exit(1);
  }

  const targets = JSON.parse(fs.readFileSync(TARGETS_LOCAL, "utf8"));
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");

  for (const name of names) {
    const t = targets[name];
    if (!t || !t.scriptId || t.scriptId.startsWith("PEGA_AQUI")) {
      console.log(`↷ Omitiendo ${name} (falta scriptId en .gas-targets.local.json)`);
      continue;
    }
    const dir = builtDirs[name];
    fs.writeFileSync(
      path.join(dir, ".clasp.json"),
      JSON.stringify({ scriptId: t.scriptId, rootDir: "." }, null, 2)
    );
    console.log(`\n→ Subiendo ${name} (${t.scriptId})...`);
    runClasp(["push", "--force"], dir);
    if (t.deploymentId) {
      console.log(`→ Actualizando implementación fija ${t.deploymentId} (misma URL /exec)...`);
      runClasp(["deploy", "-i", t.deploymentId, "-d", `Deploy automático ${stamp}`], dir);
    } else {
      console.log(`→ Creando nueva implementación para ${name}...`);
      runClasp(["deploy", "-d", `Deploy inicial ${stamp}`], dir);
    }
    console.log(`✓ ${name} actualizado.`);
  }
}

main();
