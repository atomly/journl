"use client";

import { Button } from "@acme/ui/button";
import { Field, FieldError, FieldLabel } from "@acme/ui/field";
import { Input } from "@acme/ui/input";
import { Popover, PopoverContent } from "@acme/ui/popover";
import { Separator } from "@acme/ui/separator";
import type { Editor } from "@tiptap/core";
import { Unlink } from "lucide-react";
import {
  type ComponentProps,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";
import {
  type EditedLink,
  editLink,
  type LinkEditor,
} from "../engine/edit-link";
import { linkAddress } from "../engine/links";
import { restoreEditorFocus } from "./controls";
import { useEditorInstance } from "./editor-root";
import { selectionBox, textBox } from "./selection-box";
import { useEditorEditable } from "./use-editor-editable";

/** How long someone stops typing before the form says what is wrong. */
const PAUSE = 1000;
/** The height of a message, with the room above it. */
const MESSAGE = 28;
/** The room between the form and the link or the edge of the window. */
const MARGIN = 5;

/**
 * The form for the link that has the cursor, or for the selected words. What
 * someone types is in the text at once, as long as it is valid, so there is no
 * button to save it. It opens beside the text, and the app decides how to open
 * it, such as with a shortcut.
 */
export function LinkMenu({
  editor: explicit,
  open,
  onOpenChange,
}: {
  editor?: Editor;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const editor = useEditorInstance(explicit);
  const editable = useEditorEditable(editor);
  const links = useRef<LinkEditor>(undefined);
  const address = useRef<HTMLInputElement>(null);
  const lastBox = useRef<DOMRect>(undefined);
  const [link, setLink] = useState<EditedLink>();
  /** The link as it was when the form opened. */
  const [original, setOriginal] = useState<EditedLink>();
  // What is typed but not in the text, or written there in another way.
  const [typedAddress, setTypedAddress] = useState<string>();
  const [typedText, setTypedText] = useState<string>();
  const [popup, setPopup] = useState<HTMLElement | null>(null);
  const [place, setPlace] = useState<{
    fits: boolean;
    maxHeight?: number;
    side: "bottom" | "top";
  }>({ fits: true, side: "bottom" });
  /** Whether the link still needs words, because nothing was selected. */
  const [nameless, setNameless] = useState(false);
  const close = useEffectEvent(() => onOpenChange(false));

  useEffect(() => {
    if (!editor || editor.isDestroyed || !open) return;
    // Else it would open by itself once the document can be edited again.
    if (!editable) {
      close();
      return;
    }
    const opened = editLink(editor, (next) => {
      if (next) setLink(next);
      else close();
    });
    if (!opened) {
      close();
      return;
    }
    links.current = opened;
    setLink(opened.link());
    setOriginal(opened.link());
    setTypedAddress(undefined);
    setTypedText(undefined);
    setNameless(opened.link().text === "");
    return () => {
      opened.stop();
      links.current = undefined;
    };
  }, [editor, open, editable]);

  const findPlace = useEffectEvent((form: HTMLElement) => {
    if (!open || !editor || editor.isDestroyed) return;
    setPlace(placeBeside(linkBox(editor), form));
  });
  useEffect(() => {
    if (!popup) return;
    const update = () => findPlace(popup);
    const observer = new ResizeObserver(update);
    observer.observe(popup);
    // The keyboard of a phone takes a part of it.
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, [popup]);
  if (!editor || editor.isDestroyed) return null;

  /** Where the words are. It stays the same while the form closes. */
  function linkBox(editor: Editor) {
    if (!open && lastBox.current) return lastBox.current;
    const [range, ...others] = links.current?.link().ranges ?? [];
    lastBox.current =
      range && !others.length ? textBox(editor, range) : selectionBox(editor);
    return lastBox.current;
  }

  const save = (typed: { address?: string; text?: string }) => {
    const href = linkAddress(typed.address ?? "") || undefined;
    const words = typed.text?.trim() ? typed.text : undefined;
    if (typed.address?.trim() === "" && link?.href && !original?.href) {
      // It is no link again. The field keeps the words for the next address.
      const own = !nameless && link.text !== original?.text;
      setTypedText(typed.text ?? (own ? link.text : undefined));
      links.current?.takeBack();
      return;
    }
    // Without words, the address is what there is to read.
    const needsWords = nameless || (original?.text === "" && !link?.text);
    links.current?.save({
      href,
      text: words ?? (needsWords && href ? typed.address?.trim() : undefined),
    });
    // Once it is in the text, the field shows what is there. Then it also has
    // the letters that someone else adds.
    setNameless(needsWords && !words);
    setTypedText(words && (href || link?.href) ? undefined : typed.text);
  };
  const isAddress = !typedAddress || Boolean(linkAddress(typedAddress));
  const text = typedText ?? link?.text?.replace(/\n/g, " ");
  return (
    <Popover open={open && editable} onOpenChange={onOpenChange}>
      <PopoverContent
        align="start"
        anchor={{
          contextElement: editor.view.dom,
          getBoundingClientRect: () => linkBox(editor),
        }}
        aria-label="Link"
        className="overflow-y-auto"
        // The side is chosen already. Only if neither has room, it covers the link.
        collisionAvoidance={{ side: place.fits ? "none" : "shift" }}
        data-tiptap-controls=""
        data-tiptap-owner={editor.instanceId}
        finalFocus={() => restoreEditorFocus(editor)}
        initialFocus={address}
        onKeyDown={(event) => {
          if (
            event.key !== "Enter" ||
            event.nativeEvent.isComposing ||
            !(event.target instanceof HTMLInputElement)
          )
            return;
          event.preventDefault();
          onOpenChange(false);
        }}
        ref={setPopup}
        side={place.side}
        style={{ maxHeight: place.maxHeight }}
      >
        <LinkField
          autoCapitalize="none"
          autoCorrect="off"
          inputMode="url"
          label="Link URL"
          onBlur={() => {
            // Shows the whole address, such as with its “https://”.
            if (isAddress && (typedAddress || !original?.href))
              setTypedAddress(undefined);
          }}
          onChange={({ target: { value } }) => {
            setTypedAddress(value);
            save({ address: value, text: typedText });
          }}
          placeholder="https://"
          problem={
            !isAddress
              ? "Enter an address like example.com."
              : typedAddress?.trim() === "" && original?.href
                ? "Enter an address, or choose “Remove link”."
                : undefined
          }
          ref={address}
          spellCheck={false}
          value={typedAddress ?? link?.href ?? ""}
        />
        {text !== undefined && (
          <LinkField
            label="Link text"
            onChange={({ target: { value } }) =>
              save({ address: typedAddress, text: value })
            }
            problem={
              typedText?.trim() === "" && !nameless
                ? "Enter the words to show for this link."
                : undefined
            }
            value={text}
          />
        )}
        {original?.href && (
          <>
            <Separator />
            <Button
              className="pointer-coarse:h-11 justify-start gap-2"
              onClick={() => {
                links.current?.remove();
                onOpenChange(false);
              }}
              size="sm"
              variant="ghost"
            >
              <Unlink />
              Remove link
            </Button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * The side of a link that has room for its form: below it, or else above it.
 * It counts the line of a message that can still come, so that the form doesn't
 * jump to the other side while someone types.
 */
function placeBeside(link: DOMRect, form: HTMLElement) {
  const view = window.visualViewport;
  const top = view?.offsetTop ?? 0;
  const height = view?.height ?? window.innerHeight;
  const message = form.querySelector("[role=alert]") ? 0 : MESSAGE;
  const needed = form.scrollHeight + message + 2 * MARGIN;
  const below = top + height - link.bottom;
  const above = link.top - top;
  return {
    fits: below >= needed || above >= needed,
    maxHeight: height - 2 * MARGIN,
    side:
      below < needed && above >= needed
        ? ("top" as const)
        : ("bottom" as const),
  };
}

/** Says what is wrong with its value, but not while someone is typing. */
function LinkField({
  label,
  onBlur,
  onChange,
  problem,
  value,
  ...props
}: ComponentProps<typeof Input> & { label: string; problem?: string }) {
  const id = useId();
  const [typing, setTyping] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Each letter starts the pause again.
  useEffect(() => {
    if (!typing) return;
    const pause = setTimeout(() => setTyping(false), PAUSE);
    return () => clearTimeout(pause);
  }, [typing, value]);
  const said = typing ? undefined : problem;
  return (
    <Field data-invalid={Boolean(said)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        {...props}
        aria-describedby={said && `${id}-problem`}
        aria-invalid={Boolean(said)}
        className="focus-visible:ring-0 focus-visible:ring-offset-0"
        id={id}
        onBlur={(event) => {
          setTyping(false);
          onBlur?.(event);
        }}
        onChange={(event) => {
          setTyping(true);
          onChange?.(event);
        }}
        type="text"
        value={value}
      />
      <FieldError id={`${id}-problem`}>{said}</FieldError>
    </Field>
  );
}
