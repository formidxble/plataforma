import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getPlatformConfig } from "./config";
import type { AppKey, AppRole, UserSession } from "./types";

const SESSION_KEY = "mch_plataforma_session_v1";

interface AuthContextValue {
  user: UserSession | null;
  ready: boolean;
  error: string;
  signInWithGoogle: (container?: HTMLElement | null) => void;
  signOut: () => void;
  hasRole: (app: AppKey, allowed: AppRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (opts: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
            hd?: string;
            auto_select?: boolean;
          }) => void;
          renderButton: (
            el: HTMLElement,
            opts: Record<string, unknown>
          ) => void;
          prompt: () => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function loadSavedSession(): UserSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserSession;
    if (!parsed.expiresAt || parsed.expiresAt <= Date.now()) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    if (parsed.idToken) {
      sessionStorage.setItem("sigutp:tok", parsed.idToken);
    }
    return parsed;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(() => loadSavedSession());
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const cfg = useMemo(() => getPlatformConfig(), []);

  useEffect(() => {
    if (!user?.idToken) return;
    try {
      sessionStorage.setItem("sigutp:tok", user.idToken);
    } catch {
      // sin sessionStorage
    }
  }, [user]);

  const handleCredential = useCallback(
    (credential: string) => {
      const claims = decodeJwtPayload(credential);
      if (!claims || typeof claims.email !== "string") {
        setError("No se pudo leer la cuenta de Google.");
        return;
      }
      const email = claims.email.toLowerCase();
      if (cfg.domain && !email.endsWith(`@${cfg.domain}`)) {
        setError(`Solo se permiten cuentas institucionales @${cfg.domain}.`);
        return;
      }
      const exp =
        typeof claims.exp === "number"
          ? claims.exp * 1000
          : Date.now() + 55 * 60 * 1000;
      const next: UserSession = {
        email,
        name: String(claims.name || email.split("@")[0]),
        picture: typeof claims.picture === "string" ? claims.picture : undefined,
        idToken: credential,
        roles: {
          material: "docente",
          gestion: "lector",
          trayectoria: "lector",
        },
        expiresAt: exp,
      };
      setError("");
      setUser(next);
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
        // SSO compartido con apps/gestion en el mismo origen
        sessionStorage.setItem("sigutp:tok", credential);
      } catch {
        // sin sessionStorage
      }
    },
    [cfg.domain]
  );

  useEffect(() => {
    const init = () => {
      if (!window.google?.accounts?.id || !cfg.googleClientId) return false;
      window.google.accounts.id.initialize({
        client_id: cfg.googleClientId,
        hd: cfg.domain || undefined,
        callback: (res) => {
          if (res.credential) handleCredential(res.credential);
        },
      });
      setReady(true);
      return true;
    };

    if (init()) return;
    const timer = window.setInterval(() => {
      if (init()) window.clearInterval(timer);
    }, 400);
    return () => window.clearInterval(timer);
  }, [cfg.domain, cfg.googleClientId, handleCredential]);

  const signInWithGoogle = useCallback((container?: HTMLElement | null) => {
    const gsi = window.google?.accounts?.id;
    if (!gsi) {
      setError("El servicio de Google aún está cargando. Intente en unos segundos.");
      return;
    }
    if (container) {
      container.innerHTML = "";
      gsi.renderButton(container, {
        theme: "outline",
        size: "medium",
        text: "signin_with",
        shape: "pill",
        locale: "es",
      });
      return;
    }
    gsi.prompt();
  }, []);

  const signOut = useCallback(() => {
    setUser(null);
    setError("");
    try {
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem("sigutp:tok");
      // copias de esta sesión (portada de Trayectoria, permiso de Planificación)
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith("mch_tray_v2_") || k.startsWith("mch_plan_ok:"))
        .forEach((k) => sessionStorage.removeItem(k));
    } catch {
      // noop
    }
    window.google?.accounts?.id?.disableAutoSelect();
  }, []);

  const hasRole = useCallback(
    (app: AppKey, allowed: AppRole[]) => {
      if (!user) return false;
      return allowed.includes(user.roles[app]);
    },
    [user]
  );

  const value = useMemo(
    () => ({ user, ready, error, signInWithGoogle, signOut, hasRole }),
    [user, ready, error, signInWithGoogle, signOut, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return ctx;
}
