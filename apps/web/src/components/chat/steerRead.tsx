import type { resolveUserMessageDelivery } from "@t3tools/client-runtime/user-message";
import type { MessageId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { useLayoutEffect, useRef, useState } from "react";

import { AnimatedWidth } from "~/components/AnimatedWidth";
import { cn } from "~/lib/utils";

type DeliveryState = NonNullable<ReturnType<typeof resolveUserMessageDelivery>>["state"];

/** Narrows a steer's bubble from the room its longer label needed, when the agent reads it. */
export function useNarrowWhenRead(messageId: MessageId, state: DeliveryState | undefined) {
  const bubbleRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef({ messageId, state });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the bubble and starts its animation before the new width paints
  useLayoutEffect(() => {
    const shown = shownRef.current;
    shownRef.current = { messageId, state };
    const bubble = bubbleRef.current;
    if (
      !bubble ||
      shown.messageId !== messageId ||
      shown.state !== "unread" ||
      state !== "delivered" ||
      bubble.ownerDocument.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const width = bubble.getBoundingClientRect().width;
    // The pending bubble's min-w-62.
    bubble.style.minWidth = "15.5rem";
    const pendingWidth = bubble.getBoundingClientRect().width;
    bubble.style.minWidth = "";
    if (pendingWidth === width) return;
    bubble.animate(
      { width: [`${pendingWidth}px`, `${width}px`], minWidth: ["0px", "0px"] },
      { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [messageId, state]);
  return bubbleRef;
}

/** What a steer's tab says. The words crossfade while it narrows, once the agent reads the steer. */
export function SteerLabel({ state }: { state: DeliveryState }) {
  const gt = useGT();
  const [shown, setShown] = useState(state);
  const [motion, setMotion] = useState<"none" | "fading" | "done">("none");
  if (state !== shown) {
    setShown(state);
    setMotion(shown === "unread" && state === "delivered" ? "fading" : "none");
  }
  const waiting = gt`Steer, waiting to be read`;
  return (
    <AnimatedWidth
      className={cn(
        "relative -my-0.5 leading-4",
        motion === "none" ? "transition-none" : "duration-260 ease-settle",
      )}
    >
      <span className={cn("block", motion === "fading" && "animate-fade-in")}>
        {state === "unread"
          ? waiting
          : gt({ context: "noun, a message that steers the running turn" })`Steer`}
      </span>
      {motion === "fading" ? (
        <span
          aria-hidden
          className="absolute start-0 top-0 animate-fade-out"
          onAnimationEnd={() => setMotion("done")}
        >
          {waiting}
        </span>
      ) : null}
    </AnimatedWidth>
  );
}
