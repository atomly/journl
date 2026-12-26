import "./document-editor.css";
import "./reference.css";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useEditor } from "@acme/better-editor/ui/use-editor";
import { journlDocument } from "@acme/document/definition";
import type {
  KnownReferences,
  ReferenceClient,
  ReferencePreviewData,
} from "@acme/references";
import { expect } from "storybook/test";
import preview from "../../../.storybook/preview";
import {
  KnownReferencesContext,
  ReferenceClientContext,
} from "./reference-client";
import { ReferenceViews, useReferenceViews } from "./reference-views";

const GARDEN = "garden";

/** Previews never arrive, so the story keeps what shows first. */
const client: ReferenceClient = {
  loadEmbedContent: () => new Promise(() => {}),
  loadPreview: () => new Promise(() => {}),
  openTarget: () => {},
  resolveUrl: () => new Promise(() => {}),
};

const props = {
  blockId: "",
  documentId: GARDEN,
  label: "",
  resolutionToken: "",
  targetKind: "document",
  url: "",
  version: 1,
} as const;

function Note({ known }: { known?: ReferencePreviewData }) {
  const views = useReferenceViews();
  const { editor } = useEditor({
    definition: journlDocument,
    editable: false,
    extensions: [views.extension],
    initialBlocks: [
      {
        content: [
          { styles: {}, text: "Buy soil for ", type: "text" },
          { props, type: "contentReference" },
          { styles: {}, text: " before the weekend.", type: "text" },
        ],
        id: "sentence",
        type: "paragraph",
      },
      { id: "card", props, type: "referenceCard" },
    ],
  });
  const references: KnownReferences | undefined = known && {
    items: [
      { preview: known, target: { documentId: GARDEN, kind: "document" } },
    ],
    readAt: 0,
  };
  return (
    <ReferenceClientContext.Provider value={client}>
      <KnownReferencesContext.Provider value={references}>
        <EditorRoot
          editor={editor}
          className="journl-document-editor mx-auto max-w-2xl p-8"
        >
          <EditorContent />
          <ReferenceViews store={views} />
        </EditorRoot>
      </KnownReferencesContext.Provider>
    </ReferenceClientContext.Provider>
  );
}

const meta = preview.meta({
  component: Note,
  parameters: {
    docs: {
      description: {
        component:
          "What a note shows for its references in the first frame, before any preview has loaded.",
      },
    },
  },
  tags: ["ai-generated"],
});

/** The name came with the note. Only the excerpt of a card still loads. */
export const NameKnown = meta.story({
  args: {
    known: {
      href: "/pages/garden",
      kind: "page",
      status: "ready",
      title: "Small balcony garden",
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findAllByText("Small balcony garden"),
    ).toHaveLength(2);
  },
});

/** A link that was just pasted. The chip keeps this width once it has a name. */
export const NameUnknown = meta.story({
  play: async ({ canvasElement, canvas }) => {
    await canvas.findAllByText("Referenced note");
    await expect(
      canvasElement.querySelector(".content-reference"),
    ).toHaveAttribute("data-keeps-width");
  },
});

/** The note was deleted, or belongs to someone else. */
export const NotAvailable = meta.story({
  args: {
    known: {
      status: "unavailable",
      unavailableReason: "target-unavailable",
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findAllByText("Referenced note")).toHaveLength(2);
  },
});

const dark = { globals: { theme: "dark" } };
const phone = { globals: { viewport: { value: "mobile" } } };

export const DarkNameKnown = NameKnown.extend(dark);
export const DarkNameUnknown = NameUnknown.extend(dark);
export const DarkNotAvailable = NotAvailable.extend(dark);
export const PhoneNameUnknown = NameUnknown.extend(phone);
