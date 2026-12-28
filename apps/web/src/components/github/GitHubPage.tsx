import { formatDayShort } from "@t3tools/shared/usageFormat";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { CalendarDaysIcon, ChevronDownIcon } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";

import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { GitHubIcon } from "../Icons";
import { useNavigateToMainApp } from "../sidebar/mainAppLocation";
import { Button } from "../ui/button";
import {
  Menu,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuShortcut,
  MenuTrigger,
} from "../ui/menu";
import { RefreshIcon } from "../ui/refresh-icon";
import { UsagePageShell, UsageToolbar } from "../usage/UsagePageShell";
import {
  optionForDigit,
  steppedOption,
  usageEscapeCloses,
  usageShortcutBlocked,
} from "../usage/usageShortcuts";
import type { GitHubActivityPeriod } from "./gitHubActivity.logic";
import { loadGitHubActivity, useGitHubActivity } from "./gitHubActivityStore";
import { GitHubOverview } from "./GitHubOverview";
import { useGitHubPagePreferences } from "./gitHubPagePreferences";
import { openOnGitHub } from "./openOnGitHub";
import { PERIOD_OPTIONS, TAB_OPTIONS } from "./gitHubPresentation";
import { GitHubSkeleton } from "./GitHubSkeleton";

export function GitHubPage() {
  const gt = useGT();
  const m = useMessages();
  const { data, live, loading } = useGitHubActivity();
  const [preferences, setPreferences] = useGitHubPagePreferences();
  const [pinned, setPinned] = useState<string | null>(null);
  const navigateToMainApp = useNavigateToMainApp();
  const { period } = preferences;
  // Without its list of contributions, a snapshot only knows how many there were.
  const listed = data === null || data.activity !== undefined;
  const tab = listed ? preferences.tab : "all";

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.repeat || event.isComposing || isCommandPaletteOpen())
      return;
    const consume = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (usageEscapeCloses(event)) {
      consume();
      if (pinned !== null) setPinned(null);
      else void navigateToMainApp();
      return;
    }
    if (data === null || usageShortcutBlocked(event.target)) return;
    const nextTab = listed ? steppedOption(event, TAB_OPTIONS, tab) : undefined;
    const nextPeriod = optionForDigit(event, PERIOD_OPTIONS)?.days;
    if (!nextTab && !nextPeriod) return;
    consume();
    setPreferences({ tab: nextTab ?? tab, period: nextPeriod ?? period });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window capture keydown listener for the page's tab, period and close keys, as on the Usage page
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  return (
    <UsagePageShell
      area="github"
      title="GitHub"
      breadcrumbLabel={gt`GitHub breadcrumb`}
      noPanelLabel={gt`GitHub has no side panel`}
    >
      {data === null && !loading ? (
        <div className="flex flex-col gap-1 py-12 text-center text-sm text-muted-foreground">
          <p>
            <T>No GitHub activity here yet.</T>
          </p>
          <p>
            <T>
              It comes from the GitHub CLI. Sign in with{" "}
              <code className="whitespace-nowrap text-foreground">gh auth login</code>, then open
              this page again.
            </T>
          </p>
        </div>
      ) : (
        <>
          <UsageToolbar
            label={gt`Kind of contribution`}
            options={TAB_OPTIONS.filter(({ value }) => listed || value === "all").map(
              ({ value, label }) => ({ value, label: m(label) }),
            )}
            value={tab}
            onChange={(next) => setPreferences({ ...preferences, tab: next })}
          >
            <PeriodMenu
              period={period}
              dates={data?.days.slice(-period).map(({ date }) => date) ?? []}
              onSelect={(next) => setPreferences({ ...preferences, period: next })}
            />
            <Button
              variant="outline"
              aria-label={gt`Open on GitHub`}
              disabled={data === null}
              onClick={() => openOnGitHub(data?.login ?? "")}
            >
              <GitHubIcon aria-hidden className="size-4" />
              <span className="hidden @xl/usage-page:inline">
                <T>Open on GitHub</T>
              </span>
            </Button>
            {live ? (
              <Button
                variant="outline"
                size="icon"
                aria-label={gt`Refresh GitHub activity`}
                aria-busy={loading}
                disabled={loading}
                onClick={() => loadGitHubActivity({ fresh: true })}
              >
                <RefreshIcon size="md" refreshing={loading} />
              </Button>
            ) : null}
          </UsageToolbar>
          {data === null ? (
            <GitHubSkeleton tab={tab} />
          ) : (
            <GitHubOverview
              data={data}
              tab={tab}
              period={period}
              pinned={pinned}
              setPinned={setPinned}
            />
          )}
        </>
      )}
    </UsagePageShell>
  );
}

/** Looks like the Usage page's period picker, without its calendar. */
function PeriodMenu({
  period,
  dates,
  onSelect,
}: {
  readonly period: GitHubActivityPeriod;
  readonly dates: readonly string[];
  readonly onSelect: (period: GitHubActivityPeriod) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const label = m(PERIOD_OPTIONS.find(({ days }) => days === period)!.label);
  const [start, end] = [dates[0], dates.at(-1)];
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="outline" />}
        aria-label={gt`Period: ${{ period: label }}`}
        className="min-w-0 flex-1 justify-start @xl/usage-page:flex-none"
      >
        <CalendarDaysIcon aria-hidden className="size-4" />
        <span className="truncate">{label}</span>
        {start && end ? (
          <span className="hidden truncate text-muted-foreground @5xl/usage-page:inline">
            {gt`${{ start: formatDayShort(start, locale) }} – ${{ end: formatDayShort(end, locale) }}`}
          </span>
        ) : null}
        <ChevronDownIcon aria-hidden className="ms-auto size-3 shrink-0 text-muted-foreground/70" />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuRadioGroup
          value={period}
          onValueChange={(value) => {
            const option = PERIOD_OPTIONS.find(({ days }) => days === value);
            if (option) onSelect(option.days);
          }}
        >
          {PERIOD_OPTIONS.map((option) => (
            <MenuRadioItem key={option.days} value={option.days} closeOnClick>
              <span className="flex items-center gap-4">
                {m(option.label)}
                <MenuShortcut className="max-sm:hidden">{option.digit}</MenuShortcut>
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
