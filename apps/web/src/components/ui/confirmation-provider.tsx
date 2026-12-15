"use client";
import { createContext, useCallback, useContext, useState } from "react";
import type { Locale } from "@pom/shared";
import { businessMessages } from "@/i18n/business-messages";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "./alert-dialog";
type Request = {
  message: string;
  locale: Locale;
  resolve: (confirmed: boolean) => void;
};
const Context = createContext<
  ((message: string, locale: Locale) => Promise<boolean>) | null
>(null);
export function ConfirmationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [request, setRequest] = useState<Request | null>(null);
  const confirm = useCallback(
    (message: string, locale: Locale) =>
      new Promise<boolean>((resolve) =>
        setRequest({ message, locale, resolve }),
      ),
    [],
  );
  const finish = (confirmed: boolean) => {
    request?.resolve(confirmed);
    setRequest(null);
  };
  const t = businessMessages[request?.locale ?? "th"];
  return (
    <Context.Provider value={confirm}>
      {children}
      <AlertDialog
        open={!!request}
        onOpenChange={(open) => {
          if (!open) finish(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{request?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => finish(false)}>
              {t.cancel}
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => finish(true)}>
              {t.confirmAction}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Context.Provider>
  );
}
export function useConfirm(locale: Locale) {
  const confirm = useContext(Context);
  if (!confirm) throw Error("ConfirmationProvider is required");
  return (message: string) => confirm(message, locale);
}
