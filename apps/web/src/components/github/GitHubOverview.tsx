import { formatCount, formatDayShort, formatPercent } from "@t3tools/shared/usageFormat";
import { msg, part, plural, useGT, useLocale } from "gt-react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { cn } from "../../lib/utils";
import { PeriodChart } from "../usage/PeriodChart";
import { USAGE_GRID } from "../usage/usageLayout";
import { UsageRanking, useRankingHighlight } from "../usage/UsageRanking";
import { UsageShareRow } from "../usage/UsageShareBar";
import {
  assignColorSlots,
  calendarDays,
  chartPeriods,
  CONTRIBUTION_TYPES,
  type Contribution,
  currentStreak,
  type GitHubActivity,
  type GitHubActivityPeriod,
  type GitHubActivityTab,
  type GitHubRepository,
  listContributions,
  periodIndex,
  rankRepositories,
  selectContributions,
  splitLanguages,
  splitTopRepositories,
  sumBy,
} from "./gitHubActivity.logic";
import { GitHubBreakdown } from "./GitHubBreakdown";
import { GitHubCalendar } from "./GitHubCalendar";
import { localDate } from "./gitHubDates";
import { RepositoryMark } from "./RepositoryMark";
import { OTHERS_COLOR, REPOSITORY_COLORS, TYPE_COLORS, TYPE_LABELS } from "./gitHubPresentation";

/** No repository is called this: their names have a slash. */
const OTHERS = "others";

export function GitHubOverview({
  data,
  tab,
  period,
  pinned,
  setPinned,
}: {
  readonly data: GitHubActivity;
  readonly tab: GitHubActivityTab;
  readonly period: GitHubActivityPeriod;
  readonly pinned: string | null;
  readonly setPinned: (key: string | null) => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const contributions = listContributions(data);
  const year = data.days.map(({ date }) => date);
  const dates = year.slice(-period);
  const selected = selectContributions(contributions, tab, dates);
  const slots = assignColorSlots(contributions, year, REPOSITORY_COLORS.length);
  const colorOf = (repository: GitHubRepository | null) =>
    REPOSITORY_COLORS[(repository && slots.get(repository)) ?? -1] ?? OTHERS_COLOR;
  const nameOf = (repository: GitHubRepository) =>
    repository.name.startsWith(`${data.login}/`)
      ? repository.name.slice(data.login.length + 1)
      : repository.name;
  const format = (value: number) => formatCount(value, locale);
  const languages = splitLanguages(selected);

  return (
    <div className="flex flex-col gap-10">
      <GitHubSummary
        fetchedAt={data.fetchedAt}
        selected={selected}
        streak={currentStreak(
          year,
          sumBy(selectContributions(contributions, tab, year), ({ date }) => date),
        )}
        dates={dates}
        period={period}
        pinned={pinned}
        setPinned={setPinned}
        colorOf={colorOf}
        nameOf={nameOf}
      />
      <GitHubCalendar
        days={calendarDays(data.days, contributions, tab)}
        wholeYear={period === 365}
      />
      {selected.length > 0 && data.activity ? (
        <section className="flex flex-col gap-8">
          {tab === "all" ? (
            <UsageShareRow label={gt`By type`} segments={typeSegments(selected)} format={format} />
          ) : null}
          <UsageShareRow
            label={gt`By language`}
            segments={[
              ...languages.top.map(({ name, count, color }) => ({
                label: name,
                value: count,
                color: color ?? OTHERS_COLOR,
              })),
              { label: msg("Other"), value: languages.other, color: OTHERS_COLOR },
            ]}
            format={format}
          />
        </section>
      ) : null}
      {data.activity ? (
        <GitHubBreakdown
          selected={selected}
          tab={tab}
          period={period}
          colorOf={colorOf}
          nameOf={nameOf}
        />
      ) : null}
    </div>
  );
}

function typeSegments(contributions: readonly Contribution[]) {
  const byType = sumBy(contributions, ({ type }) => type);
  return [
    ...CONTRIBUTION_TYPES.map((type) => ({
      label: TYPE_LABELS[type],
      value: byType.get(type) ?? 0,
      color: TYPE_COLORS[type],
    })),
    { label: msg("Not listed"), value: byType.get(null) ?? 0, color: OTHERS_COLOR },
  ];
}

/** The total and each repository beside the chart they key. */
function GitHubSummary({
  fetchedAt,
  selected,
  streak,
  dates,
  period,
  pinned,
  setPinned,
  colorOf,
  nameOf,
}: {
  readonly fetchedAt: string;
  readonly selected: readonly Contribution[];
  readonly streak: number;
  readonly dates: readonly string[];
  readonly period: GitHubActivityPeriod;
  readonly pinned: string | null;
  readonly setPinned: (key: string | null) => void;
  readonly colorOf: (repository: GitHubRepository | null) => string;
  readonly nameOf: (repository: GitHubRepository) => string;
}) {
  const gt = useGT();
  const locale = useLocale();
  const today = localDate(new Date(`${useNowMinute()}:00Z`));
  const fetchedDate = localDate(new Date(fetchedAt));
  const format = (value: number) => formatCount(value, locale);

  const total = selected.reduce((sum, { count }) => sum + count, 0);
  const byDay = [...sumBy(selected, ({ date }) => date)];
  const busiest = byDay.toSorted((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];

  const { top, others } = splitTopRepositories(rankRepositories(selected));
  const topRepositories = new Set(top.map(({ repository }) => repository));
  const periods = chartPeriods(dates, period);
  const valuesOf = (belongs: (contribution: Contribution) => boolean) => {
    const values = periods.map(() => 0);
    for (const contribution of selected) {
      if (belongs(contribution))
        values[periodIndex(periods, contribution.date)]! += contribution.count;
    }
    return values;
  };
  const items = [
    ...top.map(({ repository, count }) => ({
      key: repository.name,
      label: nameOf(repository),
      detail: repository.language?.name ?? "",
      count,
      color: colorOf(repository),
      values: valuesOf((entry) => entry.repository === repository),
    })),
    ...(others.length > 0 && top.length > 0
      ? [
          {
            key: OTHERS,
            label: gt`Others`,
            detail: others.some(({ repository }) => repository === null)
              ? gt`Some not listed by GitHub`
              : gt`${plural(
                  { count: others.length },
                  {
                    one: part`${{ count: others.length }} repository`,
                    other: part`${{ count: others.length }} repositories`,
                  },
                )}`,
            count: others.reduce((sum, { count }) => sum + count, 0),
            color: OTHERS_COLOR,
            values: valuesOf(
              ({ repository }) => repository === null || !topRepositories.has(repository),
            ),
          },
        ]
      : []),
  ];
  const { highlighted, setPointed } = useRankingHighlight(
    items.map(({ key }) => key),
    pinned,
  );

  const activeDays = gt`${plural(
    { count: byDay.length },
    {
      one: part`${{ count: byDay.length }} active day`,
      other: part`${{ count: byDay.length }} active days`,
    },
  )}`;
  const streakLabel = gt`${plural(
    { count: streak },
    { one: part`${{ count: streak }}-day streak`, other: part`${{ count: streak }}-day streak` },
  )}`;
  const weekly = period === 365;
  const formatPeriod = (start: string) => formatDayShort(start, locale);

  return (
    <section className={cn(USAGE_GRID, "gap-y-8")}>
      <div className="flex min-w-0 flex-col gap-4">
        {/* Raised by its line's empty top, so the figures reach the plot's top line. */}
        <div className="-mt-1 flex flex-col gap-1 text-xs text-muted-foreground tabular-nums">
          <p className="text-4xl leading-none font-semibold text-foreground">{format(total)}</p>
          <p>{streak > 1 ? `${activeDays}, ${streakLabel}` : activeDays}</p>
          {busiest ? (
            <p>{gt`Busiest day ${{ day: formatPeriod(busiest[0]) }}, ${{ count: format(busiest[1]) }}`}</p>
          ) : null}
          {fetchedDate === today ? null : (
            <p>{gt`Updated ${{ date: formatPeriod(fetchedDate) }}`}</p>
          )}
        </div>
        <UsageRanking
          items={items.map(({ key, label, detail, count, color }) => ({
            key,
            mark: <RepositoryMark color={color} className="size-4" />,
            label,
            figure: format(count),
            detail,
            share: formatPercent(count / total, undefined, locale),
          }))}
          pinned={pinned}
          setPinned={setPinned}
          highlighted={highlighted}
          setPointed={setPointed}
        />
      </div>

      {/* Moved into the gap so the plot, not its axis labels, starts on the shared line. */}
      <div className="min-w-0 @4xl/usage-page:-ms-14">
        <PeriodChart
          series={
            items.length > 0
              ? items.map(({ key, label, color, values }) => ({
                  key,
                  label,
                  color,
                  mark: <RepositoryMark color={color} className="size-3" />,
                  values,
                }))
              : [
                  {
                    key: OTHERS,
                    label: gt`Contributions`,
                    color: "var(--contrast-foreground)",
                    mark: null,
                    values: valuesOf(() => true),
                  },
                ]
          }
          periods={periods}
          highlighted={highlighted}
          tall
          minStep={1}
          format={format}
          formatTicks={() => format}
          formatPeriod={formatPeriod}
          formatTooltipPeriod={(start) => {
            const next = periods[periods.indexOf(start) + 1];
            const end = next === undefined ? dates.at(-1)! : dates[dates.indexOf(next) - 1]!;
            return start === end
              ? formatPeriod(start)
              : gt`${{ start: formatPeriod(start) }} – ${{ end: formatPeriod(end) }}`;
          }}
          caption={
            weekly ? gt`Weekly contributions by repository` : gt`Daily contributions by repository`
          }
          periodHeading={weekly ? gt`Week` : gt`Day`}
        />
      </div>
    </section>
  );
}
