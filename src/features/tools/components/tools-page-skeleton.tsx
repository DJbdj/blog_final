import { Skeleton } from "@/components/ui/skeleton";
import "./tools-page.css";

export function ToolsPageSkeleton() {
  return (
    <section className="tools-page fuwari-card-base fuwari-card-panel">
      <div className="space-y-3 pb-6 border-b border-border/50">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-9 w-36 rounded-lg" />
          <Skeleton className="h-10 w-24 rounded-xl" />
        </div>
        <Skeleton className="h-5 w-80 max-w-full rounded-md" />
      </div>
      <div className="flex gap-2.5 py-4">
        <Skeleton className="h-10 w-44 rounded-xl" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    </section>
  );
}
