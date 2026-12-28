import { part, plural, T, useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import {
  GITHUB_ACTIVITY_LEVELS,
  useGitHubActivityEnabled,
  useGitHubActivityPalette,
} from "../../githubActivityPreferences";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { cn } from "../../lib/utils";
import { readLocalApi } from "../../localApi";
import { InlineButton } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenuButton, SidebarMenuItem } from "../ui/sidebar";

/**
 * Built frontends ask the local service in scripts/custom-frontend/service.ts first, then fall
 * back to the snapshot taken at build time. The dev server answers the same-origin path itself.
 */
const GITHUB_CONTRIBUTIONS_SERVER_URL = "http://127.0.0.1:5734/github-contributions.json";
/** Matches `GITHUB_CONTRIBUTIONS_PATH` in vite/githubContributions.ts. */
const GITHUB_CONTRIBUTIONS_PATH = "/github-contributions.json";
const CONTRIBUTIONS_URLS = import.meta.env.PROD
  ? [GITHUB_CONTRIBUTIONS_SERVER_URL, GITHUB_CONTRIBUTIONS_PATH]
  : [GITHUB_CONTRIBUTIONS_PATH];

async function fetchContributions(): Promise<Contributions | null> {
  for (const url of CONTRIBUTIONS_URLS) {
    const next = await fetch(url, { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<Contributions>) : null))
      .catch(() => null);
    if (next !== null && Array.isArray(next.days)) return next;
  }
  return null;
}
const REFRESH_MS = 30 * 60_000;
const WEEKS = 22;

interface ContributionDay {
  readonly date: string;
  readonly count: number;
  readonly level: number;
}

interface Contributions {
  readonly login: string;
  readonly fetchedAt: string;
  readonly days: ReadonlyArray<ContributionDay>;
}

function useContributions(): Contributions | null {
  const [data, setData] = useState<Contributions | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls the local GitHub contributions endpoint on a timer and on window focus while mounted.
  useEffect(() => {
    let cancelled = false;
    let loadedAt = 0;
    const load = () => {
      // With no endpoint at all (plain browsers, no snapshot), the widget just stays hidden.
      void fetchContributions().then((next) => {
        if (cancelled || next === null) return;
        loadedAt = Date.now();
        setData(next);
      });
    };
    const onFocus = () => {
      if (Date.now() - loadedAt > REFRESH_MS / 3) load();
    };
    load();
    const interval = window.setInterval(load, REFRESH_MS);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, []);
  return data;
}

/** Parses GitHub's calendar date as a local date, so the weekday matches the grid row. */
function parseDay(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year!, month! - 1, day!);
}

function GitHubMark(props: { readonly className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={props.className} fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

/**
 * Opens the contribution calendar of the configured `gh` account. It keeps its data, but shows
 * nothing, on pages that have their own footer.
 */
export function SidebarGitHubActivity({ shown }: { readonly shown: boolean }) {
  const [enabled] = useGitHubActivityEnabled();
  // Unmounting the button also stops its polling.
  return enabled ? <GitHubActivityButton shown={shown} /> : null;
}

function GitHubActivityButton({ shown }: { readonly shown: boolean }) {
  const gt = useGT();
  const data = useContributions();
  const popupRef = useRef<HTMLDivElement>(null);
  if (data === null || !shown) return null;
  const label = gt`GitHub activity`;
  return (
    <SidebarMenuItem className="min-w-0 *:max-w-full">
      <Popover>
        <SharedTooltipTrigger
          render={
            <PopoverTrigger
              render={<SidebarMenuButton size="icon" type="button" aria-label={label} />}
            />
          }
          label={label}
        >
          <GitHubMark />
        </SharedTooltipTrigger>
        <PopoverPopup
          ref={popupRef}
          // Not the calendar, whose focused day replaces the header.
          initialFocus={popupRef}
          aria-label={label}
          side="top"
          align="start"
          padding="compact"
          width="md"
        >
          <ContributionCalendar data={data} />
        </PopoverPopup>
      </Popover>
    </SidebarMenuItem>
  );
}

const DAY_STEPS: Readonly<Record<string, number>> = {
  ArrowUp: -1,
  ArrowDown: 1,
  ArrowLeft: -7,
  ArrowRight: 7,
};

function ContributionCalendar({ data }: { readonly data: Contributions }) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const [palette] = useGitHubActivityPalette();
  const [active, setActive] = useState<ContributionDay | null>(null);
  const today = new Date(`${useNowMinute()}:00Z`).toDateString();
  const levels = GITHUB_ACTIVITY_LEVELS[palette];

  // GitHub's weeks start on Sunday; the first one can be cut short.
  const firstWeekday = data.days.length > 0 ? parseDay(data.days[0]!.date).getDay() : 0;
  const allWeeks = Math.ceil((data.days.length + firstWeekday) / 7);
  const weeks = Math.min(WEEKS, allWeeks);
  const days = data.days.slice(Math.max(0, (allWeeks - weeks) * 7 - firstWeekday));
  const firstRow = days.length > 0 ? parseDay(days[0]!.date).getDay() : 0;
  const tabStop = active ?? days.at(-1);

  const total = days.reduce((sum, day) => sum + day.count, 0).toLocaleString(locale);
  const dayLabel = (day: ContributionDay) =>
    parseDay(day.date).toLocaleDateString(locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  const contributions = ({ count }: ContributionDay) =>
    gt`${plural(
      { count },
      {
        one: part`${{ count }} contribution`,
        other: part`${{ count }} contributions`,
      },
    )}`;
  const updated = new Date(data.fetchedAt);

  const openProfile = () => {
    void readLocalApi()
      ?.shell.openExternal(`https://github.com/${data.login}`)
      .catch(() => undefined);
  };

  return (
    <div className="flex flex-col gap-2 text-xs">
      {/* One line whose two ends swap for the day in focus, so nothing shifts under the pointer. */}
      <div className="flex h-4 items-center gap-1.5 text-muted-foreground">
        <GitHubMark className="size-3 shrink-0" />
        <span className="min-w-0 truncate">{active ? dayLabel(active) : data.login}</span>
        <span className="ms-auto shrink-0 text-popover-foreground tabular-nums">
          {active
            ? contributions(active)
            : gt`${{ total }} in ${plural(
                { count: weeks },
                {
                  one: part`${{ count: weeks }} week`,
                  other: part`${{ count: weeks }} weeks`,
                },
              )}`}
        </span>
      </div>
      <div
        role="grid"
        aria-label={gt`GitHub contributions by day`}
        className="grid grid-flow-col grid-rows-7 gap-0.75"
        style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}
        onPointerLeave={(event) => {
          // A lifted finger leaves too, but its day stays in the header.
          if (event.pointerType !== "touch") setActive(null);
        }}
        onBlur={() => setActive(null)}
        onKeyDown={(event) => {
          const step = DAY_STEPS[event.key];
          if (step === undefined) return;
          event.preventDefault();
          const cells = event.currentTarget.querySelectorAll<HTMLElement>("[role=gridcell]");
          cells[days.findIndex((day) => day === tabStop) + step]?.focus();
        }}
      >
        {Array.from({ length: weeks }, (_, week) => (
          <div key={week} role="row" className="contents">
            {days
              .slice(Math.max(0, week * 7 - firstRow), (week + 1) * 7 - firstRow)
              .map((day, index) => (
                <span
                  key={day.date}
                  role="gridcell"
                  tabIndex={day === tabStop ? 0 : -1}
                  aria-label={`${dayLabel(day)}, ${contributions(day)}`}
                  onPointerEnter={() => setActive(day)}
                  onFocus={() => setActive(day)}
                  className={cn(
                    "aspect-square rounded-xs outline-none",
                    day === active
                      ? "ring-1 ring-popover-foreground/70"
                      : parseDay(day.date).toDateString() === today &&
                          "ring-1 ring-popover-foreground/30",
                  )}
                  style={{
                    gridRow: week === 0 && index === 0 ? firstRow + 1 : undefined,
                    backgroundColor: levels[day.level] ?? levels[0],
                  }}
                />
              ))}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 text-muted-foreground">
        <span>
          {updated.toDateString() === today
            ? null
            : gt`Updated ${{
                date: updated.toLocaleDateString(locale, { month: "short", day: "numeric" }),
              }}`}
        </span>
        <InlineButton tone="muted" onClick={openProfile}>
          <T>Open on GitHub</T>
        </InlineButton>
      </div>
    </div>
  );
}
