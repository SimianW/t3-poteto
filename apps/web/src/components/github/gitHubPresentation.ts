import { msg } from "gt-react";

import { ink } from "../usage/usageBreakdown";
import type {
  ContributionType,
  GitHubActivityPeriod,
  GitHubActivityTab,
} from "./gitHubActivity.logic";

const mix = (color: string, percent: number, other: string) =>
  `color-mix(in oklab, ${color} ${percent}%, ${other})`;

/**
 * Colors for repositories, which have none of their own. Neighbors stay apart for color-blind
 * readers in light and dark; the last two only come up when many repositories compete.
 */
export const REPOSITORY_COLORS = [
  "var(--contrast-foreground)",
  mix("var(--info)", 90, "var(--muted-foreground)"),
  mix("var(--warning)", 72, "var(--background)"),
  mix(mix("var(--info)", 45, "var(--destructive)"), 80, "var(--foreground)"),
  mix("var(--success)", 72, "var(--background)"),
  mix(mix("var(--destructive)", 75, "var(--warning)"), 90, "var(--foreground)"),
  mix(mix("var(--info)", 45, "var(--success)"), 75, "var(--background)"),
  ink(52),
];
export const OTHERS_COLOR = ink(30);

export const TYPE_COLORS: Record<ContributionType, string> = {
  commit: ink(100),
  pullRequest: ink(60),
  issue: ink(42),
  review: ink(78),
  repository: ink(52),
};

export const TYPE_LABELS: Record<ContributionType, string> = {
  commit: msg("Commits"),
  pullRequest: msg("Pull requests"),
  issue: msg("Issues"),
  review: msg("Reviews"),
  repository: msg("New repositories"),
};

export const TAB_OPTIONS = [
  { value: "all", label: msg("All") },
  { value: "commit", label: TYPE_LABELS.commit },
  { value: "pullRequest", label: TYPE_LABELS.pullRequest },
  { value: "issue", label: TYPE_LABELS.issue },
] as const satisfies readonly { value: GitHubActivityTab; label: string }[];

export const PERIOD_OPTIONS = [
  { days: 30, label: msg("30 days"), digit: "1" },
  { days: 90, label: msg("90 days"), digit: "2" },
  { days: 365, label: msg("12 months"), digit: "3" },
] as const satisfies readonly { days: GitHubActivityPeriod; label: string; digit: string }[];
