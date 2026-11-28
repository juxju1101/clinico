"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  clearUserProfile,
  getUserProfileServerSnapshot,
  getUserProfileSnapshot,
  saveUserProfile,
  subscribeUserProfile,
  type UserProfile,
  type UserProfileInput,
} from "@/lib/user-profile";

export interface UseUserProfileResult {
  profile: UserProfile | null;
  hasProfile: boolean;
  saveProfile: (input: UserProfileInput) => UserProfile;
  clearProfile: () => void;
}

export function useUserProfile(): UseUserProfileResult {
  const profile = useSyncExternalStore(
    subscribeUserProfile,
    getUserProfileSnapshot,
    getUserProfileServerSnapshot
  );

  const saveProfile = useCallback((input: UserProfileInput) => {
    return saveUserProfile(input);
  }, []);

  const handleClearProfile = useCallback(() => {
    clearUserProfile();
  }, []);

  return {
    profile,
    hasProfile: profile !== null,
    saveProfile,
    clearProfile: handleClearProfile,
  };
}
