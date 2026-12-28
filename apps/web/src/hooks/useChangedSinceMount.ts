import { useState } from "react";

/** Whether `value` ever changed while mounted, so what animates a change does not play on mount. */
export function useChangedSinceMount(value: unknown): boolean {
  const [shown, setShown] = useState(value);
  const [changed, setChanged] = useState(false);
  if (value !== shown) {
    setShown(value);
    setChanged(true);
  }
  return changed;
}
