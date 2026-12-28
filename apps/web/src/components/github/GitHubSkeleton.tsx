import { useGT } from "gt-react";

import { cn } from "~/lib/utils";
import { Skeleton } from "../ui/skeleton";
import { USAGE_GRID } from "../usage/usageLayout";
import { BreakdownSkeleton, ShareRowSkeleton, SummarySkeleton } from "../usage/UsageSkeleton";
import type { GitHubActivityTab } from "./gitHubActivity.logic";

/** The page's own grid and heights, so nothing moves when the figures arrive. */
export function GitHubSkeleton({ tab }: { readonly tab: GitHubActivityTab }) {
  const gt = useGT();
  return (
    <div className="flex flex-col gap-10">
      <SummarySkeleton items={6} tall />
      <section className={USAGE_GRID}>
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-medium text-foreground">{gt`Calendar`}</h2>
          <span className="flex h-4 items-center">
            <Skeleton className="h-3 w-32" />
          </span>
        </div>
        <div className="pt-5">
          <Skeleton
            className={cn("aspect-22/7 @lg/usage-page:aspect-36/7 @2xl/usage-page:aspect-53/7")}
          />
        </div>
      </section>
      <section className="flex flex-col gap-8">
        {tab === "all" ? <ShareRowSkeleton label={gt`By type`} legend="h-9" /> : null}
        <ShareRowSkeleton label={gt`By language`} legend="h-9" />
      </section>
      <BreakdownSkeleton />
    </div>
  );
}
