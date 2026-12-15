"use client";
import { useSyncExternalStore } from "react";
export const subscribe = (callback: () => void) => {
  window.addEventListener("storage", callback);
  window.addEventListener("pom-preferences", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("pom-preferences", callback);
  };
};
export const serverReady = () => false;
export const browserReady = () => true;
export function usePreference(key: string, fallback: string) {
  const value = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key) ?? fallback,
    () => fallback,
  );
  return [
    value,
    (next: string) => {
      localStorage.setItem(key, next);
      window.dispatchEvent(new Event("pom-preferences"));
    },
  ] as const;
}
