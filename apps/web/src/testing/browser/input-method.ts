import type { CDPSession, Page } from "@playwright/test";

/**
 * Write like an input method for Japanese, or like the keyboard of a phone.
 *
 * Only Chromium can do this in a test.
 */
export class InputMethod {
  private constructor(
    private readonly session: CDPSession,
    private readonly keyName: string,
  ) {}

  static async open(page: Page) {
    const android = await page.evaluate(() =>
      navigator.userAgent.includes("Android"),
    );
    return new InputMethod(
      await page.context().newCDPSession(page),
      // A phone doesn't say which key it was.
      android ? "Unidentified" : "Process",
    );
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

  /** Delete like the keyboard of a phone, which doesn't have to say Backspace. */
  async erase() {
    await this.key(["deleteBackward"]);
  }

  /** What a page hears of a key that an input method uses. */
  private key(commands?: string[]) {
    return this.session.send("Input.dispatchKeyEvent", {
      commands,
      key: this.keyName,
      type: "rawKeyDown",
      windowsVirtualKeyCode: 229,
    });
  }
}
