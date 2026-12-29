"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getToken, setToken, UNAUTHORIZED_EVENT } from "@/lib/api";
import { translate, type TKey, type TVars } from "@/lib/i18n";
import type { Locale, TokenResponse, User } from "@/lib/types";

/* ---------------------------------- Theme ---------------------------------- */

export type Theme = "light" | "dark";
const THEME_KEY = "gp_theme";

interface ThemeCtx {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeCtx | null>(null);

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(THEME_KEY);
    } catch {
      /* ignore */
    }
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    const initial: Theme = stored === "dark" || stored === "light" ? (stored as Theme) : prefersDark ? "dark" : "light";
    setThemeState(initial);
    applyTheme(initial);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    applyTheme(next);
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleTheme = useCallback(() => setTheme(theme === "dark" ? "light" : "dark"), [theme, setTheme]);

  const value = useMemo(() => ({ theme, setTheme, toggleTheme }), [theme, setTheme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeCtx {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}

/* ---------------------------------- i18n ---------------------------------- */

const LOCALE_KEY = "gp_locale";

interface I18nCtx {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TKey, vars?: TVars) => string;
}

const I18nContext = createContext<I18nCtx | null>(null);

function applyLocale(locale: Locale) {
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  }
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(LOCALE_KEY);
    } catch {
      /* ignore */
    }
    let initial: Locale = "en";
    if (stored === "en" || stored === "zh") initial = stored;
    else if (typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("zh")) initial = "zh";
    setLocaleState(initial);
    applyLocale(initial);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    applyLocale(next);
    try {
      window.localStorage.setItem(LOCALE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const t = useCallback((key: TKey, vars?: TVars) => translate(locale, key, vars), [locale]);

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nCtx {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}

/* ---------------------------------- Auth ---------------------------------- */

interface AuthCtx {
  user: User | null;
  initializing: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (body: { email: string; password: string; full_name: string; company?: string; locale?: Locale }) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<User | null>;
  setUser: (user: User | null) => void;
}

const AuthContext = createContext<AuthCtx | null>(null);

const PUBLIC_PATHS = ["/", "/login", "/register"];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { setLocale } = useI18n();
  const [user, setUserState] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const hadSession = useRef(false);

  const setUser = useCallback((next: User | null) => {
    setUserState(next);
    hadSession.current = Boolean(next);
  }, []);

  const applySession = useCallback(
    (res: TokenResponse) => {
      setToken(res.access_token);
      setUser(res.user);
      setLocale(res.user.locale ?? "en");
      return res.user;
    },
    [setLocale, setUser],
  );

  // Restore session on first mount.
  useEffect(() => {
    let cancelled = false;
    const token = getToken();
    if (!token) {
      setInitializing(false);
      return;
    }
    api.auth
      .me()
      .then((me) => {
        if (cancelled) return;
        setUser(me);
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
      })
      .finally(() => {
        if (!cancelled) setInitializing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [setUser]);

  // React to 401 responses from the API layer: clear session and redirect to /login.
  useEffect(() => {
    const onUnauthorized = () => {
      const wasSignedIn = hadSession.current;
      setUser(null);
      const path = window.location.pathname;
      if (wasSignedIn && !PUBLIC_PATHS.includes(path)) {
        router.push("/login");
      }
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [router, setUser]);

  const login = useCallback(async (email: string, password: string) => applySession(await api.auth.login({ email, password })), [applySession]);

  const register = useCallback(
    async (body: { email: string; password: string; full_name: string; company?: string; locale?: Locale }) => applySession(await api.auth.register(body)),
    [applySession],
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, [setUser]);

  const refreshUser = useCallback(async () => {
    if (!getToken()) return null;
    try {
      const me = await api.auth.me();
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, [setUser]);

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      initializing,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === "admin",
      login,
      register,
      logout,
      refreshUser,
      setUser,
    }),
    [user, initializing, login, register, logout, refreshUser, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

/* ---------------------------------- Root providers ---------------------------------- */

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider>
        <AuthProvider>{children}</AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

/** Persist locale changes to the signed-in user's profile. */
export function useLocaleSwitch() {
  const { setLocale } = useI18n();
  const { user, setUser } = useAuth();
  return useCallback(
    async (next: Locale) => {
      setLocale(next);
      if (user && user.locale !== next) {
        try {
          const updated = await api.auth.updateMe({ locale: next });
          setUser(updated);
        } catch {
          /* non-blocking: local preference is already persisted */
        }
      }
    },
    [setLocale, setUser, user],
  );
}
