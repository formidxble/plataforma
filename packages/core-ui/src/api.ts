import { getPlatformConfig } from "./config";
import type { ApiEnvelope, AppKey, SyncResult } from "./types";

export class ApiError extends Error {
  code: string;
  constructor(message: string, code = "") {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}

export interface ApiCallOptions {
  idToken?: string;
  timeoutMs?: number;
}

/**
 * Cliente HTTP unificado para los despliegues de Google Apps Script (y compatible con Cloud Run).
 * Usa text/plain para evitar preflight CORS en Apps Script Web Apps.
 */
export async function callAppApi<T = unknown>(
  app: AppKey,
  action: string,
  payload: Record<string, unknown> = {},
  options: ApiCallOptions = {}
): Promise<ApiEnvelope<T>> {
  const cfg = getPlatformConfig();
  const url = cfg.apiUrls[app]?.trim();
  if (!url) {
    throw new ApiError(
      `No hay URL de backend configurada para el módulo "${app}".`,
      "NO_API_URL"
    );
  }

  const timeoutMs = options.timeoutMs ?? 60_000;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action,
        idToken: options.idToken || "",
        ...payload,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(
        "El servidor tardó demasiado en responder. Revise su conexión e intente nuevamente.",
        "TIMEOUT"
      );
    }
    throw new ApiError("No se pudo conectar con el servidor.", "NETWORK");
  } finally {
    window.clearTimeout(timer);
  }

  let envelope: ApiEnvelope<T>;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    throw new ApiError(
      "Respuesta inválida del servidor. Revise la publicación de Apps Script.",
      "INVALID_JSON"
    );
  }

  if (!envelope.ok) {
    throw new ApiError(envelope.error || "Error del servidor", envelope.code || "");
  }
  return envelope;
}

/**
 * Sincronización incremental por _rev (inspirada en mch-gestion).
 * Si sinceRev = 0, el backend entrega el estado inicial; si > 0, solo filas modificadas.
 */
export async function syncAppTables<T = Record<string, unknown[]>>(
  app: AppKey,
  sinceRev: number,
  idToken: string
): Promise<SyncResult<T>> {
  const res = await callAppApi<SyncResult<T>>(
    app,
    "sync",
    { sinceRev },
    { idToken }
  );
  if (!res.data) {
    throw new ApiError("El servidor no devolvió datos de sincronización.", "EMPTY_SYNC");
  }
  return res.data;
}
