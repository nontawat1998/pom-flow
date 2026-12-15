"use client";
import { Sidebar, SidebarProvider } from "./sidebar";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "./sheet";
import { useIsMobile } from "@/hooks/use-mobile";
export function AppSidebar({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
}) {
  const mobile = useIsMobile();
  const content = (
    <Sidebar
      collapsible="none"
      className="sidebar sidebar-panel"
      aria-label={title}
    >
      {children}
    </Sidebar>
  );
  return (
    <SidebarProvider
      className="contents"
      style={{ "--sidebar-width": "260px" } as React.CSSProperties}
    >
      {mobile ? (
        <Sheet open={open} onOpenChange={onOpenChange}>
          <SheetContent
            side="left"
            showCloseButton={false}
            className="w-[min(300px,90vw)] gap-0 p-0"
          >
            <SheetHeader className="sr-only">
              <SheetTitle>{title}</SheetTitle>
            </SheetHeader>
            {content}
          </SheetContent>
        </Sheet>
      ) : (
        content
      )}
    </SidebarProvider>
  );
}
