import { cn } from "../../lib/utils";

/** Stands where a provider has its logo, and keys the chart. */
export function RepositoryMark({
  color,
  className,
}: {
  readonly color: string;
  readonly className: string;
}) {
  return (
    <span aria-hidden className={cn("flex shrink-0 items-center justify-center", className)}>
      <span className="size-2.5 rounded-xs" style={{ backgroundColor: color }} />
    </span>
  );
}
