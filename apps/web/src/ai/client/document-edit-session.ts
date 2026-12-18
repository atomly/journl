import { separateCollaborationUndo } from "@acme/better-editor/engine/collaboration";
import { createEditorId } from "@acme/better-editor/engine/id";
import {
  applyDocumentOperations,
  type DocumentOperation,
} from "@acme/document";
import type { Editor } from "@tiptap/core";
import { DefaultChatTransport, type UIMessageChunk } from "ai";
import { z } from "zod";
import { zDocumentWriterOperation } from "../document-writer-operation";
import type { DocumentWriterRequest } from "../server/document-writer-request";
import {
  captureDocumentEditTarget,
  type DocumentEditTarget,
} from "./document-edit-target";
import {
  fadeAIChanges,
  InlineDocumentDraft,
  installWritingLock,
} from "./inline-document-draft";

type Instruction = Pick<
  DocumentWriterRequest,
  "instruction" | "reasoningEffort" | "conversation"
>;
type Status =
  | "idle"
  | "prepared"
  | "generating"
  | "applied"
  | "unchanged"
  | "conflict"
  | "cancelled"
  | "error";
type Snapshot = {
  phase: "preparing" | "writing" | "correcting" | "checking";
  requested: boolean;
  status: Status;
  message: string;
  following: boolean;
};
export type EditTransport = (
  request: DocumentWriterRequest,
  signal: AbortSignal,
) => Promise<ReadableStream<UIMessageChunk>>;
type Receipt = { revision: number; changed: boolean };
export type CollaborativeEditSession = {
  sessionId?: string;
  protocol: number;
  prepare: (runId: string) => Promise<number>;
  recover: (id: string) => Promise<Receipt | null>;
  committed: (id: string, receipt: Receipt) => void;
};
const committedSchema = z.object({
  changed: z.boolean(),
  revision: z.number(),
  status: z.literal("committed"),
});
const operationsSchema = z.array(zDocumentWriterOperation);
const finalSchema = z.object({
  operations: operationsSchema,
  status: z.literal("generated"),
});

const transport: EditTransport = (request, signal) =>
  new DefaultChatTransport({
    api: "/api/ai/document-writer",
    prepareSendMessagesRequest: () => ({ body: request }),
  }).sendMessages({
    abortSignal: signal,
    chatId: request.targetEditor,
    messageId: undefined,
    messages: [],
    trigger: "submit-message",
  });

/** Owns transient generation only. Accepted edits use the editor's ordinary commit/save path. */
export class DocumentEditSession {
  private target: DocumentEditTarget | undefined;
  private requested = false;
  private controller: AbortController | undefined;
  private applying = false;
  private draft: InlineDocumentDraft | undefined;
  private destroyed = false;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = {
    following: true,
    message: "",
    phase: "preparing",
    requested: false,
    status: "idle",
  };
  constructor(
    readonly editor: Editor,
    readonly id: DocumentWriterRequest["targetEditor"],
    private stream: EditTransport = transport,
    private collaboration?: CollaborativeEditSession,
  ) {
    installWritingLock(editor);
    editor.on("transaction", this.onTransaction);
    editor.on("destroy", this.destroy);
  }
  getSnapshot = () => this.snapshot;
  get draftSurface() {
    return this.draft?.surface;
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(
    status: Status,
    message: string,
    following = this.snapshot.following,
    phase = this.snapshot.phase,
  ) {
    if (this.destroyed) return;
    this.snapshot = {
      following,
      message,
      phase,
      requested: this.requested,
      status,
    };
    for (const listener of this.listeners) listener();
  }
  private onTransaction = ({
    transaction,
  }: {
    transaction: import("@tiptap/pm/state").Transaction;
  }) => {
    if (
      this.applying ||
      !this.target ||
      (this.collaboration && this.target.kind === "document" && this.controller)
    )
      return;
    const valid = this.target.map(transaction);
    if (
      (!valid || !this.editor.options.editable) &&
      ["prepared", "generating"].includes(this.snapshot.status)
    ) {
      this.controller?.abort({
        message: "The target changed. Retry using your latest text.",
        status: "conflict",
      });
      this.publish(
        "conflict",
        "The target changed. Retry using your latest text.",
      );
    }
  };
  /** Freeze the target when the user submits chat, before the assistant calls write. */
  prepare() {
    this.controller?.abort({
      message: "AI edit cancelled. Your writing was kept.",
      status: "cancelled",
    });
    this.closeDraft();
    this.target = undefined;
    this.requested = false;
    try {
      this.target = captureDocumentEditTarget(this.editor);
    } catch (error) {
      this.publish(
        "error",
        error instanceof Error ? error.message : "Select text and retry.",
      );
      throw error;
    }
    this.publish("prepared", "");
  }
  highlightedText() {
    return this.editor.state.selection.empty
      ? ""
      : this.editor.state.doc.textBetween(
          this.editor.state.selection.from,
          this.editor.state.selection.to,
          "\n",
        );
  }
  cancel = () => {
    const message =
      this.collaboration && this.target?.kind === "document"
        ? "Stopped waiting for the agent. Check the saved document for the result."
        : "AI edit cancelled. Your writing was kept.";
    this.controller?.abort({ message, status: "cancelled" });
    this.closeDraft();
    this.publish("cancelled", message);
  };
  async run(
    instruction: Instruction,
  ): Promise<{ status: Status; message: string }> {
    if (this.destroyed)
      return { message: "The editor was closed.", status: "cancelled" };
    if (this.snapshot.status === "generating")
      return {
        message: "An AI edit is already running in this editor.",
        status: "error",
      };
    if (["applied", "unchanged"].includes(this.snapshot.status))
      return {
        message:
          "This request already edited its target. Send a new message to make another edit.",
        status: "error",
      };
    this.requested = true;
    if (["conflict", "cancelled", "error"].includes(this.snapshot.status)) {
      this.publish(this.snapshot.status, this.snapshot.message);
      return this.snapshot;
    }
    if (!this.target || this.snapshot.status === "idle") {
      try {
        this.target = captureDocumentEditTarget(this.editor);
      } catch (error) {
        this.publish(
          "error",
          error instanceof Error ? error.message : "Select text and retry.",
        );
        return this.snapshot;
      }
    }
    const target = this.target;
    if (this.collaboration && target.kind === "document")
      return await this.runCollaborative(instruction, this.collaboration);
    const controller = new AbortController();
    this.controller = controller;
    let reader: ReadableStreamDefaultReader<UIMessageChunk> | undefined;
    let previewFrame: number | undefined;
    let latestPartial: unknown[] | undefined;
    let lastCompleteBatch: string | undefined;
    const renderPartial = () => {
      previewFrame = undefined;
      if (
        controller.signal.aborted ||
        this.destroyed ||
        this.controller !== controller ||
        !latestPartial
      )
        return;
      const complete: DocumentOperation[] = [];
      for (const operation of latestPartial) {
        const parsed = zDocumentWriterOperation.safeParse(operation);
        if (!parsed.success) break;
        complete.push(parsed.data);
      }
      const batch = JSON.stringify(complete);
      if (batch === lastCompleteBatch) return;
      try {
        const document = target.preview(complete);
        this.draft?.update(document);
        lastCompleteBatch = batch;
        const checking = this.snapshot.phase === "checking";
        this.publish(
          "generating",
          checking
            ? this.snapshot.message
            : "AI is writing. The editor is locked until writing finishes.",
          this.snapshot.following,
          checking ? "checking" : "writing",
        );
      } catch {
        // Wait for a complete valid batch, keeping the last visible draft intact.
      }
    };
    try {
      this.draft = new InlineDocumentDraft(this.editor, (following) => {
        this.publish(this.snapshot.status, this.snapshot.message, following);
      });
      this.publish(
        "generating",
        "AI is writing. The editor is locked until writing finishes.",
        true,
        "preparing",
      );
      const stream = await this.stream(
        {
          ...instruction,
          blocks: target.blocks,
          scope: target.kind,
          targetEditor: this.id,
        },
        controller.signal,
      );
      reader = stream.getReader();
      controller.signal.addEventListener(
        "abort",
        () => {
          void reader?.cancel().catch(() => {});
        },
        { once: true },
      );
      controller.signal.throwIfAborted();
      let proposed: DocumentOperation[] | undefined;
      let finished = false;
      while (true) {
        const { value, done } = await reader.read();
        if (controller.signal.aborted)
          return controller.signal.reason as {
            status: Status;
            message: string;
          };
        if (this.destroyed)
          return { message: "The editor was closed.", status: "cancelled" };
        if (done) break;
        if (value.type === "error") throw new Error(value.errorText);
        if (value.type === "abort")
          throw new Error("The AI edit did not complete. Please retry.");
        if (value.type === "finish") {
          if (finished || value.finishReason !== "stop")
            throw new Error("The AI edit did not complete. Please retry.");
          finished = true;
          // finish is terminal. Usage accounting may keep the HTTP stream open.
          break;
        }
        if (value.type === "data-document-edit") {
          if (finished)
            throw new Error("The AI edit contained data after completion.");
          if (
            z.object({ status: z.literal("checking") }).safeParse(value.data)
              .success
          ) {
            if (proposed)
              throw new Error("The AI edit resumed after completion.");
            if (previewFrame !== undefined) {
              cancelAnimationFrame(previewFrame);
              renderPartial();
            }
            this.publish(
              "generating",
              "Checking the edit against your request. The editor remains locked.",
              this.snapshot.following,
              "checking",
            );
            continue;
          }
          if (
            z.object({ status: z.literal("correcting") }).safeParse(value.data)
              .success
          ) {
            if (proposed)
              throw new Error("The AI edit resumed after completion.");
            if (previewFrame !== undefined) {
              cancelAnimationFrame(previewFrame);
              renderPartial();
            }
            latestPartial = undefined;
            this.publish(
              "generating",
              "AI is revising the edit. Your draft remains visible.",
              this.snapshot.following,
              "correcting",
            );
            continue;
          }
          const final = finalSchema.safeParse(value.data);
          if (final.success) {
            if (proposed)
              throw new Error("The AI edit completed more than once.");
            proposed = final.data.operations;
            applyDocumentOperations(target.blocks, proposed);
            if (previewFrame !== undefined) cancelAnimationFrame(previewFrame);
            previewFrame = undefined;
          } else {
            const partial = z
              .object({
                operations: z.unknown().optional(),
                status: z.literal("generating"),
              })
              .parse(value.data);
            if (proposed)
              throw new Error("The AI edit resumed after completion.");
            // Only complete, validated operations enter the inline draft.
            if (Array.isArray(partial.operations)) {
              latestPartial = partial.operations;
              if (previewFrame === undefined)
                previewFrame = requestAnimationFrame(renderPartial);
            }
          }
        }
      }
      if (!finished || !proposed)
        throw new Error("The AI edit did not complete. Please retry.");
      controller.signal.throwIfAborted();
      const visibleDraft = this.draft?.surface.editor.state.doc;
      const unchanged = target.preview(proposed).eq(this.editor.state.doc);
      this.closeDraft();
      this.applying = true;
      try {
        separateCollaborationUndo(this.editor.state);
        if (!target.apply(proposed))
          throw new Error("The target changed. Retry using your latest text.");
        separateCollaborationUndo(this.editor.state);
        if (visibleDraft) fadeAIChanges(this.editor, visibleDraft);
      } finally {
        this.applying = false;
      }
      this.target = undefined;
      this.publish(
        unchanged ? "unchanged" : "applied",
        unchanged
          ? "No changes were made. Your writing is unchanged."
          : "AI edit applied. Use Undo to revert it.",
      );
    } catch (error) {
      if (!controller.signal.aborted && !this.destroyed)
        this.publish(
          "error",
          error instanceof Error
            ? error.message
            : "The AI edit failed. Please retry.",
        );
    } finally {
      if (previewFrame !== undefined) cancelAnimationFrame(previewFrame);
      if (this.controller === controller) this.closeDraft();
      // Cancelling ends the stream. Leave the reader locked: WebKit can
      // deadlock the page inside releaseLock() (WebKit bug 326046).
      await reader?.cancel().catch(() => {});
      if (this.controller === controller) {
        this.closeDraft();
        this.controller = undefined;
      }
    }
    if (controller.signal.aborted)
      return controller.signal.reason as { status: Status; message: string };
    return { message: this.snapshot.message, status: this.snapshot.status };
  }
  private async runCollaborative(
    instruction: Instruction,
    collaboration: CollaborativeEditSession,
  ): Promise<{ status: Status; message: string }> {
    const controller = new AbortController();
    this.controller = controller;
    const runId = createEditorId();
    let reader: ReadableStreamDefaultReader<UIMessageChunk> | undefined;
    let attempted = false;
    const accept = (receipt: Receipt) => {
      collaboration.committed(runId, receipt);
      this.target = undefined;
      this.publish(
        receipt.changed ? "applied" : "unchanged",
        receipt.changed
          ? this.id.startsWith("page:")
            ? "AI edit saved. Use Undo agent edit on this page to revert it."
            : "AI edit saved."
          : "No changes were made.",
      );
      return {
        message: receipt.changed ? "AI edit saved." : "No changes were made.",
        status: receipt.changed ? ("applied" as const) : ("unchanged" as const),
      };
    };
    this.publish("generating", "AI is writing from the saved document.");
    try {
      const revision = await collaboration.prepare(runId);
      controller.signal.throwIfAborted();
      attempted = true;
      reader = (
        await this.stream(
          {
            ...instruction,
            blocks: [],
            collaboration: {
              protocol: collaboration.protocol,
              revision,
              runId,
              sessionId: collaboration.sessionId,
            },
            scope: "document",
            targetEditor: this.id,
          },
          controller.signal,
        )
      ).getReader();
      const cancelRead = () => {
        void reader?.cancel().catch(() => {});
      };
      controller.signal.addEventListener("abort", cancelRead, { once: true });
      controller.signal.throwIfAborted();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value.type === "error") throw new Error(value.errorText);
        if (value.type === "abort") break;
        if (value.type === "data-document-edit") {
          const receipt = committedSchema.safeParse(value.data);
          if (receipt.success) return accept(receipt.data);
        }
      }
      throw new Error("The connection closed before the save was confirmed.");
    } catch (error) {
      if (attempted) {
        const receipt = await collaboration.recover(runId).catch(() => null);
        if (receipt) return accept(receipt);
      }
      const status = controller.signal.aborted ? "cancelled" : "error";
      const message = controller.signal.aborted
        ? "Stopped waiting for the agent. Check the saved document for the result."
        : error instanceof Error
          ? error.message
          : "Could not confirm the agent edit.";
      this.publish(status, message);
      return { message, status };
    } finally {
      // Cancelling ends the stream. See the note in run().
      await reader?.cancel().catch(() => {});
      if (this.controller === controller) this.controller = undefined;
    }
  }

  toggleFollowing = () => {
    if (this.snapshot.following) this.draft?.pauseFollowing();
    else this.draft?.follow();
  };
  private closeDraft() {
    this.draft?.destroy();
    this.draft = undefined;
  }
  destroy = () => {
    if (this.destroyed) return;
    this.controller?.abort({
      message: "AI edit cancelled. Your writing was kept.",
      status: "cancelled",
    });
    this.closeDraft();
    this.destroyed = true;
    this.editor.off("transaction", this.onTransaction);
    this.editor.off("destroy", this.destroy);
    this.listeners.clear();
  };
}
