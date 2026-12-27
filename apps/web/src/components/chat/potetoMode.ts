import type { ThreadOutline } from "@t3tools/client-runtime/state/models";
import type { ThreadHistoryMeta } from "@t3tools/client-runtime/state/threads";
import type { MessageId } from "@t3tools/contracts/baseSchemas";
import { isSlashCommand } from "@t3tools/shared/composerTrigger";

const MAX_REMEMBERED_THREADS = 200;

// Mirrors CALL in ~/.agents/bin/poteto-sticky. Python's `^` starts a line only after "\n", and its
// `\w` covers every script.
const CALL =
  /(?:(?<![^\n])[ \t]*\/|(?<!\S)\$)poteto-mode(?![\p{L}\p{N}_-])(?:[ \t]+(off)(?![\p{L}\p{N}_]))?/giu;

/** Whether the last poteto-mode call in `text` turns it on, or null without a call. */
export function lastPotetoCall(text: string): boolean | null {
  const call = [...text.matchAll(CALL)].at(-1);
  return call ? call[1] === undefined : null;
}

/**
 * The sent text with a last line that turns poteto-mode off. A call the user wrote decides instead,
 * and a native command such as `/compact` would take the line as its argument, so both stay as is.
 */
export function withPotetoOff(text: string, attachments: ReadonlyArray<unknown>): string {
  return lastPotetoCall(text) === null && !isSlashCommand({ text, attachments })
    ? `${text}\n/poteto-mode off`
    : text;
}

export type PotetoSource = Pick<ThreadOutline, "messages" | "runs"> & {
  readonly thread: Pick<ThreadOutline["thread"], "activeProviderThreadId">;
};

/**
 * The loaded message whose call keeps poteto-mode on, false when it is off, or null when an unloaded
 * message could decide it.
 */
export function potetoCallFromMessages(
  { messages, runs, thread }: PotetoSource,
  history: Pick<ThreadHistoryMeta, "hasMoreHistory" | "gaps">,
): MessageId | false | null {
  const activeProviderThreadId = thread.activeProviderThreadId;
  for (const message of messages.toReversed()) {
    if (message.role !== "user" || message.createdBy !== "user" || message.notification) continue;
    const call = lastPotetoCall(message.text);
    if (call === null) continue;
    const run = runs.find((candidate) => candidate.id === message.runId);
    // The hook has not seen a message that waits in the queue or left it unsent.
    if (run?.status === "queued" || (run?.status === "cancelled" && run.startedAt === null))
      continue;
    // The hook keeps its state per provider session, so a call in an earlier one is over.
    if (
      run?.providerThreadId &&
      activeProviderThreadId &&
      run.providerThreadId !== activeProviderThreadId
    )
      continue;
    return call && message.id;
  }
  return history.hasMoreHistory || history.gaps?.length ? null : false;
}

/** The remembered threads with poteto-mode on, latest last; the same array when nothing changes. */
export function rememberPotetoThread(
  threads: ReadonlyArray<string>,
  key: string,
  on: boolean,
): ReadonlyArray<string> {
  if (threads.includes(key) === on) return threads;
  return on
    ? [...threads, key].slice(-MAX_REMEMBERED_THREADS)
    : threads.filter((thread) => thread !== key);
}

/** A thread's key and the message its poteto-mode was dismissed at. */
export type PotetoDismissal = readonly [threadKey: string, messageId: string];

/** Whether the dismissal at `dismissedAt` covers `call`, the call that keeps the mode on. */
export function isPotetoCallDismissed(
  messages: ReadonlyArray<{ readonly id: string }>,
  call: string | null,
  dismissedAt: string | undefined,
): boolean {
  if (dismissedAt === undefined) return false;
  if (call === null || call === dismissedAt) return true;
  // Without its call loaded, a mode is dismissed at the newest message, so older calls are covered.
  const position = (id: string) => messages.findIndex((message) => message.id === id);
  return position(call) < position(dismissedAt);
}

/** The dismissals with this thread's one replaced or, with null, dropped; latest last. */
export function rememberPotetoDismissal(
  dismissals: ReadonlyArray<PotetoDismissal>,
  key: string,
  messageId: string | null,
): ReadonlyArray<PotetoDismissal> {
  const others = dismissals.filter(([thread]) => thread !== key);
  return messageId === null
    ? others
    : [...others, [key, messageId] as const].slice(-MAX_REMEMBERED_THREADS);
}
