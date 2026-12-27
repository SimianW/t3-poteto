import { useGT } from "gt-react";
import type { SVGProps } from "react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerControlIcon } from "./ComposerControl";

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
      <path d="M13.6 3.4c4-.9 7.3 1.5 7.9 5.3.6 3.6-1.1 6-3.3 8.1-2.5 2.4-5.5 4.4-9.1 4-3.9-.4-6.6-3.3-6.5-7 .1-3.2 1.9-4.9 4.3-6.4 2.3-1.5 3.8-3.3 6.7-4Z" />
      <path d="M15.5 8h.01M8 13h.01M14 14.5h.01" />
    </svg>
  );
}

/** Says that poteto-mode is on in this thread. A status, so unlike its neighbors it has no hover. */
export function ComposerPotetoMark({ iconOnly }: { iconOnly: boolean }) {
  const gt = useGT();
  const name = "Poteto";
  const command = "/poteto-mode off";
  const description = gt`poteto-mode is on. Send ${{ command }} to turn it off.`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={description}
            className="inline-flex h-7 shrink-0 cursor-default select-none items-center gap-1.5 whitespace-nowrap px-1.5 text-foreground/70 text-sm sm:h-6 dark:text-muted-foreground"
          />
        }
      >
        <ComposerControlIcon icon={PotatoIcon} size="xs" />
        <span data-composer-control-label className={iconOnly ? "sr-only" : undefined}>
          {name}
        </span>
      </TooltipTrigger>
      <TooltipPopup side="top">{description}</TooltipPopup>
    </Tooltip>
  );
}
