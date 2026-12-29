import {
  type PointerEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
} from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { isInDock, useCloseOnOutsidePress } from "./StatusDockCard";

/** Waiting, the mouse rests on the closed pill. A peek ends when it leaves, a pinned pill stays. */
type StatusPillMode = "closed" | "waiting" | "peek" | "pinned";

/** Opens the pill under a resting mouse, and keeps it open after a press. */
export function useStatusPill(face: RefObject<HTMLElement | null>, canOpen: boolean) {
  const [mode, setMode] = useState<StatusPillMode>("closed");
  const [closedWidth, setClosedWidth] = useState(0);
  const openDelay = useClientSettings((settings) => settings.statusPillOpenDelayMs);
  const closeDelay = useClientSettings((settings) => settings.statusPillCloseDelayMs);
  const open = canOpen && (mode === "peek" || mode === "pinned");
  const close = () => setMode("closed");
  const openAs = (next: "peek" | "pinned") => {
    if (!open) setClosedWidth(face.current?.offsetWidth ?? 0);
    setMode(next);
  };
  useCloseOnOutsidePress(face, open, close);

  const peek = useEffectEvent(() => openAs("peek"));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the timer tells a resting mouse from one passing by
  useEffect(() => {
    if (mode !== "waiting" || !canOpen) return;
    const timer = window.setTimeout(peek, openDelay);
    return () => window.clearTimeout(timer);
  }, [mode, canOpen, openDelay]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the mouse through the frame and the portals, which lie outside the face; before paint, so no leave falls between
  useLayoutEffect(() => {
    const ownerDocument = face.current?.ownerDocument;
    if (mode !== "peek" || !ownerDocument) return;
    let timer: number | undefined;
    const follow = (inside: boolean) => {
      if (inside) {
        window.clearTimeout(timer);
        timer = undefined;
      } else {
        timer ??= window.setTimeout(() => setMode("closed"), closeDelay);
      }
    };
    const onOver = (event: globalThis.PointerEvent) => {
      if (event.pointerType === "mouse") follow(isInDock(face.current, event.target));
    };
    // Nothing is entered when the mouse leaves the window.
    const onOut = (event: globalThis.PointerEvent) => {
      if (event.pointerType === "mouse" && event.relatedTarget === null) follow(false);
    };
    ownerDocument.addEventListener("pointerover", onOver, true);
    ownerDocument.addEventListener("pointerout", onOut, true);
    return () => {
      window.clearTimeout(timer);
      ownerDocument.removeEventListener("pointerover", onOver, true);
      ownerDocument.removeEventListener("pointerout", onOut, true);
    };
  }, [mode, closeDelay, face]);

  return {
    open,
    pinned: open && mode === "pinned",
    closedWidth,
    toggle: () => (mode === "pinned" ? close() : openAs("pinned")),
    hover: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType === "mouse" && mode === "closed") setMode("waiting");
      },
      onPointerLeave: () => {
        if (mode === "waiting") close();
      },
    },
  };
}
