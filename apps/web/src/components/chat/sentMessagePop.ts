import type { MessageId } from "@t3tools/contracts/baseSchemas";
import { useLayoutEffect, useRef } from "react";

const JUST_SENT_MS = 1_000;
const POP_MS = 380;
// The same distance at every size: a fixed scale would make long messages lurch.
const POP_TRAVEL_PX = 32;
// A picture is measured before it loads, when it is still narrower than it will be.
const MEDIA_WIDTH_PX = 320;

const sentAtById = new Map<MessageId, number>();

/** Lets a message sent here pop in once, when its row first mounts. */
export function markMessageSent(messageId: MessageId) {
  const now = performance.now();
  for (const [id, sentAt] of sentAtById) {
    if (now - sentAt >= JUST_SENT_MS) sentAtById.delete(id);
  }
  sentAtById.set(messageId, now);
}

function takeJustSent(messageId: MessageId) {
  const sentAt = sentAtById.get(messageId);
  sentAtById.delete(messageId);
  return sentAt !== undefined && performance.now() - sentAt < JUST_SENT_MS;
}

function springProgress(seconds: number) {
  const damping = 0.62;
  const frequency = 21;
  const damped = frequency * Math.sqrt(1 - damping * damping);
  return (
    1 -
    Math.exp(-damping * frequency * seconds) *
      (Math.cos(damped * seconds) + ((damping * frequency) / damped) * Math.sin(damped * seconds))
  );
}

// Sampled, because older browsers throw on a linear() easing.
const SPRING = Array.from({ length: 30 }, (_, index) =>
  springProgress(((index / 30) * POP_MS) / 1000),
);

function popIn(row: HTMLElement) {
  if (row.ownerDocument.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    row.animate({ opacity: [0, 1] }, { duration: 150, easing: "ease-out" });
    return;
  }
  const shapes = [...row.querySelectorAll<HTMLElement>("[data-message-shape]")].map((element) => ({
    element,
    from:
      1 -
      POP_TRAVEL_PX /
        Math.max(
          element.offsetWidth,
          element.dataset.messageShape === "media" ? MEDIA_WIDTH_PX : 72,
        ),
  }));
  for (const { element, from } of shapes) {
    element.animate(
      {
        transform: [
          ...SPRING.map((progress) => {
            const scale = from + (1 - from) * progress;
            // The list clips rows at their edges, so only the width swells past its size.
            return `scale(${scale}, ${Math.min(scale, 1)})`;
          }),
          "none",
        ],
      },
      POP_MS,
    );
  }
  row.animate({ opacity: [0, 1] }, { duration: 100, easing: "ease-out" });
}

/** The ref for a message's row. Its `data-message-shape` parts scale from their own origin. */
export function useSentMessagePop(messageId: MessageId) {
  const rowRef = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the new row and starts its animation before it paints
  useLayoutEffect(() => {
    if (rowRef.current && takeJustSent(messageId)) popIn(rowRef.current);
  }, [messageId]);
  return rowRef;
}
