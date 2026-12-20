// Pruebas de los backends de Apps Script con Sheets, caché y Google simulados. Datos ficticios.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import zlib from "node:zlib";

const GAS = new URL("../packages/core-gas/", import.meta.url);
const leer = (f) => fs.readFileSync(new URL(f, GAS), "utf8");

class Hoja {
  constructor(filas = []) { this.v = filas.map((f) => f.map(String)); }
  getLastRow() { let n = this.v.length; while (n && this.v[n - 1].every((x) => !x)) n--; return n; }
  getLastColumn() { return Math.max(0, ...this.v.map((f) => f.length)); }
  getMaxRows() { return Math.max(1000, this.v.length); }
  getMaxColumns() { return Math.max(26, this.getLastColumn()); }
  insertColumnsAfter() {} insertRowsAfter() {} setFrozenRows() {}
  deleteRow(r) { this.v.splice(r - 1, 1); }
  appendRow(f) { this.v.push(f.map(String)); }
  getDataRange() { Hoja.lecturas++; return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  getRange(r, c, h = 1, w = 1) {
    const s = this;
    const g = {
      getDisplayValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => String(s.v[r - 1 + i]?.[c - 1 + j] ?? "").replace(/^'/, ""))),
      getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => String(s.v[r - 1 + i]?.[c - 1 + j] ?? "").replace(/^'/, ""))),
      setValues(vals) {
        assert.equal(vals.length, h); vals.forEach((f) => assert.equal(f.length, w));
        vals.forEach((f, i) => f.forEach((x, j) => {
          assert.ok(String(x).length <= 50000, "celda sobre el máximo de Sheets");
          assert.ok(!/^[=+@]/.test(String(x)), "valor interpretable como fórmula: " + String(x).slice(0, 20));
          while (s.v.length < r + i) s.v.push([]);
          while (s.v[r - 1 + i].length < c + j) s.v[r - 1 + i].push("");
          s.v[r - 1 + i][c - 1 + j] = String(x);
        }));
        return g;
      },
      setNumberFormat: () => g, setFontWeight: () => g,
    };
    return g;
  }
}
Hoja.lecturas = 0; // lecturas completas de pestañas: sirve para comprobar la caché
class Libro {
  constructor(id, hojas) { this.id = id; this.h = Object.fromEntries(Object.entries(hojas).map(([k, f]) => [k, new Hoja(f)])); }
  getId() { return this.id; }
  getSheetByName(n) { return this.h[n] || null; }
  insertSheet(n) { return (this.h[n] = new Hoja()); }
}

function montar(api) {
  const libros = {
    M: new Libro("M", {
      "04_Funcionarios": [["id", "nombres", "apellidos", "cargo", "email", "_rev", "_del", "_por"],
        ["F01", "Persona", "Uno", "Fonoaudióloga", "uno@andaliensur.cl", "1", "", ""],
        ["F02", "Dueña", "Dos", "UTP", "admin@andaliensur.cl", "1", "", ""],
        ["F03", "Profe", "Tres", "Docente", "tres@andaliensur.cl", "1", "", ""],
        ["F04", "Sin", "Cursos", "Docente", "cuatro@andaliensur.cl", "1", "", ""]],
      "06_Cursos": [["id", "orden", "ciclo", "profesor_jefe_id", "profesor_pie_id", "equipo_pie_ids", "_rev", "_del", "_por"],
        ["1° BÁSICO A", "1", "", "F03", "", "F01", "1", "", ""], ["PRE KINDER A", "2", "", "", "", "F01", "1", "", ""], ["2° BÁSICO A", "3", "", "", "", "", "1", "", ""]],
      "00_Permisos": [["email", "func_id", "rol_material", "rol_gestion", "rol_trayectoria", "cursos_asignados", "funciones_extra", "activo", "_rev", "_del", "_por"],
        ["admin@andaliensur.cl", "F01", "admin", "admin", "admin", "", "acceso_total", "SI", "1", "", ""]],
      "00_Estudiantes": [["id", "rut", "nombres", "apellidos", "curso_id", "curso", "estado", "correo_apoderado", "telefono_apoderado", "_rev", "_del", "_por"]],
    }),
    R: new Libro("R", { interventions: [["id", "studentId", "course", "date", "type", "isPrivate", "professionalId", "updatedAt", "datos_json"]] }),
    P: new Libro("P", {}),
    MAT: new Libro("MAT", {}),
  };
  const cache = new Map();
  const correos = [];
  const props = { MAESTRA_SHEET_ID: "M", TRAY_REGISTROS_SHEET_ID: "R", TRAY_PLANES_SHEET_ID: "P", MATERIAL_SHEET_ID: "MAT", GOOGLE_CLIENT_ID: "cid", DOMINIO: "andaliensur.cl" };
  const token = { aud: "cid", iss: "https://accounts.google.com" };
  let tomado = false;
  const ctx = vm.createContext({
    console: { log() {}, error() {} },
    SpreadsheetApp: { openById: (id) => libros[id], getActiveSpreadsheet: () => libros.M, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperties: () => ({ ...props }), getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => { cache.set(k, v); }, remove: (k) => cache.delete(k), removeAll: (l) => l.forEach((k) => cache.delete(k)), putAll: (o) => Object.entries(o).forEach(([k, v]) => { assert.ok(String(v).length <= 100000, "valor de caché sobre 100 KB"); cache.set(k, v); }), getAll: (l) => Object.fromEntries(l.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])) }) },
    LockService: { getScriptLock: () => ({ waitLock() { assert.equal(tomado, false, "lock anidado"); tomado = true; }, releaseLock() { tomado = false; } }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => "admin@andaliensur.cl" }) },
    Utilities: { getUuid: randomUUID, DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, computeDigest: (_, s) => createHash("sha256").update(s).digest(), base64EncodeWebSafe: (b) => b.toString("base64url"), base64Encode: (b) => Buffer.from(b).toString("base64"), base64Decode: (t) => Buffer.from(t, "base64"), newBlob: (d) => { const buf = Buffer.isBuffer(d) ? d : Buffer.from(String(d), "utf8"); return { getBytes: () => buf, getDataAsString: () => buf.toString("utf8") }; }, gzip: (bl) => { const z = zlib.gzipSync(bl.getBytes()); return { getBytes: () => z }; }, ungzip: (bl) => { const u = zlib.gunzipSync(bl.getBytes()); return { getBytes: () => u, getDataAsString: () => u.toString("utf8") }; }, formatDate: () => "2026-12-20T10:00:00", sleep() {} },
    MailApp: { sendEmail: (o) => correos.push(o), getRemainingDailyQuota: () => 100 },
    UrlFetchApp: { fetch: (u) => { const email = decodeURIComponent(u.split("id_token=")[1]); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ email, email_verified: "true", exp: Math.floor(Date.now() / 1000) + 3000, ...token }) }; } },
    ContentService: { createTextOutput: (s) => ({ setMimeType: () => s }), MimeType: { JSON: 1 } },
    Logger: { log() {} },
  });
  // Acciones.gs va primero a propósito: Apps Script no garantiza el orden de carga de los archivos.
  [...(api === "api-trayectoria" ? ["apps/api-trayectoria/Migracion.gs", "apps/api-trayectoria/Acciones.gs"] : []), "BaseMaestra.gs", "AuthCore.gs", "SyncCore.gs", `apps/${api}/Code.gs`].forEach((f) => vm.runInContext(leer(f), ctx, { filename: f }));
  const llamar = (email, action, p = {}) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action, idToken: email && email + "@andaliensur.cl", ...p }) } }));
  const bien = (...a) => { const r = llamar(...a); assert.equal(r.ok, true, r.error); return r.data; };
  const mal = (code, ...a) => { const r = llamar(...a); assert.equal(r.ok, false, "debió rechazarse"); assert.equal(r.code, code, r.error); return r; };
  return { libros, ctx, cache, props, token, bien, mal, correos };
}

function conEstudiantes() {
  const e = montar("api-trayectoria");
  e.bien("admin", "batch", { ops: [
    { col: "students", id: "s1", data: { id: "s1", name: "Alumno Ficticio Uno", curso: "1° Básico A", rut: "1-9", contacto: { email: "a@b.cl", telefono: "1" }, pie: { diagnostico: "x" } } },
    { col: "students", id: "s2", data: { id: "s2", name: "Alumno Ficticio Dos", curso: "2° Básico A" } }] });
  return e;
}

test("bootstrap no entrega la nómina sin sesión", () => {
  const e = montar("api-trayectoria");
  assert.deepEqual(e.bien("", "bootstrap").users, []);
  e.mal("AUTH", "", "getAll");
});

test("el token debe ser de este cliente y la configuración es obligatoria", () => {
  const e = montar("api-trayectoria");
  e.token.aud = "otro"; e.mal("AUTH", "admin", "me");
  e.token.aud = "cid"; delete e.props.GOOGLE_CLIENT_ID; e.mal("CONFIG", "admin", "me");
});

test("un cambio parcial conserva el resto de la ficha", () => {
  const e = conEstudiantes();
  e.bien("admin", "save", { col: "students", id: "s1", merge: true, data: { id: "s1", atrasos: 2 } });
  const s = e.bien("admin", "getAll").students.find((x) => x.id === "s1");
  assert.equal(s.name, "Alumno Ficticio Uno"); assert.equal(s.atrasos, 2); assert.equal(s.curso, "1° Básico A");
  assert.equal(s.rut, "1-9"); assert.equal(s.contacto.email, "a@b.cl"); assert.equal(s.pie.diagnostico, "x");
});

test("los datos sensibles no se guardan en Base_Maestra", () => {
  const e = conEstudiantes();
  assert.ok(!JSON.stringify(e.libros.M.h["00_Estudiantes"].v).includes("diagnostico"));
});

test("cada docente ve solo los cursos donde figura en 06_Cursos", () => {
  const e = conEstudiantes();
  assert.deepEqual(e.bien("tres", "getAll").students.map((s) => s.id), ["s1"]);
  assert.deepEqual(e.bien("cuatro", "getAll").students, []);
  assert.deepEqual(e.bien("uno", "me").user.assignedCourses, ["1° Básico A", "Pre -Kínder"]);
  e.mal("FORBIDDEN", "tres", "getStudentDetail", { studentId: "s2" });
});

test("escritura limitada por rol y curso, y un lote inválido no guarda nada", () => {
  const e = conEstudiantes();
  e.mal("FORBIDDEN", "tres", "save", { col: "interventions", id: "i2", data: { id: "i2", studentId: "s2" } });
  e.mal("FORBIDDEN", "tres", "save", { col: "users", id: "F03", merge: true, data: { id: "F03", functions: ["acceso_total"] } });
  e.mal("FORBIDDEN", "tres", "save", { col: "students", id: "s1", merge: true, data: { id: "s1", curso: "2° Básico A" } });
  e.mal("FORBIDDEN", "tres", "save", { col: "variables", id: "main", data: { appName: "x" } });
  e.mal("FORBIDDEN", "tres", "remove", { col: "students", id: "s1" });
  e.mal("FORBIDDEN", "tres", "batch", { ops: [{ col: "interventions", id: "ok", data: { id: "ok", studentId: "s1" } }, { col: "interventions", id: "no", data: { id: "no", studentId: "s2" } }] });
  e.mal("INVALID_COL", "admin", "save", { col: "fichas", id: "s1", data: {} });
  assert.deepEqual(e.bien("admin", "getAll").interventions, []);
});

test("protocolos confidenciales: se ve el registro sin contenido y no se puede sobrescribir ni borrar", () => {
  const e = conEstudiantes();
  e.bien("admin", "save", { col: "interventions", id: "7", data: { id: 7, studentId: "s1", type: "Activación de Protocolo", background: "SECRETO", professionalId: "F02" } });
  const it = e.bien("tres", "getAll").interventions[0];
  assert.equal(it.restricted, true); assert.equal(it.background, "");
  e.mal("FORBIDDEN", "tres", "save", { col: "interventions", id: "7", merge: true, data: { id: 7, isPrivate: false } });
  e.mal("FORBIDDEN", "tres", "remove", { col: "interventions", id: "7" });
  const a = e.bien("admin", "getAll").interventions[0];
  assert.equal(a.background, "SECRETO"); assert.equal(a.id, 7);
});

test("registros de más de una celda y texto que parece fórmula", () => {
  const e = conEstudiantes();
  const largo = "=A1+'".repeat(30000);
  e.bien("admin", "save", { col: "interventions", id: "g", data: { id: "g", studentId: "s1", type: "=HYPERLINK()", background: largo } });
  assert.equal(e.bien("admin", "getAll").interventions[0].background, largo);
  e.bien("admin", "save", { col: "interventions", id: "g", merge: true, data: { id: "g", background: "corto" } });
  assert.equal(e.bien("admin", "getAll").interventions[0].background, "corto");
});

test("permisos de funcionarios: se guardan, no tocan otras apps y se revocan con la sesión abierta", () => {
  const e = conEstudiantes();
  const { token } = e.bien("", "loginGoogle", { credential: "tres@andaliensur.cl" });
  e.bien("admin", "save", { col: "users", id: "F03", merge: true, data: { id: "F03", assignedCourses: ["2° Básico A"], metaEntrevistas: 5 } });
  assert.deepEqual(e.bien("", "getAll", { token }).students.map((s) => s.id), ["s2"]);
  assert.equal(e.bien("admin", "getAll").users.find((u) => u.id === "F03").metaEntrevistas, 5);
  const p = e.libros.M.h["00_Permisos"].v, f = p.find((r) => r[0].startsWith("tres"));
  assert.equal(f[p[0].indexOf("rol_gestion")] || "", "");
  e.bien("admin", "save", { col: "users", id: "F03", merge: true, data: { id: "F03", active: false, eliminado: true } });
  e.mal("AUTH", "", "getAll", { token });
  assert.equal(e.bien("admin", "getAll").users.find((u) => u.id === "F03").active, false);
  e.bien("admin", "save", { col: "users", id: "F03", merge: true, data: { id: "F03", active: true, eliminado: false } });
  e.bien("", "getAll", { token });
  e.mal("FORBIDDEN", "admin", "save", { col: "users", id: "F02", merge: true, data: { id: "F02", functions: ["ver_fichas"] } });
});

test("configuración, jefaturas y bitácora quedan guardadas", () => {
  const e = conEstudiantes();
  e.bien("admin", "save", { col: "variables", id: "main", merge: true, data: { appName: "Nombre" } });
  e.bien("admin", "save", { col: "variables", id: "main", merge: false, data: { diasTotalesClases: 190 } });
  const v = e.bien("admin", "getAll").variables;
  assert.equal(v.appName, "Nombre"); assert.equal(v.diasTotalesClases, 190);
  e.bien("admin", "save", { col: "courses", id: "2°_Básico_A", merge: true, data: { name: "2° Básico A", profesorJefe: "sin cursos" } });
  assert.equal(e.bien("admin", "getAll").courses.find((c) => c.name === "2° Básico A").profesorJefeId, "F04");
  assert.ok(e.bien("admin", "getAudit", {}).rows.length >= 3);
  e.mal("FORBIDDEN", "tres", "getAudit", {});
});

test("asegurarAdmin vincula la ficha del propio correo, no F01", () => {
  const e = montar("api-trayectoria");
  e.ctx.asegurarAdminEnPlataformas();
  assert.equal(e.libros.M.h["00_Permisos"].v[1][1], "F02");
});

test("una acción desconocida avisa en vez de simular éxito", () => montar("api-trayectoria").mal("NO_MIGRADA", "admin", "accionInventada"));

test("material: nadie sobrescribe la planificación de otra persona", () => {
  const e = montar("api-material");
  const P = e.libros.M.h["00_Permisos"];
  ["uno", "tres"].forEach((u) => P.appendRow([u + "@andaliensur.cl", "", "docente", "", "", "", "", "SI", "1", "", ""]));
  e.bien("uno", "savePlan", { plan: { id: "p1", titulo: "A", notas: "n" } });
  e.mal("FORBIDDEN", "tres", "savePlan", { plan: { id: "p1", titulo: "B" } });
  e.bien("uno", "savePlan", { plan: { id: "p1", titulo: "C" } });
  const [pl] = e.bien("uno", "sync").tables.planificaciones;
  assert.equal(pl.titulo, "C"); assert.equal(pl.notas, "n");
  e.bien("tres", "saveReubicacion", { reubicacion: { id: "r1", estado: "aprobada" } });
  assert.equal(e.bien("tres", "sync").tables.reubicaciones[0].estado, "pendiente");
});

// ---------- Acciones traídas del backend anterior ----------
test("registro rápido: atrasos y anotaciones solo en los cursos propios, y queda en la bitácora", () => {
  const e = conEstudiantes();
  e.bien("tres", "registrarEvento", { studentId: "s1", kind: "atraso", date: "2026-04-02" });
  e.bien("tres", "registrarEvento", { studentId: "s1", kind: "anotacion", detail: "Ayudó a un compañero", tipo: "Positiva" });
  e.mal("FORBIDDEN", "tres", "registrarEvento", { studentId: "s2", kind: "atraso" });
  const d = e.bien("admin", "getAll");
  const s1 = d.students.find((x) => x.id === "s1");
  assert.equal(s1.atrasos, 1); assert.equal(s1.name, "Alumno Ficticio Uno"); assert.equal(s1.pie.diagnostico, "x");
  assert.equal(d.interventions.length, 1); assert.equal(d.interventions[0].anotacion.tipo, "Positiva");
  assert.ok(e.bien("admin", "getAudit", {}).rows.some((r) => r.accion === "Registro rápido"));
  const r = e.bien("tres", "registrarInasistencias", { kind: "inasistencia", date: "2026-04-03", studentIds: ["s1", "s2"] });
  assert.deepEqual(r.registrados, ["s1"]); assert.equal(r.omitidos, 1);
});

test("reuniones: el PIN solo lo ve quien dirige, la asistencia es con PIN y nadie más elimina el acta", () => {
  const e = conEstudiantes();
  e.bien("admin", "save", { col: "reuniones", id: "r1", data: { id: "r1", course: "1° Básico A", estado: "abierta", pin: "123456", pinActivo: true, creadoPorId: "F02", participantes: [] } });
  const vista = e.bien("tres", "getAll").reuniones[0];
  assert.equal(vista.pin, undefined);
  assert.equal(e.bien("admin", "getAll").reuniones[0].pin, "123456");
  e.mal("ERROR", "tres", "save", { col: "reuniones", id: "r1", merge: true, data: { id: "r1", pin: "000000" } });
  e.bien("tres", "reunionPin", { pin: "123456" });
  assert.equal(e.bien("admin", "getAll").reuniones[0].participantes[0].userId, "F03");
  assert.equal(e.bien("tres", "reunionesActivas").reuniones.length, 1);
  e.mal("ERROR", "tres", "remove", { col: "reuniones", id: "r1" });
  e.bien("admin", "remove", { col: "reuniones", id: "r1" });
});

test("fichas de traspaso: no se eliminan y solo acceso total reinicia o autoriza", () => {
  const e = conEstudiantes();
  e.bien("admin", "save", { col: "traspasos", id: "t1", data: { id: "t1", course: "1° Básico A", anio: 2026, secciones: { ritmo: { texto: "bien", mod: 1 } } } });
  e.mal("FORBIDDEN", "admin", "remove", { col: "traspasos", id: "t1" });
  e.mal("FORBIDDEN", "tres", "reiniciarTraspaso", { id: "t1" });
  assert.equal(e.bien("admin", "reiniciarTraspaso", { id: "t1" }).reiniciada, 1);
  assert.deepEqual(e.bien("admin", "getAll").traspasos, []);
});

test("dos personas editan secciones distintas del traspaso sin borrarse", () => {
  const e = conEstudiantes();
  e.bien("admin", "save", { col: "traspasos", id: "t2", data: { id: "t2", course: "1° Básico A", asignaciones: { b: { userId: "F03" } }, secciones: { a: { texto: "A", mod: 5 } } } });
  e.mal("FORBIDDEN", "uno", "save", { col: "traspasos", id: "t2", merge: true, data: { id: "t2", secciones: {} } });
  e.bien("tres", "save", { col: "traspasos", id: "t2", data: { id: "t2", course: "1° Básico A", secciones: { b: { texto: "B", mod: 6 } } } });
  const t = e.bien("admin", "getAll").traspasos[0];
  assert.equal(t.secciones.a.texto, "A"); assert.equal(t.secciones.b.texto, "B");
});

test("un año cerrado no se modifica ni se marca desde la página", () => {
  const e = conEstudiantes();
  e.mal("ERROR", "admin", "save", { col: "interventions", id: "v", data: { id: "v", studentId: "s1", anioArchivo: 2025 } });
});

test("contexto para planificación: exige clave y no entrega datos de estudiantes", () => {
  const e = conEstudiantes();
  e.bien("admin", "save", { col: "traspasos", id: "t3", data: { id: "t3", course: "1° Básico A", anio: 2026, ritmo: "bueno", secciones: { tray_ped: { texto: "Curso lector" }, pie: { texto: "Alumno Ficticio Uno" } } } });
  e.mal("ERROR", "", "contextoPlanificacion", { clave: "x" });
  e.props.CLAVE_PLANIFICACION = "k1";
  e.mal("ERROR", "", "contextoPlanificacion", { clave: "x" });
  const [c] = e.bien("", "contextoPlanificacion", { clave: "k1" });
  assert.equal(c.secciones.tray_ped, "Curso lector");
  assert.ok(!JSON.stringify(c).includes("Ficticio"));
});

test("importar en modo complementar no reemplaza lo existente", () => {
  const e = conEstudiantes();
  e.bien("admin", "save", { col: "interventions", id: "i9", data: { id: "i9", studentId: "s1", background: "original" } });
  const r = e.bien("admin", "import", { col: "interventions", modo: "complementar", docs: [{ id: "i9", background: "otro", date: "2026-01-01" }, { id: "i10", studentId: "s1" }] });
  assert.equal(r.nuevos, 1); assert.equal(r.completados, 1);
  const i9 = e.bien("admin", "getAll").interventions.find((x) => x.id === "i9");
  assert.equal(i9.background, "original"); assert.equal(i9.date, "2026-01-01");
  e.mal("ERROR", "tres", "import", { col: "interventions", docs: [] });
  assert.equal(e.bien("admin", "import", { col: "users", docs: [{ id: "x" }] }).saved, 0);
});

test("la IA y las fichas de matrícula exigen configuración en Propiedades del Script", () => {
  const e = conEstudiantes();
  assert.equal(e.bien("admin", "getAll").variables.aiConfigured, false);
  e.mal("ERROR", "admin", "ai", { prompt: "hola" });
  e.mal("CONFIG", "admin", "fichasEstado");
  e.mal("ERROR", "admin", "changePassword", { password: "1234" });
});

// ---------- Velocidad: caché de lectura y entrada en una sola consulta ----------
test("caché: la segunda carga no vuelve a leer la planilla y una escritura se ve de inmediato", () => {
  const e = conEstudiantes();
  e.bien("admin", "save", { col: "interventions", id: "i1", data: { id: "i1", studentId: "s1", type: "Entrevista", professionalId: "F02" } });
  e.bien("tres", "getAll");
  const antes = Hoja.lecturas;
  const d = e.bien("tres", "getAll");
  assert.equal(Hoja.lecturas - antes, 0, "la segunda carga debió salir de la caché");
  assert.deepEqual(d.interventions.map((i) => i.id), ["i1"]);
  e.bien("admin", "save", { col: "interventions", id: "i2", data: { id: "i2", studentId: "s1", type: "Entrevista", professionalId: "F02" } });
  assert.deepEqual(e.bien("tres", "getAll").interventions.map((i) => i.id).sort(), ["i1", "i2"]);
  e.bien("admin", "remove", { col: "interventions", id: "i1" });
  assert.deepEqual(e.bien("tres", "getAll").interventions.map((i) => i.id), ["i2"]);
  e.bien("admin", "save", { col: "students", id: "s1", merge: true, data: { id: "s1", atrasos: 7 } });
  assert.equal(e.bien("tres", "getAll").students.find((s) => s.id === "s1").atrasos, 7);
});

test("caché: colecciones grandes se guardan en partes y vuelven idénticas", () => {
  const e = conEstudiantes();
  const ops = Array.from({ length: 300 }, (_, i) => ({ col: "interventions", id: "g" + i, data: { id: "g" + i, studentId: "s1", type: "Entrevista", texto: randomBytes(900).toString("base64") } }));
  for (let i = 0; i < ops.length; i += 150) e.bien("admin", "batch", { ops: ops.slice(i, i + 150) });
  const a = e.bien("admin", "getAll").interventions;
  assert.ok([...e.cache.keys()].some((k) => k.startsWith("lh2|interventions|") && k.endsWith("#2")), "debió repartirse en varias partes");
  const b = e.bien("admin", "getAll").interventions;
  assert.equal(a.length, 300); assert.deepEqual(b, a);
});

test("entrar: ingreso y datos en una sola consulta, y la sesión sirve después", () => {
  const e = conEstudiantes();
  const r = e.bien("", "entrar", { credential: "tres@andaliensur.cl" });
  assert.ok(r.token); assert.equal(r.user.email, "tres@andaliensur.cl");
  assert.deepEqual(r.datos.students.map((s) => s.id), ["s1"]);
  assert.equal(r.datos.opciones.googleClientId, "cid"); assert.deepEqual(r.datos.opciones.users, []);
  const d = JSON.parse(e.ctx.doPost({ postData: { contents: JSON.stringify({ action: "getAll", token: r.token }) } }));
  assert.equal(d.ok, true); assert.deepEqual(d.data.students.map((s) => s.id), ["s1"]);
  e.mal("AUTH", "", "entrar", { credential: "nadie@andaliensur.cl" });
});

// ---------- Migración desde la base antigua (una pestaña por colección: id | actualizado | JSON en partes) ----------
function hojaAntigua(docs) {
  return [["id", "actualizado", "datos (JSON)"], ...docs.map((d) => {
    const t = JSON.stringify(d), partes = [];
    for (let i = 0; i < t.length; i += 45000) partes.push("'" + t.slice(i, i + 45000));
    return ["'" + d.id, "2025-01-01", ...partes];
  })];
}
const VIEJO_TRES = "1712345678901234", VIEJO_PSICO = "1712345678909999";
function conBaseAntigua(extra = {}) {
  const e = conEstudiantes();
  e.bien("admin", "save", { col: "interventions", id: "i9", data: { id: "i9", studentId: "s1", background: "original" } });
  e.libros.OLD = new Libro("OLD", {
    users: hojaAntigua([
      { id: "1", name: "Dueña Antigua", email: "admin@andaliensur.cl", role: "Administrador", functions: ["acceso_total"], passwordHash: "h", salt: "s" },
      { id: VIEJO_TRES, name: "Profe Tres", email: "tres@andaliensur.cl", role: "Docente", functions: ["ver_fichas"] },
      { id: "1712345678905555", name: "Persona Uno", email: "persona@gmail.com", role: "Equipo PIE", functions: ["ver_fichas", "editar_fichas"] },
      { id: VIEJO_PSICO, name: "Nueva Psicóloga", email: "psico@andaliensur.cl", role: "Convivencia", customRole: "Psicóloga", functions: ["ver_fichas", "agregar_entrevistas"], assignedCourses: ["1° Básico A"], passwordHash: "h" },
    ]),
    courses: hojaAntigua([{ id: "c1", name: "2° Básico A", profesorJefeId: VIEJO_PSICO }, { id: "c2", name: "9° Básico Z" }]),
    variables: hojaAntigua([{ id: "main", appName: "Nombre Antiguo", aiApiKey: "secreto", diasTotalesClases: 175 }]),
    students: hojaAntigua([
      { id: "s1", rut: "1-9", name: "Otro Nombre", curso: "2° Básico A", alergias: "polen", pie: { diagnostico: "otro" } },
      { id: "zz", rut: "1-9", name: "Duplicado por RUN" },
      { id: "s3", rut: "3-3", name: "Alumno Ficticio Tres", curso: "1° Básico A", contacto: { email: "c@d.cl", telefono: "2" }, pie: { diagnostico: "TEL" }, notaLarga: "x".repeat(60000) },
    ]),
    interventions: hojaAntigua([
      { id: "i1", studentId: "zz", professionalId: VIEJO_TRES, sharedWith: [VIEJO_PSICO], date: "2025-05-01", type: "Entrevista", updatedAt: 111 },
      { id: "i9", studentId: "s1", background: "otro", date: "2025-06-01" },
      ...(extra.interventions || []),
    ]),
    reuniones: hojaAntigua([{ id: "r1", creadoPorId: VIEJO_TRES, participantes: [{ id: "u" + VIEJO_TRES, userId: VIEJO_TRES, nombre: "Profe Tres" }] }]),
  });
  e.props.TRAY_BASE_ANTIGUA_ID = "OLD";
  return e;
}
const fila = (libro, hoja, clave) => { const v = libro.h[hoja].v, h = v[0]; const f = v.find((r) => r[0] === clave); return f && Object.fromEntries(h.map((k, i) => [k, f[i] || ""])); };

test("migración: la simulación no escribe nada y el informe no trae datos de estudiantes", () => {
  const e = conBaseAntigua();
  const antes = JSON.stringify([e.libros.M.h, e.libros.R.h, e.libros.P.h]);
  const r = e.ctx.migracionSimular();
  assert.equal(JSON.stringify([e.libros.M.h, e.libros.R.h, e.libros.P.h]), antes);
  assert.match(r.texto, /SIMULACIÓN/);
  assert.equal(r.funcionarios.nuevos.length, 1); assert.equal(r.colecciones.students.nuevos, 1);
  assert.equal(r.colecciones.interventions.nuevos, 1); assert.equal(r.colecciones.interventions.completados, 1);
  assert.ok(!/Ficticio|Duplicado|Otro Nombre|polen|TEL/.test(r.texto));
});

test("migración: vincula funcionarios, traduce referencias y solo completa lo existente", () => {
  const e = conBaseAntigua();
  const r = e.ctx.migracionEjecutar();
  assert.equal(r.terminada, true, r.texto);
  // Nómina: la psicóloga se agrega con código F; nadie más se duplica ni se renombra
  const psico = fila(e.libros.M, "04_Funcionarios", "F05");
  assert.equal(psico.email, "psico@andaliensur.cl"); assert.equal(psico.cargo, "Psicóloga");
  assert.equal(fila(e.libros.M, "04_Funcionarios", "F03").nombres, "Profe");
  assert.equal(e.libros.M.h["04_Funcionarios"].v.length, 6);
  // Permisos: perfiles antiguos copiados; el administrador no se toca
  assert.equal(fila(e.libros.M, "00_Permisos", "psico@andaliensur.cl").rol_trayectoria, "editor");
  assert.equal(fila(e.libros.M, "00_Permisos", "psico@andaliensur.cl").cursos_asignados, "1° Básico A");
  assert.equal(fila(e.libros.M, "00_Permisos", "uno@andaliensur.cl").func_id, "F01");
  assert.equal(fila(e.libros.M, "00_Permisos", "admin@andaliensur.cl").rol_trayectoria, "admin");
  assert.ok(!JSON.stringify(e.libros.M.h["00_Permisos"].v).includes("passwordHash"));
  assert.equal(fila(e.libros.M, "06_Cursos", "2° BÁSICO A").profesor_jefe_id, "F05");
  assert.match(r.texto, /9° Básico Z/);
  // Registros con referencias traducidas
  const d = e.bien("admin", "getAll");
  const i1 = d.interventions.find((x) => x.id === "i1");
  assert.equal(i1.studentId, "s1"); assert.equal(i1.professionalId, "F03"); assert.deepEqual(i1.sharedWith, ["F05"]); assert.equal(i1.updatedAt, 111);
  const i9 = d.interventions.find((x) => x.id === "i9");
  assert.equal(i9.background, "original"); assert.equal(i9.date, "2025-06-01");
  const r1 = d.reuniones.find((x) => x.id === "r1");
  assert.equal(r1.creadoPorId, "F03"); assert.equal(r1.participantes[0].id, "uF03"); assert.equal(r1.participantes[0].userId, "F03");
  // Estudiantes: el existente se completa sin cambiar nombre, curso ni datos; el nuevo se crea completo
  const s1 = d.students.find((x) => x.id === "s1"), s3 = d.students.find((x) => x.id === "s3");
  assert.equal(s1.name, "Alumno Ficticio Uno"); assert.equal(s1.curso, "1° Básico A"); assert.equal(s1.alergias, "polen"); assert.equal(s1.pie.diagnostico, "x");
  assert.equal(s3.name, "Alumno Ficticio Tres"); assert.equal(s3.curso, "1° Básico A"); assert.equal(s3.notaLarga.length, 60000);
  assert.ok(!d.students.some((x) => x.id === "zz"));
  assert.ok(!JSON.stringify(e.libros.M.h["00_Estudiantes"].v).includes("TEL"));
  // Configuración completada sin secretos
  assert.equal(d.variables.appName, "Nombre Antiguo"); assert.equal(d.variables.aiApiKey, undefined);
  // Repetirla no cambia nada
  const r2 = e.ctx.migracionEjecutar();
  assert.equal(e.libros.M.h["04_Funcionarios"].v.length, 6);
  assert.equal(r2.colecciones.students.nuevos, 0); assert.equal(r2.colecciones.students.completados, 0);
  assert.equal(r2.colecciones.interventions.yaMigrada, true);
  e.ctx.migracionReiniciar();
  const r3 = e.ctx.migracionEjecutar();
  assert.equal(r3.colecciones.interventions.nuevos, 0); assert.equal(r3.colecciones.interventions.iguales, 2);
});

test("migración: se detiene antes del límite de tiempo y continúa donde quedó", () => {
  const muchas = Array.from({ length: 250 }, (_, i) => ({ id: "m" + i, studentId: "s1", professionalId: VIEJO_TRES }));
  const e = conBaseAntigua({ interventions: muchas });
  e.ctx.MIG_MAX_MS = -1;
  const r1 = e.ctx.migracionEjecutar();
  assert.equal(r1.terminada, false); assert.match(r1.texto, /parcial/);
  let n = 0;
  while (!e.ctx.migracionEjecutar().terminada) assert.ok(++n < 10, "no terminó");
  const ids = e.bien("admin", "getAll").interventions.map((x) => x.id);
  assert.equal(ids.filter((x) => x.startsWith("m")).length, 250);
  assert.equal(new Set(ids).size, ids.length);
});

test("migración: exige la planilla antigua configurada", () => {
  const e = conEstudiantes();
  assert.throws(() => e.ctx.migracionSimular(), /TRAY_BASE_ANTIGUA_ID/);
});
