"use client";
import { useState, useCallback } from "react";
import { SelectPortalContext, SelectDismissContext } from "./select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "./dialog";
import { Button } from "./button";
import { X } from "@/components/ui/material-icons";
export function AppDialog({
  open,
  onOpenChange,
  title,
  description,
  close,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  close: string;
  children: React.ReactNode;
}) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [dismissSelect, setDismissSelect] = useState<(() => void) | null>(null);
  const registerDismiss = useCallback(
    (dismiss: (() => void) | null) => setDismissSelect(() => dismiss),
    [],
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={setContainer}
        onEscapeKeyDown={(event) => {
          if (dismissSelect) {
            event.preventDefault();
            dismissSelect();
          }
        }}
        showCloseButton={false}
        className="app-dialog flex max-h-[90dvh] flex-col gap-0 overflow-auto bg-card p-0 sm:max-w-3xl"
        {...(!description ? { "aria-describedby": undefined } : {})}
      >
        <DialogHeader className="dialog-heading sticky top-0 z-10 flex-row items-start justify-between gap-4 border-b bg-card px-6 py-5 text-left">
          <div className="min-w-0 space-y-2">
            <DialogTitle className="text-xl leading-7">{title}</DialogTitle>
            {description && (
              <DialogDescription>{description}</DialogDescription>
            )}
          </div>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={close}
            >
              <X />
            </Button>
          </DialogClose>
        </DialogHeader>
        <SelectPortalContext.Provider value={container}>
          <SelectDismissContext.Provider value={registerDismiss}>
            <div className="dialog-body px-6 py-5">{children}</div>
          </SelectDismissContext.Provider>
        </SelectPortalContext.Provider>
      </DialogContent>
    </Dialog>
  );
}
