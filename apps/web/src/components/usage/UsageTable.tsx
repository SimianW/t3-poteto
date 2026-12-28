import { formatPercent } from "@t3tools/shared/usageFormat";
import { ChevronDownIcon } from "lucide-react";
import { useGT, useLocale } from "gt-react";
import { useState, type ReactNode } from "react";

import { UsageMeter } from "../chat/UsageMeter";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** A row's name, whose click target is the whole row. The tooltip gives a cut-off name in full. */
export function UsageRowButton({
  mark,
  name,
  onClick,
}: {
  readonly mark: ReactNode;
  readonly name: string;
  readonly onClick: () => void;
}) {
  const [cutOff, setCutOff] = useState(false);
  return (
    <SharedTooltipTrigger
      render={
        <button
          type="button"
          onClick={onClick}
          className="flex max-w-full items-center gap-2 pr-3 text-left text-foreground outline-none after:absolute after:-inset-x-2 after:inset-y-0 @4xl/usage-page:pr-8"
        />
      }
      label={name}
      align="start"
      disabled={!cutOff}
    >
      {mark}
      <span
        ref={(label) => {
          if (label === null) return;
          return observeResize(label, () => setCutOff(label.scrollWidth > label.clientWidth));
        }}
        className="truncate"
      >
        {name}
      </span>
    </SharedTooltipTrigger>
  );
}

/** A piece of the chart on its side: its dithered fill, its line at the tip, then the share. */
export function UsageRowShare({
  share,
  peak,
  color,
}: {
  readonly share: number;
  /** The largest share, which gets the longest bar. */
  readonly peak: number;
  readonly color: string;
}) {
  const locale = useLocale();
  return (
    <div className="flex items-center justify-end gap-2 @xl/usage-page:justify-start">
      {share > 0 ? (
        <span
          aria-hidden
          className="relative hidden h-2.5 shrink-0 rounded-xs @xl/usage-page:block"
          style={{ color, width: `max(2px, calc(min(100% - 4rem, 300px) * ${share / peak}))` }}
        >
          <UsageMeter fill={100} />
        </span>
      ) : null}
      {formatPercent(share, undefined, locale)}
    </div>
  );
}

/** Stands below the table: a cell spanning columns a narrow page hides would bring them back. */
export function UsageShowMore({
  count,
  expanded,
  onToggle,
}: {
  readonly count: number;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}) {
  const gt = useGT();
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onToggle}
      className="relative isolate flex h-10 w-full items-center gap-2 border-b border-border/50 text-sm text-muted-foreground outline-none before:absolute before:-inset-x-2 before:inset-y-0 before:-z-10 before:rounded-md before:transition-colors hover:before:bg-muted/50 focus-visible:before:ring-2 focus-visible:before:ring-ring focus-visible:before:ring-inset"
    >
      <ChevronDownIcon aria-hidden className={cn("size-4", expanded && "rotate-180")} />
      {expanded ? gt`Show less` : gt`Show ${{ count }} more`}
    </button>
  );
}
