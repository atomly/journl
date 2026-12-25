// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { ignoreClickAfterDrag } from "./pointer";

const onClick = vi.fn();
const press = () =>
  document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
const click = (detail = 1) =>
  document.body.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, detail }),
  );

document.body.addEventListener("click", onClick);
afterEach(() => {
  press();
  onClick.mockReset();
});

test("ignores the click that ends a drag, and no other", () => {
  ignoreClickAfterDrag();
  expect(click()).toBe(false);
  expect(onClick).not.toHaveBeenCalled();
  expect(click()).toBe(true);
  expect(onClick).toHaveBeenCalledOnce();
});

test("a drag without a click doesn't take the next one", () => {
  ignoreClickAfterDrag();
  press();
  click();
  expect(onClick).toHaveBeenCalledOnce();
});

test("the keyboard still works while it waits", () => {
  ignoreClickAfterDrag();
  click(0);
  expect(onClick).toHaveBeenCalledOnce();
});
