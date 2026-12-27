import type { ThreadOutline } from "@t3tools/client-runtime/state/models";
import type { ThreadHistoryMeta } from "@t3tools/client-runtime/state/threads";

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

export type PotetoSource = Pick<ThreadOutline, "messages" | "runs"> & {
  readonly thread: Pick<ThreadOutline["thread"], "activeProviderThreadId">;
};

/** What the loaded messages say about poteto-mode, or null when an unloaded one could decide it. */
export function potetoModeFromMessages(
  { messages, runs, thread }: PotetoSource,
  history: Pick<ThreadHistoryMeta, "hasMoreHistory" | "gaps">,
): boolean | null {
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
    return call;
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
