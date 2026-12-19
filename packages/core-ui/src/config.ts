import type { AppKey, PlatformConfig } from "./types";

const STORAGE_PREFIX = "mch_plataforma_api_";

export const DEFAULT_CONFIG: PlatformConfig = {
  appName: "Plataforma Marina de Chile",
  schoolName: "Colegio Marina de Chile",
  domain: "andaliensur.cl",
  googleClientId:
    "869577008731-caerolmm4ch1gj1sprhmibkifljajll1.apps.googleusercontent.com",
  apiUrls: {
    material:
      "https://script.google.com/macros/s/AKfycbyENCYhXvWtz2Z2aQZbxqV4AlrNf52rX_itVh4rbKse-3OD9nu3f54csSgH0-HwpnuTVQ/exec",
    gestion:
      "https://script.google.com/macros/s/AKfycbxuo1Bf2W3kJU2t0jy6gva9avgCwy2oXXP0rnxvE93JTf03S1p_nW6ZkpYWhH2YgVI/exec",
    trayectoria:
      "https://script.google.com/macros/s/AKfycbzE0BqEzrVc4HYUiL4M4xcwIF2XnfC67bYlzldHxt-OHoA7D6N2HoNcGO9cHm3VgYLEPw/exec",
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
