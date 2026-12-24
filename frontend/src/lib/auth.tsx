import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { api, ApiError, setSessionExpiredHandler, tokens } from "./api";
import type { User } from "./types";

type AuthResponse = { access: string; refresh: string; user: User };
export type RegisterInput = { phone: string; full_name: string; password: string; is_landlord: boolean; is_tenant: boolean };

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login(phone: string, password: string): Promise<User>;
  /** Creates the account only; the new user then logs in. */
  register(data: RegisterInput): Promise<User>;
  logout(): void;
  setUser(u: User): void;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!tokens.get());
  const qc = useQueryClient();

  const logout = useCallback(() => {
    tokens.clear();
    setUser(null);
    qc.clear();
  }, [qc]);

  useEffect(() => {
    setSessionExpiredHandler(logout);
    if (!tokens.get()) return;
    api<User>("/auth/me/")
      .then(setUser)
      // Only a refusal ends the session; a server problem must not log anyone out.
      .catch((e) => e instanceof ApiError && e.status < 500 && tokens.clear())
      .finally(() => setLoading(false));
  }, [logout]);

  const accept = (r: AuthResponse) => {
    tokens.set({ access: r.access, refresh: r.refresh });
    qc.clear(); // pages seen while logged out were fetched without the landlord's details
    setUser(r.user);
    return r.user;
  };

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      loading,
      login: (phone, password) => api<AuthResponse>("/auth/login/", { body: { phone, password } }).then(accept),
      register: (data) => api<AuthResponse>("/auth/register/", { body: data }).then((r) => r.user),
      logout,
      setUser,
    }),
    [user, loading, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}

/** The logged-in user; only use inside pages behind <RequireAuth>. */
export function useMe(): User {
  const { user } = useAuth();
  if (!user) throw new Error("not logged in");
  return user;
}
