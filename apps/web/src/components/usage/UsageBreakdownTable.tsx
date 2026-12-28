import type { UsageProviderKind, UsageSummaryInput } from "@t3tools/contracts/usage";
import { formatDayShort, formatTokens, formatUsd } from "@t3tools/shared/usageFormat";
import {
  isModelCostUnknown,
  type DailyTotals,
  type HourlyTotals,
  type MergedUsage,
} from "@t3tools/shared/usageMerge";
import { T, useGT, useLocale } from "gt-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  breakdownHourLabel,
  modelShare,
  sortModelsByTokens,
  splitMinorModels,
} from "./usageBreakdown";
import {
  figureClass,
  USAGE_FIRST_CELL,
  USAGE_HEAD,
  USAGE_NAME_COLUMN,
  USAGE_ROW,
  USAGE_WIDE_CELL,
} from "./usageLayout";
import type { UsageChartMetric } from "./UsageProviderChart";
import { UsageProviderMark } from "./UsageProviderMark";
import { PROVIDER_PRESENTATION } from "./usageProviders";
import { UsageRowButton, UsageRowShare, UsageShowMore } from "./UsageTable";

interface BreakdownProps {
  readonly merged: MergedUsage;
  readonly metric: UsageChartMetric;
  readonly loadingProviders: ReadonlySet<UsageProviderKind>;
}

interface TimeProps extends BreakdownProps {
  readonly shownWindow: UsageSummaryInput;
  readonly hours: readonly string[];
  readonly hour12: boolean;
  readonly activeProviders: readonly UsageProviderKind[];
  readonly loading: boolean;
}

export function UsageBreakdown({
  onSelectModel,
  ...props
}: TimeProps & { readonly onSelectModel: (key: string) => void }) {
  const gt = useGT();
  const [breakdown, setBreakdown] = useState<"model" | "time">("model");
  const hourly = props.shownWindow.resolution === "hour";
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-foreground">
          <T>Breakdown</T>
        </h2>
        <ToggleGroup
          aria-label={gt`Usage breakdown`}
          variant="segmented"
          value={[breakdown]}
          onValueChange={(next) => {
            const value = next[0];
            if (value === "model" || value === "time") setBreakdown(value);
          }}
        >
          <Toggle value="model">{gt`Model`}</Toggle>
          <Toggle value="time">{hourly ? gt`Hour` : gt`Day`}</Toggle>
        </ToggleGroup>
      </div>
      {breakdown === "model" ? (
        <ModelTable
          merged={props.merged}
          metric={props.metric}
          loadingProviders={props.loadingProviders}
          onSelectModel={onSelectModel}
        />
      ) : (
        <TimeTable {...props} />
      )}
    </section>
  );
}

function ModelTable({
  merged,
  metric,
  loadingProviders,
  onSelectModel,
}: BreakdownProps & { readonly onSelectModel: (key: string) => void }) {
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const { main, minor } = splitMinorModels(
    metric === "tokens" ? sortModelsByTokens(merged.models) : merged.models,
  );
  const peak = Math.max(...merged.models.map((model) => modelShare(model, metric) ?? 0));
  // A narrow page keeps only the tab's own figure, so names that differ at the end stay apart.
  const costClass = metric === "cost" ? "text-foreground" : USAGE_WIDE_CELL;
  const tokensClass = metric === "tokens" ? "text-foreground" : USAGE_WIDE_CELL;

  return (
    <div>
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr className={USAGE_HEAD}>
            <th className={USAGE_NAME_COLUMN}>
              <T>Model</T>
            </th>
            <th className="w-14 font-normal @xl/usage-page:w-2/5 @xl/usage-page:text-left @4xl/usage-page:w-auto">
              <T context="column heading, percentage share">Share</T>
            </th>
            <th
              className={cn(
                "w-22 font-normal @xl/usage-page:w-24 @4xl/usage-page:w-32",
                metric !== "cost" && USAGE_WIDE_CELL,
              )}
            >
              <T>Cost</T>
            </th>
            <th
              className={cn(
                "w-16 font-normal @xl/usage-page:w-18 @4xl/usage-page:w-28",
                metric !== "tokens" && USAGE_WIDE_CELL,
              )}
            >
              <T>Tokens</T>
            </th>
          </tr>
        </thead>
        <tbody>
          {[...main, ...(expanded ? minor : [])].map((model) => {
            const key = `${model.provider}:${model.model}`;
            const share = modelShare(model, metric);
            const rowFigures = figureClass(loadingProviders.has(model.provider));
            return (
              <tr key={key} className={USAGE_ROW}>
                <td className={USAGE_FIRST_CELL}>
                  <UsageRowButton
                    mark={<UsageProviderMark provider={model.provider} className="size-4" />}
                    name={model.model}
                    onClick={() => onSelectModel(key)}
                  />
                </td>
                <td className={rowFigures}>
                  {share === null ? null : (
                    <UsageRowShare
                      share={share}
                      peak={peak}
                      color={PROVIDER_PRESENTATION[model.provider].color}
                    />
                  )}
                </td>
                <td className={cn(costClass, rowFigures)}>
                  {isModelCostUnknown(model) ? (
                    <span className="text-muted-foreground">
                      <T>Unpriced</T>
                    </span>
                  ) : (
                    formatUsd(model.costUsd, locale)
                  )}
                </td>
                <td className={cn(tokensClass, rowFigures)}>
                  {formatTokens(model.totalTokens, locale)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {merged.models.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          <T>No activity in this window.</T>
        </p>
      ) : null}
      {minor.length > 0 ? (
        <UsageShowMore
          count={minor.length}
          expanded={expanded}
          onToggle={() => setExpanded(!expanded)}
        />
      ) : null}
    </div>
  );
}

function TimeTable({
  merged,
  metric,
  shownWindow,
  hours,
  hour12,
  activeProviders,
  loadingProviders,
  loading,
}: TimeProps) {
  const gt = useGT();
  const locale = useLocale();
  const hourly = shownWindow.resolution === "hour";
  const periods: readonly (DailyTotals | HourlyTotals)[] = (
    hourly ? merged.hourly : merged.daily
  ).toReversed();
  // Every column but the last follows the tab; the last one is the other measure.
  const format = (totals: { costUsd: number; totalTokens: number } | undefined, tokens: boolean) =>
    tokens
      ? formatTokens(totals?.totalTokens ?? 0, locale)
      : formatUsd(totals?.costUsd ?? 0, locale);
  const byTokens = metric === "tokens";

  return (
    <div
      className="-mx-2 overflow-x-auto px-2 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      role="region"
      aria-label={gt`Usage breakdown by time`}
      tabIndex={0}
    >
      <table className="w-full text-sm whitespace-nowrap">
        <thead>
          <tr className={USAGE_HEAD}>
            <th className={USAGE_NAME_COLUMN}>{hourly ? gt`Hour` : gt`Day`}</th>
            {activeProviders.map((provider) => (
              <th key={provider} className="pl-6 font-normal">
                {PROVIDER_PRESENTATION[provider].label}
              </th>
            ))}
            <th className="pl-6 font-normal">
              <T>Total</T>
            </th>
            <th className="pl-6 font-normal">{byTokens ? gt`Cost` : gt`Tokens`}</th>
          </tr>
        </thead>
        <tbody>
          {periods.length === 0 ? (
            <tr>
              <td
                colSpan={activeProviders.length + 3}
                className="py-6 text-center text-muted-foreground"
              >
                <T>No activity in this window.</T>
              </td>
            </tr>
          ) : (
            periods.map((period) => (
              <tr key={"hourStart" in period ? period.hourStart : period.day} className={USAGE_ROW}>
                <td className={cn(USAGE_FIRST_CELL, "text-foreground")}>
                  {"hourStart" in period
                    ? breakdownHourLabel(
                        period.hourStart,
                        hours,
                        shownWindow.timeZone,
                        hour12,
                        locale,
                      )
                    : formatDayShort(period.day, locale)}
                </td>
                {activeProviders.map((provider) => (
                  <td
                    key={provider}
                    className={cn("pl-6", figureClass(loadingProviders.has(provider)))}
                  >
                    {format(period.byProvider.get(provider), byTokens)}
                  </td>
                ))}
                <td className={cn("pl-6 text-foreground", figureClass(loading))}>
                  {format(period, byTokens)}
                </td>
                <td className={cn("pl-6", figureClass(loading))}>{format(period, !byTokens)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
