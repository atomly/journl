import { expect, waitFor } from "storybook/test";

/**
 * Wait until no popup, drawer, menu or message is still opening or closing.
 * Base UI marks them until the end, and removes them a frame after their
 * animation. The accessibility check would find what is left of them.
 *
 * Use it as `afterEach` of a Storybook's preview, which runs before the
 * `afterEach` of the addons.
 */
export async function popupsSettled() {
  await waitFor(
    () =>
      expect(
        document.querySelector("[data-starting-style], [data-ending-style]"),
      ).toBeNull(),
    { timeout: 10_000 },
  );
}
