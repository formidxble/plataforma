export type TipoCampo = "texto" | "parrafo" | "opciones" | "fecha" | "hora";
export interface Campo { k: string; l: string; t: TipoCampo; o?: string[] }
export interface Tipo {
  nombre: string;
  grupo: string;
  sensible: "siempre" | "si" | "no";
  acuerdos?: boolean;
  masivo?: boolean;
  crean: string[];
  campos: Campo[];
}
export interface Acuerdo { texto: string; responsableId: string; responsable?: string; plazo: string; hecho: boolean; cerrado?: string }
export interface Registro {
  id: string;
  estudianteId: string;
  curso: string;
  tipo: string;
  fecha: string;
  autorId: string;
  autor: string;
  sensible: boolean;
  estado: "vigente" | "anulado";
  creado: string;
  actualizado: string;
  origen: string;
  compartidoCon: string[];
  datos: Record<string, string>;
  acuerdos: Acuerdo[];
  anulacion: { motivo: string; porId: string; fecha: string } | null;
  restringido?: boolean;
  puedeEditar: boolean;
}
export interface Estudiante { id: string; rut: string; nombre: string; curso: string; estado: string }
export interface Curso { id: string; nombre: string; orden: number; jefe: string }
export interface Persona { id: string; nombre: string }
export interface Yo {
  id: string;
  nombre: string;
  perfil: string;
  perfilNombre: string;
  todos: boolean;
  cursos: { curso: string; rol: string }[];
}
export interface Pendiente { registroId: string; indice: number; texto: string; plazo: string; estudianteId: string; curso: string; tipo: string; fecha: string }
export interface Inicio {
  yo: Yo;
  tipos: Record<string, Tipo>;
  cursos: Curso[];
  estudiantes: Estudiante[];
  directorio: Persona[];
  recientes: Registro[];
  pendientes: Pendiente[];
  conteo30: Record<string, number>;
}
export interface Ficha {
  estudiante: Estudiante & { correoApoderado: string; telefonoApoderado: string };
  registros: Registro[];
  apoyos: { pie: unknown; salud: unknown; nee: unknown } | null;
  puedeCrear: string[];
}
export interface CursoVista {
  curso: string;
  rol: string;
  estudiantes: (Estudiante & { conteo: Record<string, number> })[];
  recientes: Registro[];
  puedeCrear: string[];
}
export interface NuevoRegistro {
  tipo: string;
  fecha: string;
  estudianteIds: string[];
  datos: Record<string, string>;
  acuerdos: Acuerdo[];
  sensible?: boolean;
  compartidoCon: string[];
}

/** Misma normalización de curso que el servidor (claveCurso_). */
export function claveCurso(s: string): string {
  const k = String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return ({ prekindera: "prekinder", kindera: "kinder" } as Record<string, string>)[k] || k;
}

export const ROL_CURSO: Record<string, string> = { jefe: "Profesor jefe", pie: "PIE", asignatura: "Asignatura", paradocente: "Paradocente" };

/** Igual que v2PuedeCrear_ del servidor: solo decide qué mostrar; el servidor vuelve a validar. */
export function puedeCrear(yo: Yo, tipos: Record<string, Tipo>, tipo: string, curso: string): boolean {
  const t = tipos[tipo];
  if (!t) return false;
  if (yo.perfil === "gestion") return true;
  if (yo.perfil === "convivencia" && t.crean.includes("convivencia")) return true;
  const r = yo.cursos.find((c) => claveCurso(c.curso) === claveCurso(curso))?.rol;
  return !!r && t.crean.includes(r);
}

export function hoy(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function fechaCorta(f: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f || "");
  if (!m) return f || "";
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${Number(m[3])} ${meses[Number(m[2]) - 1]} ${m[1]}`;
}

export const GRUPO_COLOR: Record<string, string> = {
  Entrevistas: "info", Anotaciones: "warn", Asistencia: "mut", Salud: "err", Convivencia: "err", Seguimiento: "ok",
};
