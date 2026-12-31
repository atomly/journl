"use client";

import { safeEditorUrl } from "@acme/better-editor/engine/schema";
import { useEditorEditable } from "@acme/better-editor/ui/use-editor-editable";
import type { MountedNode as ReferenceView } from "@acme/better-editor/ui/views";
import {
  type DocumentBlock,
  parseBlock,
  type ReferenceProps,
  zReferenceProps,
} from "@acme/document";
import { describeExternal, type ReferencePreviewData } from "@acme/references";
import {
  PreviewIcon,
  PreviewImage,
  PreviewStatus,
  useReferenceEmbed,
  useReferencePreview,
} from "@acme/references/react";
import { Button } from "@acme/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@acme/ui/popover";
import { Skeleton } from "@acme/ui/skeleton";
import { ChevronRight, ExternalLink } from "lucide-react";
import { createContext, memo, useContext, useMemo, useState } from "react";
import { journalTitle } from "~/lib/journal-date";
import { WorkspaceIcon } from "~/workspaces/workspace-icon";
import {
  KnownReferencesContext,
  ReferenceClientContext,
  useKnownPreview,
} from "./reference-client";
import type { ReferenceViewsOptions } from "./reference-views";

const EmbedPath = createContext<string[]>([]);
type Target =
  | { kind: "document"; documentId: string; blockId?: string }
  | { kind: "external"; url: string };
function targetOf(props: ReferenceProps): Target | null {
  if (props.targetKind === "document" && props.documentId)
    return {
      documentId: props.documentId,
      kind: "document",
      ...(props.blockId ? { blockId: props.blockId } : {}),
    };
  return props.targetKind === "external" && safeEditorUrl(props.url)
    ? { kind: "external", url: props.url }
    : null;
}
function noteTitle({ kind, title }: ReferencePreviewData) {
  if (kind === "journal") return title && journalTitle(title);
  return title || (kind === "page" ? "New page" : undefined);
}
function embedTree(value: unknown): DocumentBlock[] | null {
  if (!Array.isArray(value)) return null;
  try {
    const roots: DocumentBlock[] = [];
    const parents: DocumentBlock[] = [];
    for (const row of value) {
      const { id, type, props, content, depth = 0 } = row;
      const block = parseBlock({ content, id, props, type });
      const level = Math.max(0, Math.min(Number(depth) || 0, parents.length));
      const parent = level ? parents[level - 1] : undefined;
      if (parent) {
        parent.children ??= [];
        parent.children.push(block);
      } else roots.push(block);
      parents.length = level;
      parents.push(block);
    }
    return roots;
  } catch {
    return null;
  }
}
export const ReferenceSurface = memo(function ReferenceSurface({
  view,
  ...options
}: { view: ReferenceView } & ReferenceViewsOptions) {
  const parsed = zReferenceProps.safeParse(view.node.attrs.props);
  if (!parsed.success)
    return <span className="content-reference-status">Unavailable target</span>;
  return <ResolvedReference view={view} props={parsed.data} {...options} />;
});

function ResolvedReference({
  view,
  props,
  renderEmbeddedContent,
  renderActions,
  maxEmbedDepth = Number.POSITIVE_INFINITY,
}: { view: ReferenceView; props: ReferenceProps } & ReferenceViewsOptions) {
  const references = useContext(ReferenceClientContext);
  const path = useContext(EmbedPath);
  const target = useMemo(() => targetOf(props), [props]);
  const inline = view.node.type.name === "contentReference";
  const embed = view.node.type.name === "contentEmbed";
  const [previewOpen, setPreviewOpen] = useState(false);
  const {
    excerptFailed,
    loading: isPending,
    preview,
  } = useReferencePreview(references, target, {
    known: useKnownPreview(target),
    withExcerpt: inline ? previewOpen : !embed,
  });
  const external =
    target?.kind === "external" ? describeExternal(target.url) : null;
  const name =
    (inline
      ? props.label || preview?.compactLabel || external?.compactLabel
      : undefined) ||
    (preview?.status === "ready" ? noteTitle(preview) : undefined) ||
    props.label;
  const title =
    name ||
    (target?.kind === "external"
      ? external?.sourceLabel || "External link"
      : "Referenced note");
  // The name can still arrive. Keep the width until then and after, so that the
  // words around it stay where they are.
  const [keepsWidth] = useState(inline && !name && !preview);
  const targetUnavailable = preview?.unavailableReason === "target-unavailable";
  const href = targetUnavailable
    ? null
    : safeEditorUrl(
        (preview?.status === "ready" ? preview.href : undefined) || props.url,
      );
  const icon =
    preview?.icon ??
    (target?.kind === "external"
      ? external?.icon
      : preview?.kind === "journal"
        ? "journal"
        : "document");
  const home = preview?.workspace;
  const [expanded, setExpanded] = useState(false);
  const key = `${props.documentId}#${props.blockId}`;
  const limited = path.length >= maxEmbedDepth || path.includes(key);
  const { content, loading: loadingEmbed } = useReferenceEmbed(
    references,
    target?.kind === "document" ? target : null,
    embed &&
      expanded &&
      !limited &&
      !targetUnavailable &&
      Boolean(renderEmbeddedContent),
  );
  const blocks = content?.status === "ready" ? embedTree(content.blocks) : null;
  const open = (event: React.MouseEvent) => {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      props.targetKind === "external"
    )
      return;
    if (href && target && references) {
      event.preventDefault();
      // The target can be in this note, which stays open. The card must not.
      setPreviewOpen(false);
      references.openTarget(target, href);
    }
  };
  const link = targetUnavailable ? (
    <span>{title}</span>
  ) : (
    <a
      href={href || undefined}
      onClick={open}
      draggable={false}
      target={props.targetKind === "external" ? "_blank" : undefined}
      rel={props.targetKind === "external" ? "noopener noreferrer" : undefined}
    >
      {title}
    </a>
  );
  const editable = useEditorEditable(view.editor);
  const menu = renderActions?.({
    editor: view.editor,
    getPos: view.getPos,
    node: view.node,
    props,
    withinTable: Boolean(view.dom.closest("table")),
  });
  if (inline)
    return (
      <Popover onOpenChange={setPreviewOpen} open={previewOpen}>
        <PopoverTrigger
          nativeButton={false}
          render={
            <a
              className="content-reference"
              data-keeps-width={keepsWidth || undefined}
              href={href || undefined}
              draggable={false}
              onClick={(event) => {
                event.preventDefault();
              }}
            />
          }
        >
          <PreviewIcon icon={icon} className="content-reference-icon" />
          {name || !isPending ? (
            <span>{title}</span>
          ) : (
            <Skeleton className="flex-1 truncate text-transparent">
              {title}
            </Skeleton>
          )}
        </PopoverTrigger>
        <PopoverContent
          className="content-reference-preview"
          data-tiptap-controls=""
          data-tiptap-owner={view.editor.instanceId}
        >
          <div>
            <strong>{title}</strong>
            {home && (
              <span className="content-reference-home">
                <WorkspaceIcon icon={home.icon} className="size-[13px]" />
                {home.name}
              </span>
            )}
          </div>
          <PreviewStatus
            className="content-reference-card-excerpt"
            loading={isPending && !excerptFailed}
            unavailable={
              excerptFailed || preview?.status === "unavailable" || !preview
            }
            targetUnavailable={targetUnavailable}
          >
            {preview?.excerpt}
          </PreviewStatus>
          <div className="content-reference-preview-footer">
            {!targetUnavailable && (
              <a
                className="content-reference-open"
                href={href || undefined}
                onClick={open}
              >
                Open source
              </a>
            )}
            {menu}
          </div>
        </PopoverContent>
      </Popover>
    );
  if (embed)
    return (
      <section
        className="content-embed"
        data-block-surface={editable ? "true" : undefined}
      >
        <div className="content-embed-heading">
          <Button
            className="h-auto min-h-10 min-w-0 flex-1 cursor-pointer justify-start rounded-lg px-2 py-1 disabled:text-foreground dark:hover:bg-muted"
            variant="ghost"
            aria-expanded={expanded && !targetUnavailable}
            disabled={targetUnavailable}
            onClick={() => setExpanded(!expanded)}
          >
            <ChevronRight
              className="size-3.5"
              style={{ transform: expanded ? "rotate(90deg)" : undefined }}
            />
            <strong className="truncate font-medium text-[0.9rem]">
              {home ? `${title} · ${home.name}` : title}
            </strong>
          </Button>
          {menu}
          {!targetUnavailable && (
            <a
              className="content-reference-open"
              href={href || undefined}
              onClick={open}
            >
              <ExternalLink className="size-4" />
              <span>Open source</span>
            </a>
          )}
        </div>
        {targetUnavailable && <PreviewStatus targetUnavailable />}
        {expanded && !targetUnavailable && (
          <div className="content-embed-content">
            {limited || !renderEmbeddedContent ? (
              <p className="content-reference-status">
                Open source to view this reference.
              </p>
            ) : blocks && renderEmbeddedContent ? (
              <EmbedPath.Provider value={[...path, key]}>
                <KnownReferencesContext.Provider value={content?.references}>
                  {renderEmbeddedContent(blocks)}
                </KnownReferencesContext.Provider>
              </EmbedPath.Provider>
            ) : (
              <p className="content-reference-status">
                {loadingEmbed
                  ? "Loading…"
                  : "Referenced content is unavailable."}
              </p>
            )}
          </div>
        )}
      </section>
    );
  return (
    <article
      className="content-reference-card"
      data-block-surface={editable ? "true" : undefined}
      aria-label={`${title} reference card`}
    >
      <PreviewImage
        className="content-reference-thumbnail"
        src={preview?.status === "ready" ? preview.imageUrl : undefined}
      />
      <div className="content-reference-card-body">
        <div className="content-reference-card-heading">
          <PreviewIcon icon={icon} className="content-reference-icon" />
          {link}
          {menu}
        </div>
        <PreviewStatus
          className="content-reference-card-excerpt"
          loading={isPending && !excerptFailed}
          unavailable={
            excerptFailed || preview?.status === "unavailable" || !preview
          }
          targetUnavailable={targetUnavailable}
        >
          {preview?.excerpt}
        </PreviewStatus>
        <div className="content-reference-source">
          {preview?.status === "ready"
            ? preview.kind === "journal"
              ? "Journal entry"
              : preview.kind === "page"
                ? "Page"
                : (preview.sourceLabel ??
                  (describeExternal(props.url)?.sourceLabel ||
                    "Referenced note"))
            : ""}
          {preview?.sourceStatus ? ` · ${preview.sourceStatus}` : ""}
          {home ? ` · ${home.name}` : ""}
        </div>
      </div>
    </article>
  );
}
