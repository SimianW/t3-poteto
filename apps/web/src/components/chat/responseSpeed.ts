import type {
  ThreadStructure,
  ThreadStructureTurnItem,
} from "@t3tools/client-runtime/state/models";
import type { ThreadHistoryGap } from "@t3tools/client-runtime/state/threads";
import type { RunId } from "@t3tools/contracts/baseSchemas";
import {
  isDeliveredProviderTurn,
  type OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";

const MIN_TOKENS = 20;
const MIN_MODEL_MS = 500;
const APPROXIMATE_TOOL_SHARE = 0.6;

export interface ResponseSpeed {
  readonly runId: RunId;
  readonly tokensPerSecond: number;
  /** Tools took most of the turn. Writing their arguments counts as tool time, so the speed reads high. */
  readonly approximate: boolean;
  readonly outputTokens: number;
  readonly modelMs: number;
  readonly totalMs: number;
  /** The run's loaded items, by ordinal, to compare with gaps in the loaded history. */
  readonly firstOrdinal: number;
  readonly lastOrdinal: number;
}

type SpeedSource = Pick<ThreadStructure, "runs" | "attempts" | "providerTurns" | "turnItems">;
type Span = readonly [start: number, end: number];

function itemRole(item: ThreadStructureTurnItem): "tool" | "waiting" | "ignored" {
  switch (item.type) {
    case "assistant_message":
    case "reasoning":
    case "proposed_plan":
    case "user_message":
    case "checkpoint":
    // These cards stay open while the model works on. A tool that waits for one has its own item.
    case "link_request":
    case "feedback_request":
    case "handoff_request":
      return "ignored";
    case "user_input_request":
      return item.responseMode === "message" ? "ignored" : "waiting";
    case "approval_request":
    case "secret_request":
      return "waiting";
    default:
      return "tool";
  }
}

/** How much of `windows` the spans cover. Work can outlive its turn, so spans are clipped. */
function coveredMs(spans: ReadonlyArray<Span>, windows: ReadonlyArray<Span>): number {
  const sorted = spans.toSorted((a, b) => a[0] - b[0]);
  let covered = 0;
  for (const [start, end] of windows) {
    let reached = start;
    for (const span of sorted) {
      const from = Math.max(span[0], reached);
      const to = Math.min(span[1], end);
      if (to <= from) continue;
      covered += to - from;
      reached = to;
    }
  }
  return covered;
}

function itemsFullyLoaded(
  run: OrchestrationV2Run,
  items: ReadonlyArray<ThreadStructureTurnItem>,
): boolean {
  return (
    items.every((item) => item.deferredWork === undefined) &&
    // A run starts with its prompt or, when woken, a notification. A page can start after it.
    (items[0]?.type === "notification" ||
      items.some((item) => item.type === "user_message" && item.messageId === run.userMessageId))
  );
}

function responseSpeed(
  run: OrchestrationV2Run,
  { attempts, providerTurns }: SpeedSource,
  items: ReadonlyArray<ThreadStructureTurnItem>,
): ResponseSpeed | null {
  if (run.status !== "completed" || !itemsFullyLoaded(run, items)) return null;
  const runAttempts = attempts.filter((attempt) => attempt.runId === run.id);
  const attemptIds = new Set(runAttempts.map((attempt) => attempt.id));
  const turns = providerTurns.filter(
    (turn) => turn.runAttemptId !== null && attemptIds.has(turn.runAttemptId),
  );
  const turnIds = new Set(turns.map((turn) => turn.id));
  if (
    runAttempts.some(
      (attempt) => attempt.providerTurnId !== null && !turnIds.has(attempt.providerTurnId),
    )
  )
    return null;

  let outputTokens = 0;
  let totalMs = 0;
  const windows: Span[] = [];
  for (const turn of turns) {
    if (!isDeliveredProviderTurn(turn)) continue;
    if (
      turn.turnTokenUsage?.usageStatus !== "complete" ||
      turn.startedAt === null ||
      turn.completedAt === null
    )
      return null;
    const window: Span = [
      DateTime.toEpochMillis(turn.startedAt),
      DateTime.toEpochMillis(turn.completedAt),
    ];
    windows.push(window);
    totalMs += window[1] - window[0];
    outputTokens += turn.turnTokenUsage.outputTokens;
  }

  const waiting: Span[] = [];
  const blocked: Span[] = [];
  for (const item of items) {
    const role = itemRole(item);
    if (role === "ignored" || item.startedAt === null) continue;
    const span: Span = [
      DateTime.toEpochMillis(item.startedAt),
      item.completedAt === null ? Infinity : DateTime.toEpochMillis(item.completedAt),
    ];
    blocked.push(span);
    if (role === "waiting") waiting.push(span);
  }
  const blockedMs = coveredMs(blocked, windows);
  const waitingMs = coveredMs(waiting, windows);
  const modelMs = totalMs - blockedMs;
  if (outputTokens < MIN_TOKENS || modelMs < MIN_MODEL_MS) return null;
  return {
    runId: run.id,
    tokensPerSecond: outputTokens / (modelMs / 1_000),
    approximate: blockedMs - waitingMs > APPROXIMATE_TOOL_SHARE * (totalMs - waitingMs),
    outputTokens,
    modelMs,
    totalMs,
    firstOrdinal: Math.min(...items.map((item) => item.ordinal)),
    lastOrdinal: Math.max(...items.map((item) => item.ordinal)),
  };
}

const NO_SPEEDS: ReadonlyArray<ResponseSpeed> = [];

/** The model's output speed in each completed run whose usage and items are all known. */
export function selectResponseSpeeds(thread: SpeedSource | null): ReadonlyArray<ResponseSpeed> {
  if (thread === null) return NO_SPEEDS;
  const itemsByRun = Map.groupBy(thread.turnItems, (item) => item.runId);
  return thread.runs.flatMap((run) => {
    const items = itemsByRun.get(run.id);
    const speed = items && responseSpeed(run, thread, items);
    return speed ? [speed] : [];
  });
}

/** Without the runs that a gap in the loaded history cuts into. */
export function responseSpeedsByRun(
  speeds: ReadonlyArray<ResponseSpeed>,
  gaps: ReadonlyArray<Pick<ThreadHistoryGap, "afterOrdinal" | "ordinal">> | undefined,
): ReadonlyMap<RunId, ResponseSpeed> {
  return new Map(
    speeds
      .filter(
        ({ firstOrdinal, lastOrdinal }) =>
          !gaps?.some((gap) => gap.afterOrdinal <= lastOrdinal && gap.ordinal > firstOrdinal),
      )
      .map((speed) => [speed.runId, speed]),
  );
}
