import { describe, expect, it } from "vite-plus/test";

import {
  isPotetoCallDismissed,
  lastPotetoCall,
  potetoCallFromMessages,
  type PotetoDismissal,
  type PotetoSource,
  rememberPotetoDismissal,
  rememberPotetoThread,
  withPotetoOff,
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
    ["fix this with /poteto-mode please", true],
    ["帮我用/poteto-mode改一下", true],
    ["then turn /poteto-mode off again", false],
    ["read ~/.agents/skills/poteto-mode/SKILL.md", null],
    ["open /poteto-mode/SKILL.md or /poteto-mode.md", null],
    ["/poteto-mode-x", null],
    ["$poteto-mode_x", null],
    ["a$poteto-mode", null],
    ["`/poteto-mode`", null],
    ["poteto-mode", null],
  ])("reads %j as %s", (text, expected) => {
    expect(lastPotetoCall(text)).toBe(expected);
  });
});

describe("withPotetoOff", () => {
  it.each(["go on", "read /src/a.ts", "$review this", "/src/a.ts is wrong"])(
    "adds the line to %j",
    (text) => {
      const sent = withPotetoOff(text, []);
      expect(sent).toBe(`${text}\n/poteto-mode off`);
      expect(lastPotetoCall(sent)).toBe(false);
    },
  );

  it.each([
    "/poteto-mode",
    "stop\n/poteto-mode off",
    "do it $poteto-mode",
    "/compact",
    "/goal win",
  ])("leaves %j as it is", (text) => {
    expect(withPotetoOff(text, [])).toBe(text);
  });

  it("adds the line to a command with attachments, which is an ordinary prompt", () => {
    expect(withPotetoOff("/compact", [{}])).toBe("/compact\n/poteto-mode off");
  });
});

describe("potetoCallFromMessages", () => {
  const full = { hasMoreHistory: false };
  const user = (text: string, extra: object = {}) => ({
    id: "message",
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
    const messages = [
      user("/poteto-mode", { id: "first" }),
      user("$poteto-mode", { id: "second" }),
      user("go on"),
      user("thanks\n/poteto-mode off"),
      user("go on"),
    ];
    expect(potetoCallFromMessages(source(messages), full)).toBe(false);
    expect(potetoCallFromMessages(source(messages.slice(0, 3)), full)).toBe("second");
  });

  it.each([
    ["an assistant message", user("/poteto-mode", { role: "assistant", createdBy: "agent" })],
    ["an agent's prompt", user("/poteto-mode", { createdBy: "agent" })],
    ["a notification", user("/poteto-mode", { notification: {} })],
  ])("ignores a call in %s", (_name, message) => {
    expect(potetoCallFromMessages(source([message]), full)).toBe(false);
  });

  it("ignores a call that is still queued", () => {
    const queued = source([user("/poteto-mode")], { run: { status: "queued" } });
    expect(potetoCallFromMessages(queued, full)).toBe(false);
  });

  it("ignores a call in another provider session, unless a session is unknown", () => {
    const call = [user("/poteto-mode")];
    expect(potetoCallFromMessages(source(call, { active: "newer" }), full)).toBe(false);
    expect(potetoCallFromMessages(source(call, { active: null }), full)).toBe("message");
    const unknown = source(call, { active: "newer", run: { providerThreadId: null } });
    expect(potetoCallFromMessages(unknown, full)).toBe("message");
    const unloadedRun = source([user("/poteto-mode", { runId: "gone" })], { active: "newer" });
    expect(potetoCallFromMessages(unloadedRun, full)).toBe("message");
  });

  it("leaves the answer open while history is missing", () => {
    const none = source([user("hello")]);
    const gap = { seamItemId: "item", ordinal: 9, afterOrdinal: 2, cursor: "cursor" };
    expect(potetoCallFromMessages(none, full)).toBe(false);
    expect(potetoCallFromMessages(none, { hasMoreHistory: true })).toBeNull();
    expect(potetoCallFromMessages(none, { hasMoreHistory: false, gaps: [gap] })).toBeNull();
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

describe("isPotetoCallDismissed", () => {
  const messages = ["old", "call", "newest", "later"].map((id) => ({ id }));

  it("covers the dismissed call, but not a newer one", () => {
    expect(isPotetoCallDismissed(messages, "call", undefined)).toBe(false);
    expect(isPotetoCallDismissed(messages, "call", "call")).toBe(true);
    expect(isPotetoCallDismissed(messages, "later", "call")).toBe(false);
  });

  it("holds for a remembered mode, and once its older call loads", () => {
    expect(isPotetoCallDismissed([], null, "newest")).toBe(true);
    expect(isPotetoCallDismissed(messages, "call", "newest")).toBe(true);
    expect(isPotetoCallDismissed(messages, "later", "newest")).toBe(false);
    expect(isPotetoCallDismissed(messages, "later", "not loaded")).toBe(false);
  });
});

it("rememberPotetoDismissal keeps one dismissal per thread and the latest threads", () => {
  const many = Array.from({ length: 250 }, (_, index) => `thread-${index}`);
  const kept = many.reduce<ReadonlyArray<PotetoDismissal>>(
    (dismissals, key) => rememberPotetoDismissal(dismissals, key, "message"),
    [],
  );
  expect(kept.map(([key]) => key)).toEqual(many.slice(-200));
  const replaced = rememberPotetoDismissal(kept, "thread-100", "newer");
  expect(replaced).toHaveLength(200);
  expect(replaced.at(-1)).toEqual(["thread-100", "newer"]);
  expect(rememberPotetoDismissal(replaced, "thread-100", null)).toEqual(replaced.slice(0, -1));
});
