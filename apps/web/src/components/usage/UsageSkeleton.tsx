import { T, useGT } from "gt-react";

import { cn } from "~/lib/utils";
import { Skeleton } from "../ui/skeleton";
import { USAGE_GRID } from "./usageLayout";

const rows = (count: number) => Array.from({ length: count }, (_, row) => row);

/** The page's own grid and heights, so nothing moves when the figures arrive. */
export function UsageSkeleton() {
  const gt = useGT();
  return (
    <div className="flex flex-col gap-10">
      <SummarySkeleton items={2} />

      <section className="flex flex-col gap-8">
        {/* On a narrow page the two legends wrap to three lines and two. */}
        <ShareRowSkeleton label={gt`Tokens by type`} legend="h-14" detail />
        <ShareRowSkeleton label={gt`Cost by type`} legend="h-9" />
      </section>

      <BreakdownSkeleton />
    </div>
  );
}

export function SummarySkeleton({
  items,
  tall = false,
}: {
  readonly items: number;
  /** As in `PeriodChart`. */
  readonly tall?: boolean;
}) {
  return (
    <section className={cn(USAGE_GRID, "gap-y-8")}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-8 w-44" />
          <span className="flex h-4 items-center">
            <Skeleton className="h-3 w-40" />
          </span>
          <span className="flex h-4 items-center">
            <Skeleton className="h-3 w-44" />
          </span>
        </div>
        <div className="flex flex-col @4xl/usage-page:mt-auto @4xl/usage-page:mb-2">
          {rows(items).map((row) => (
            <div key={row} className="flex h-15.5 items-center gap-2">
              <Skeleton shape="pill" className="size-4" />
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="ms-auto h-3.5 w-18" />
            </div>
          ))}
        </div>
      </div>
      <div
        className={cn("ms-14 h-57 min-w-0 @4xl/usage-page:ms-0", tall && "@4xl/usage-page:h-auto")}
      >
        <Skeleton className={cn("h-52", tall && "@4xl/usage-page:h-[calc(100%-1.25rem)]")} />
      </div>
    </section>
  );
}

export function ShareRowSkeleton({
  label,
  legend,
  detail = false,
}: {
  readonly label: string;
  /** The legend's height on a narrow page, where it wraps. */
  readonly legend: string;
  readonly detail?: boolean;
}) {
  return (
    <div className={USAGE_GRID}>
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium text-foreground">{label}</h2>
        {detail ? (
          <span className="flex h-4 items-center">
            <Skeleton className="h-3 w-48" />
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-2.5 @4xl/usage-page:pt-1.5">
        <Skeleton className="h-2" />
        <span className={cn("flex items-center @4xl/usage-page:h-4", legend)}>
          <Skeleton className="h-3 w-full max-w-lg" />
        </span>
      </div>
    </div>
  );
}

export function BreakdownSkeleton() {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex h-7 items-center">
        <h2 className="text-sm font-medium text-foreground">
          <T>Breakdown</T>
        </h2>
      </div>
      <div>
        <div className="h-9 border-b border-border" />
        {rows(6).map((row) => (
          <div key={row} className="flex h-10 items-center gap-2 border-b border-border/50">
            <Skeleton shape="pill" className="size-4" />
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="ms-auto h-3.5 w-28" />
          </div>
        ))}
      </div>
    </section>
  );
}
