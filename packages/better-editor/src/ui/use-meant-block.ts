import { useIsMobile } from "@acme/ui/use-mobile";
import type { Editor } from "@tiptap/core";
import { useEffect, useSyncExternalStore } from "react";
import { holdMeantBlock, meantBlock } from "../engine/meant-block";
import { isTouch, onTouchChange } from "../engine/page-pointer";
import { useEditorSelector } from "./editor-root";

/** The ID of the block that the controls are for. */
export const useMeantBlock = (editor: Editor | undefined) =>
  useEditorSelector(meantBlock, editor);

/** Keep the meant block while `active`, for example while a menu is open. */
export function useHoldMeantBlock(editor: Editor | undefined, active: boolean) {
  useEffect(
    () => (editor && active ? holdMeantBlock(editor) : undefined),
    [active, editor],
  );
}

/** Whether the person points with a finger. */
export const useTouch = () =>
  useSyncExternalStore(onTouchChange, isTouch, () => false);

/**
 * Whether controls are large and stay while the person types: for a finger,
 * and always in a window as narrow as a phone.
 */
export function useLargeControls() {
  const narrow = useIsMobile();
  const touch = useTouch();
  return narrow || touch;
}
