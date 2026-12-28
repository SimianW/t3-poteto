import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

const GitHubPagePreferences = Schema.Struct({
  tab: Schema.Literals(["all", "commit", "pullRequest", "issue"]),
  period: Schema.Literals([30, 90, 365]),
});
const DEFAULT_PREFERENCES: typeof GitHubPagePreferences.Type = { tab: "all", period: 365 };

/** Remembered on this device. */
export function useGitHubPagePreferences() {
  return useLocalStorage(
    "t3code:github-page-preferences:v1",
    DEFAULT_PREFERENCES,
    GitHubPagePreferences,
  );
}
