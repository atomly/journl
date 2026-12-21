import type { FullResult, Reporter } from "@playwright/test/reporter";

// A request can succeed even when the API and page load separate Yjs constructors.
// Playwright forwards the Next server's stderr to reporters, outside the page.
export default class YjsReporter implements Reporter {
  private duplicate = false;

  onStdErr(chunk: string | Buffer) {
    if (chunk.toString().includes("Yjs was already imported"))
      this.duplicate = true;
  }

  async onEnd(result: FullResult): Promise<FullResult | undefined> {
    if (!this.duplicate || result.status !== "passed") return;
    process.stderr.write("The production server loaded Yjs more than once.\n");
    return { ...result, status: "failed" };
  }
}
