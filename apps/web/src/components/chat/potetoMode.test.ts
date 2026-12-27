import { describe, expect, it } from "vite-plus/test";

import {
  lastPotetoCall,
  potetoModeFromMessages,
  type PotetoSource,
  rememberPotetoThread,
} from "./potetoMode";

describe("lastPotetoCall", () => {
  it.each([
    ["/poteto-mode", true],
    ["fix this\n \t/poteto-mode please", true],
    ["fix this with $poteto-mode, thanks", true],
    ["/Poteto-Mode OFF", false],
    ["$poteto-mode off", false],
    ["/poteto-mode offline first", true],
    ["/poteto-mode\noff", true],
    ["/poteto-mode off\nno wait\n/poteto-mode", true],
    ["$poteto-mode and then $poteto-mode off", false],
    ["what does /poteto-mode do?", null],
    ["/poteto-mode-x", null],
    ["$poteto-mode_x", null],
    ["/poteto-mode模式", null],
    ["a$poteto-mode", null],
    ["`/poteto-mode`", null],
    ["poteto-mode", null],
  ])("reads %j as %s", (text, expected) => {
    expect(lastPotetoCall(text)).toBe(expected);
  });
});

describe("potetoModeFromMessages", () => {
  const full = { hasMoreHistory: false };
  const user = (text: string, extra: object = {}) => ({
    role: "user",
    createdBy: "user",
    runId: "run",
    text,
    ...extra,
  });
  const source = (
    messages: ReadonlyArray<object>,
    { run = {}, active = "session" as string | null } = {},
  ) =>
    ({
      messages,
      runs: [{ id: "run", status: "completed", providerThreadId: "session", ...run }],
      thread: { activeProviderThreadId: active },
    }) as unknown as PotetoSource;

  it("lets the last message with a call win", () => {
    const messages = [user("/poteto-mode"), user("/poteto-mode off"), user("go on")];
    expect(potetoModeFromMessages(source(messages), full)).toBe(false);
    expect(potetoModeFromMessages(source(messages.slice(0, 1)), full)).toBe(true);
  });

  it.each([
    ["an assistant message", user("/poteto-mode", { role: "assistant", createdBy: "agent" })],
    ["an agent's prompt", user("/poteto-mode", { createdBy: "agent" })],
    ["a notification", user("/poteto-mode", { notification: {} })],
  ])("ignores a call in %s", (_name, message) => {
    expect(potetoModeFromMessages(source([message]), full)).toBe(false);
  });

  it("ignores a call that is still queued", () => {
    const queued = source([user("/poteto-mode")], { run: { status: "queued" } });
    expect(potetoModeFromMessages(queued, full)).toBe(false);
  });

  it("ignores a call in another provider session, unless a session is unknown", () => {
    const call = [user("/poteto-mode")];
    expect(potetoModeFromMessages(source(call, { active: "newer" }), full)).toBe(false);
    expect(potetoModeFromMessages(source(call, { active: null }), full)).toBe(true);
    const unknown = source(call, { active: "newer", run: { providerThreadId: null } });
    expect(potetoModeFromMessages(unknown, full)).toBe(true);
    const unloadedRun = source([user("/poteto-mode", { runId: "gone" })], { active: "newer" });
    expect(potetoModeFromMessages(unloadedRun, full)).toBe(true);
  });

  it("leaves the answer open while history is missing", () => {
    const none = source([user("hello")]);
    const gap = { seamItemId: "item", ordinal: 9, afterOrdinal: 2, cursor: "cursor" };
    expect(potetoModeFromMessages(none, full)).toBe(false);
    expect(potetoModeFromMessages(none, { hasMoreHistory: true })).toBeNull();
    expect(potetoModeFromMessages(none, { hasMoreHistory: false, gaps: [gap] })).toBeNull();
  });
});

it("rememberPotetoThread keeps the latest threads and drops one that turned off", () => {
  const many = Array.from({ length: 250 }, (_, index) => `thread-${index}`);
  const kept = many.reduce<ReadonlyArray<string>>(
    (threads, key) => rememberPotetoThread(threads, key, true),
    [],
  );
  expect(kept).toEqual(many.slice(-200));
  expect(rememberPotetoThread(kept, "thread-249", false)).toEqual(many.slice(-200, -1));
  expect(rememberPotetoThread(kept, "thread-249", true)).toBe(kept);
});
