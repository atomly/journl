import type {
  KnownPreview,
  KnownReferences,
  ReferenceClient,
  ReferenceTarget,
} from "@acme/references";
import { createContext, useContext, useMemo } from "react";

export const ReferenceClientContext = createContext<ReferenceClient | null>(
  null,
);

/** What came with the note or embed around a reference. */
export const KnownReferencesContext = createContext<
  KnownReferences | undefined
>(undefined);

/** What the note around a reference already says about its target. */
export function useKnownPreview(
  target: ReferenceTarget | null,
): KnownPreview | undefined {
  const known = useContext(KnownReferencesContext);
  return useMemo(() => {
    if (!known || target?.kind !== "document") return;
    const item = known.items.find(
      (item) =>
        item.target.documentId === target.documentId &&
        item.target.blockId === target.blockId,
    );
    return item && { preview: item.preview, readAt: known.readAt };
  }, [known, target]);
}
