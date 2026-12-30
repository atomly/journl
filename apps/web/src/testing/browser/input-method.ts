import type { CDPSession, Page } from "@playwright/test";

/**
 * Write like an input method for Japanese, or like the keyboard of a phone.
 *
 * Only Chromium can do this in a test.
 */
export class InputMethod {
  private constructor(private readonly session: CDPSession) {}

  static async open(page: Page) {
    return new InputMethod(await page.context().newCDPSession(page));
  }

  /** Show a word that isn't finished. An empty one removes it. */
  async compose(text: string, cursor = text.length) {
    await this.key();
    await this.session.send("Input.imeSetComposition", {
      selectionEnd: cursor,
      selectionStart: cursor,
      text,
    });
  }

  /** Finish the word. */
  async accept(text: string) {
    await this.key();
    await this.session.send("Input.insertText", { text });
  }

  /** What a page hears of a key that an input method uses. */
  private key() {
    return this.session.send("Input.dispatchKeyEvent", {
      key: "Process",
      type: "rawKeyDown",
      windowsVirtualKeyCode: 229,
    });
  }
}
