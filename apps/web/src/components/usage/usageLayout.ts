import { cn } from "~/lib/utils";

/**
 * The page's one grid: names and figures on the left, and everything drawn (plot, share bars, limit
 * meters) starting on the same line at 22.5rem. The 4.5rem gap holds the plot's axis labels.
 */
export const USAGE_GRID = "grid gap-x-18 gap-y-4 @4xl/usage-page:grid-cols-[18rem_minmax(0,1fr)]";

export function figureClass(loading: boolean) {
  return cn("transition-opacity", loading && "opacity-40 delay-150");
}

export const USAGE_ROW =
  "group/row relative isolate h-10 border-b border-border/50 text-right whitespace-nowrap text-muted-foreground tabular-nums";
/**
 * The row's first cell. Text starts on the page's edge, so the row's hover fill reaches a little past
 * it. The fill hangs off a cell because a row's own pseudo-element would take a column.
 */
export const USAGE_FIRST_CELL =
  "text-left before:absolute before:-inset-x-2 before:inset-y-0 before:-z-10 before:rounded-md before:transition-colors group-hover/row:before:bg-muted/50 group-has-focus-visible/row:before:ring-2 group-has-focus-visible/row:before:ring-ring group-has-focus-visible/row:before:ring-inset";
export const USAGE_HEAD = "h-9 border-b border-border text-right text-xs text-muted-foreground";
/** The first column ends where the page's drawings begin. */
export const USAGE_NAME_COLUMN = "text-left font-normal @4xl/usage-page:w-90";

/** For columns a narrow page drops. */
export const USAGE_WIDE_CELL = "hidden @xl/usage-page:table-cell";
