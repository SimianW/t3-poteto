// oxlint-disable effecttsgo/node-builtin-import -- Runs in Vite and in a plain Node service, outside the Effect runtime; it shells out to `gh`.
import * as NodeChildProcess from "node:child_process";

const CACHE_MS = 15 * 60_000;

const CALENDAR_QUERY = `query {
  viewer {
    login
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;

/** Few enough that GitHub's resource limit is rarely met; a request that meets it is halved. */
const DAYS_PER_REQUEST = 30;
const REQUESTS_AT_ONCE = 4;

type ContributionType = "commit" | "pullRequest" | "issue" | "review" | "repository";

const BY_REPOSITORY = {
  commit: "commitContributionsByRepository",
  pullRequest: "pullRequestContributionsByRepository",
  issue: "issueContributionsByRepository",
  review: "pullRequestReviewContributionsByRepository",
} as const satisfies Partial<Record<ContributionType, string>>;

/**
 * One field per day, because only GitHub knows which day it counts a contribution on: that follows
 * the time zone of each commit, browser or API call, which `occurredAt` leaves out.
 */
function activityQuery(dates: ReadonlyArray<string>) {
  const repository = "repository { nameWithOwner primaryLanguage { name color } }";
  const fields = [
    ...Object.values(BY_REPOSITORY).map(
      (field) => `${field}(maxRepositories: 100) { ${repository} contributions { totalCount } }`,
    ),
    `repositoryContributions(first: 100) { nodes { ${repository} } }`,
  ].join(" ");
  const days = dates.map(
    (date, index) =>
      `d${index}: contributionsCollection(from: "${date}T00:00:00Z", to: "${date}T23:59:59Z") { ${fields} }`,
  );
  return `query { viewer { ${days.join(" ")} } }`;
}

const LEVELS: Record<string, number> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

interface CalendarViewer {
  readonly login: string;
  readonly contributionsCollection: {
    readonly contributionCalendar: {
      readonly totalContributions: number;
      readonly weeks: ReadonlyArray<{
        readonly contributionDays: ReadonlyArray<{
          readonly date: string;
          readonly contributionCount: number;
          readonly contributionLevel: string;
        }>;
      }>;
    };
  };
}

interface Repository {
  readonly nameWithOwner: string;
  readonly primaryLanguage: { readonly name: string; readonly color: string | null } | null;
}

type DayActivity = Record<
  (typeof BY_REPOSITORY)[keyof typeof BY_REPOSITORY],
  ReadonlyArray<{
    readonly repository: Repository;
    readonly contributions: { readonly totalCount: number };
  }>
> & {
  readonly repositoryContributions: {
    readonly nodes: ReadonlyArray<{ readonly repository: Repository }>;
  };
};

interface Contribution {
  readonly date: string;
  readonly repository: Repository;
  readonly type: ContributionType;
  readonly count: number;
}

function gh(args: ReadonlyArray<string>, token?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      "gh",
      args,
      {
        timeout: 30_000,
        maxBuffer: 4 * 1024 * 1024,
        env: token ? { ...process.env, GH_TOKEN: token } : process.env,
      },
      // Not the error's own message, which repeats the whole query.
      (error, stdout, stderr) =>
        error ? reject(new Error(stderr.trim() || `gh failed (${error.code})`)) : resolve(stdout),
    );
  });
}

async function queryViewer<Viewer>(query: string, token: string | undefined): Promise<Viewer> {
  const stdout = await gh(["api", "graphql", "-f", `query=${query}`], token);
  const viewer = (JSON.parse(stdout) as { data?: { viewer?: Viewer } }).data?.viewer;
  if (!viewer) throw new Error("GitHub returned no viewer");
  return viewer;
}

async function fetchActivity(
  dates: ReadonlyArray<string>,
  token: string | undefined,
): Promise<ReadonlyArray<Contribution>> {
  let viewer: Record<string, DayActivity>;
  try {
    viewer = await queryViewer(activityQuery(dates), token);
  } catch (error) {
    if (dates.length === 1 || !/resource limits/i.test(String(error))) throw error;
    const middle = Math.ceil(dates.length / 2);
    return [
      ...(await fetchActivity(dates.slice(0, middle), token)),
      ...(await fetchActivity(dates.slice(middle), token)),
    ];
  }
  return dates.flatMap((date, index) => {
    const day = viewer[`d${index}`]!;
    return [
      ...(Object.keys(BY_REPOSITORY) as Array<keyof typeof BY_REPOSITORY>).flatMap((type) =>
        day[BY_REPOSITORY[type]].map(({ repository, contributions }) => ({
          date,
          repository,
          type,
          count: contributions.totalCount,
        })),
      ),
      ...day.repositoryContributions.nodes.map(({ repository }) => ({
        date,
        repository,
        type: "repository" as const,
        count: 1,
      })),
    ];
  });
}

async function fetchAllActivity(dates: ReadonlyArray<string>, token: string | undefined) {
  const requests = Array.from({ length: Math.ceil(dates.length / DAYS_PER_REQUEST) }, (_, index) =>
    dates.slice(index * DAYS_PER_REQUEST, (index + 1) * DAYS_PER_REQUEST),
  );
  const answers: Array<ReadonlyArray<Contribution>> = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: REQUESTS_AT_ONCE }, async () => {
      for (let index = next++; index < requests.length; index = next++) {
        answers[index] = await fetchActivity(requests[index]!, token);
      }
    }),
  );
  return answers.flat();
}

/**
 * Runs `gh` locally so the GitHub token never reaches the page. `T3CODE_GITHUB_LOGIN` (for
 * example in the repo's gitignored `.env`) pins one signed-in `gh` account, so switching the
 * active account doesn't switch the calendar.
 */
export async function fetchContributions(): Promise<string> {
  const login = process.env.T3CODE_GITHUB_LOGIN?.trim();
  const token = login
    ? await gh(["auth", "token", "--hostname", "github.com", "--user", login]).then(
        (value) => value.trim(),
        () => undefined,
      )
    : undefined;
  const viewer = await queryViewer<CalendarViewer>(CALENDAR_QUERY, token);
  const calendar = viewer.contributionsCollection.contributionCalendar;
  const days = calendar.weeks.flatMap((week) => week.contributionDays);
  const contributions = await fetchAllActivity(
    days.filter((day) => day.contributionCount > 0).map((day) => day.date),
    token,
  );
  const repositories = [
    ...new Map(contributions.map(({ repository }) => [repository.nameWithOwner, repository])),
  ].map(([name, { primaryLanguage }]) => ({ name, language: primaryLanguage }));
  const indexes = new Map(repositories.map(({ name }, index) => [name, index]));
  return JSON.stringify({
    login: viewer.login,
    total: calendar.totalContributions,
    fetchedAt: new Date().toISOString(),
    days: days.map((day) => ({
      date: day.date,
      count: day.contributionCount,
      level: LEVELS[day.contributionLevel] ?? 0,
    })),
    repositories,
    activity: contributions.map(({ date, repository, type, count }) => ({
      date,
      repository: indexes.get(repository.nameWithOwner),
      type,
      count,
    })),
  });
}

/** Caches for 15 minutes unless asked for `fresh`, and shares one in-flight request. */
export function createContributionsReader(): (fresh?: boolean) => Promise<string> {
  let cached: { body: string; at: number } | undefined;
  let pending: Promise<string> | undefined;
  return (fresh = false) => {
    if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.body);
    pending ??= fetchContributions()
      .then((body) => {
        cached = { body, at: Date.now() };
        return body;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}
