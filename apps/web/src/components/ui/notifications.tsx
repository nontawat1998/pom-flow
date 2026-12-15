"use client";
import { Check, X, Clock } from "@/components/ui/material-icons";
import { Toaster, toast } from "sonner";
import { notificationMessages } from "@/i18n/notification-messages";
import { businessError } from "@/features/business/helpers";
import type { Locale } from "@pom/shared";
import { useEffect } from "react";
export function Notifications() {
  useEffect(() => {
    const notify = (event: Event) => {
      const { message, error } = (
        event as CustomEvent<{ message: string; error?: boolean }>
      ).detail;
      if (error) toast.error(message);
      else toast.success(message);
    };
    const apiStatus = (event: Event) => {
      const {
        path,
        error,
        method,
        action: command,
      } = (
        event as CustomEvent<{
          path: string;
          error?: unknown;
          method?: string;
          action?: string;
        }>
      ).detail;
      const stored = localStorage.getItem("pom.locale"),
        locale: Locale = stored === "en" || stored === "zh-CN" ? stored : "th";
      const t = notificationMessages[locale];
      if (error) {
        toast.error(businessError(error, locale));
        return;
      }
      const action = (command ?? path.split("/").at(-1)) as keyof typeof t;
      const message =
        action in t
          ? t[action]
          : method === "DELETE"
            ? t.delete
            : method === "PATCH"
              ? t.saved
              : path.endsWith("/documents")
                ? t.created
                : t.saved;
      toast.success(message);
    };
    window.addEventListener("pom-api-status", apiStatus);
    window.addEventListener("pom-notify", notify);
    return () => {
      window.removeEventListener("pom-notify", notify);
      window.removeEventListener("pom-api-status", apiStatus);
    };
  }, []);
  return (
    <Toaster
      icons={{
        success: <Check size={18} />,
        error: <X size={18} />,
        warning: <Clock size={18} />,
      }}
      position="top-right"
      duration={5000}
      richColors
      closeButton
      toastOptions={{ style: { fontFamily: "var(--font-sans)" } }}
    />
  );
}
export function notify(message: string, error = false) {
  window.dispatchEvent(
    new CustomEvent("pom-notify", { detail: { message, error } }),
  );
}
