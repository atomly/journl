"use client";
import {
  Book,
  Calendar,
  CircleDot,
  ExternalLink,
  FileText,
  GitPullRequest,
} from "lucide-react";
import {
  type ComponentProps,
  type ComponentType,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import type {
  KnownPreview,
  ReferenceClient,
  ReferenceEmbedResult,
  ReferencePreviewData,
  ReferenceTarget,
} from "./index";

const icons: Record<string, ComponentType<ComponentProps<"svg">>> = {
  document: FileText,
  issue: CircleDot,
  journal: Calendar,
  "pull-request": GitPullRequest,
  repository: Book,
};
/** Unknown semantic icons use the external-link fallback. */
export function PreviewIcon({
  icon,
  ...props
}: ComponentProps<"svg"> & { icon?: string }) {
  const Icon =
    (icon && Object.hasOwn(icons, icon) && icons[icon]) || ExternalLink;
  return <Icon {...props} aria-hidden="true" />;
}
/** Decorative, public thumbnails only. Failed images disappear without hiding the link. */
export function PreviewImage({
  src,
  className,
}: {
  src?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState<string>();
  if (!src || src === failed || !/^https?:\/\//i.test(src)) return null;
  return (
    <img
      src={src}
      className={className}
      alt=""
      draggable={false}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
    />
  );
}
export function PreviewStatus({
  loading,
  unavailable,
  targetUnavailable,
  children,
  className,
}: {
  loading?: boolean;
  unavailable?: boolean;
  targetUnavailable?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={className}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {loading
        ? "Loading preview…"
        : targetUnavailable
          ? "Referenced content is unavailable. It may have been deleted or you may no longer have access."
          : unavailable
            ? "Preview unavailable. You can still open the source."
            : children}
    </p>
  );
}

/**
 * The preview of one reference, and its later changes. The app owns caching.
 *
 * @param options.known - What came with the note. The first render shows it.
 * @param options.withExcerpt - The excerpt is on the screen, so load it too.
 */
export function useReferencePreview(
  client: Pick<
    ReferenceClient,
    "loadPreview" | "readPreview" | "subscribePreview"
  > | null,
  target: ReferenceTarget | null,
  { known, withExcerpt }: { known?: KnownPreview; withExcerpt: boolean },
) {
  const [received, setReceived] = useState<{
    preview: ReferencePreviewData;
    target: ReferenceTarget;
  }>();
  const preview =
    received && received.target === target
      ? received.preview
      : target
        ? (client?.readPreview?.(target, known) ?? known?.preview)
        : undefined;
  useEffect(() => {
    if (!target || !client) return;
    let active = true;
    const receive = (preview: ReferencePreviewData) => {
      if (active) setReceived({ preview, target });
    };
    const unsubscribe = client.subscribePreview?.(target, receive, known);
    if (!unsubscribe)
      void client
        .loadPreview(target)
        .then(receive)
        .catch(() => receive({ status: "unavailable" }));
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [client, known, target]);

  const lacksExcerpt =
    preview?.status === "ready" && preview.excerpt === undefined;
  const [excerptFailed, setExcerptFailed] = useState(false);
  useEffect(() => {
    if (!withExcerpt || !lacksExcerpt || !client || !target) return;
    let active = true;
    setExcerptFailed(false);
    client
      .loadPreview(target)
      .then((preview) => active && setReceived({ preview, target }))
      .catch(() => active && setExcerptFailed(true));
    return () => {
      active = false;
    };
  }, [client, lacksExcerpt, target, withExcerpt]);

  return {
    excerptFailed: lacksExcerpt && excerptFailed,
    loading: Boolean(client && target) && (!preview || lacksExcerpt),
    preview,
  };
}

export function useReferenceEmbed(
  client: ReferenceClient | null,
  target: Extract<ReferenceTarget, { kind: "document" }> | null,
  enabled: boolean,
) {
  const [content, setContent] = useState<ReferenceEmbedResult | null>();
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    setContent(undefined);
    if (!enabled || !target || !client) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const receive = (result: ReferenceEmbedResult | null) => {
      if (active) {
        setContent(result);
        setLoading(false);
      }
    };
    const unsubscribe = client.subscribeEmbedContent?.(
      target,
      undefined,
      receive,
    );
    if (!unsubscribe)
      void client
        .loadEmbedContent(target)
        .then(receive)
        .catch(() => receive(null));
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [client, target, enabled]);
  return { content, loading };
}
