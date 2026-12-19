import type { AppKey, PlatformConfig } from "./types";

const STORAGE_PREFIX = "mch_plataforma_api_";

export const DEFAULT_CONFIG: PlatformConfig = {
  appName: "Plataforma Marina de Chile",
  schoolName: "Colegio Marina de Chile",
  domain: "andaliensur.cl",
  // Mismo OAuth Client ID institucional del proyecto trayectoria-escolar (no es secreto)
  googleClientId:
    "32573029246-77gl0qesv05r3g18t0oolpiv3dlaru9i.apps.googleusercontent.com",
  apiUrls: {
    material: "",
    gestion: "",
    trayectoria: "",
  },
  legacyUrls: {
    gestion: "https://formidxble.github.io/mch-gestion/",
    trayectoria: "https://colegiomarinadechile.github.io/",
  },
};

declare global {
  interface Window {
    MCH_CONFIG?: Partial<PlatformConfig>;
  }
}

export function getPlatformConfig(): PlatformConfig {
  const overrides = window.MCH_CONFIG || {};
  const apiUrls: Record<AppKey, string> = {
    material:
      readStoredApi("material") ||
      overrides.apiUrls?.material ||
      DEFAULT_CONFIG.apiUrls.material,
    gestion:
      readStoredApi("gestion") ||
      overrides.apiUrls?.gestion ||
      DEFAULT_CONFIG.apiUrls.gestion,
    trayectoria:
      readStoredApi("trayectoria") ||
      overrides.apiUrls?.trayectoria ||
      DEFAULT_CONFIG.apiUrls.trayectoria,
  };

  return {
    ...DEFAULT_CONFIG,
    ...overrides,
    apiUrls,
    legacyUrls: {
      ...DEFAULT_CONFIG.legacyUrls,
      ...(overrides.legacyUrls || {}),
    },
  };
}

export function readStoredApi(app: AppKey): string {
  try {
    return localStorage.getItem(`${STORAGE_PREFIX}${app}`) || "";
  } catch {
    return "";
  }
}

export function saveStoredApi(app: AppKey, url: string): void {
  try {
    const clean = url.trim();
    if (clean) localStorage.setItem(`${STORAGE_PREFIX}${app}`, clean);
    else localStorage.removeItem(`${STORAGE_PREFIX}${app}`);
  } catch {
    // almacenamiento bloqueado
  }
}
