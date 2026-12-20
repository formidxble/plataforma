import { ApiError, callAppApi, type UserSession } from "@mch/core-ui";
import type { Inicio } from "./types";
import { demoLlamar } from "./demo";

const KEY = "mch_tray_v2_token";

export function esDemo(): boolean {
  try {
    return /[?&]demo=1\b/.test(window.location.search) || localStorage.getItem("mch_tray_v2_demo") === "1";
  } catch {
    return false;
  }
}

/**
 * El servidor publicado todavía no trae V2.gs: responde «acción desconocida» o pide sesión antes de revisarla.
 * Vale para la respuesta a «v2.entrar», que en el servidor nuevo nunca dice «sesión expiró».
 */
export function servidorSinV2(e: unknown): boolean {
  return e instanceof ApiError && (e.code === "NO_MIGRADA" || (e.code === "AUTH" && /sesi[oó]n expir/i.test(e.message)));
}

export interface Cliente {
  entrar: () => Promise<Inicio>;
  llamar: <T>(accion: string, datos?: Record<string, unknown>) => Promise<T>;
  salir: () => void;
}

export function crearCliente(user: UserSession): Cliente {
  if (esDemo()) {
    return { entrar: () => demoLlamar<Inicio>("v2.inicio", {}), llamar: (a, d) => demoLlamar(a, d || {}), salir: () => {} };
  }
  let token = "";
  try { token = sessionStorage.getItem(KEY) || ""; } catch { /* sin sessionStorage */ }

  async function entrar(): Promise<Inicio> {
    const r = await callAppApi<{ token: string; datos: Inicio }>("trayectoria", "v2.entrar", { credential: user.idToken }, { timeoutMs: 90_000 });
    token = r.data!.token;
    try { sessionStorage.setItem(KEY, token); } catch { /* sin sessionStorage */ }
    return r.data!.datos;
  }

  async function llamar<T>(accion: string, datos: Record<string, unknown> = {}): Promise<T> {
    if (!token) await entrar();
    try {
      return (await callAppApi<T>("trayectoria", accion, { ...datos, token })).data as T;
    } catch (e) {
      // La sesión del servidor dura 6 horas; si venció y la de Google sigue vigente, se renueva sola.
      if (e instanceof ApiError && e.code === "AUTH" && user.expiresAt > Date.now()) {
        await entrar();
        return (await callAppApi<T>("trayectoria", accion, { ...datos, token })).data as T;
      }
      throw e;
    }
  }

  return {
    entrar: () => (token ? llamar<Inicio>("v2.inicio") : entrar()),
    llamar,
    salir: () => {
      if (token) callAppApi("trayectoria", "v2.salir", { token }).catch(() => {});
      token = "";
      try { sessionStorage.removeItem(KEY); } catch { /* sin sessionStorage */ }
    },
  };
}
