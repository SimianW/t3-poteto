import type { resolveUserMessageDelivery } from "@t3tools/client-runtime/user-message";
import { useGT } from "gt-react";
import { Redo2Icon } from "lucide-react";
import { useState } from "react";

import { AnimatedWidth } from "~/components/AnimatedWidth";
import { cn } from "~/lib/utils";

type DeliveryState = NonNullable<ReturnType<typeof resolveUserMessageDelivery>>["state"];

/** Redo2Icon's line, mirrored as it is there, as two strokes from tail to head until it is drawn. */
function DrawnArrow() {
  const [drawn, setDrawn] = useState(false);
  if (drawn) return <Redo2Icon aria-hidden className="size-3" />;
  // The gap outlasts the path, so the next dash's round cap never shows at its end.
  const stroke = { pathLength: 12, strokeDasharray: "12 24" };
  return (
    <svg
      aria-hidden
      className="size-3"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        {...stroke}
        d="M8.5 14H5a4 4 0 1 1 0-8h9.5"
        className="motion-safe:animate-steer-shaft motion-reduce:animate-swap-in"
      />
      <path
        {...stroke}
        d="M10.5 10.25 14.75 6 10.5 1.75"
        className="motion-safe:animate-steer-head motion-reduce:animate-swap-in"
        onAnimationEnd={() => setDrawn(true)}
      />
    </svg>
  );
}

/**
 * A steer's arrow and status. Once the agent reads the steer, the arrow draws itself and the words
 * crossfade as they narrow.
 */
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
    <>
      {motion === "none" ? <Redo2Icon aria-hidden className="size-3" /> : <DrawnArrow />}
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
    </>
  );
}
