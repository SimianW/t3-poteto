import { useAtomValue } from "@effect/atom-react";
import type { ReactNode } from "react";

import { isElectron } from "~/env";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { shortcutLabelForCommand } from "../../keybindings";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { PanelLayoutControls } from "../chat/PanelLayoutControls";
import { SidebarInset } from "../ui/sidebar";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";

/** Laid out like the pull requests page: a full page in the workspace, not a modal. */
export function UsagePageShell({
  area,
  title,
  breadcrumbLabel,
  noPanelLabel,
  children,
}: {
  readonly area: string;
  readonly title: string;
  readonly breadcrumbLabel: string;
  /** Says why the right panel button is muted. */
  readonly noPanelLabel: string;
  readonly children: ReactNode;
}) {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      <div className="relative flex min-h-0 flex-1">
        <div
          {...workspaceAreaProps(area, 1, title)}
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden bg-background"
        >
          <WorkspacePageHeader electron={isElectron} className="relative bg-background">
            <WorkspaceBreadcrumb ariaLabel={breadcrumbLabel}>
              <WorkspaceBreadcrumbItem current>
                <h1 className="truncate">{title}</h1>
              </WorkspaceBreadcrumbItem>
            </WorkspaceBreadcrumb>
            <div className="min-w-0 flex-1" />
            {/* The right panel button, where the pull request and issue pages put it. These pages
                have no side panel, so it shows muted, as theirs do before anything is selected. */}
            <div
              className="absolute top-[var(--workspace-controls-top)] right-[var(--workspace-controls-right)] z-50 mr-px flex h-[var(--workspace-topbar-height)] items-center gap-1 [-webkit-app-region:no-drag]"
              data-workspace-titlebar-controls
            >
              <PanelLayoutControls
                showTerminalControl={false}
                showThreadPanelControl={false}
                terminalAvailable={false}
                terminalOpen={false}
                terminalShortcutLabel={null}
                threadPanelOpen={false}
                threadPanelPresentation="inline"
                threadPanelShortcutLabel={null}
                onToggleThreadPanel={() => undefined}
                rightPanelAvailable={false}
                rightPanelOpen={false}
                rightPanelShortcutLabel={shortcutLabelForCommand(keybindings, "rightPanel.toggle")}
                rightPanelUnavailableLabel={noPanelLabel}
                onToggleTerminal={() => undefined}
                onToggleRightPanel={() => undefined}
              />
            </div>
          </WorkspacePageHeader>

          <div className="@container/usage-page topbar-scroll-fade scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
            <WorkspacePageContainer width="expanded" className="min-h-full gap-8">
              {children}
            </WorkspacePageContainer>
          </div>
        </div>
      </div>
    </SidebarInset>
  );
}

/**
 * One row like the pull requests toolbar: what to measure on the left, which slice of it on the
 * right. A narrow page splits it into two rows of the same full width.
 */
export function UsageToolbar<Value extends string>({
  label,
  options,
  value,
  onChange,
  children,
}: {
  readonly label: string;
  readonly options: readonly {
    readonly value: Value;
    readonly label: string;
    readonly title?: string;
  }[];
  readonly value: Value;
  readonly onChange: (value: Value) => void;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 @xl/usage-page:flex-row @xl/usage-page:items-center">
      <ToggleGroup
        className="w-full @xl/usage-page:w-auto"
        aria-label={label}
        variant="segmented"
        size="toolbar"
        value={[value]}
        onValueChange={(next) => {
          const option = options.find((entry) => entry.value === next[0]);
          if (option) onChange(option.value);
        }}
      >
        {options.map((option) => (
          <Toggle
            key={option.value}
            value={option.value}
            title={option.title}
            className="flex-1 @xl/usage-page:flex-none"
          >
            {option.label}
          </Toggle>
        ))}
      </ToggleGroup>
      <div className="flex min-w-0 items-center justify-end gap-2 @xl/usage-page:ms-auto">
        {children}
      </div>
    </div>
  );
}
