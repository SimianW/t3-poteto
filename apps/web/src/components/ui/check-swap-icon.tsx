import { CheckIcon, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { useChangedSinceMount } from "~/hooks/useChangedSinceMount";
import { cn } from "~/lib/utils";

/**
 * Shows `icon`, or a check in its place once something is done, such as copied. The check draws in
 * when `checked` turns on, never when it mounts that way.
 */
export function CheckSwapIcon({
  checked,
  icon: Icon,
  className,
  tone,
}: {
  readonly checked: boolean;
  readonly icon: LucideIcon;
  readonly className?: string;
  /** The check's color, the text's own when left out. */
  readonly tone?: "primary" | "success";
}) {
  const swapped = useChangedSinceMount(checked);
  if (!checked) {
    return <Icon aria-hidden className={cn(className, swapped && "animate-swap-in")} />;
  }
  const checkClassName = cn(
    className,
    tone === "primary" && "text-primary",
    tone === "success" && "text-success",
  );
  return swapped ? (
    <DrawnCheck className={checkClassName} />
  ) : (
    <CheckIcon aria-hidden className={checkClassName} />
  );
}

/** CheckIcon's line as a stroke, from its short leg to its long one, until it is drawn. */
function DrawnCheck({ className }: { readonly className: string }) {
  const [drawn, setDrawn] = useState(false);
  if (drawn) return <CheckIcon aria-hidden className={className} />;
  return (
    <svg
      aria-hidden
      className={className}
      width={24}
      height={24}
      viewBox="0 0 16 16"
      fill="none"
      overflow="visible"
      onAnimationEnd={() => setDrawn(true)}
    >
      <path
        d="M2.5 8.5 6.5 12.5 13.5 3.5"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={12}
        strokeDasharray={12}
        className="motion-safe:animate-check-draw motion-reduce:animate-swap-in"
      />
    </svg>
  );
}
