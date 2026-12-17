import { expect, test } from "vitest";
import { shortcutKeys } from "./controls";

test("shortcuts read as each platform writes them", () => {
  expect(shortcutKeys("Mod-Shift-z", true)).toEqual({
    aria: "Meta+Shift+Z",
    labels: ["⌘", "⇧", "Z"],
  });
  expect(shortcutKeys("Mod-Shift-z", false)).toEqual({
    aria: "Control+Shift+Z",
    labels: ["Ctrl", "Shift", "Z"],
  });
  expect(shortcutKeys("Mod-Shift-ArrowUp", false).labels).toEqual([
    "Ctrl",
    "Shift",
    "↑",
  ]);
  expect(shortcutKeys("Tab", false)).toEqual({ aria: "Tab", labels: ["Tab"] });
  expect(shortcutKeys("Mod-]", true).labels).toEqual(["⌘", "]"]);
});
