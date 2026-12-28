import type { UsageProviderKind } from "@t3tools/contracts/usage";
import { useGT, useLocale, useMessages } from "gt-react";

import type { DailyTotals, HourlyTotals } from "@t3tools/shared/usageMerge";
import {
  formatDayShort,
  formatHourShort,
  formatTokens,
  formatUsd,
} from "@t3tools/shared/usageFormat";
import { formatRelativeHourShort } from "@t3tools/shared/usageFormatCopy";
import { PeriodChart } from "./PeriodChart";
import { UsageProviderMark } from "./UsageProviderMark";
import { PROVIDER_PRESENTATION } from "./usageProviders";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import type { UsageChartView } from "./usagePagePreferences";

const NONE_LOADING: ReadonlySet<UsageProviderKind> = new Set();

export type UsageChartMetric = "tokens" | "cost";

interface UsageProviderChartProps {
  readonly providers: readonly UsageProviderKind[];
  readonly view?: UsageChartView;
  /** Shows the switch between views. Only several providers have a split to show. */
  readonly onViewChange?: (view: UsageChartView) => void;
  /** Dims every other provider. */
  readonly highlighted?: UsageProviderKind | null;
  readonly loadingProviders?: ReadonlySet<UsageProviderKind>;
  readonly days: readonly string[];
  readonly daily: readonly DailyTotals[];
  readonly hours: readonly string[];
  readonly hourly: readonly HourlyTotals[];
  readonly metric: UsageChartMetric;
  readonly referenceTime: string | undefined;
  readonly resolution: "day" | "hour";
  readonly timeZone: string;
  readonly hour12: boolean;
}

function valueFor(
  totals: DailyTotals | HourlyTotals | undefined,
  provider: UsageProviderKind,
  metric: UsageChartMetric,
): number {
  const entry = totals?.byProvider.get(provider);
  if (entry === undefined) return 0;
  return metric === "tokens" ? entry.totalTokens : entry.costUsd;
}

/** Whole amounts need no cents; "$0.50" keeps them. */
function formatAxisUsd(ticks: readonly number[], locale: string) {
  if (!ticks.every(Number.isInteger)) return (value: number) => formatUsd(value, locale);
  const whole = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
  return (value: number) => whole.format(value);
}

export function UsageProviderChart({
  providers,
  view = "daily",
  onViewChange,
  highlighted = null,
  loadingProviders = NONE_LOADING,
  days,
  daily,
  hours,
  hourly,
  metric,
  referenceTime,
  resolution,
  timeZone,
  hour12,
}: UsageProviderChartProps) {
  const gt = useGT();
  const locale = useLocale();
  const m = useMessages();
  const periods = resolution === "hour" ? hours : days;
  const totals: readonly (DailyTotals | HourlyTotals)[] = resolution === "hour" ? hourly : daily;
  const byPeriod = new Map(
    totals.map((entry) => ["hourStart" in entry ? entry.hourStart : entry.day, entry]),
  );
  const series = providers.map((provider) => ({
    key: provider,
    label: PROVIDER_PRESENTATION[provider].label,
    color: PROVIDER_PRESENTATION[provider].color,
    mark: <UsageProviderMark provider={provider} className="size-3" />,
    values: periods.map((period) => valueFor(byPeriod.get(period), provider, metric)),
    loading: loadingProviders.has(provider),
  }));

  const format = (value: number) =>
    metric === "tokens" ? formatTokens(value, locale) : formatUsd(value, locale);
  const formatPeriod = (period: string) =>
    resolution === "hour"
      ? formatHourShort(period, timeZone, hour12, locale)
      : formatDayShort(period, locale);

  return (
    <PeriodChart
      series={series}
      periods={periods}
      view={view}
      header={
        onViewChange ? (
          <div className="mb-3 ms-14 flex min-h-8 items-center justify-between gap-3">
            <p className="hidden min-w-0 text-xs text-muted-foreground @xl/usage-chart:block">
              {view === "share"
                ? gt`How each period splits between providers`
                : gt`What each period adds up to`}
            </p>
            <ToggleGroup
              className="ms-auto"
              aria-label={gt`Chart view`}
              variant="segmented"
              value={[view]}
              onValueChange={(next) => {
                const value = next[0];
                if (value === "share" || value === "daily") onViewChange(value);
              }}
            >
              <Toggle value="share">{gt`Share`}</Toggle>
              <Toggle value="daily">{gt`Amount`}</Toggle>
            </ToggleGroup>
          </div>
        ) : null
      }
      highlighted={highlighted}
      // Whole tokens or whole cents.
      minStep={metric === "tokens" ? 1 : 0.01}
      format={format}
      formatTicks={(ticks) => (metric === "tokens" ? format : formatAxisUsd(ticks, locale))}
      formatPeriod={formatPeriod}
      formatTooltipPeriod={(period) =>
        resolution === "hour" && referenceTime !== undefined
          ? formatRelativeHourShort(period, referenceTime, timeZone, hour12, m, locale)
          : formatPeriod(period)
      }
      caption={
        resolution === "hour"
          ? metric === "tokens"
            ? gt`Hourly processed tokens by provider`
            : gt`Hourly cost by provider`
          : metric === "tokens"
            ? gt`Daily processed tokens by provider`
            : gt`Daily cost by provider`
      }
      periodHeading={resolution === "hour" ? gt`Hour` : gt`Day`}
    />
  );
}
