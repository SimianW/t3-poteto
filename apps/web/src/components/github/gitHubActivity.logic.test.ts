import { describe, expect, it } from "vite-plus/test";

import {
  assignColorSlots,
  calendarDays,
  chartPeriods,
  currentStreak,
  type GitHubActivity,
  listContributions,
  periodIndex,
  rankRepositories,
  selectContributions,
  splitLanguages,
  splitTopRepositories,
} from "./gitHubActivity.logic";

const dates = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(2026, 11, 27 - (count - 1 - index))).toISOString().slice(0, 10),
  );
const YEAR = dates(365);
const TODAY = YEAR.at(-1)!;

type Entry = NonNullable<GitHubActivity["activity"]>[number];

function activity(entries: readonly Entry[], extra: Readonly<Record<string, number>> = {}) {
  return {
    login: "me",
    fetchedAt: `${TODAY}T12:00:00Z`,
    days: YEAR.map((date) => {
      const listed = entries.filter((entry) => entry.date === date);
      const count = listed.reduce((sum, entry) => sum + entry.count, 0) + (extra[date] ?? 0);
      return { date, count, level: count > 0 ? 1 : 0 };
    }),
    repositories: Array.from({ length: 9 }, (_, index) => ({
      name: `me/r${index}`,
      language: index === 8 ? null : { name: index < 2 ? "Go" : `L${index}`, color: "#00add8" },
    })),
    activity: entries,
  } satisfies GitHubActivity;
}
const commit = (repository: number, count: number, date = TODAY): Entry => ({
  date,
  repository,
  type: "commit",
  count,
});
const names = (ranked: ReturnType<typeof rankRepositories>) =>
  ranked.map(({ repository, count }) => [repository?.name ?? null, count]);

describe("GitHub activity", () => {
  it("adds up to GitHub's count when some contributions are not listed", () => {
    const data = activity([commit(0, 2), { ...commit(1, 3), type: "issue" }], { [TODAY]: 9 });
    const all = listContributions(data);
    expect(names(rankRepositories(all))).toEqual([
      ["me/r1", 3],
      ["me/r0", 2],
      [null, 9],
    ]);
    expect(names(rankRepositories(selectContributions(all, "commit", YEAR)))).toEqual([
      ["me/r0", 2],
    ]);
  });

  it("reads a snapshot from before repositories were recorded", () => {
    const { repositories: _, activity: __, ...old } = activity([commit(0, 4)]);
    expect(names(rankRepositories(listContributions(old)))).toEqual([[null, 4]]);
  });

  it("keeps five repositories apart, and a sixth only when nothing else is left", () => {
    const ranked = (count: number, extra = {}) =>
      splitTopRepositories(
        rankRepositories(
          listContributions(
            activity(
              Array.from({ length: count }, (_, index) => commit(index, 20 - index)),
              extra,
            ),
          ),
        ),
      );
    expect(ranked(6)).toMatchObject({ top: { length: 6 }, others: { length: 0 } });
    expect(ranked(7)).toMatchObject({ top: { length: 5 }, others: { length: 2 } });
    expect(ranked(2, { [TODAY]: 1 })).toMatchObject({ top: { length: 2 }, others: { length: 1 } });
  });

  it("gives repositories that ever stand together their own colors", () => {
    const old = YEAR[10]!;
    const contributions = listContributions(
      activity([
        ...[0, 1, 2, 3, 4].map((index) => commit(index, 100 - index, old)),
        ...[4, 5, 6, 7, 8].map((index) => commit(index, 20 - index)),
        commit(3, 1),
        commit(2, 1),
      ]),
    );
    const slots = assignColorSlots(contributions, YEAR, 9);
    for (const period of [30, 365]) {
      const { top } = splitTopRepositories(
        rankRepositories(selectContributions(contributions, "all", YEAR.slice(-period))),
      );
      expect(new Set(top.map(({ repository }) => slots.get(repository))).size).toBe(top.length);
    }
  });

  it("counts a streak up to yesterday until today has a contribution", () => {
    const week = dates(7);
    const active = (...indexes: number[]) => new Map(indexes.map((index) => [week[index]!, 1]));
    expect(currentStreak(week, active(3, 4, 5))).toBe(3);
    expect(currentStreak(week, active(1, 5, 6))).toBe(2);
    expect(currentStreak(week, active(1, 2, 3))).toBe(0);
    expect(currentStreak(week, active(0, 1, 2, 3, 4, 5, 6))).toBe(7);
  });

  it("puts every day of the year in one calendar week", () => {
    const weeks = chartPeriods(YEAR.slice(3), 365);
    expect(weeks.slice(0, 3)).toEqual(["2025-12-31", "2026-01-04", "2026-01-11"]);
    expect(periodIndex(weeks, "2026-01-03")).toBe(0);
    expect(periodIndex(weeks, "2026-01-04")).toBe(1);
    expect(periodIndex(weeks, TODAY)).toBe(weeks.length - 1);
  });

  it("counts a repository without a language as other", () => {
    const { top, other } = splitLanguages(
      listContributions(activity([commit(0, 2), commit(1, 3), commit(8, 4)], { [TODAY]: 1 })),
    );
    expect(top).toEqual([{ name: "Go", count: 5, color: "#00add8" }]);
    expect(other).toBe(5);
  });

  it("grades one kind of contribution by its own busiest days", () => {
    const data = activity(YEAR.slice(-4).map((date, index) => commit(0, index + 1, date)));
    const days = calendarDays(data.days, listContributions(data), "commit");
    expect(days.slice(-5).map(({ level }) => level)).toEqual([0, 1, 2, 3, 4]);
  });
});
