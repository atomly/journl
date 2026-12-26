"use client";

import { useEffect, useEffectEvent } from "react";
import { pausedEditors } from "../collaboration/collaborative-editor";

/**
 * Hear when someone types or clicks in a note that can't be saved any more.
 * Nothing happens there, so without an answer it looks like the keyboard is
 * broken.
 *
 * It listens to all open notes. One with a draft on screen is not paused.
 */
export function usePausedTyping(listener: () => void) {
  const heard = useEffectEvent(listener);
  useEffect(() => {
    const inPausedNote = (target: EventTarget | null) =>
      target instanceof Element &&
      // Links and buttons still do something.
      !target.closest("a, button") &&
      pausedEditors().some(({ view }) => view.dom.contains(target));
    const onClick = ({ target }: MouseEvent) => {
      if (inPausedNote(target)) heard();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length > 1 && event.key !== "Enter") return;
      const { target } = event;
      // A paused note can lose the focus, and typing then goes to the page.
      if (
        inPausedNote(target) ||
        (target === document.body && pausedEditors().length)
      )
        heard();
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);
}
