"use client";

import { useCallback, useMemo } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import type { UserProfile, UserProfileInput } from "@/lib/user-profile";

export interface UseUserProfileResult {
  profile: UserProfile | null;
  hasProfile: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  saveProfile: (input: UserProfileInput) => Promise<UserProfile>;
}

export function useUserProfile(): UseUserProfileResult {
  const { user, isLoading, updateProfile } = useAuth();

  const profile = useMemo<UserProfile | null>(() => {
    if (!user) return null;
    return {
      username: user.username,
      bio: user.bio,
      semester: user.semester,
      university: user.university,
      updatedAt: user.updatedAt,
    };
  }, [user]);

  const saveProfile = useCallback(
    async (input: UserProfileInput): Promise<UserProfile> => {
      const updated = await updateProfile(input);
      return {
        username: updated.username,
        bio: updated.bio,
        semester: updated.semester,
        university: updated.university,
        updatedAt: updated.updatedAt,
      };
    },
    [updateProfile]
  );

  return {
    profile,
    hasProfile: profile !== null,
    isAuthenticated: user !== null,
    isLoading,
    saveProfile,
  };
}
