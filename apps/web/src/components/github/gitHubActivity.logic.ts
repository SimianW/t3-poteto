export const CONTRIBUTION_TYPES = [
  "commit",
  "pullRequest",
  "issue",
  "review",
  "repository",
] as const;
export type ContributionType = (typeof CONTRIBUTION_TYPES)[number];
/** The kinds of contribution that have their own tab. */
export type GitHubActivityTab = "all" | "commit" | "pullRequest" | "issue";
export type GitHubActivityPeriod = 30 | 90 | 365;

/** What vite/githubContributionsData.ts answers. */
export interface GitHubActivity {
  readonly login: string;
  readonly fetchedAt: string;
  readonly days: readonly ContributionDay[];
  /** Missing, like `activity`, from snapshots older than the page. */
  readonly repositories?: readonly GitHubRepository[];
  readonly activity?: readonly {
    readonly date: string;
    readonly repository: number;
    readonly type: ContributionType;
    readonly count: number;
  }[];
}

export interface ContributionDay {
  readonly date: string;
  readonly count: number;
  /** 0 to 4. */
  readonly level: number;
}

export interface GitHubRepository {
  readonly name: string;
  readonly language: { readonly name: string; readonly color: string | null } | null;
}

export interface Contribution {
  readonly date: string;
  /** Null for what GitHub counts without saying where, such as restricted contributions. */
  readonly repository: GitHubRepository | null;
  readonly type: ContributionType | null;
  readonly count: number;
}

/** The one table the page derives from. It adds up to GitHub's own count on every day. */
export function listContributions({
  days,
  repositories = [],
  activity = [],
}: GitHubActivity): readonly Contribution[] {
  const listed = activity.map((entry) => ({
    ...entry,
    repository: repositories[entry.repository] ?? null,
  }));
  const listedByDay = sumBy(listed, (entry) => entry.date);
  const unlisted = days.flatMap(({ date, count }) => {
    const rest = count - (listedByDay.get(date) ?? 0);
    return rest > 0 ? [{ date, repository: null, type: null, count: rest }] : [];
  });
  return [...listed, ...unlisted];
}

export function sumBy<Key>(
  contributions: readonly Contribution[],
  keyOf: (contribution: Contribution) => Key,
): ReadonlyMap<Key, number> {
  const sums = new Map<Key, number>();
  for (const contribution of contributions) {
    const key = keyOf(contribution);
    sums.set(key, (sums.get(key) ?? 0) + contribution.count);
  }
  return sums;
}

export function selectContributions(
  contributions: readonly Contribution[],
  tab: GitHubActivityTab,
  dates: readonly string[],
) {
  const first = dates[0] ?? "";
  return contributions.filter(
    (entry) => entry.date >= first && (tab === "all" || entry.type === tab),
  );
}

const total = (contributions: readonly Contribution[]) =>
  contributions.reduce((sum, { count }) => sum + count, 0);

/** Days in a row up to the last one, which may still be waiting for its first contribution. */
export function currentStreak(dates: readonly string[], byDay: ReadonlyMap<string, number>) {
  const active = dates.map((date) => (byDay.get(date) ?? 0) > 0);
  const end = active.at(-1) === false ? active.length - 1 : active.length;
  return end - 1 - active.lastIndexOf(false, end - 1);
}

export interface RankedRepository {
  readonly repository: GitHubRepository | null;
  readonly count: number;
}

/** Most contributions first. What GitHub does not place in a repository comes last. */
export function rankRepositories(
  contributions: readonly Contribution[],
): readonly RankedRepository[] {
  return Array.from(
    sumBy(contributions, (entry) => entry.repository),
    ([repository, count]) => ({ repository, count }),
  ).toSorted(
    (a, b) =>
      Number(a.repository === null) - Number(b.repository === null) ||
      b.count - a.count ||
      (a.repository?.name ?? "").localeCompare(b.repository?.name ?? ""),
  );
}

const TOP_COUNT = 5;

/** The repositories that get a place of their own, and the rest, unless that is only one more. */
export function splitTopRepositories(ranked: readonly RankedRepository[]) {
  const named = ranked.flatMap(({ repository, count }) =>
    repository === null ? [] : [{ repository, count }],
  );
  const top =
    ranked.length === named.length && named.length <= TOP_COUNT + 1
      ? named
      : named.slice(0, TOP_COUNT);
  return { top, others: ranked.slice(top.length) };
}

export const GITHUB_TABS: readonly GitHubActivityTab[] = ["all", "commit", "pullRequest", "issue"];
export const GITHUB_PERIODS: readonly GitHubActivityPeriod[] = [30, 90, 365];

/**
 * A color slot for every repository that is among the top ones on some tab and period, the same on
 * all of them. Once every slot is taken, one is shared by two that never stand together.
 */
export function assignColorSlots(
  contributions: readonly Contribution[],
  dates: readonly string[],
  slotCount: number,
): ReadonlyMap<GitHubRepository, number> {
  const views = GITHUB_TABS.flatMap((tab) =>
    GITHUB_PERIODS.toReversed().map((period) =>
      splitTopRepositories(
        rankRepositories(selectContributions(contributions, tab, dates.slice(-period))),
      ).top.map(({ repository }) => repository),
    ),
  );
  const slots = new Map<GitHubRepository, number>();
  for (const repository of views.flat()) {
    if (slots.has(repository)) continue;
    const neighbors = new Set(views.filter((view) => view.includes(repository)).flat());
    const costs = Array.from({ length: slotCount }, () => 0);
    for (const [other, slot] of slots) costs[slot]! += neighbors.has(other) ? slots.size : 1;
    slots.set(repository, costs.indexOf(Math.min(...costs)));
  }
  return slots;
}

/** The first day of each stretch the chart draws: calendar weeks over a year, else single days. */
export function chartPeriods(dates: readonly string[], period: GitHubActivityPeriod) {
  return period === 365 ? dates.filter((date, index) => index === 0 || weekday(date) === 0) : dates;
}

/** The chart period a date falls in. */
export function periodIndex(periods: readonly string[], date: string) {
  return periods.findLastIndex((start) => start <= date);
}

/** GitHub's weeks start on Sunday. */
export function weekday(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

const LANGUAGE_COUNT = 5;

/** Contributions by their repository's main language. Null is everything else. */
export function splitLanguages(contributions: readonly Contribution[]) {
  const colors = new Map<string, string | null>();
  const sums = sumBy(contributions, ({ repository }) => {
    const language = repository?.language;
    if (!language) return null;
    colors.set(language.name, language.color);
    return language.name;
  });
  const ranked = [...sums]
    .flatMap(([name, count]) => (name === null ? [] : [{ name, count }]))
    .toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const top = ranked.slice(0, LANGUAGE_COUNT).map(({ name, count }) => ({
    name,
    count,
    color: colors.get(name) ?? null,
  }));
  const other = total(contributions) - top.reduce((sum, { count }) => sum + count, 0);
  return { top, other };
}

/** The calendar for one tab. GitHub grades whole days, so one kind is graded by its own quarters. */
export function calendarDays(
  days: readonly ContributionDay[],
  contributions: readonly Contribution[],
  tab: GitHubActivityTab,
): readonly ContributionDay[] {
  if (tab === "all") return days;
  const byDay = sumBy(selectContributions(contributions, tab, []), (entry) => entry.date);
  const counts = [...byDay.values()].toSorted((a, b) => a - b);
  return days.map(({ date }) => {
    const count = byDay.get(date) ?? 0;
    const level = count === 0 ? 0 : 1 + Math.floor((4 * counts.indexOf(count)) / counts.length);
    return { date, count, level };
  });
}

const MINOR_SHARE = 0.01;

/** Folds away rows under 1% of the total, once there are more than two. */
export function splitMinorRows<Row extends { readonly count: number }>(rows: readonly Row[]) {
  const least = MINOR_SHARE * rows.reduce((sum, { count }) => sum + count, 0);
  const main = rows.filter(({ count }) => count >= least);
  const minor = rows.filter(({ count }) => count < least);
  return minor.length > 2 ? { main, minor } : { main: rows, minor: [] };
}
