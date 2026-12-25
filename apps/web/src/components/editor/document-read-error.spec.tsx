// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { EditorOwnerProvider, useDocumentReadError } from "./editor-writes";
import { SaveStatus } from "./save-status";

vi.mock("~/env", () => ({ env: {} }));
vi.mock("next/navigation", () => ({ usePathname: () => "/journal" }));

function UnreadableNote() {
  useDocumentReadError(
    "Wednesday, December 23 has not been changed.",
    "unreadable",
  );
  return null;
}

test("the header explains an unreadable entry when asked, and only while it shows", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  const render = (children?: React.ReactNode) =>
    act(() =>
      root.render(
        <EditorOwnerProvider owner="reader">
          <header>
            <SaveStatus />
          </header>
          <main>{children}</main>
        </EditorOwnerProvider>,
      ),
    );
  const icon = () =>
    container.querySelector<HTMLButtonElement>("header button");
  const details = () =>
    document.querySelector('[role="dialog"], [role="alertdialog"]');

  await render(<UnreadableNote />);
  expect(icon()?.getAttribute("aria-label")).toBe("Entry not opened");
  expect(details()).toBeNull();

  await act(async () => icon()?.click());
  expect(details()?.textContent).toContain("Wednesday, December 23");
  expect(details()?.textContent).toContain("has not been changed");

  await render();
  expect(icon()).toBeNull();
  expect(details()).toBeNull();
});
