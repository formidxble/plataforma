export type AppKey = "material" | "gestion" | "trayectoria";

export type AppRole = "admin" | "editor" | "docente" | "lector" | "sin_acceso";

export interface StaffMember {
  id: string;
  email: string;
  nombres: string;
  apellidos: string;
  estamento?: string;
  departamento?: string;
  cargo?: string;
  ciclo?: string;
  activo?: boolean;
}

export interface CourseInfo {
  id: string;
  orden: number;
  ciclo: string;
  jornada?: string;
  salaId?: string;
  profesorJefeId?: string;
  profesorPieId?: string;
  equipoPieIds?: string[];
}

export interface UserSession {
  email: string;
  name: string;
  picture?: string;
  idToken: string;
  funcId?: string;
  roles: Record<AppKey, AppRole>;
  assignedCourses?: string[];
  expiresAt: number;
}

export interface PlatformConfig {
  appName: string;
  schoolName: string;
  domain: string;
  googleClientId: string;
  apiUrls: Record<AppKey, string>;
  legacyUrls: Partial<Record<AppKey, string>>;
}

export interface ApiEnvelope<T = unknown> {
  ok: boolean;
  data?: T;
  rev?: number;
  error?: string;
  code?: string;
}

export interface SyncResult<T = Record<string, unknown[]>> {
  rev: number;
  full: boolean;
  tables: T;
}
