import { createEditorParser } from "@acme/better-editor";
import { journlDocument } from "@acme/document/definition";

/** Turns the blocks of a note into something else, and checks them. */
export const editorParser = createEditorParser({ definition: journlDocument });
