import { createFileRoute } from "@tanstack/react-router";

import { GitHubPage } from "../components/github/GitHubPage";

export const Route = createFileRoute("/_chat/github")({
  component: GitHubPage,
});
