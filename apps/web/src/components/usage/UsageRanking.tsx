import { PinIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { figureClass } from "./usageLayout";

export interface RankedItem<Key extends string> {
  readonly key: Key;
  readonly mark: ReactNode;
  readonly label: string;
  /** Keys the chart, for a mark that does not carry the chart's color. */
  readonly swatch?: string | undefined;
  readonly figure: string;
  readonly detail: string;
  readonly share: string;
  readonly loading?: boolean;
  /** Holds its place without figures until the first ones arrive. */
  readonly awaitingData?: boolean;
}

/** The item that stands out of the rest: the pinned one, or the one pointed at. */
export function useRankingHighlight<Key extends string>(keys: readonly Key[], pinned: Key | null) {
  const [pointed, setPointed] = useState<Key | null>(null);
  const front = pinned && keys.includes(pinned) ? pinned : pointed;
  // One item has nothing to stand out from.
  const highlighted = front !== null && keys.length > 1 && keys.includes(front) ? front : null;
  return { highlighted, setPointed };
}

/** The chart's key and its figures: hover an item to highlight it, click to pin it. */
export function UsageRanking<Key extends string>({
  items,
  pinned,
  setPinned,
  highlighted,
  setPointed,
}: {
  readonly items: readonly RankedItem<Key>[];
  readonly pinned: Key | null;
  readonly setPinned: (key: Key | null) => void;
  readonly highlighted: Key | null;
  readonly setPointed: (key: Key | null) => void;
}) {
  return (
    // The last row ends on the plot's baseline.
    <ul
      className={cn(
        "-mx-2 flex flex-col @4xl/usage-page:mb-2",
        items.length > 1 && "@4xl/usage-page:mt-auto",
      )}
    >
      {items.map(({ key, loading = false, awaitingData = false, ...item }) => {
        const detailClass = cn(
          "text-xs text-muted-foreground tabular-nums",
          figureClass(loading),
          awaitingData && "invisible",
        );
        return (
          <li key={key}>
            <button
              type="button"
              aria-pressed={pinned === key}
              disabled={items.length < 2}
              onClick={() => {
                setPointed(null);
                setPinned(pinned === key ? null : key);
              }}
              onPointerEnter={(event) => {
                if (pinned === null && event.pointerType === "mouse") setPointed(key);
              }}
              onPointerLeave={() => setPointed(null)}
              onFocus={(event) => {
                if (pinned === null && event.currentTarget.matches(":focus-visible"))
                  setPointed(key);
              }}
              onBlur={() => setPointed(null)}
              className={cn(
                "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 rounded-md px-2 py-3 text-start enabled:cursor-pointer transition-[opacity,background-color] enabled:hover:bg-muted/50 aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-border outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                highlighted !== null && highlighted !== key && "opacity-50",
              )}
            >
              {item.mark}
              <span className="flex min-w-0 items-center gap-2 pe-2 text-sm text-foreground">
                <span className="truncate">{item.label}</span>
                {pinned === key ? <PinIcon aria-hidden className="size-3 shrink-0" /> : null}
                {item.swatch === undefined ? null : (
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-xs"
                    style={{ backgroundColor: item.swatch }}
                  />
                )}
              </span>
              <span
                className={cn(
                  "text-end text-sm font-medium text-foreground tabular-nums",
                  figureClass(loading),
                )}
              >
                {awaitingData ? "-" : item.figure}
              </span>
              <span className={cn("col-start-2", detailClass)}>{item.detail}</span>
              <span className={cn("text-end", detailClass)}>{item.share}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
