import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ThreadHistoryMeta } from "@t3tools/client-runtime/state/threads";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { useEffect } from "react";

import { useLocalStorage, writeLocalStorageValue } from "../../hooks/useLocalStorage";
import { useStableCallback } from "../../hooks/useStableCallback";
import {
  isPotetoCallDismissed,
  type PotetoDismissal,
  potetoCallFromMessages,
  type PotetoSource,
  rememberPotetoDismissal,
  rememberPotetoThread,
} from "./potetoMode";

const STORAGE_KEY = "t3code:poteto-mode-threads:v1";
const ThreadKeys = Schema.Array(Schema.String);
const NO_THREADS: typeof ThreadKeys.Type = [];

const DISMISSED_STORAGE_KEY = "t3code:poteto-mode-dismissed:v1";
const Dismissals = Schema.Array(Schema.Tuple([Schema.String, Schema.String]));
const NO_DISMISSALS: ReadonlyArray<PotetoDismissal> = [];

function writeDismissal(key: string, messageId: string | null) {
  writeLocalStorageValue(
    DISMISSED_STORAGE_KEY,
    (dismissals) => rememberPotetoDismissal(dismissals, key, messageId),
    NO_DISMISSALS,
    Dismissals,
    { keepRejected: true },
  );
}

/**
 * "dismissed" is on for the agent until the user's next message tells it otherwise. "unknown" is not
 * on as far as the loaded messages tell.
 */
export type PotetoState = "on" | "dismissed" | "off" | "unknown";

/** Whether poteto-mode is on in the thread, remembered for when its call is not loaded. */
export function usePotetoMode(
  ref: ScopedThreadRef | null,
  source: PotetoSource | null,
  history: ThreadHistoryMeta,
): { readonly state: PotetoState; readonly toggle: () => void } {
  const key = ref === null ? null : scopedThreadKey(ref);
  const [remembered] = useLocalStorage(STORAGE_KEY, NO_THREADS, ThreadKeys);
  const [dismissals] = useLocalStorage(DISMISSED_STORAGE_KEY, NO_DISMISSALS, Dismissals);
  const messages = source?.messages ?? [];
  const call = source === null ? null : potetoCallFromMessages(source, history);
  const rememberedOn = key !== null && remembered.includes(key);
  const on = call === null ? rememberedOn : call !== false;
  const dismissedAt = dismissals.find(([thread]) => thread === key)?.[1];
  const dismissed = on && isPotetoCallDismissed(messages, call || null, dismissedAt);
  const staleDismissal = call !== null && dismissedAt !== undefined && !dismissed;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the last known state in local storage for a visit that loads less history
  useEffect(() => {
    if (key === null) return;
    if (on !== rememberedOn) {
      writeLocalStorageValue(
        STORAGE_KEY,
        (threads) => rememberPotetoThread(threads, key, on),
        NO_THREADS,
        ThreadKeys,
      );
    }
    if (staleDismissal) writeDismissal(key, null);
  }, [key, on, rememberedOn, staleDismissal]);
  const toggle = useStableCallback(() => {
    if (key === null) return;
    writeDismissal(key, dismissed ? null : call || (messages.at(-1)?.id ?? ""));
  });
  return {
    state: on ? (dismissed ? "dismissed" : "on") : call === null ? "unknown" : "off",
    toggle,
  };
}
