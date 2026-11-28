"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth, type AuthModalMode } from "@/components/auth/AuthProvider";

/**
 * Guards client routes that require an authenticated account.
 * Redirects unauthenticated visitors to `/?auth=<mode>` and opens the auth modal.
 */
export function useRequireAuth(mode: AuthModalMode = "login") {
  const router = useRouter();
  const { user, isLoading, openAuthModal } = useAuth();

  useEffect(() => {
    if (!isLoading && !user) {
      openAuthModal(mode);
      router.replace(`/?auth=${mode}`);
    }
  }, [isLoading, user, openAuthModal, router, mode]);

  return { user, isLoading, isAuthorized: !isLoading && Boolean(user) };
}
