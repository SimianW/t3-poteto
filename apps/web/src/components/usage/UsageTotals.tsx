import { formatPercent, formatTokens, formatUsd } from "@t3tools/shared/usageFormat";
import type { MergedUsage } from "@t3tools/shared/usageMerge";
import { useGT, useLocale } from "gt-react";

import { cn } from "~/lib/utils";
import { costTypeSegments, speedCostSegments, tokenTypeSegments } from "./usageBreakdown";
import { figureClass } from "./usageLayout";
import { SpeedPremium } from "./UsageModelDialog";
import type { UsageChartMetric } from "./UsageProviderChart";
import { UsageShareRow } from "./UsageShareBar";

/** What the tokens and the cost are made of, one row each on the page's grid. */
export function UsageTotals({
  merged,
  metric,
  loading,
}: {
  readonly merged: MergedUsage;
  readonly metric: UsageChartMetric;
  readonly loading: boolean;
}) {
  const gt = useGT();
  const locale = useLocale();
  const cached = gt`${{ cached: formatPercent(merged.cachedInputTokens / merged.totalTokens, undefined, locale) }} read from cache`;
  const usd = (value: number) => formatUsd(value, locale);
  return (
    <section className={cn("flex flex-col gap-8", figureClass(loading))}>
      <UsageShareRow
        label={gt`Tokens by type`}
        // On the Tokens tab the total is already the headline.
        detail={
          metric === "tokens" ? cached : `${formatTokens(merged.totalTokens, locale)}, ${cached}`
        }
        segments={tokenTypeSegments(merged)}
        format={(value) => formatTokens(value, locale)}
      />
      <UsageShareRow
        label={gt`Cost by type`}
        segments={costTypeSegments(merged.categoryCost)}
        format={usd}
      />
      {merged.speedCost.fast + merged.speedCost.ultrafast > 0 ? (
        <UsageShareRow
          label={gt`Cost by speed`}
          detail={<SpeedPremium premiumUsd={merged.speedCost.premium} />}
          segments={speedCostSegments(merged.speedCost)}
          format={usd}
        />
      ) : null}
    </section>
  );
}
