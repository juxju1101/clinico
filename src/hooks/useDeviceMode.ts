"use client";

import { useSyncExternalStore } from "react";

export type DeviceMode = "mobile" | "desktop";

const MOBILE_QUERY = "(max-width: 767px), (pointer: coarse) and (max-width: 1024px)";
const MOBILE_UA_REGEX =
  /Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i;

function isMobileClient(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia(MOBILE_QUERY).matches) return true;
  if (
    typeof navigator !== "undefined" &&
    MOBILE_UA_REGEX.test(navigator.userAgent) &&
    window.innerWidth <= 1024
  ) {
    return true;
  }
  return false;
}

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mql = window.matchMedia(MOBILE_QUERY);
  mql.addEventListener("change", callback);
  window.addEventListener("resize", callback);
  return () => {
    mql.removeEventListener("change", callback);
    window.removeEventListener("resize", callback);
  };
}

function getSnapshot(): DeviceMode {
  return isMobileClient() ? "mobile" : "desktop";
}

function getServerSnapshot(): DeviceMode {
  return "desktop";
}

export function useDeviceMode(): DeviceMode {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
