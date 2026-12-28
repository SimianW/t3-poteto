import { useGT } from "gt-react";
import { Undo2Icon, XIcon } from "lucide-react";
import { type SVGProps, useLayoutEffect, useRef } from "react";

import { cn } from "~/lib/utils";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerControl, ComposerControlIcon } from "./ComposerControl";

function PotatoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path
        pathLength={1}
        className="motion-safe:group-data-arrives/poteto:animate-poteto-outline"
        d="M13.6 3.4c4-.9 7.3 1.5 7.9 5.3.6 3.6-1.1 6-3.3 8.1-2.5 2.4-5.5 4.4-9.1 4-3.9-.4-6.6-3.3-6.5-7 .1-3.2 1.9-4.9 4.3-6.4 2.3-1.5 3.8-3.3 6.7-4Z"
      />
      <path
        // Not hidden: shown again, it would replay its animation.
        className="group-data-dismissed/poteto:invisible motion-safe:group-data-arrives/poteto:animate-poteto-eyes"
        d="M15.5 8h.01M8 13h.01M14 14.5h.01"
      />
      {/* Struck out, so the pending state reads without its label. */}
      <path className="hidden group-data-dismissed/poteto:block" d="M3 3l18 18" />
    </svg>
  );
}

/** Slides the controls that made room for `mark` from where they stood without it. */
function slideNeighbors(mark: HTMLElement) {
  const block = mark.closest<HTMLElement>("[data-resting-block]");
  const view = mark.ownerDocument.defaultView;
  if (!block?.parentElement || view?.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const neighbors = [...block.parentElement.children].filter((element) => element !== block);
  const lefts = () => neighbors.map((element) => element.getBoundingClientRect().left);
  const now = lefts();
  block.style.position = "absolute";
  const before = lefts();
  block.style.position = "";
  neighbors.forEach((element, index) => {
    const distance = before[index]! - now[index]!;
    if (distance === 0) return;
    element.animate(
      { transform: [`translateX(${distance}px)`, "none"] },
      { duration: 180, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
    );
  });
}

/**
 * Shows that poteto-mode is on in this thread. A click turns it off with the next message, and until
 * then the mark says so and another click keeps the mode on.
 */
export function ComposerPotetoMark({
  iconOnly,
  arrives,
  dismissed,
  onToggle,
}: {
  iconOnly: boolean;
  /** Whether the mode turned on in view, which draws the mark in once. */
  arrives: boolean;
  dismissed: boolean;
  onToggle: () => void;
}) {
  const gt = useGT();
  const markRef = useRef<HTMLButtonElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures the controls around the new mark and starts their slide before it paints
  useLayoutEffect(() => {
    if (arrives && markRef.current) slideNeighbors(markRef.current);
  }, [arrives]);
  const name = dismissed ? gt`Off next message` : "Poteto";
  const description = dismissed
    ? gt`Poteto mode turns off with your next message. Click to keep it on.`
    : gt`Turn off Poteto mode. The agent hears it with your next message.`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ComposerControl
            ref={markRef}
            size="xs"
            data-arrives={arrives ? "" : undefined}
            data-dismissed={dismissed ? "" : undefined}
            className="group/poteto gap-1.5 px-1.5 motion-reduce:data-arrives:animate-fade-in"
            aria-label={description}
            onClick={onToggle}
          />
        }
      >
        <span className="grid *:col-start-1 *:row-start-1 *:transition-[opacity,scale] *:duration-120 *:ease-out">
          <ComposerControlIcon
            icon={PotatoIcon}
            size="xs"
            className="group-hover/poteto:opacity-0 group-focus-visible/poteto:opacity-0 motion-safe:group-hover/poteto:scale-80 motion-safe:group-focus-visible/poteto:scale-80"
          />
          <ComposerControlIcon
            icon={dismissed ? Undo2Icon : XIcon}
            size="xs"
            className="opacity-0 group-hover/poteto:opacity-100 group-focus-visible/poteto:opacity-100 motion-safe:scale-80 motion-safe:group-hover/poteto:scale-100 motion-safe:group-focus-visible/poteto:scale-100"
          />
        </span>
        <span
          data-composer-control-label
          className={cn(
            iconOnly && "sr-only",
            "motion-safe:group-data-arrives/poteto:animate-poteto-name",
          )}
        >
          {name}
        </span>
      </TooltipTrigger>
      <TooltipPopup side="top">{description}</TooltipPopup>
    </Tooltip>
  );
}
