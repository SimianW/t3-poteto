import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { responseSpeedsByRun, selectResponseSpeeds } from "./responseSpeed";

const at = (seconds: number) => DateTime.makeUnsafe(seconds * 1_000);

const prompt = { type: "user_message", messageId: "prompt" };
const tool = (start: number, end: number | null, extra: object = {}) => ({
  type: "command_execution",
  startedAt: at(start),
  completedAt: end === null ? null : at(end),
  ...extra,
});
const turn = (start: number, end: number, outputTokens: number, extra: object = {}) => ({
  startedAt: at(start),
  completedAt: at(end),
  turnTokenUsage: { usageStatus: "complete", outputTokens },
  ...extra,
});

function speedOf(input: {
  readonly turns: ReadonlyArray<object>;
  readonly items?: ReadonlyArray<object>;
  readonly status?: string;
}) {
  const thread = {
    runs: [{ id: "run", status: input.status ?? "completed", userMessageId: "prompt" }],
    attempts: input.turns.map((_, index) => ({
      id: `attempt-${index}`,
      runId: "run",
      providerTurnId: `turn-${index}`,
    })),
    providerTurns: input.turns.map((value, index) => ({
      id: `turn-${index}`,
      runAttemptId: `attempt-${index}`,
      ...value,
    })),
    turnItems: (input.items ?? [prompt]).map((item, ordinal) => ({
      runId: "run",
      ordinal,
      startedAt: at(0),
      completedAt: at(0),
      ...item,
    })),
  } as unknown as ThreadStructure;
  return selectResponseSpeeds(thread)[0];
}

describe("selectResponseSpeeds", () => {
  it("divides output tokens by the whole turn when no tool ran", () => {
    const text = { type: "assistant_message", startedAt: at(9), completedAt: at(10) };
    expect(speedOf({ turns: [turn(0, 10, 900)], items: [prompt, text] })).toMatchObject({
      tokensPerSecond: 90,
      approximate: false,
      outputTokens: 900,
      modelMs: 10_000,
      totalMs: 10_000,
    });
  });

  it.each([
    ["counts overlapping tools once", [tool(2, 5), tool(3, 6)], 6_000],
    ["clips background work that outlives the turn", [tool(8, 500)], 8_000],
    ["clips work that is still running", [tool(8, null)], 8_000],
    [
      "leaves out a card the model did not wait for",
      [{ ...tool(1, 9), type: "user_input_request", responseMode: "message" }],
      10_000,
    ],
  ])("%s", (_name, items, modelMs) => {
    expect(speedOf({ turns: [turn(0, 10, 900)], items: [prompt, ...items] })).toMatchObject({
      modelMs,
      approximate: false,
    });
  });

  it("marks the speed approximate when tools took over 60% of the turn", () => {
    const items = [prompt, tool(0, 7)];
    expect(speedOf({ turns: [turn(0, 10, 900)], items })).toMatchObject({
      tokensPerSecond: 300,
      approximate: true,
    });
  });

  it("does not count waiting for the user as model or tool time", () => {
    const items = [prompt, { ...tool(0, 90), type: "approval_request" }, tool(90, 92)];
    expect(speedOf({ turns: [turn(0, 100, 800)], items })).toMatchObject({
      tokensPerSecond: 100,
      approximate: false,
    });
  });

  it("adds up a run's attempts and skips a dropped prompt", () => {
    const dropped = turn(0, 5, 0, { promptDropped: true, turnTokenUsage: undefined });
    const turns = [dropped, turn(10, 14, 300), turn(20, 26, 700)];
    expect(speedOf({ turns, items: [prompt, tool(12, 22)] })).toMatchObject({
      outputTokens: 1_000,
      totalMs: 10_000,
      modelMs: 6_000,
    });
  });

  it.each([
    [
      "a turn's usage is incomplete",
      {
        turns: [
          turn(0, 10, 900),
          turn(10, 20, 0, { turnTokenUsage: { usageStatus: "partial", outputTokens: 50 } }),
        ],
      },
    ],
    ["the run has not completed", { turns: [turn(0, 10, 900)], status: "interrupted" }],
    ["there are too few tokens", { turns: [turn(0, 10, 19)] }],
    ["the model barely ran", { turns: [turn(0, 10, 900)], items: [prompt, tool(0, 9.6)] }],
    [
      "work is still folded on the server",
      { turns: [turn(0, 10, 900)], items: [prompt, tool(1, 2, { deferredWork: {} })] },
    ],
    [
      "the loaded history starts after the prompt",
      { turns: [turn(0, 10, 900)], items: [tool(1, 2)] },
    ],
  ])("shows nothing when %s", (_name, input) => {
    expect(speedOf(input)).toBeUndefined();
  });
});

it("responseSpeedsByRun drops only runs that a history gap cuts into", () => {
  const speed = speedOf({ turns: [turn(0, 10, 900)], items: [prompt, tool(1, 2), tool(3, 4)] })!;
  const runs = (afterOrdinal: number, ordinal: number) =>
    responseSpeedsByRun([speed], [{ afterOrdinal, ordinal }]).size;
  expect(responseSpeedsByRun([speed], undefined).size).toBe(1);
  expect(runs(0, 2)).toBe(0);
  expect(runs(-5, 0)).toBe(1);
  expect(runs(3, 9)).toBe(1);
});
