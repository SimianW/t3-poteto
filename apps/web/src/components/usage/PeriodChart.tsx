import { formatPercent } from "@t3tools/shared/usageFormat";
import { T, useLocale } from "gt-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import type { DitherSeries } from "~/lib/ditherPlot";
import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { axisPeriods, focusMask, niceScale, periodAt } from "./periodPlot";
import { UsageDitherPlot } from "./UsageDitherPlot";

const TICK_COUNT = 4;
/** Below this share of the busiest period, the split between series says nothing. */
const QUIET = 0.002;

/** Each period as a full square split between the series, or as their stacked amounts. */
export type PeriodChartView = "share" | "daily";

export interface PeriodSeries {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  /** Names the series in the tooltip, in a 12px box. */
  readonly mark: ReactNode;
  /** One per period. */
  readonly values: readonly number[];
  readonly loading?: boolean;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

function monotoneTangents(points: readonly Point[]): readonly number[] {
  const count = points.length;
  if (count < 2) return [0];

  const slopes: number[] = [];
  for (let index = 0; index < count - 1; index += 1) {
    const dx = (points[index + 1]?.x ?? 0) - (points[index]?.x ?? 0);
    const dy = (points[index + 1]?.y ?? 0) - (points[index]?.y ?? 0);
    slopes.push(dx === 0 ? 0 : dy / dx);
  }

  const tangents: number[] = Array.from({ length: count }, () => 0);
  tangents[0] = slopes[0] ?? 0;
  tangents[count - 1] = slopes[count - 2] ?? 0;
  for (let index = 1; index < count - 1; index += 1) {
    const previous = slopes[index - 1] ?? 0;
    const next = slopes[index] ?? 0;
    tangents[index] = previous * next <= 0 ? 0 : (previous + next) / 2;
  }

  for (let index = 0; index < count - 1; index += 1) {
    const slope = slopes[index] ?? 0;
    if (slope === 0) {
      tangents[index] = 0;
      tangents[index + 1] = 0;
      continue;
    }
    const a = (tangents[index] ?? 0) / slope;
    const b = (tangents[index + 1] ?? 0) / slope;
    const magnitude = a * a + b * b;
    if (magnitude > 9) {
      const scale = 3 / Math.sqrt(magnitude);
      tangents[index] = scale * a * slope;
      tangents[index + 1] = scale * b * slope;
    }
  }

  return tangents;
}

interface CurveSegment {
  readonly from: Point;
  readonly c1: Point;
  readonly c2: Point;
  readonly to: Point;
}

function smoothCurve(points: readonly Point[]): readonly CurveSegment[] {
  if (points.length < 2) return [];
  const tangents = monotoneTangents(points);
  const segments: CurveSegment[] = [];

  for (let index = 0; index < points.length - 1; index += 1) {
    const from = points[index];
    const to = points[index + 1];
    if (from === undefined || to === undefined) continue;
    const dx = to.x - from.x;
    segments.push({
      from,
      c1: { x: from.x + dx / 3, y: from.y + ((tangents[index] ?? 0) * dx) / 3 },
      c2: { x: to.x - dx / 3, y: to.y - ((tangents[index + 1] ?? 0) * dx) / 3 },
      to,
    });
  }
  return segments;
}

/** The curve's height at a position. Control points sit at thirds, so x runs evenly along a segment. */
function curveAt(segments: readonly CurveSegment[], x: number): number {
  const position = x * segments.length;
  const index = Math.min(segments.length - 1, Math.floor(position));
  const segment = segments[index];
  if (segment === undefined) return 0;
  const t = position - index;
  const u = 1 - t;
  return (
    u ** 3 * segment.from.y +
    3 * u * u * t * segment.c1.y +
    3 * u * t * t * segment.c2.y +
    t ** 3 * segment.to.y
  );
}

const PLACEHOLDER_TICKS = Array.from({ length: TICK_COUNT + 1 }, (_, index) => index);

/** Reads a smooth line through the middle of every period, flat before the first and after the last. */
function smoothValues(values: readonly number[]) {
  const curve = smoothCurve(values.map((y, x) => ({ x, y })));
  const last = values.length - 1;
  return (x: number) =>
    curve.length === 0
      ? (values[0] ?? 0)
      : Math.max(0, curveAt(curve, Math.min(1, Math.max(0, (x * values.length - 0.5) / last))));
}

function buildSeries(
  view: PeriodChartView,
  stacked: readonly PeriodSeries[],
  totals: readonly number[],
  max: number,
): readonly Omit<DitherSeries, "strength">[] {
  const count = totals.length;
  const peak = Math.max(...totals, 0);

  if (view === "share") {
    const curves = stacked.map((entry) => smoothValues(entry.values));
    // The amounts are smoothed, then split, so the bands always fill the square exactly.
    const edge = (x: number, upTo: number) => {
      const amounts = curves.map((curve) => curve(x));
      const total = amounts.reduce((sum, amount) => sum + amount, 0);
      if (total <= peak * QUIET) return 0;
      return amounts.slice(0, upTo).reduce((sum, amount) => sum + amount, 0) / total;
    };
    return stacked.map(({ key, color }, index) => ({
      key,
      color,
      base: (x) => edge(x, index),
      top: (x) => edge(x, index + 1),
    }));
  }

  return stacked.map(({ key, color }, index) => {
    const upTo = (x: number, columns: number, end: number) => {
      const period = periodAt(x, columns, count);
      if (period === null || max === 0) return 0;
      return (
        stacked.slice(0, end).reduce((sum, entry) => sum + (entry.values[period] ?? 0), 0) / max
      );
    };
    return {
      key,
      color,
      base: (x, columns) => upTo(x, columns, index),
      top: (x, columns) => upTo(x, columns, index + 1),
    };
  });
}

function PeriodTooltip({
  tooltipRef,
  label,
  index,
  series,
  total,
  pointed,
  format,
}: {
  readonly tooltipRef: React.Ref<HTMLDivElement>;
  readonly label: string;
  readonly index: number;
  readonly series: readonly PeriodSeries[];
  readonly total: number;
  /** The band under the pointer. Its row stands out. */
  readonly pointed: string | null;
  readonly format: (value: number) => string;
}) {
  const locale = useLocale();
  const partial = series.some((entry) => entry.loading);
  return (
    <div
      ref={tooltipRef}
      className="pointer-events-none absolute z-10 bg-popover min-w-36 max-w-full rounded-xl border border-border/50 px-2.5 py-2 text-xs shadow-lg"
      style={{
        left: "var(--usage-tooltip-left, 0px)",
        top: "var(--usage-tooltip-top, 0px)",
      }}
    >
      <div className="mb-1 text-muted-foreground">{label}</div>
      {series.map((entry) => {
        const value = entry.values[index] ?? 0;
        return (
          <div
            key={entry.key}
            className={cn(
              "flex items-center justify-between gap-3",
              pointed !== null && pointed !== entry.key && "opacity-50",
            )}
          >
            <span className="flex items-center gap-1.5 text-foreground">
              {entry.mark}
              {entry.label}
            </span>
            <span
              className={cn(
                "flex gap-2 tabular-nums",
                entry.loading ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {format(value)}
              {series.length > 1 ? (
                <span className="w-9 text-end text-muted-foreground">
                  {total > 0 ? formatPercent(value / total, 0, locale) : "-"}
                </span>
              ) : null}
            </span>
          </div>
        );
      })}
      <div className="mt-1 flex items-center justify-between gap-3 border-t border-border pt-1">
        <span className="text-muted-foreground">
          <T>Total</T>
        </span>
        <span className={cn("tabular-nums", partial ? "text-muted-foreground" : "text-foreground")}>
          {format(total)}
          {series.length > 1 ? <span className="inline-block w-11" /> : null}
        </span>
      </div>
    </div>
  );
}

const FOCUS = "--usage-focus";

/** What the hovered period stands out of. */
function Focusable({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className="absolute inset-0" style={{ maskImage: `var(${FOCUS}, none)` }}>
      {children}
    </div>
  );
}

function Plot({
  periods,
  series,
  totals,
  pointed,
  format,
  formatTooltipPeriod,
  children,
}: {
  readonly periods: readonly string[];
  readonly series: readonly PeriodSeries[];
  readonly totals: readonly number[];
  readonly pointed: string | null;
  readonly format: (value: number) => string;
  readonly formatTooltipPeriod: (period: string) => string;
  readonly children: React.ReactNode;
}) {
  // The pointer's x as a fraction of the plot, so a period change re-derives the hovered bucket.
  const [hover, setHover] = useState<{ fraction: number; width: number } | null>(null);
  const plotRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const hoverPositionRef = useRef<{ x: number; y: number } | null>(null);
  const hoverIndex =
    hover === null || periods.length === 0
      ? null
      : Math.min(periods.length - 1, Math.floor(hover.fraction * periods.length));

  const positionTooltip = () => {
    const plot = plotRef.current;
    const tooltip = tooltipRef.current;
    const hoverPosition = hoverPositionRef.current;
    if (plot === null || tooltip === null || hoverPosition === null) return;

    const gap = 12;
    const tooltipWidth = tooltip.offsetWidth;
    const tooltipHeight = tooltip.offsetHeight;
    const plotWidth = plot.clientWidth;
    const plotHeight = plot.clientHeight;
    const preferredLeft =
      hoverPosition.x + gap + tooltipWidth <= plotWidth
        ? hoverPosition.x + gap
        : hoverPosition.x - gap - tooltipWidth;
    const preferredTop =
      hoverPosition.y + gap + tooltipHeight <= plotHeight
        ? hoverPosition.y + gap
        : hoverPosition.y - gap - tooltipHeight;
    const left = Math.min(Math.max(0, preferredLeft), Math.max(0, plotWidth - tooltipWidth));
    const top = Math.min(Math.max(0, preferredTop), Math.max(0, plotHeight - tooltipHeight));
    plot.style.setProperty("--usage-tooltip-left", `${left}px`);
    plot.style.setProperty("--usage-tooltip-top", `${top}px`);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- positions the hover tooltip through plot CSS variables before paint and on ResizeObserver
  useLayoutEffect(() => {
    if (hoverIndex === null) return;
    positionTooltip();

    const plot = plotRef.current;
    const tooltip = tooltipRef.current;
    if (plot === null || tooltip === null) return;

    return observeResize([plot, tooltip], positionTooltip);
  }, [hoverIndex, positionTooltip]);

  const handleMove = (event: React.MouseEvent<HTMLDivElement>) => {
    const plot = plotRef.current;
    if (plot === null || periods.length === 0) return;
    const bounds = plot.getBoundingClientRect();
    if (bounds.width === 0) return;
    const localX = Math.min(bounds.width, Math.max(0, event.clientX - bounds.left));
    const localY = Math.min(bounds.height, Math.max(0, event.clientY - bounds.top));
    hoverPositionRef.current = { x: localX, y: localY };
    positionTooltip();
    setHover({ fraction: localX / bounds.width, width: bounds.width });
  };

  const hoveredPeriod = hoverIndex === null ? undefined : periods[hoverIndex];

  return (
    <div
      ref={plotRef}
      className="relative flex min-w-0 flex-1 flex-col gap-4"
      style={
        hover === null || hoverIndex === null
          ? undefined
          : ({ [FOCUS]: focusMask(hoverIndex, periods.length, hover.width) } as React.CSSProperties)
      }
      onMouseMove={handleMove}
      onMouseLeave={() => {
        hoverPositionRef.current = null;
        setHover(null);
      }}
    >
      {children}
      {hoverIndex === null || hoveredPeriod === undefined ? null : (
        <PeriodTooltip
          tooltipRef={tooltipRef}
          label={formatTooltipPeriod(hoveredPeriod)}
          index={hoverIndex}
          series={series}
          total={totals[hoverIndex] ?? 0}
          pointed={pointed}
          format={format}
        />
      )}
    </div>
  );
}

export function PeriodChart({
  series,
  periods,
  view: preferredView = "daily",
  header,
  highlighted = null,
  tall = false,
  minStep,
  format,
  formatTicks,
  formatPeriod,
  formatTooltipPeriod = formatPeriod,
  caption,
  periodHeading,
}: {
  /** Largest first: it stands on the baseline. */
  readonly series: readonly PeriodSeries[];
  readonly periods: readonly string[];
  readonly view?: PeriodChartView;
  /** Stands over the plot once there are several series to tell apart. */
  readonly header?: ReactNode;
  /** Dims every other series. */
  readonly highlighted?: string | null;
  /** Grows as far as the list beside it, however long that is. */
  readonly tall?: boolean;
  /** Labels are no finer than this, so smaller steps would repeat one. */
  readonly minStep: number;
  readonly format: (value: number) => string;
  /** Formats axis labels that stand together. */
  readonly formatTicks: (ticks: readonly number[]) => (value: number) => string;
  readonly formatPeriod: (period: string) => string;
  readonly formatTooltipPeriod?: (period: string) => string;
  readonly caption: string;
  readonly periodHeading: string;
}) {
  const locale = useLocale();
  const [pointed, setPointed] = useState<string | null>(null);
  const totals = periods.map((_, index) =>
    series.reduce((sum, entry) => sum + (entry.values[index] ?? 0), 0),
  );
  const stacked = series.filter((entry) => entry.values.some((value) => value > 0));
  const view = stacked.length > 1 ? preferredView : "daily";
  const peak = Math.max(...totals, 0);
  const waiting = peak === 0 && series.some((entry) => entry.loading);
  const scale =
    view === "share"
      ? { max: 1, ticks: [0, 0.25, 0.5, 0.75, 1] }
      : waiting
        ? { max: TICK_COUNT, ticks: PLACEHOLDER_TICKS }
        : niceScale(peak, TICK_COUNT, minStep);
  const strength = ({ key, loading }: PeriodSeries) =>
    (loading ? 0.4 : 1) * (highlighted === null || highlighted === key ? 1 : 0.16);
  // Under the square, how much there was to split: everyone's, or the highlighted one's.
  const strip = stacked.find((entry) => entry.key === highlighted);
  const stripValues = strip?.values ?? totals;
  const stripPeak = Math.max(...stripValues, 0);
  const shapes = buildSeries(view, stacked, totals, scale.max);
  const pointAt = (event: React.MouseEvent<HTMLDivElement>) => {
    const { left, bottom, width, height } = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - left) / width;
    const level = (bottom - event.clientY) / height;
    const band = shapes.findIndex((shape) => level < shape.top(x, width));
    setPointed(stacked[band]?.key ?? null);
  };
  const version = JSON.stringify([
    view,
    periods,
    stacked.map(({ key, color, values, loading }) => [key, color, values, loading]),
    scale.max,
    highlighted,
  ]);
  const formatTick =
    view === "share"
      ? (value: number) => formatPercent(value, 0, locale)
      : formatTicks(scale.ticks);

  return (
    <div className="@container/usage-chart flex h-full flex-col gap-1">
      {header && stacked.length > 1 ? header : null}
      {/* Grows with a longer list beside it, so both end on one line. */}
      <div className={cn("flex min-h-64 flex-1 gap-2", !tall && "max-h-96")}>
        <div aria-hidden className="flex w-12 shrink-0 flex-col gap-4">
          <div className="relative flex-1">
            {waiting
              ? null
              : scale.ticks.map((tick) => (
                  <span
                    key={tick}
                    className="absolute right-0 -translate-y-1/2 text-2xs text-muted-foreground tabular-nums"
                    style={{ top: `${scale.max === 0 ? 100 : (1 - tick / scale.max) * 100}%` }}
                  >
                    {tick === 0 ? "0" : formatTick(tick)}
                  </span>
                ))}
          </div>
          {view === "share" ? (
            <div className="flex h-12 items-start justify-end text-2xs text-muted-foreground tabular-nums">
              {formatTicks([Math.round(stripPeak)])(stripPeak)}
            </div>
          ) : null}
        </div>

        <Plot
          periods={periods}
          series={series}
          totals={totals}
          pointed={pointed}
          format={format}
          formatTooltipPeriod={formatTooltipPeriod}
        >
          <div
            className="relative min-h-0 flex-1"
            onMouseMove={view === "share" ? pointAt : undefined}
            onMouseLeave={() => setPointed(null)}
          >
            {view === "daily"
              ? scale.ticks.map((tick) => (
                  <div
                    key={tick}
                    aria-hidden
                    className="absolute inset-x-0 border-t border-border"
                    style={{ top: `${scale.max === 0 ? 100 : (1 - tick / scale.max) * 100}%` }}
                  />
                ))
              : null}
            <Focusable>
              <UsageDitherPlot
                version={version}
                series={shapes.map((shape, index) => ({
                  ...shape,
                  strength: strength(stacked[index]!),
                }))}
              />
            </Focusable>
          </div>
          {view === "share" ? (
            <div className="relative h-12 border-b border-border">
              <Focusable>
                <UsageDitherPlot
                  version={version}
                  series={[
                    {
                      key: "total",
                      color: strip?.color ?? "var(--muted-foreground)",
                      top: (x, plotColumns) => {
                        const period = periodAt(x, plotColumns, periods.length);
                        return period === null || stripPeak === 0
                          ? 0
                          : (stripValues[period] ?? 0) / stripPeak;
                      },
                    },
                  ]}
                />
              </Focusable>
            </div>
          ) : null}
        </Plot>
      </div>

      <div aria-hidden className="relative ms-14 h-4 text-2xs text-muted-foreground">
        {axisPeriods(periods).map(({ period, back, at, isLast }) => (
          <span
            key={period}
            className={cn(
              "absolute top-0 whitespace-nowrap",
              isLast ? "-translate-x-full" : "-translate-x-1/2",
              back % 2 === 1 && "hidden @xl/usage-chart:block",
            )}
            style={{ left: `${at * 100}%` }}
          >
            {formatPeriod(period)}
          </span>
        ))}
      </div>

      {/* The plot and its axes are hover-only; this carries the same figures for screen readers.
          sr-only sits on a wrapper: Firefox does not clip a table's caption by the table's own box. */}
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{periodHeading}</th>
              {series.map((entry) => (
                <th key={entry.key} scope="col">
                  {entry.label}
                </th>
              ))}
              {series.length > 1 ? (
                <th scope="col">
                  <T>Total</T>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {periods.map((period, index) => (
              <tr key={period}>
                <th scope="row">{formatTooltipPeriod(period)}</th>
                {series.map((entry) => (
                  <td key={entry.key}>{format(entry.values[index] ?? 0)}</td>
                ))}
                {series.length > 1 ? <td>{format(totals[index] ?? 0)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
