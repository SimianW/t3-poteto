import { formatCount, formatDayShort } from "@t3tools/shared/usageFormat";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { useState, type ReactNode } from "react";

import { cn } from "../../lib/utils";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { USAGE_FIRST_CELL, USAGE_HEAD, USAGE_NAME_COLUMN, USAGE_ROW } from "../usage/usageLayout";
import { UsageRowButton, UsageRowShare, UsageShowMore } from "../usage/UsageTable";
import {
  type Contribution,
  type ContributionType,
  type GitHubActivityPeriod,
  type GitHubActivityTab,
  type GitHubRepository,
  rankRepositories,
  splitMinorRows,
  sumBy,
} from "./gitHubActivity.logic";
import { formatDate } from "./gitHubDates";
import { openOnGitHub } from "./openOnGitHub";
import { RepositoryMark } from "./RepositoryMark";
import { TYPE_LABELS } from "./gitHubPresentation";

const TYPE_COLUMNS = [
  { type: "commit", className: "w-20" },
  { type: "pullRequest", className: "w-26" },
  { type: "issue", className: "w-16" },
] as const satisfies readonly { type: ContributionType; className: string }[];
const TYPE_CELL = "hidden @4xl/usage-page:table-cell";

interface Row {
  readonly key: string;
  readonly name: ReactNode;
  readonly color: string;
  readonly count: number;
  readonly byType: ReadonlyMap<ContributionType | null, number>;
}

export function GitHubBreakdown({
  selected,
  tab,
  period,
  colorOf,
  nameOf,
}: {
  readonly selected: readonly Contribution[];
  readonly tab: GitHubActivityTab;
  readonly period: GitHubActivityPeriod;
  readonly colorOf: (repository: GitHubRepository | null) => string;
  readonly nameOf: (repository: GitHubRepository) => string;
}) {
  const gt = useGT();
  const locale = useLocale();
  const [breakdown, setBreakdown] = useState<"repository" | "time">("repository");
  const byRepository = breakdown === "repository";
  const time = period === 365 ? gt`Month` : gt`Day`;
  const timeOf = ({ date }: Contribution) => (period === 365 ? date.slice(0, 7) : date);

  const rows: readonly Row[] = byRepository
    ? rankRepositories(selected).map(({ repository, count }) => ({
        key: repository?.name ?? "",
        name: repository ? (
          <UsageRowButton
            mark={<RepositoryMark color={colorOf(repository)} className="size-4" />}
            name={nameOf(repository)}
            onClick={() => openOnGitHub(repository.name)}
          />
        ) : (
          <span className="flex items-center gap-2">
            <RepositoryMark color={colorOf(null)} className="size-4" />
            <span className="truncate">{gt`Not listed by GitHub`}</span>
          </span>
        ),
        color: colorOf(repository),
        count,
        byType: sumBy(
          selected.filter((entry) => entry.repository === repository),
          ({ type }) => type,
        ),
      }))
    : [...sumBy(selected, timeOf)]
        .toSorted(([a], [b]) => b.localeCompare(a))
        .map(([key, count]) => ({
          key,
          name: (
            <span className="text-foreground">
              {period === 365
                ? formatDate(`${key}-01`, locale, { month: "long", year: "numeric" })
                : formatDayShort(key, locale)}
            </span>
          ),
          color: "var(--contrast-foreground)",
          count,
          byType: sumBy(
            selected.filter((entry) => timeOf(entry) === key),
            ({ type }) => type,
          ),
        }));

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-foreground">
          <T>Breakdown</T>
        </h2>
        <ToggleGroup
          aria-label={gt`Contribution breakdown`}
          variant="segmented"
          value={[breakdown]}
          onValueChange={(next) => {
            const value = next[0];
            if (value === "repository" || value === "time") setBreakdown(value);
          }}
        >
          <Toggle value="repository">{gt`Repository`}</Toggle>
          <Toggle value="time">{time}</Toggle>
        </ToggleGroup>
      </div>
      <BreakdownTable
        key={breakdown}
        heading={byRepository ? gt`Repository` : time}
        rows={rows}
        fold={byRepository}
        showTypes={tab === "all"}
      />
    </section>
  );
}

function BreakdownTable({
  heading,
  rows,
  fold,
  showTypes,
}: {
  readonly heading: string;
  readonly rows: readonly Row[];
  readonly fold: boolean;
  readonly showTypes: boolean;
}) {
  const m = useMessages();
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const { main, minor } = fold ? splitMinorRows(rows) : { main: rows, minor: [] };
  const total = rows.reduce((sum, { count }) => sum + count, 0);
  const peak = Math.max(...rows.map(({ count }) => count / total));
  const columns = showTypes ? TYPE_COLUMNS : [];

  return (
    <div>
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr className={USAGE_HEAD}>
            <th className={USAGE_NAME_COLUMN}>{heading}</th>
            <th className="w-14 font-normal @xl/usage-page:w-2/5 @xl/usage-page:text-left @4xl/usage-page:w-auto">
              <T context="column heading, percentage share">Share</T>
            </th>
            {columns.map(({ type, className }) => (
              <th key={type} className={cn("font-normal", className, TYPE_CELL)}>
                {m(TYPE_LABELS[type])}
              </th>
            ))}
            {showTypes ? (
              <th className={cn("w-16 font-normal", TYPE_CELL)}>
                <T>Other</T>
              </th>
            ) : null}
            <th className="w-16 font-normal">
              <T>Total</T>
            </th>
          </tr>
        </thead>
        <tbody>
          {[...main, ...(expanded ? minor : [])].map((row) => (
            <tr key={row.key} className={USAGE_ROW}>
              <td className={USAGE_FIRST_CELL}>{row.name}</td>
              <td>
                <UsageRowShare share={row.count / total} peak={peak} color={row.color} />
              </td>
              {columns.map(({ type }) => (
                <td key={type} className={TYPE_CELL}>
                  {formatCount(row.byType.get(type) ?? 0, locale)}
                </td>
              ))}
              {showTypes ? (
                <td className={TYPE_CELL}>
                  {formatCount(
                    TYPE_COLUMNS.reduce(
                      (rest, { type }) => rest - (row.byType.get(type) ?? 0),
                      row.count,
                    ),
                    locale,
                  )}
                </td>
              ) : null}
              <td className="text-foreground">{formatCount(row.count, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? (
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
