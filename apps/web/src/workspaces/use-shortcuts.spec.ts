// @vitest-environment jsdom
import { expect, test } from "vitest";
import { shortcutFor, shortcutIndex } from "./use-shortcuts";

const press = (init: KeyboardEventInit) =>
  new KeyboardEvent("keydown", { code: "Digit3", ...init });

test("each platform uses its own modifier key", () => {
  expect(shortcutIndex(press({ ctrlKey: true }), true)).toBe(2);
  expect(shortcutIndex(press({ altKey: true }), true)).toBeUndefined();
  expect(shortcutIndex(press({ altKey: true }), false)).toBe(2);
  expect(shortcutIndex(press({ ctrlKey: true }), false)).toBeUndefined();
  expect(shortcutFor(2, true)).toEqual({ aria: "Control+3", label: "⌃3" });
  expect(shortcutFor(2, false)).toEqual({ aria: "Alt+3", label: "Alt+3" });
});

test("other combinations, held keys and a tenth workspace do nothing", () => {
  for (const init of [
    { altKey: true, ctrlKey: true },
    { altKey: true, shiftKey: true },
    { altKey: true, metaKey: true },
    { altKey: true, repeat: true },
    { altKey: true, code: "Digit0" },
    { altKey: true, code: "KeyA" },
  ])
    expect(shortcutIndex(press(init), false)).toBeUndefined();
  expect(shortcutFor(9, false)).toBeUndefined();
});

test.each(["dialog", "alertdialog"])(
  "a press inside of a %s does nothing",
  (role) => {
    const field = document.createElement("input");
    const dialog = document.createElement("div");
    dialog.role = role;
    dialog.append(field);
    document.body.append(dialog);
    let index: number | undefined = -1;
    field.addEventListener("keydown", (event) => {
      index = shortcutIndex(event, false);
    });
    field.dispatchEvent(press({ altKey: true }));
    expect(index).toBeUndefined();
  },
);
