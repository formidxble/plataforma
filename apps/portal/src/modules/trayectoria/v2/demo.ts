// Modo demostración (?demo=1): datos ficticios en memoria para revisar la interfaz sin servidor.
import type { Acuerdo, CursoVista, Ficha, Inicio, Registro, Tipo } from "./types";
import { claveCurso, hoy } from "./types";

const TIPOS: Record<string, Tipo> = {"entrevista":{"nombre":"Entrevista","grupo":"Entrevistas","sensible":"no","acuerdos":true,"crean":["gestion","convivencia","jefe","pie","asignatura"],"campos":[{"k":"con","l":"Con quién","t":"opciones","o":["Apoderado","Estudiante","Apoderado y estudiante","Otro"]},{"k":"motivo","l":"Motivo","t":"texto"},{"k":"desarrollo","l":"Desarrollo","t":"parrafo"}]},"anotacion_pos":{"nombre":"Anotación positiva","grupo":"Anotaciones","sensible":"no","crean":["gestion","convivencia","jefe","pie","asignatura","paradocente"],"campos":[{"k":"detalle","l":"Detalle","t":"parrafo"}]},"anotacion_neg":{"nombre":"Anotación negativa","grupo":"Anotaciones","sensible":"no","crean":["gestion","convivencia","jefe","pie","asignatura","paradocente"],"campos":[{"k":"detalle","l":"Detalle","t":"parrafo"}]},"atraso":{"nombre":"Atraso","grupo":"Asistencia","sensible":"no","masivo":true,"crean":["gestion","convivencia","jefe","paradocente"],"campos":[{"k":"hora","l":"Hora de llegada","t":"hora"},{"k":"detalle","l":"Observación","t":"texto"}]},"inasistencia":{"nombre":"Inasistencia","grupo":"Asistencia","sensible":"no","masivo":true,"crean":["gestion","convivencia","jefe","paradocente"],"campos":[{"k":"detalle","l":"Observación","t":"texto"}]},"justificacion":{"nombre":"Justificación o certificado","grupo":"Asistencia","sensible":"no","crean":["gestion","convivencia","jefe","paradocente"],"campos":[{"k":"desde","l":"Desde","t":"fecha"},{"k":"hasta","l":"Hasta","t":"fecha"},{"k":"motivo","l":"Motivo","t":"texto"}]},"enfermeria":{"nombre":"Atención de enfermería","grupo":"Salud","sensible":"si","crean":["gestion","convivencia"],"campos":[{"k":"motivo","l":"Motivo de consulta","t":"texto"},{"k":"atencion","l":"Atención realizada","t":"parrafo"},{"k":"derivacion","l":"Derivación","t":"opciones","o":["Vuelve a clases","Retiro por apoderado","Centro de salud"]}]},"accidente":{"nombre":"Accidente escolar","grupo":"Salud","sensible":"si","crean":["gestion","convivencia","paradocente"],"campos":[{"k":"lugar","l":"Lugar","t":"texto"},{"k":"descripcion","l":"Qué ocurrió","t":"parrafo"},{"k":"seguro","l":"Declaración de seguro escolar","t":"opciones","o":["Emitida","Pendiente","No corresponde"]}]},"carta":{"nombre":"Carta de compromiso","grupo":"Convivencia","sensible":"no","acuerdos":true,"crean":["gestion","convivencia","jefe"],"campos":[{"k":"motivo","l":"Motivo","t":"texto"},{"k":"compromisos","l":"Compromisos","t":"parrafo"}]},"protocolo":{"nombre":"Protocolo","grupo":"Convivencia","sensible":"siempre","acuerdos":true,"crean":["gestion","convivencia"],"campos":[{"k":"protocolo","l":"Protocolo activado","t":"texto"},{"k":"desarrollo","l":"Antecedentes y acciones","t":"parrafo"}]},"suspension":{"nombre":"Suspensión","grupo":"Convivencia","sensible":"no","crean":["gestion","convivencia"],"campos":[{"k":"desde","l":"Desde","t":"fecha"},{"k":"hasta","l":"Hasta","t":"fecha"},{"k":"motivo","l":"Motivo","t":"parrafo"}]},"observacion":{"nombre":"Observación","grupo":"Seguimiento","sensible":"no","crean":["gestion","convivencia","jefe","pie","asignatura","paradocente"],"campos":[{"k":"detalle","l":"Observación","t":"parrafo"}]},"pie":{"nombre":"Intervención PIE","grupo":"Seguimiento","sensible":"si","acuerdos":true,"crean":["gestion","pie"],"campos":[{"k":"objetivo","l":"Objetivo","t":"texto"},{"k":"desarrollo","l":"Desarrollo","t":"parrafo"}]}};

const CURSOS = ["Pre -Kínder", "Kínder", "1° Básico A", "1° Básico B", "2° Básico A", "3° Básico A", "5° Básico A", "8° Básico B", "1° Medio A", "4° Medio C"];
const NOMBRES = ["Antonia", "Benjamín", "Catalina", "Diego", "Emilia", "Felipe", "Gabriela", "Hugo", "Isidora", "Joaquín", "Laura", "Martín", "Noemí", "Óscar", "Paula", "Renato"];
const APELLIDOS = ["Soto", "Muñoz", "Rojas", "Díaz", "Pérez", "Contreras", "Silva", "Morales", "Fuentes", "Vega"];
const DIR = [{ id: "F01", nombre: "Persona Demo (Gestión)" }, { id: "F02", nombre: "Profesora Jefe Demo" }, { id: "F03", nombre: "Convivencia Demo" }, { id: "F04", nombre: "Educadora PIE Demo" }];

const estudiantes = CURSOS.flatMap((curso, ci) =>
  Array.from({ length: 6 }, (_, i) => ({
    id: `d${ci}-${i}`, rut: `${10 + ci}.${100 + i}.000-${i}`, nombre: `${NOMBRES[(ci * 3 + i) % NOMBRES.length]} ${APELLIDOS[(ci + i) % APELLIDOS.length]} (ficticio)`, curso, estado: "active",
  })),
);

let n = 0;
const registros: Registro[] = [];
function nuevo(p: Partial<Registro> & { tipo: string; estudianteId: string }): Registro {
  const s = estudiantes.find((x) => x.id === p.estudianteId)!;
  const r: Registro = {
    id: `R${++n}`, curso: s.curso, fecha: hoy(), autorId: "F01", autor: "Persona Demo (Gestión)", sensible: TIPOS[p.tipo].sensible !== "no", estado: "vigente",
    creado: new Date().toISOString(), actualizado: "", origen: "", compartidoCon: [], datos: {}, acuerdos: [], anulacion: null, puedeEditar: true, ...p,
  };
  registros.push(r);
  return r;
}
nuevo({ tipo: "entrevista", estudianteId: "d2-0", fecha: "2026-12-10", datos: { con: "Apoderado", motivo: "Rendimiento en Lenguaje", desarrollo: "Se conversa sobre la lectura en casa." }, acuerdos: [{ texto: "Leer 15 minutos diarios en casa", responsableId: "", plazo: "2027-03-20", hecho: false }, { texto: "Revisar avances en marzo", responsableId: "F01", plazo: "2027-03-27", hecho: false }] });
nuevo({ tipo: "anotacion_pos", estudianteId: "d2-0", fecha: "2026-12-12", datos: { detalle: "Ayuda a sus compañeros en matemática." } });
nuevo({ tipo: "atraso", estudianteId: "d2-1", fecha: "2026-12-15", datos: { hora: "08:25" } });
nuevo({ tipo: "pie", estudianteId: "d2-0", fecha: "2026-12-05", autorId: "F04", autor: "Educadora PIE Demo", datos: { objetivo: "Conciencia fonológica", desarrollo: "Trabajo en sílabas." } });
nuevo({ tipo: "protocolo", estudianteId: "d3-2", fecha: "2026-11-28", autorId: "F03", autor: "Convivencia Demo", restringido: true, datos: {}, puedeEditar: false });

const espera = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 250));

export async function demoLlamar<T>(accion: string, d: Record<string, unknown>): Promise<T> {
  const yo = { id: "F01", nombre: "Persona Demo", perfil: "gestion", perfilNombre: "Gestión", todos: true, cursos: [{ curso: "1° Básico A", rol: "jefe" }] };
  const vis = (r: Registro) => r;
  switch (accion) {
    case "v2.inicio": {
      const conteo30: Record<string, number> = {};
      registros.forEach((r) => { if (r.estado !== "anulado") conteo30[r.tipo] = (conteo30[r.tipo] || 0) + 1; });
      const pendientes = registros.flatMap((r) => r.estado === "anulado" ? [] : r.acuerdos.map((a, i) => ({ a, i, r })).filter((x) => !x.a.hecho && x.a.responsableId === "F01")
        .map(({ a, i, r }) => ({ registroId: r.id, indice: i, texto: a.texto, plazo: a.plazo, estudianteId: r.estudianteId, curso: r.curso, tipo: r.tipo, fecha: r.fecha })));
      const out: Inicio = {
        yo, tipos: TIPOS, cursos: CURSOS.map((c, i) => ({ id: c, nombre: c, orden: i, jefe: i === 4 ? "Profesora Jefe Demo" : "" })), estudiantes, directorio: DIR,
        recientes: registros.filter((r) => r.autorId === "F01").slice(-12).reverse().map(vis), pendientes, conteo30,
      };
      return espera(out as T);
    }
    case "v2.ficha": {
      const s = estudiantes.find((x) => x.id === d.id)!;
      const out: Ficha = {
        estudiante: { ...s, correoApoderado: "apoderado@ejemplo.cl", telefonoApoderado: "+56 9 0000 0000" },
        registros: registros.filter((r) => r.estudianteId === s.id).sort((a, b) => b.fecha.localeCompare(a.fecha)).map(vis),
        apoyos: { pie: s.id === "d2-0" ? { diagnostico: "Trastorno específico del lenguaje (ficticio)", horas: "6" } : null, salud: null, nee: null },
        puedeCrear: Object.keys(TIPOS),
      };
      return espera(out as T);
    }
    case "v2.curso": {
      const k = claveCurso(String(d.curso));
      const est = estudiantes.filter((s) => claveCurso(s.curso) === k).map((s) => {
        const conteo: Record<string, number> = { anotacion_pos: 0, anotacion_neg: 0, atraso: 0, inasistencia: 0, entrevista: 0, total: 0 };
        registros.filter((r) => r.estudianteId === s.id && r.estado !== "anulado").forEach((r) => { conteo.total++; if (conteo[r.tipo] !== undefined) conteo[r.tipo]++; });
        return { ...s, conteo };
      });
      const out: CursoVista = { curso: String(d.curso), rol: "gestion", estudiantes: est, recientes: registros.filter((r) => claveCurso(r.curso) === k).map(vis), puedeCrear: Object.keys(TIPOS) };
      return espera(out as T);
    }
    case "v2.registrar": {
      const ids = (d.estudianteIds as string[]) || [];
      const creados = ids.map((id) => nuevo({ tipo: String(d.tipo), estudianteId: id, fecha: String(d.fecha), datos: (d.datos as Record<string, string>) || {}, acuerdos: (d.acuerdos as Acuerdo[]) || [], sensible: d.sensible === undefined ? TIPOS[String(d.tipo)].sensible !== "no" : !!d.sensible }).id);
      return espera({ ids: creados } as T);
    }
    case "v2.editar": {
      const r = registros.find((x) => x.id === d.id)!;
      if (d.datos) r.datos = d.datos as Record<string, string>;
      if (d.acuerdos) r.acuerdos = d.acuerdos as Acuerdo[];
      if (d.fecha) r.fecha = String(d.fecha);
      if (d.sensible !== undefined) r.sensible = !!d.sensible;
      return espera({ ok: true } as T);
    }
    case "v2.anular": {
      const r = registros.find((x) => x.id === d.id)!;
      r.estado = "anulado"; r.puedeEditar = false; r.anulacion = { motivo: String(d.motivo), porId: "F01", fecha: hoy() };
      return espera({ ok: true } as T);
    }
    case "v2.acuerdo": {
      const r = registros.find((x) => x.id === d.id)!;
      r.acuerdos[Number(d.indice)].hecho = !!d.hecho;
      return espera({ ok: true } as T);
    }
  }
  throw new Error("Acción no disponible en la demostración: " + accion);
}
