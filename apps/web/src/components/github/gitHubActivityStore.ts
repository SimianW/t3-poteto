import { useEffect } from "react";
import { create } from "zustand";

import type { GitHubActivity } from "./gitHubActivity.logic";

/**
 * Built frontends ask the local service in scripts/custom-frontend/service.ts and fall back to the
 * snapshot taken at build time. The dev server answers the same-origin path itself.
 */
const SERVICE_URL = "http://127.0.0.1:5734/github-contributions.json";
/** Matches `GITHUB_CONTRIBUTIONS_PATH` in vite/githubContributions.ts. */
const SAME_ORIGIN_URL = "/github-contributions.json";
const LIVE_URL = import.meta.env.PROD ? SERVICE_URL : SAME_ORIGIN_URL;
const SNAPSHOT_URL = import.meta.env.PROD ? SAME_ORIGIN_URL : null;

const STALE_MS = 10 * 60_000;
/** The service asks GitHub several times before its first answer. */
const ANSWER_MS = 90_000;
/** A service that has its answer ready beats the snapshot, so the figures don't change on screen. */
const SNAPSHOT_DELAY_MS = 300;

interface GitHubActivityState {
  readonly data: GitHubActivity | null;
  /** Whether `data` can be refreshed, unlike a build's snapshot. */
  readonly live: boolean;
  readonly loading: boolean;
}

export const useGitHubActivityStore = create<GitHubActivityState>(() => ({
  data: null,
  live: false,
  loading: true,
}));

let loadedAt = 0;
let pending: Promise<void> | null = null;

async function read(url: string): Promise<GitHubActivity | null> {
  const data = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(ANSWER_MS) })
    .then((response) => (response.ok ? (response.json() as Promise<GitHubActivity>) : null))
    .catch(() => null);
  return Array.isArray(data?.days) && data.days.length > 0 ? data : null;
}

async function load(fresh: boolean) {
  const { getState, setState } = useGitHubActivityStore;
  setState({ loading: true });
  const answer = read(fresh ? `${LIVE_URL}?fresh` : LIVE_URL);
  if (getState().data === null && SNAPSHOT_URL !== null) {
    const snapshot = read(SNAPSHOT_URL);
    await Promise.race([
      answer,
      new Promise((resolve) => window.setTimeout(resolve, SNAPSHOT_DELAY_MS)),
    ]);
    setState({ data: await snapshot });
  }
  const live = await answer;
  // A service from before this page has no repositories, which the build's snapshot does.
  const usable = live !== null && (live.activity !== undefined || !getState().data?.activity);
  if (usable) loadedAt = Date.now();
  setState(usable ? { data: live, live: true, loading: false } : { loading: false });
}

export function loadGitHubActivity({ fresh = false } = {}) {
  pending ??= load(fresh).finally(() => {
    pending = null;
  });
}

function loadIfStale() {
  if (Date.now() - loadedAt > STALE_MS) loadGitHubActivity();
}

/** Loads the activity while the page is open, and again on returning to it later. */
export function useGitHubActivity() {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the local GitHub endpoint on opening the page and on window focus.
  useEffect(() => {
    loadIfStale();
    window.addEventListener("focus", loadIfStale);
    return () => window.removeEventListener("focus", loadIfStale);
  }, []);
  return useGitHubActivityStore();
}
