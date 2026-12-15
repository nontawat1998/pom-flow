import { Skeleton } from "./skeleton";
import { cn } from "@/lib/utils";
export function LoadingState({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="status" className={cn("grid gap-3 py-6", className)}>
      <span className="text-sm text-muted-foreground">{children}</span>
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  );
}
