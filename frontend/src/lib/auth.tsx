"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, setCsrf } from "@/lib/api";

export interface Session {
  user: { id: number; email: string; fullName: string; isPlatformAdmin: boolean };
  business: { id: number; name: string; role: string; currency: string } | null;
  permissions: string[];
  businesses: { id: number; name: string; role: string }[];
}

interface Ctx {
  session: Session | null;
  loading: boolean;
  can: (permission: string) => boolean;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  setSession: (s: Session, csrf?: string) => void;
}

const AuthContext = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSessionState] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ data: Session }>("/auth/me");
      setSessionState(r.data);
    } catch {
      setSessionState(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let live = true;
    api<{ data: Session }>("/auth/me")
      .then((r) => { if (live) setSessionState(r.data); })
      .catch(() => undefined)
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  const value = useMemo<Ctx>(() => ({
    session, loading, refresh,
    can: (p) => !!session?.permissions.includes(p),
    setSession: (s, token) => { if (token) setCsrf(token); setSessionState(s); },
    signIn: async (email, password) => {
      const r = await api<{ data: Session }>("/auth/login", { method: "POST", body: { email, password } });
      setSessionState(r.data);
    },
    signOut: async () => {
      await api("/auth/logout", { method: "POST" }).catch(() => undefined);
      setCsrf(null);
      setSessionState(null);
    },
  }), [session, loading, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
