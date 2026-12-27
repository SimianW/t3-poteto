import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ThreadHistoryMeta } from "@t3tools/client-runtime/state/threads";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { useEffect } from "react";

import { useLocalStorage, writeLocalStorageValue } from "../../hooks/useLocalStorage";
import { potetoModeFromMessages, type PotetoSource, rememberPotetoThread } from "./potetoMode";

const STORAGE_KEY = "t3code:poteto-mode-threads:v1";
const ThreadKeys = Schema.Array(Schema.String);
const NO_THREADS: typeof ThreadKeys.Type = [];

/** Whether poteto-mode is on in the thread; remembered for when its call is not loaded. */
export function usePotetoMode(
  ref: ScopedThreadRef | null,
  source: PotetoSource | null,
  history: ThreadHistoryMeta,
): boolean {
  const key = ref === null ? null : scopedThreadKey(ref);
  const [remembered] = useLocalStorage(STORAGE_KEY, NO_THREADS, ThreadKeys);
  const loaded = source === null ? null : potetoModeFromMessages(source, history);
  const rememberedOn = key !== null && remembered.includes(key);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the last known state in local storage for a visit that loads less history
  useEffect(() => {
    if (key === null || loaded === null || loaded === rememberedOn) return;
    writeLocalStorageValue(
      STORAGE_KEY,
      (threads) => rememberPotetoThread(threads, key, loaded),
      NO_THREADS,
      ThreadKeys,
    );
  }, [key, loaded, rememberedOn]);
  return loaded ?? rememberedOn;
}
