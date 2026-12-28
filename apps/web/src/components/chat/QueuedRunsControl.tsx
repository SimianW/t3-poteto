import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  deriveThreadQueueWorkflowState,
  queuedRunMoves,
} from "@t3tools/client-runtime/state/thread-workflows";
import {
  assistantCitationsToPlainText,
  collectAssistantCitations,
} from "@t3tools/shared/assistantCitations";
import { collectModelMentionsOutsideCodeBlocks } from "@t3tools/client-runtime/composer-model-mentions";
import { isSlashCommand } from "@t3tools/shared/composerTrigger";
import {
  isAttachmentOnlyBootstrapPrompt,
  replaceComposerContextReferences,
} from "@t3tools/shared/composerContextReferences";
import { composerFileLinksToPlainText } from "@t3tools/shared/composerInlineTokens";
import type { EnvironmentId, MessageId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ChatAttachment as ContractChatAttachment } from "@t3tools/contracts/chatAttachment";
import type { KeybindingShortcut } from "@t3tools/contracts/keybindings";
import { parseGoalCommand } from "@t3tools/contracts/orchestrationV2";
import { resolveUserMessagePresentation } from "@t3tools/client-runtime/user-message";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpIcon,
  CalendarClockIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  Clock3Icon,
  MessagesSquareIcon,
  PencilIcon,
  XIcon,
} from "lucide-react";
import * as DateTime from "effect/DateTime";
import { msg, T, useGT, useMessages, plural, part } from "gt-react";
import { errorDisplayMessage, thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";

import { useAssetUrls } from "../../assets/assetUrls";
import { threadEnvironment } from "../../state/threads";
import { useQuietThreadProjection } from "../../state/entities";
import { useThreadTitle } from "../../state/threadTitles";
import { messageSenderReference, threadReferenceRef } from "@t3tools/client-runtime/thread-origin";
import { useAtomCommand } from "../../state/use-atom-command";
import { isImageAttachment, type ChatImageAttachment, type ChatMessage } from "../../types";
import { cn } from "~/lib/utils";
import { markdownProseDirection } from "~/textDirection";
import { trimMessageText } from "@t3tools/shared/model";
import { formatShortcutKeyParts, formatShortcutLabel } from "../../keybindings";
import { Button, InlineButton } from "../ui/button";
import { Kbd, KbdGroup } from "../ui/kbd";
import { toastManager } from "../ui/toast";

import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { AssistantCitationChip } from "./AssistantCitationChip";
import { GuestMessageName } from "./guestMessageStyle";
import { ModelMentionChip } from "./ModelMentionChip";
import { TimelineRowTimestamp } from "./TimelineRowParts";
import { FoldedMessageHeader, useScheduledTaskTitle } from "./TimelineUserMessageRow";
import { buildExpandedImagePreview, type ExpandedImagePreview } from "./ExpandedImagePreview";

export interface EditQueuedRunRequest {
  readonly runId: RunId;
  readonly messageId: MessageId;
  readonly text: string;
  readonly attachments: ReadonlyArray<ContractChatAttachment>;
}

// A longer queue shows its first messages and a button that shows the rest.
const QUEUE_VISIBLE_ROWS = 3;
export interface QueuedRunsControlHandle {
  steerNext: (repeat: boolean) => boolean;
  editLatest: (repeat: boolean) => boolean;
}

interface QueueItem {
  readonly key: string;
  readonly message: QueuedRunMessage | undefined;
  readonly runId: RunId | null;
  readonly messageId: MessageId | null;
  readonly startsOwnTurn: boolean;
  readonly stopBlocksPromotion: boolean;
  readonly serverIndex: number | null;
  readonly text: string;
  readonly editable: boolean;
  readonly attachments: ReadonlyArray<ContractChatAttachment>;
  readonly thumbnails: ReadonlyArray<ChatImageAttachment>;
  readonly pending: boolean;
}

interface RemovedRow {
  readonly item: QueueItem;
  /** Its place among the rows, which it keeps while it closes. */
  readonly index: number;
  readonly closed: boolean;
}

type ThreadQueueProjection = Parameters<typeof deriveThreadQueueWorkflowState>[0];

function queuedImageResources(projection: ThreadQueueProjection | undefined) {
  if (!projection) return [];
  return deriveThreadQueueWorkflowState(projection).queuedRuns.flatMap(({ attachments }) =>
    attachments.flatMap((attachment) =>
      isImageAttachment(attachment)
        ? [{ _tag: "attachment" as const, attachmentId: attachment.id }]
        : [],
    ),
  );
}

const SLIDE_ID = "queued-run-slide";

/** Slides each row from its old place when the same rows changed order. */
function slideReorderedRows(
  list: HTMLElement,
  before: ReadonlyArray<string>,
  after: ReadonlyArray<string>,
) {
  if (
    before.length !== after.length ||
    !before.every((key) => after.includes(key)) ||
    list.ownerDocument.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const gap = Number.parseFloat(getComputedStyle(list).rowGap) || 0;
  const rows = new Map(after.map((key, index) => [key, list.children[index] as HTMLElement]));
  const topsIn = (order: ReadonlyArray<string>) => {
    let top = 0;
    return new Map(
      order.map((key) => {
        const place = [key, top] as const;
        top += rows.get(key)!.getBoundingClientRect().height + gap;
        return place;
      }),
    );
  };
  const oldTops = topsIn(before);
  const newTops = topsIn(after);
  for (const [key, row] of rows) {
    const sliding = row.getAnimations().find((animation) => animation.id === SLIDE_ID);
    const slid = sliding ? new DOMMatrix(getComputedStyle(row).transform).m42 : 0;
    sliding?.cancel();
    const distance = oldTops.get(key)! + slid - newTops.get(key)!;
    if (distance === 0) continue;
    row.animate(
      { transform: [`translateY(${distance}px)`, "none"] },
      { duration: 150, easing: "ease-out", id: SLIDE_ID },
    );
  }
}

export function QueuedRunsControl({
  ref,
  ...props
}: {
  readonly ref?: Ref<QueuedRunsControlHandle>;
  readonly canOperateThread: boolean;
  readonly steerShortcut?: KeybindingShortcut | null;
  readonly editShortcutLabel?: string | null;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly optimisticMessages: ReadonlyArray<
    Pick<ChatMessage, "id" | "inputIntent" | "text" | "attachments">
  >;
  readonly editingRunId: RunId | null;
  readonly isSavingEdit?: boolean;
  /** Set while something else holds the composer, such as an open question. */
  readonly workspaceMissing?: boolean;
  readonly editBlockedReason: string | null;
  readonly onEditQueuedRun: (request: EditQueuedRunRequest) => void;
  /** A removed row still needs this mounted while it closes, even after the queue is empty. */
  readonly onClosingChange?: (closing: boolean) => void;
  readonly onCancelEdit: () => void;
  readonly timestampFormat: TimestampFormat;
  readonly onOpenThread: (threadId: ThreadId, environmentId?: EnvironmentId) => void;
  readonly onImageExpand: (preview: ExpandedImagePreview) => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const steerShortcutLabel = props.steerShortcut ? formatShortcutLabel(props.steerShortcut) : null;
  const steerShortcutKeyParts = props.steerShortcut
    ? formatShortcutKeyParts(props.steerShortcut)
    : null;
  const projection = useQuietThreadProjection(
    scopeThreadRef(props.environmentId, props.threadId),
  )?.projection;
  const promote = useAtomCommand(threadEnvironment.promoteQueuedRun);
  const resume = useAtomCommand(threadEnvironment.resumeThreadQueue);
  const cancel = useAtomCommand(threadEnvironment.cancelQueuedRun);
  const reorder = useAtomCommand(threadEnvironment.reorderQueuedRun);
  const [showAll, setShowAll] = useState(false);
  const queueListId = useId();
  const [busyRunId, setBusyRunId] = useState<RunId | null>(null);
  const steerInFlightRef = useRef(false);
  // Out of the queue from the click on, whatever the projection still says, unless the cancel fails.
  const [removed, setRemoved] = useState<ReadonlyArray<RemovedRow>>([]);
  const listRef = useRef<HTMLOListElement>(null);
  const shownOrderRef = useRef<ReadonlyArray<string>>([]);
  // Run-only acknowledgements can resurrect pending rows after cancellation or startup.
  const acknowledgedMessageIds = new Set((projection?.messages ?? []).map((message) => message.id));
  const queuedImageAttachmentResources = queuedImageResources(projection);
  const queuedImageAttachmentUrls = useAssetUrls(
    props.environmentId,
    queuedImageAttachmentResources,
  );
  const workflow = projection ? deriveThreadQueueWorkflowState(projection, messages) : null;
  const queued = (workflow?.queuedRuns ?? []).filter(
    ({ run }) => !removed.some(({ item }) => item.key === run.id),
  );
  const activeRun = workflow?.activeRun ?? null;
  const canSendRun = (startsOwnTurn: boolean, stopBlocksPromotion = false) =>
    !props.workspaceMissing &&
    (workflow?.canSendNow === true ||
      (workflow?.canPromoteToSteer === true &&
        !stopBlocksPromotion &&
        (!startsOwnTurn || workflow.promoteSkipsCompaction === true)));
  const queuedImageUrlById = new Map(
    queuedImageAttachmentUrls.flatMap((url, index) => {
      const resource = queuedImageAttachmentResources[index];
      return url && resource ? [[resource.attachmentId, url] as const] : [];
    }),
  );
  const optimisticQueued = props.optimisticMessages.filter(
    (message) => message.inputIntent === "queued_turn" && !acknowledgedMessageIds.has(message.id),
  );
  const items: ReadonlyArray<QueueItem> = [
    ...queued.map(({ run, text, attachments, context, message }, serverIndex) => ({
      key: run.id,
      message,
      runId: run.id,
      messageId: run.userMessageId,
      startsOwnTurn: queued[serverIndex]!.startsOwnTurn,
      stopBlocksPromotion: queued[serverIndex]!.stopBlocksPromotion,
      serverIndex,
      text,
      // A guest's message keeps the guest's words; the owner can cancel it, not rewrite it.
      editable: context?.guest === undefined,
      attachments,
      thumbnails: attachments.filter(isImageAttachment).map<ChatImageAttachment>((attachment) => {
        const previewUrl = queuedImageUrlById.get(attachment.id);
        return {
          ...attachment,
          type: "image",
          ...(previewUrl ? { previewUrl } : {}),
        };
      }),
      pending: false,
    })),
    ...optimisticQueued.map((message) => ({
      key: message.id,
      message: undefined,
      runId: null,
      messageId: null,
      startsOwnTurn: false,
      stopBlocksPromotion: false,
      serverIndex: null,
      text: message.text,
      editable: true,
      attachments: [] as ReadonlyArray<ContractChatAttachment>,
      thumbnails: (message.attachments ?? []).filter(isImageAttachment),
      pending: true,
    })),
  ];

  const sendQueuedMessage = async (queuedRunId: RunId) => {
    const startsOwnTurn = queued.some(
      (entry) => entry.run.id === queuedRunId && entry.startsOwnTurn,
    );
    if (!canSendRun(startsOwnTurn) || steerInFlightRef.current) return;
    steerInFlightRef.current = true;
    setBusyRunId(queuedRunId);
    const result = workflow?.canSendNow
      ? await resume({
          environmentId: props.environmentId,
          input: { threadId: props.threadId, runId: queuedRunId },
        })
      : activeRun !== null
        ? await promote({
            environmentId: props.environmentId,
            input: { threadId: props.threadId, queuedRunId, targetRunId: activeRun.id },
          })
        : null;
    steerInFlightRef.current = false;
    setBusyRunId(null);
    if (result?._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: messages(msg("Could not send queued message")),
        description:
          error instanceof Error
            ? (thrownErrorMessage(error, messages) ?? error.message)
            : messages(msg("An error occurred.")),
      });
    }
  };

  useImperativeHandle(ref, () => ({
    steerNext(repeat) {
      const next = queued[0];
      if (!next) return optimisticQueued.length > 0;
      // Keep the chord whenever a queued head exists, even if blocked or being edited,
      // so it cannot fall through to submit the composer draft or insert a line break.
      if (
        next.run.id === props.editingRunId ||
        !canSendRun(next.startsOwnTurn, next.stopBlocksPromotion)
      ) {
        return true;
      }
      if (!repeat && busyRunId === null) void sendQueuedMessage(next.run.id);
      return true;
    },
    // Leave the key to caret navigation while editing.
    editLatest(repeat) {
      const latest = queued.at(-1);
      if (
        !latest ||
        latest.context?.guest !== undefined ||
        props.editingRunId !== null ||
        props.isSavingEdit === true ||
        props.editBlockedReason !== null ||
        busyRunId !== null
      ) {
        return false;
      }
      if (!repeat) {
        setShowAll(true);
        props.onEditQueuedRun({
          runId: latest.run.id,
          messageId: latest.run.userMessageId,
          text: latest.text,
          attachments: latest.attachments,
        });
      }
      return true;
    },
  }));

  const collapsible = items.length > QUEUE_VISIBLE_ROWS;
  const visibleItems = collapsible && !showAll ? items.slice(0, QUEUE_VISIBLE_ROWS - 1) : items;
  const rows = visibleItems.map((item) => ({ item, closing: false }));
  for (const { item, index, closed } of removed) {
    if (!closed) rows.splice(index, 0, { item, closing: true });
  }
  const closing = rows.some((row) => row.closing);
  const shownOrder = rows.map(({ item }) => item.key).join("\n");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts the slide on the reordered DOM rows before they paint
  useLayoutEffect(() => {
    const before = shownOrderRef.current;
    const after = shownOrder.split("\n");
    shownOrderRef.current = after;
    if (listRef.current) slideReorderedRows(listRef.current, before, after);
  }, [shownOrder]);

  if (rows.length === 0) return null;

  const showFailure = (result: AtomCommandResult<unknown, unknown>) => {
    if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return;
    toastManager.add({
      type: "error",
      title:
        errorDisplayMessage(squashAtomCommandFailure(result), messages) ??
        messages(msg("An error occurred.")),
    });
  };

  const remove = async (item: QueueItem, runId: RunId) => {
    setRemoved((current) => [
      ...current,
      { item, index: rows.findIndex((row) => row.item === item), closed: false },
    ]);
    props.onClosingChange?.(true);
    setBusyRunId(runId);
    const result = await cancel({
      environmentId: props.environmentId,
      input: { threadId: props.threadId, runId },
    });
    setBusyRunId(null);
    if (result._tag === "Failure") {
      setRemoved((current) => current.filter((row) => row.item.key !== item.key));
      props.onClosingChange?.(false);
      showFailure(result);
    }
  };
  const finishRemoval = (key: string) => {
    setRemoved((current) =>
      current.map((row) => (row.item.key === key ? { ...row, closed: true } : row)),
    );
    if (!rows.some((row) => row.closing && row.item.key !== key)) props.onClosingChange?.(false);
  };

  const move = async (runId: RunId, beforeRunId: RunId | null, expand: boolean) => {
    if (expand) setShowAll(true);
    setBusyRunId(runId);
    const result = await reorder({
      environmentId: props.environmentId,
      input: { threadId: props.threadId, runId, beforeRunId },
    });
    setBusyRunId(null);
    showFailure(result);
  };

  return (
    <section
      aria-label={gt`${plural(
        { count: items.length },
        {
          one: part`${{ count: items.length }} queued message`,
          other: part`${{ count: items.length }} queued messages`,
        },
      )}`}
      data-thread-queue="true"
      // Anchors the sr-only live region; unanchored, it escapes the timeline scroller and makes the chat column scroll.
      className={cn(
        "relative mx-auto flex w-full max-w-(--chat-content-max-width) flex-col gap-2 pb-4",
        items.length === 0 && "transition-[padding] duration-150 ease-out motion-safe:pb-0",
      )}
    >
      <span className="sr-only" aria-live="polite">
        {gt`${plural(
          { count: items.length },
          {
            one: part`${{ count: items.length }} queued`,
            other: part`${{ count: items.length }} queued`,
          },
        )}`}
      </span>
      <ol className="flex flex-col items-end gap-3" id={queueListId} ref={listRef}>
        {rows.map(({ item, closing: isClosing }) => {
          const position = items.indexOf(item);
          const previewText = isAttachmentOnlyBootstrapPrompt(item.text)
            ? ""
            : trimMessageText(
                composerFileLinksToPlainText(
                  replaceComposerContextReferences(item.text, (reference) => reference.label),
                ),
                // Kept by pre-wrap, a space at a line's end would widen the bubble on that side.
              ).replace(/[ \t]+(?=\r?\n)/g, "");
          const lastCollapsedRow = collapsible && !showAll && position === visibleItems.length - 1;
          const isEditing = item.runId !== null && item.runId === props.editingRunId;
          // The server decides on the agent's text, and a goal command can stop the turn.
          const sentText = { text: item.message?.text ?? item.text, attachments: item.attachments };
          const movesCommandFirst = isSlashCommand(sentText) && parseGoalCommand(sentText) === null;
          return (
            <li
              key={item.key}
              aria-label={gt`Queued message ${{ position: position + 1 }} of ${{ total: items.length }}, not sent`}
              aria-posinset={position + 1}
              aria-setsize={items.length}
              aria-current={isEditing ? "true" : undefined}
              aria-hidden={isClosing || undefined}
              inert={isClosing}
              className={cn(
                "group/queued grid w-full grid-rows-[1fr] transition-[grid-template-rows,margin,opacity] duration-150 ease-out motion-reduce:transition-opacity",
                isClosing && "opacity-0 motion-safe:-mb-3 motion-safe:grid-rows-[0fr]",
                // A row that takes a removed one's place in the short list opens as that one closes.
                closing &&
                  "motion-safe:starting:-mb-3 motion-safe:starting:grid-rows-[0fr] starting:opacity-0",
              )}
              onTransitionEnd={(event) => {
                if (
                  isClosing &&
                  event.target === event.currentTarget &&
                  event.propertyName === "opacity"
                )
                  finishRemoval(item.key);
              }}
            >
              <div
                className={cn(
                  "flex min-h-0 min-w-0 flex-col items-end gap-1",
                  closing && "overflow-clip [overflow-clip-margin:2px]",
                )}
              >
                <QueuedMessage
                  environmentId={props.environmentId}
                  message={item.message}
                  previewText={previewText}
                  thumbnails={item.thumbnails}
                  isEditing={isEditing}
                  timestampFormat={props.timestampFormat}
                  onOpenThread={props.onOpenThread}
                  onImageExpand={props.onImageExpand}
                >
                  {props.canOperateThread &&
                  item.serverIndex !== null &&
                  queued.length > 1 &&
                  !isClosing &&
                  !isEditing ? (
                    <span className="flex opacity-0 transition-opacity duration-200 pointer-coarse:opacity-100 focus-within:opacity-100 group-hover/queued:opacity-100">
                      {queuedRunMoves(queued, item.serverIndex, messages).map(
                        ({ id, title, beforeRunId }) => (
                          <SharedTooltipTrigger
                            key={id}
                            render={
                              <Button
                                size="icon-xs"
                                variant="ghost-muted"
                                aria-label={title}
                                disabled={busyRunId !== null || beforeRunId === undefined}
                                onClick={() => {
                                  if (item.runId === null || beforeRunId === undefined) return;
                                  void move(
                                    item.runId,
                                    beforeRunId,
                                    id === "moveDown" && lastCollapsedRow,
                                  );
                                }}
                              />
                            }
                            label={title}
                          >
                            {id === "moveUp" ? <ChevronUpIcon /> : <ChevronDownIcon />}
                          </SharedTooltipTrigger>
                        ),
                      )}
                    </span>
                  ) : null}
                  {canSendRun(item.startsOwnTurn, item.stopBlocksPromotion) && !isEditing ? (
                    <>
                      <SharedTooltipTrigger
                        render={<span className="flex shrink-0" />}
                        label={
                          item.serverIndex === 0 && steerShortcutLabel
                            ? workflow?.canSendNow
                              ? gt`Start a turn with this message (${{ shortcut: steerShortcutLabel }})`
                              : workflow?.promoteSkipsCompaction
                                ? gt`Skip compaction and send this message (${{ shortcut: steerShortcutLabel }})`
                                : movesCommandFirst
                                  ? gt`Move this command to the front of the queue (${{ shortcut: steerShortcutLabel }})`
                                  : gt`Send into the current turn (${{ shortcut: steerShortcutLabel }})`
                            : workflow?.canSendNow
                              ? gt`Start a turn with this message`
                              : workflow?.promoteSkipsCompaction
                                ? gt`Skip compaction and send this message`
                                : movesCommandFirst
                                  ? gt`Move this command to the front of the queue`
                                  : gt`Send into the current turn`
                        }
                      >
                        <Button
                          size="xs"
                          variant="ghost-muted"
                          disabled={item.runId === null || busyRunId !== null}
                          onClick={() => {
                            if (item.runId !== null) {
                              void sendQueuedMessage(item.runId);
                            }
                          }}
                        >
                          <ArrowUpIcon />
                          <T>Send now</T>
                          {item.serverIndex === 0 && steerShortcutKeyParts ? (
                            <span aria-hidden className="inline-flex pointer-coarse:hidden">
                              <KbdGroup>
                                {steerShortcutKeyParts.map((part, index) => (
                                  <Kbd
                                    variant="inline"
                                    key={index === steerShortcutKeyParts.length - 1 ? "key" : part}
                                  >
                                    {part === "Enter" ? "\u21b5" : part}
                                  </Kbd>
                                ))}
                              </KbdGroup>
                            </span>
                          ) : null}
                        </Button>
                      </SharedTooltipTrigger>
                    </>
                  ) : null}
                  {item.pending ? (
                    <span className="flex items-center gap-1 px-1">
                      <Clock3Icon aria-hidden className="size-3" />
                      <T>Saving</T>
                    </span>
                  ) : null}
                  {isEditing ? (
                    <>
                      <span className="px-1 text-foreground">
                        <T>Editing in the composer</T>
                      </span>
                      <Button
                        size="xs"
                        variant="ghost"
                        aria-label={gt`Cancel editing queued message`}
                        disabled={props.isSavingEdit === true}
                        onClick={props.onCancelEdit}
                      >
                        <T>Cancel</T>
                      </Button>
                    </>
                  ) : (
                    <>
                      {/* The span keeps the tooltip, and its reason, on a disabled button. */}
                      <SharedTooltipTrigger
                        render={<span className="flex shrink-0" />}
                        label={
                          props.editBlockedReason ??
                          (item.serverIndex === queued.length - 1 && props.editShortcutLabel
                            ? gt`Edit in the composer (${{ shortcut: props.editShortcutLabel }})`
                            : gt`Edit in the composer`)
                        }
                      >
                        <Button
                          size="icon-xs"
                          variant="ghost-muted"
                          aria-label={gt`Edit queued message`}
                          disabled={
                            item.runId === null ||
                            !item.editable ||
                            busyRunId !== null ||
                            props.isSavingEdit === true ||
                            props.editBlockedReason !== null
                          }
                          onClick={() => {
                            if (item.runId !== null && item.messageId !== null) {
                              props.onEditQueuedRun({
                                runId: item.runId,
                                messageId: item.messageId,
                                text: item.text,
                                attachments: item.attachments,
                              });
                            }
                          }}
                        >
                          <PencilIcon />
                        </Button>
                      </SharedTooltipTrigger>
                      <SharedTooltipTrigger
                        render={
                          <Button
                            size="icon-xs"
                            variant="ghost-muted"
                            aria-label={gt`Remove queued message`}
                            disabled={item.runId === null || busyRunId !== null}
                            onClick={() => {
                              if (item.runId !== null) void remove(item, item.runId);
                            }}
                          />
                        }
                        label={
                          <>
                            <T>Remove from queue</T>
                          </>
                        }
                      >
                        <XIcon />
                      </SharedTooltipTrigger>
                    </>
                  )}
                </QueuedMessage>
              </div>
            </li>
          );
        })}
      </ol>
      {collapsible ? (
        <div className="self-end pe-1 text-xs pointer-coarse:[&_[data-slot=inline-button]]:relative pointer-coarse:[&_[data-slot=inline-button]]:after:absolute pointer-coarse:[&_[data-slot=inline-button]]:after:-inset-x-1.5 pointer-coarse:[&_[data-slot=inline-button]]:after:-inset-y-3.5">
          <InlineButton
            tone="muted"
            aria-expanded={showAll}
            aria-controls={queueListId}
            // Keep the composer focused; keyboard activation still works.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => setShowAll((value) => !value)}
          >
            {showAll
              ? gt`Show fewer`
              : gt`${plural(
                  { count: items.length },
                  {
                    one: part`Show all ${{ count: items.length }} queued`,
                    other: part`Show all ${{ count: items.length }} queued`,
                  },
                )}`}
            <ChevronDownIcon
              aria-hidden
              className={cn(
                "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
                showAll && "rotate-180",
              )}
            />
          </InlineButton>
        </div>
      ) : null}
    </section>
  );
}

type QueuedRunMessage = NonNullable<ThreadQueueProjection["messages"][number]>;

function QueuedMessageText(props: {
  readonly text: string;
  readonly environmentId: EnvironmentId;
}) {
  const { text } = props;
  const chips: Array<{ start: number; end: number; node: ReactNode }> = [];
  for (const { citation, start, end } of collectAssistantCitations(text)) {
    chips.push({ start, end, node: <AssistantCitationChip key={start} citation={citation} /> });
  }
  for (const mention of collectModelMentionsOutsideCodeBlocks(text)) {
    chips.push({
      start: mention.start,
      end: mention.end,
      node: (
        <ModelMentionChip
          key={mention.start}
          environmentId={props.environmentId}
          instanceId={mention.instanceId}
          model={mention.model}
          source={mention.source}
        />
      ),
    });
  }
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const chip of chips.toSorted((left, right) => left.start - right.start)) {
    if (chip.start < cursor) continue;
    parts.push(text.slice(cursor, chip.start), chip.node);
    cursor = chip.end;
  }
  parts.push(text.slice(cursor));
  const prose = parts.filter((part) => typeof part === "string").join(" ");
  return (
    <p className="whitespace-pre-wrap wrap-anywhere" dir={markdownProseDirection(prose)}>
      {parts}
    </p>
  );
}

/** A queued turn wears its sent form's attribution; only the dashed edge and controls differ. */
function QueuedMessage(props: {
  readonly environmentId: EnvironmentId;
  readonly message: QueuedRunMessage | undefined;
  readonly previewText: string;
  readonly thumbnails: ReadonlyArray<ChatImageAttachment>;
  readonly isEditing: boolean;
  readonly timestampFormat: TimestampFormat;
  readonly onOpenThread: (threadId: ThreadId, environmentId?: EnvironmentId) => void;
  readonly children: ReactNode;
  readonly onImageExpand: (preview: ExpandedImagePreview) => void;
}) {
  const gt = useGT();
  const presentation = props.message ? resolveUserMessagePresentation(props.message) : null;
  const attribution = presentation?.attribution ?? null;
  const scheduledTaskId = presentation?.scheduledTaskId;
  const sender =
    attribution === "agent" && props.message ? messageSenderReference(props.message) : null;
  const senderRef = sender === null ? null : threadReferenceRef(sender, props.environmentId);
  const [expanded, setExpanded] = useState(false);
  const taskTitle = useScheduledTaskTitle(props.environmentId, scheduledTaskId);
  const senderTitle = useThreadTitle(senderRef, props.environmentId) || sender?.title?.trim();
  const summaryText =
    attribution === "automation" || attribution === "agent"
      ? assistantCitationsToPlainText(props.previewText).trim()
      : "";
  const fold =
    attribution === "automation"
      ? {
          icon: CalendarClockIcon,
          label: gt`Automation`,
          fitLabel: true,
          summary: taskTitle ?? summaryText.split(/\r?\n/, 1)[0] ?? "",
        }
      : attribution === "agent"
        ? {
            icon: MessagesSquareIcon,
            label:
              senderTitle ||
              gt({ context: "fallback name of the agent that sent a message" })`Agent`,
            fitLabel: !senderTitle,
            summary: summaryText.split(/\r?\n/).find((line) => line.trim()) ?? "",
          }
        : null;
  const bodyVisible = fold === null || expanded;

  return (
    <>
      {attribution === "t3code" ? (
        <p className="me-1 text-2xs text-muted-foreground/70">
          <T>Sent by T3 Code</T>
        </p>
      ) : null}
      {presentation?.guestName === undefined ? null : (
        <GuestMessageName name={presentation.guestName} />
      )}
      {/* The darker, muted fill of a message that has not been sent yet. */}
      <div
        className={cn(
          "message-pending flex min-w-0 max-w-[80%] flex-col rounded-2xl text-sm",
          props.isEditing
            ? "border-transparent! text-foreground! ring-1 ring-primary/60"
            : attribution === "guest" && "ring-1 ring-guest/50",
          fold === null && "p-3",
          fold !== null && expanded && "w-full",
        )}
      >
        {fold ? (
          <FoldedMessageHeader
            icon={fold.icon}
            label={fold.label}
            fitLabel={fold.fitLabel}
            summary={fold.summary}
            expanded={expanded}
            onToggle={() => setExpanded((value) => !value)}
            onOpenLabel={
              senderRef === null
                ? undefined
                : () => props.onOpenThread(senderRef.threadId, senderRef.environmentId)
            }
          />
        ) : null}
        {bodyVisible ? (
          <div
            className={cn(
              "flex flex-col gap-2",
              fold !== null && "max-h-96 overflow-auto px-3 pb-2",
            )}
          >
            {props.thumbnails.length > 0 ? (
              <span className="flex flex-wrap items-center gap-1">
                {props.thumbnails.map((thumbnail) => (
                  <button
                    key={thumbnail.id}
                    type="button"
                    aria-label={gt`Preview ${{ name: thumbnail.name }}`}
                    disabled={!thumbnail.previewUrl}
                    className="size-8 overflow-hidden rounded-md border border-border/70 bg-background enabled:cursor-zoom-in"
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => {
                      const preview = buildExpandedImagePreview(props.thumbnails, thumbnail.id);
                      if (preview) props.onImageExpand(preview);
                    }}
                  >
                    {thumbnail.previewUrl ? (
                      <img
                        src={thumbnail.previewUrl}
                        alt={thumbnail.name}
                        className="size-full object-cover"
                      />
                    ) : (
                      <span aria-label={thumbnail.name} className="block size-full bg-muted/60" />
                    )}
                  </button>
                ))}
              </span>
            ) : null}
            {/* In full, like a sent turn: a queued message is read before it is sent. */}
            {props.previewText ? (
              <QueuedMessageText text={props.previewText} environmentId={props.environmentId} />
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-0.5 pe-1 text-xs text-muted-foreground">
        {props.message ? (
          <span className="me-1 flex items-center gap-2 px-1 opacity-0 transition-opacity duration-200 pointer-coarse:opacity-100 focus-within:opacity-100 group-hover/queued:opacity-100">
            {scheduledTaskId ? (
              <InlineButton
                tone="muted"
                render={
                  <Link
                    to="/settings/scheduled-tasks"
                    search={{ environmentId: props.environmentId, taskId: scheduledTaskId }}
                  />
                }
              >
                <T>Open automation</T>
              </InlineButton>
            ) : null}
            <TimelineRowTimestamp
              createdAt={DateTime.formatIso(props.message.createdAt)}
              timestampFormat={props.timestampFormat}
              alwaysVisible
            />
          </span>
        ) : null}
        {props.children}
      </div>
    </>
  );
}
