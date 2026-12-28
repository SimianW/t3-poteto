import { part, plural, T, useGT, useLocale } from "gt-react";
import { useState } from "react";

import { GITHUB_ACTIVITY_LEVELS, useGitHubActivityPalette } from "../../githubActivityPreferences";
import { useNowMinute } from "../../hooks/useNowMinute";
import { cn } from "../../lib/utils";
import { USAGE_GRID } from "../usage/usageLayout";
import { type ContributionDay, weekday } from "./gitHubActivity.logic";
import { formatDate, localDate } from "./gitHubDates";

const DAY_STEPS: Readonly<Record<string, number>> = {
  ArrowUp: -1,
  ArrowDown: 1,
  ArrowLeft: -7,
  ArrowRight: 7,
};

/** Narrow pages drop the oldest weeks instead of shrinking the squares. */
const weekClass = (weeksAgo: number) =>
  weeksAgo < 22
    ? undefined
    : weeksAgo < 36
      ? "hidden @lg/usage-page:block"
      : "hidden @2xl/usage-page:block";

const COLUMNS = "grid auto-cols-fr grid-flow-col gap-x-0.5 @2xl/usage-page:gap-x-0.75";

/** Every day of the year as a square. A day under the pointer, a finger or the keys is named. */
export function GitHubCalendar({
  days,
  wholeYear,
}: {
  readonly days: readonly ContributionDay[];
  /** Whether the page's period is the year the calendar shows. */
  readonly wholeYear: boolean;
}) {
  const gt = useGT();
  const locale = useLocale();
  const [palette] = useGitHubActivityPalette();
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const today = localDate(new Date(`${useNowMinute()}:00Z`));
  const levels = GITHUB_ACTIVITY_LEVELS[palette];

  // GitHub's weeks start on Sunday; the first one can be cut short.
  const firstRow = weekday(days[0]!.date);
  const weeks = Array.from({ length: Math.ceil((days.length + firstRow) / 7) }, (_, week) =>
    days.slice(Math.max(0, week * 7 - firstRow), (week + 1) * 7 - firstRow),
  );
  const active = days.find(({ date }) => date === activeDate);
  const tabStop = active ?? days.at(-1)!;

  const dayLabel = ({ date }: ContributionDay) =>
    formatDate(date, locale, { weekday: "short", month: "short", day: "numeric" });
  const contributions = ({ count }: ContributionDay) =>
    gt`${plural(
      { count },
      {
        one: part`${{ count }} contribution`,
        other: part`${{ count }} contributions`,
      },
    )}`;

  return (
    <section className={USAGE_GRID}>
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="text-sm font-medium text-foreground">
          <T>Calendar</T>
        </h2>
        {/* One line for the year and for the day in focus, so nothing moves under the pointer. */}
        <p className="truncate text-xs text-muted-foreground tabular-nums">
          {active ? (
            <>
              {dayLabel(active)}, <span className="text-foreground">{contributions(active)}</span>
            </>
          ) : (
            <>
              <span className="@2xl/usage-page:hidden">
                <T>The latest weeks, whatever the period</T>
              </span>
              <span className="hidden @2xl/usage-page:inline">
                {wholeYear ? "\u00a0" : <T>The full year, whatever the period</T>}
              </span>
            </>
          )}
        </p>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <div aria-hidden className={cn(COLUMNS, "h-4 text-2xs text-muted-foreground")}>
          {weeks.map((week, index) => {
            const first = week.find(({ date }) => date.endsWith("-01"));
            return (
              <span
                key={week[0]!.date}
                className={cn("w-0 whitespace-nowrap", weekClass(weeks.length - 1 - index))}
              >
                {/* The last two columns have no room for a name. */}
                {first && index < weeks.length - 2
                  ? formatDate(first.date, locale, { month: "short" })
                  : null}
              </span>
            );
          })}
        </div>
        <div
          role="grid"
          aria-label={gt`GitHub contributions by day`}
          className={cn(COLUMNS, "grid-rows-7 gap-y-0.5 @2xl/usage-page:gap-y-0.75")}
          onPointerLeave={(event) => {
            // A lifted finger leaves too, but its day stays named.
            if (event.pointerType !== "touch") setActiveDate(null);
          }}
          onBlur={() => setActiveDate(null)}
          onKeyDown={(event) => {
            const step = DAY_STEPS[event.key];
            if (step === undefined || event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            const cells = event.currentTarget.querySelectorAll<HTMLElement>("[role=gridcell]");
            cells[days.indexOf(tabStop) + step]?.focus();
          }}
        >
          {weeks.map((week, index) => (
            <div key={week[0]!.date} role="row" className="contents">
              {week.map((day, row) => (
                <span
                  key={day.date}
                  role="gridcell"
                  tabIndex={day === tabStop ? 0 : -1}
                  aria-label={`${dayLabel(day)}, ${contributions(day)}`}
                  onPointerEnter={() => setActiveDate(day.date)}
                  onFocus={() => setActiveDate(day.date)}
                  className={cn(
                    "aspect-square rounded-xs outline-none",
                    weekClass(weeks.length - 1 - index),
                    day === active
                      ? "ring-1 ring-foreground/70"
                      : day.date === today && "ring-1 ring-foreground/30",
                  )}
                  style={{
                    gridRow: index === 0 && row === 0 ? firstRow + 1 : undefined,
                    backgroundColor: levels[day.level] ?? levels[0],
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
