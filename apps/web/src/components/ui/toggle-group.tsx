import type { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import type { VariantProps } from "class-variance-authority";
import * as React from "react";

import { isElementOfAnyWindow } from "~/lib/ownerWindow";
import { cn } from "~/lib/utils";
import { Toggle as ToggleComponent, type toggleVariants } from "~/components/ui/toggle";

const ToggleGroupContext = React.createContext<VariantProps<typeof toggleVariants>>({
  size: "default",
  variant: "default",
});

/** Slides the fill from the toggle that was on to the one a pointer turns on. Keys switch at once. */
function slideFillOnClick(group: HTMLElement | null) {
  const view = group?.ownerDocument.defaultView;
  if (!group || !view) return;
  let clicked: EventTarget | null = null;
  const onClick = (event: MouseEvent) => {
    // A key press clicks with no detail.
    clicked =
      event.detail > 0 && isElementOfAnyWindow(event.target)
        ? event.target.closest("[aria-pressed]")
        : null;
  };
  // Runs before the browser paints the change.
  const presses = new view.MutationObserver((records) => {
    const changed = [...new Set(records.map((record) => record.target as HTMLElement))];
    const to = changed.find((toggle) => toggle.hasAttribute("data-pressed"));
    const from = changed.find((toggle) => !toggle.hasAttribute("data-pressed"));
    const isClicked = to === clicked;
    clicked = null;
    if (
      !to ||
      !from ||
      !isClicked ||
      group.querySelectorAll("[data-pressed]").length !== 1 ||
      view.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)").matches
    )
      return;
    const fromBox = from.getBoundingClientRect();
    const toBox = to.getBoundingClientRect();
    if (Math.abs(fromBox.top - toBox.top) > 1) return;
    // The fill's own edges, which differ from its toggle's while it still slides there.
    const fill = view.getComputedStyle(from, "::before");
    to.animate(
      [
        {
          left: `${fromBox.left + Number.parseFloat(fill.left) - toBox.left}px`,
          right: `${toBox.right - fromBox.right + Number.parseFloat(fill.right)}px`,
        },
        {},
      ],
      {
        duration: 180,
        easing: "cubic-bezier(0.32, 0.72, 0, 1)",
        pseudoElement: "::before",
      },
    );
  });
  group.addEventListener("click", onClick, true);
  presses.observe(group, { attributes: true, attributeFilter: ["data-pressed"], subtree: true });
  return () => {
    group.removeEventListener("click", onClick, true);
    presses.disconnect();
  };
}

function ToggleGroup({
  className,
  variant = "segmented",
  size: sizeProp,
  orientation = "horizontal",
  children,
  ...props
}: ToggleGroupPrimitive.Props & VariantProps<typeof toggleVariants>) {
  const size =
    sizeProp === undefined ? (variant === "segmented" ? "segmented" : "default") : sizeProp;
  const value = { size, variant };
  return (
    <ToggleGroupPrimitive
      className={cn(
        "flex w-fit *:focus-visible:z-10 dark:*:[[data-slot=separator]:has(+[data-slot=toggle]:hover)]:before:bg-input/64 dark:*:[[data-slot=separator]:has(+[data-slot=toggle][data-pressed])]:before:bg-input dark:*:[[data-slot=toggle]:hover+[data-slot=separator]]:before:bg-input/64 dark:*:[[data-slot=toggle][data-pressed]+[data-slot=separator]]:before:bg-input",
        orientation === "horizontal"
          ? "*:pointer-coarse:after:min-w-auto"
          : "*:pointer-coarse:after:min-h-auto",
        variant === "segmented"
          ? cn(
              // One stacking context for the group, so a sliding fill stays behind every label.
              "isolate gap-0.5 rounded-lg bg-input/40 p-0.5 *:isolation-auto *:before:transition-none",
              // A toolbar row is as tall as its bordered search field (the pull requests page), so
              // the toolbar group carries the same 1px border, transparent, to match it exactly.
              size === "toolbar" && "border border-transparent",
            )
          : variant === "default"
            ? "gap-0.5"
            : orientation === "horizontal"
              ? "*:not-first:not-data-[slot=separator]:before:-start-[0.5px] *:not-last:not-data-[slot=separator]:before:-end-[0.5px] *:not-first:rounded-s-none *:not-last:rounded-e-none *:not-first:border-s-0 *:not-last:border-e-0 *:not-first:before:rounded-s-none *:not-last:before:rounded-e-none"
              : "*:not-first:not-data-[slot=separator]:before:-top-[0.5px] *:not-last:not-data-[slot=separator]:before:-bottom-[0.5px] flex-col *:not-first:rounded-t-none *:not-last:rounded-b-none *:not-first:border-t-0 *:not-last:border-b-0 *:not-first:before:rounded-t-none *:not-last:before:rounded-b-none *:data-[slot=toggle]:not-last:before:hidden dark:*:last:before:hidden dark:*:first:before:block",
        className,
      )}
      data-size={size}
      data-slot="toggle-group"
      data-variant={variant}
      orientation={orientation}
      ref={variant === "segmented" ? slideFillOnClick : undefined}
      {...props}
    >
      <ToggleGroupContext value={value}>{children}</ToggleGroupContext>
    </ToggleGroupPrimitive>
  );
}

function Toggle({
  className,
  children,
  variant,
  size,
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  const context = React.use(ToggleGroupContext);

  const resolvedVariant = variant ?? context.variant;
  const resolvedSize = size ?? context.size;

  return (
    <ToggleComponent
      className={className}
      data-size={resolvedSize}
      data-variant={resolvedVariant}
      size={resolvedSize}
      variant={resolvedVariant}
      {...props}
    >
      {children}
    </ToggleComponent>
  );
}

export { ToggleGroup, Toggle, Toggle as ToggleGroupItem };
