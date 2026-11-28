"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import type {
  AccountUser,
  LoginInput,
  ProfileUpdateInput,
  SignupInput,
} from "@/lib/auth-validation";
import {
  clearGuestSessions,
  getGuestSessionsForImport,
  hydrateAccountSessions,
  setSessionStorageMode,
  type StoredChatSession,
} from "@/lib/chat-sessions";
import { AuthModal } from "@/components/auth/AuthModal";

export type AuthModalMode = "login" | "signup";

export interface AuthContextValue {
  user: AccountUser | null;
  isLoading: boolean;
  login: (
    input: LoginInput & { importGuestSessions?: boolean }
  ) => Promise<AccountUser>;
  signup: (
    input: SignupInput & { importGuestSessions?: boolean }
  ) => Promise<AccountUser>;
  logout: () => Promise<void>;
  updateProfile: (input: ProfileUpdateInput) => Promise<AccountUser>;
  openAuthModal: (mode?: AuthModalMode) => void;
  closeAuthModal: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const FALLBACK_AUTH_CONTEXT: AuthContextValue = {
  user: null,
  isLoading: false,
  login: async () => {
    throw new Error("AuthProvider is not mounted.");
  },
  signup: async () => {
    throw new Error("AuthProvider is not mounted.");
  },
  logout: async () => {},
  updateProfile: async () => {
    throw new Error("AuthProvider is not mounted.");
  },
  openAuthModal: () => {},
  closeAuthModal: () => {},
};

async function fetchAccountSessions(): Promise<StoredChatSession[]> {
  const res = await fetch("/api/account/sessions", { cache: "no-store" });
  if (!res.ok) return [];
  const data = (await res.json()) as { sessions?: StoredChatSession[] };
  return Array.isArray(data.sessions) ? data.sessions : [];
}

async function importAndHydrateSessions(
  shouldImport: boolean
): Promise<void> {
  const guestSessions = shouldImport ? getGuestSessionsForImport() : [];
  if (guestSessions.length > 0) {
    const res = await fetch("/api/account/sessions/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessions: guestSessions }),
    });
    if (res.ok) {
      clearGuestSessions();
      const data = (await res.json()) as { sessions?: StoredChatSession[] };
      hydrateAccountSessions(Array.isArray(data.sessions) ? data.sessions : []);
      return;
    }
  }
  const sessions = await fetchAccountSessions();
  hydrateAccountSessions(sessions);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<AccountUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<AuthModalMode>("login");

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        const data = (await res.json()) as { user?: AccountUser | null };
        if (cancelled) return;
        const currentUser = data.user ?? null;
        setUser(currentUser);
        if (currentUser) {
          setSessionStorageMode("account");
          const sessions = await fetchAccountSessions();
          if (!cancelled) {
            hydrateAccountSessions(sessions);
          }
        } else {
          setSessionStorageMode("guest");
        }
      } catch {
        if (!cancelled) {
          setUser(null);
          setSessionStorageMode("guest");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isLoading || user || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const authParam = params.get("auth");
    if (authParam !== "login" && authParam !== "signup") return;

    params.delete("auth");
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setModalMode(authParam);
      setModalOpen(true);
    });
    return () => {
      cancelled = true;
    };
  }, [isLoading, user, pathname]);

  const login = useCallback(
    async ({
      username,
      password,
      importGuestSessions = true,
    }: LoginInput & { importGuestSessions?: boolean }) => {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json().catch(() => null)) as {
        user?: AccountUser;
        error?: string;
      } | null;
      if (!res.ok || !data?.user) {
        throw new Error(data?.error ?? "Unable to log in.");
      }

      setUser(data.user);
      setSessionStorageMode("account");
      await importAndHydrateSessions(importGuestSessions);
      return data.user;
    },
    []
  );

  const signup = useCallback(
    async ({
      username,
      password,
      confirmPassword,
      importGuestSessions = true,
    }: SignupInput & { importGuestSessions?: boolean }) => {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, confirmPassword }),
      });
      const data = (await res.json().catch(() => null)) as {
        user?: AccountUser;
        error?: string;
      } | null;
      if (!res.ok || !data?.user) {
        throw new Error(data?.error ?? "Unable to create account.");
      }

      setUser(data.user);
      setSessionStorageMode("account");
      await importAndHydrateSessions(importGuestSessions);
      return data.user;
    },
    []
  );

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    setSessionStorageMode("guest");
  }, []);

  const updateProfile = useCallback(async (input: ProfileUpdateInput) => {
    const res = await fetch("/api/account/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => null)) as {
      user?: AccountUser;
      error?: string;
    } | null;
    if (!res.ok || !data?.user) {
      throw new Error(data?.error ?? "Failed to update profile.");
    }
    setUser(data.user);
    return data.user;
  }, []);

  const openAuthModal = useCallback((mode: AuthModalMode = "login") => {
    setModalMode(mode);
    setModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setModalOpen(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      login,
      signup,
      logout,
      updateProfile,
      openAuthModal,
      closeAuthModal,
    }),
    [
      user,
      isLoading,
      login,
      signup,
      logout,
      updateProfile,
      openAuthModal,
      closeAuthModal,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      <AuthModal
        key={`${modalOpen ? "open" : "closed"}-${modalMode}`}
        open={modalOpen}
        mode={modalMode}
        onModeChange={setModalMode}
        onClose={closeAuthModal}
      />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext) ?? FALLBACK_AUTH_CONTEXT;
}
