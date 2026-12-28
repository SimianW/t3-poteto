import { useGT } from "gt-react";
import { Undo2Icon, XIcon } from "lucide-react";
import type { SVGProps } from "react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerControl, ComposerControlIcon } from "./ComposerControl";

/** With `off`, a struck-out potato, so the state reads without its label. */
function PotatoIcon({ off = false, ...props }: SVGProps<SVGSVGElement> & { off?: boolean }) {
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
      <path d={off ? "M3 3l18 18" : "M15.5 8h.01M8 13h.01M14 14.5h.01"} />
    </svg>
  );
}

const PotatoOffIcon = (props: SVGProps<SVGSVGElement>) => <PotatoIcon off {...props} />;

/**
 * Shows that poteto-mode is on in this thread. A click turns it off with the next message, and until
 * then the mark says so and another click keeps the mode on.
 */
export function ComposerPotetoMark({
  iconOnly,
  dismissed,
  onToggle,
}: {
  iconOnly: boolean;
  dismissed: boolean;
  onToggle: () => void;
}) {
  const gt = useGT();
  const name = dismissed ? gt`Off next message` : "Poteto";
  const description = dismissed
    ? gt`Poteto mode turns off with your next message. Click to keep it on.`
    : gt`Turn off Poteto mode. The agent hears it with your next message.`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ComposerControl
            size="xs"
            className="group/poteto gap-1.5 px-1.5"
            aria-label={description}
            onClick={onToggle}
          />
        }
      >
        <ComposerControlIcon
          icon={dismissed ? PotatoOffIcon : PotatoIcon}
          size="xs"
          className="group-hover/poteto:hidden group-focus-visible/poteto:hidden"
        />
        <ComposerControlIcon
          icon={dismissed ? Undo2Icon : XIcon}
          size="xs"
          className="hidden group-hover/poteto:block group-focus-visible/poteto:block"
        />
        <span data-composer-control-label className={iconOnly ? "sr-only" : undefined}>
          {name}
        </span>
      </TooltipTrigger>
      <TooltipPopup side="top">{description}</TooltipPopup>
    </Tooltip>
  );
}
