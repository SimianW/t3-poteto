import { ensureInlineContextReferences } from "@t3tools/client-runtime/composer-editor/inline-context-references";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { threadContextRecord } from "@t3tools/shared/composerContextReferences";
import { useGT } from "gt-react";
import { MessageSquareReplyIcon } from "lucide-react";

import { useComposerThreadDraft } from "../../composerDraftStore";
import { threadContextReference } from "../../lib/composerContextRecords";
import type { ThreadSurface } from "../../rightPanelStore";
import { useThreadShell } from "../../state/entities";
import { useChangedSinceMount } from "../../hooks/useChangedSinceMount";
import { cn } from "../../lib/utils";
import { AnimatedWidth } from "../AnimatedWidth";
import { Button } from "../ui/button";
import { CheckSwapIcon } from "../ui/check-swap-icon";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** Links the open side chat in the main chat's message, unsent. Nothing for a subagent. */
export function AddSideChatButton({
  parentRef,
  surface,
  onAdd,
}: {
  readonly parentRef: ScopedThreadRef;
  readonly surface: ThreadSurface;
  readonly onAdd: (parentRef: ScopedThreadRef, surface: ThreadSurface) => void;
}) {
  const gt = useGT();
  const threadRef = scopeThreadRef(parentRef.environmentId, surface.threadId);
  const shell = useThreadShell(threadRef);
  const { prompt } = useComposerThreadDraft(parentRef);
  // Closing an unused side chat deletes it, which would leave the link unreadable.
  if (shell?.lineage.sideChat !== true || shell.latestUserMessageAt === null) return null;
  const reference = threadContextReference(threadContextRecord(threadRef, shell.title));
  const added = ensureInlineContextReferences(prompt, [reference]) === prompt;
  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          size="xs"
          variant="ghost-muted"
          className="shrink-0 [-webkit-app-region:no-drag]"
          aria-disabled={added || undefined}
          onClick={() => {
            if (!added) onAdd(parentRef, surface);
          }}
        />
      }
      label={
        added
          ? gt`This side chat is in your main message`
          : gt`Link this side chat in your main message. Nothing is sent yet.`
      }
      side="bottom"
    >
      <AddedState key={surface.threadId} added={added} />
    </SharedTooltipTrigger>
  );
}

function AddedState({ added }: { readonly added: boolean }) {
  const gt = useGT();
  const changed = useChangedSinceMount(added);
  return (
    <>
      <CheckSwapIcon checked={added} icon={MessageSquareReplyIcon} />
      <AnimatedWidth>
        <span key={String(added)} className={cn("block", changed && "animate-swap-in")}>
          {added ? gt`Added` : gt`Add to main chat`}
        </span>
      </AnimatedWidth>
    </>
  );
}
