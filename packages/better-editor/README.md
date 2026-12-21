# BetterEditor

BetterEditor is built on Tiptap and ProseMirror. Its engine, UI, collaboration
and serialization modules live in one package. It uses `@acme/document` for
the document contract, `@acme/references` for previews and `@acme/ui` for
shared controls.

## Source namespaces

- `src/engine`: Tiptap extensions, ProseMirror plugins, commands, selection,
  tables, reference insertion, and editor orchestration. It has no React imports.
- `src/collaboration`: session state, event transport and merge rules.
- `src/ui`: React components, the mounting hook, node views, controls, and CSS.
- `src/serialization`: Tiptap document conversion, clipboard, HTML, and Markdown.

Each public module has an explicit export in `package.json`. There is no root
barrel. Import the module you use:

```tsx
import { useBetterEditor } from "@acme/better-editor/ui/use-better-editor";
```

The consumer supplies stable presentation extensions to the engine.
Extensions with the same name replace the default schema extension. The engine
owns editing plugins, validation, clipboard handling, and commit delivery. For
standalone editing, the caller owns the draft and handles persistence.
`createDocumentEditor` is also available at
`@acme/better-editor/engine/editor` for consumers that manage their own DOM lifecycle;
call `destroy()` when the editor is no longer needed.

For shared editing, compose the extension from
`@acme/better-editor/engine/collaboration`. The caller loads the shared state
before mounting the editor and supplies its own transport.

```ts
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";

const shared = createCollaborativeDocument({ update: savedUpdate });
const extensions = [...presentationExtensions, shared.extension];
// Pass these extensions to useBetterEditor with initialBlocks: undefined.
const unsubscribe = shared.subscribeLocal(sendUpdate);
// Pass incoming updates to shared.applyUpdate. Read blocks with shared.blocks().
```

Destroy the editor, unsubscribe, and destroy the shared document when the
session ends. Shared editing uses collaboration history and reports local
updates through the shared document.

For a managed browser session, bind the transport callbacks to one document:

```ts
import { openCollaborationSession } from "@acme/better-editor/collaboration/session";
import { createSseTransport } from "@acme/better-editor/collaboration/sse";

// Create once per tab. The consumer defines its URL and events.
const subscribe = createSseTransport({
  url: (documentIds) => buildEventsUrl(documentIds),
  // Return { documentId, event }, or undefined to ignore a message.
  decode: (data) => decodeEvent(data),
});

// Open once per document. Let the user type when onStatus reports "ready".
const session = openCollaborationSession({
  commit: (write) => transport.commit(documentId, write),
  catchUp: ({ revision, vector }) => transport.sync(documentId, { revision, vector }),
  subscribe: (events) =>
    subscribe(documentId, {
      connection: events.connection,
      event: (event) => {
        if (event.type === "revision") events.revision(event);
        // Other event types belong to the consumer.
      },
    }),
  onStatus: setStatus,
});
const extensions = [...presentationExtensions, session.document.extension];
// Destroy the editor and call session.close() on unmount.
```

The server needs to do three things:

- Save each write ID once. The session retries with the same ID.
- Return the new revision from `commit`. Add `appliedAsSent: true` only if it
  applied exactly the sent update to its stated `base`. This saves a read.
- Report `guardedRevision`: the latest revision that older pending edits have to
  be checked against before they can be merged. Use `0` if there is none.

A server that merges an older write itself, instead of refusing it, also needs
`resumes`. It is set when a write repeats edits that were already saved, because
the tab kept typing before it read the merge. It contains the repeated edits, so
they can be told apart from new ones.

The session runs the same merge itself when a read arrives while it still has
unsent typing that `guardedRevision` holds back. Its edits then move onto the
newest revision instead of growing older, so the server only needs to keep the
start states of recent revisions, even while someone types without a pause.

`mergeWrite` does that merge without asking anyone, like Google Docs: both
people's typing stays, deletions apply, and text typed into a block that someone
else removed is kept. Storage, locking and revisions stay with the server:

```ts
import {
  mergeWrite,
  WriteMergeError,
} from "@acme/better-editor/collaboration/merge-write";

try {
  const merged = await mergeWrite({
    state: saved.state,
    update: write.update,
    resumes: write.resumes,
    // Other writes were saved after the one this write started from.
    stale: write.base < saved.revision,
    // One of those writes moved, removed or retyped blocks.
    structureChanged: write.base < saved.structureRevision,
    ancestor: () => stateAt(write.base),
  });
  // Save merged.state. If merged.repaired, the writer must read the result.
} catch (error) {
  // "too-old": the start state is gone. "invalid": not a change to this document.
  if (error instanceof WriteMergeError) refuse(error.reason);
  else throw error;
}
```

For short plain text outside the document, such as a title, `mergeText` from
`@acme/better-editor/collaboration/merge-text` merges two versions the same way.

Consumers own authentication, persistence and error classification. Unsaved
edits live only in the session, so `close()` drops them. To reopen a document
instantly, pass a saved copy as `initial`; the first read confirms it.
The stream reconnects on its own. It expects an event as soon as it opens, and
understands the named events `heartbeat` (still alive) and `rotate` (reconnect now).

## Compose an experience

The consumer application owns its editor component and chooses its extensions,
controls, menu items, responsive layout, and read-only behavior. The package exports
composable parts, with no document-editor preset or application toolbar.
The lifecycle hook returns an editor instance and diagnostic state. The root
shares that stable instance without broadcasting the document through context.

```tsx
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorToolbar } from "@acme/better-editor/ui/editor-toolbar";
import { BoldButton, ItalicButton } from "@acme/better-editor/ui/mark-button";
import { LinkMenu } from "@acme/better-editor/ui/link-menu";
import { SlashMenu } from "@acme/better-editor/ui/slash-menu";
import { useBetterEditor } from "@acme/better-editor/ui/use-better-editor";

const { editor, configurationError } = useBetterEditor({
  initialBlocks,
  editable: true,
  onCommit: saveAcceptedChange,
});

return (
  <EditorRoot editor={editor}>
    <EditorToolbar
      mode={compact ? "sticky" : "floating"}
      visibility={compact ? "always" : "selection"}
      className="article-toolbar"
    >
      <BoldButton />
      <ItalicButton />
      <LinkMenu />
    </EditorToolbar>
    <EditorContent aria-label="Article" />
    <SlashMenu items={articleCommands} />
    {configurationError && <p role="alert">{configurationError.message}</p>}
  </EditorRoot>
);
```

The consumer owns `compact`, CSS offsets, DOM order, typography, routing, persistence,
and recovery UI. Toolbar modes are inline, sticky, and floating. Visibility is
always, selection, or manual; manual visibility uses `open` and `onOpenChange`.
Floating controls accept placement, offset, collision padding, and a portal
container. Use a portal container within your theme scope when themes vary by
editor. Controls support Base UI element/ref composition through `render`.

An empty editor is one line tall. If the area around it looks like a page, pass
its `onPointerDown` events to `focusEmptyEditor` from `ui/focus-empty-editor`, so
pressing the blank space starts writing. Its `ignore` selector names your own
content in that area.

The default body size is `1rem`. Set `--better-editor-heading-1-size` through
`--better-editor-heading-6-size` and `--better-editor-heading-line-height` on a
parent element to customize the heading scale. Use the same variables for
headings outside the editor when you want them to match.

Set `--better-editor-cell-selection` and `--better-editor-cell-selection-border`
on the editor container to customize the table-selection fill and border.

`CommandButton` accepts an independent command with `run`, `canRun`, and `isActive`.
`useEditorCommand` supplies the same state, execution guard, and focus behavior
for custom menu items. `useEditorSelector` from the root module subscribes to selected values, with an
optional equality function. Applicability checks should not construct transactions.
Use `BlockHandle` and `TableControls` from their leaf modules to retain native
selection, drag, and touch behavior while replacing handle contents or menu
contents through `renderHandle` and `renderMenu`. `useBetterEditor` installs the
native block-drag controller. When constructing your own Tiptap engine for
`BlockHandle`, include `nativeBlockDragExtension` from `engine/native-block-drag`
alongside the required block schema. A handle cancels native drag start if that
controller is absent, rather than falling back to an unsafe clipboard move.

`useReferenceViews` returns a stable presentation store and its extension. Include
that extension at mount, and render `ReferenceViews` with the store when opting
into rich reference presentation. Reference services use [`@acme/references`](../references/README.md).

### Slash commands

`SlashMenu` requires a readonly item collection, or a source function receiving the
query and `{ editor, signal }`. Async sources provide already filtered/ranked
results; static collections filter title and keywords. Superseded requests are
aborted and late results cannot replace a newer query.

```ts
const articleCommands = [
  {
    id: "signature",
    title: "Signature",
    keywords: "author sign",
    group: "Writing",
    run: ({ transaction }) => transaction.insertText("Written by me"),
  },
];
```

Each item requires a unique nonempty ID. `transaction` already removes the trigger
query and maps its selection. Return a transaction to execute the edit atomically,
or null to leave the document unchanged. Actions are synchronous; async work belongs
in the result source and must revalidate its target before creating an edit.
`defaultSlashItems()` supplies the standard block actions. Use `renderItem` to
customize item content, or `useSlashMenu` to build your own list presentation.
The same ordered result snapshot drives pointer, keyboard, and ARIA selection.
A minimal `useBetterEditor` instance does not capture slash keys without a menu.

### Lifecycle and consumer behavior

`initialBlocks` and extensions are mount-time configuration. Recreating an equivalent
extensions array does not reset content. An unsupported extension change produces
`configurationError` while preserving the draft. Change `resetKey` explicitly to
load the current initial blocks/configuration and reset history. Editable state,
callbacks, services, and presentation can change without rebuilding the engine.

`error`/`cause` report engine or content failure; `callbackError` reports a consumer
commit failure. A synchronous commit callback exception does not disable editing.
Synchronous callback failures retain the last delivered baseline. Call `retryCommit()`
to retry the latest valid snapshot, or continue editing to deliver the accumulated
changes on the next commit. The consumer still owns asynchronous save retries and
persistence errors.

Pass `openLink` and `normalizeReferenceUrl` explicitly to `useBetterEditor` when
needed. `EditorRoot` accepts an `onActionError` callback. Block URL
construction, navigation, persistence, and menu ordering belong to the application.
Editability defaults to true and is independent of commit callback presence.
Set `editable: false` explicitly for read-only views.

Handle and context-menu parts require `renderMenu`; they retain targeting and
gestures while the consumer supplies the menu contents. `LinkMenu` accepts a child
render function with `url`, `editor`, `restoreSelection`, and `close` for optional
consumer actions. Reference insertion buttons belong in that consumer content.

`ReferenceViews` accepts `renderActions` and `renderEmbeddedContent`. It does not
create nested editors or choose an action menu. Without an embedded renderer it
leaves an Open source link and does not fetch embedded content. Cycle detection
is built in; consumers can set `maxEmbedDepth` to bound expanded previews.

### Performance and optional presentation

The engine reuses validated immutable snapshots for unchanged ProseMirror nodes.
It checks document structure, identity uniqueness, and depth on each read, validates
changed payloads, and clones commit payloads to protect internal snapshots from
consumer mutation. Data-only diffs compare unchanged immutable subtrees directly; structural commands emit
targeted steps and leave the caller transaction untouched if validation fails.

The engine schema installs no checkbox/toggle controls or table node views. Add
`blockPresentationExtensions()` from `ui/block-presentation` when those views are
wanted. Install these explicitly alongside any code and reference views.

Highlighting is opt-in. `createSyntaxHighlighting(grammars)` from
`engine/code-block` returns an extension and its language names. Pass those names
to `createCodeBlockPresentation({ languages })` from `ui/code-block`. The code UI
has no import of a highlighter or grammar catalog. Unknown stored languages remain
selectable and fall back to plain text if their grammar is unavailable.
A basic hook import does not include menus, drag UI, reference views, or grammars.
`documentExtensions()` supplies the base schema. Tables and references are opt-in
through `tableExtensions()` (`engine/table-schema`) and `referenceExtensions()`
(`engine/reference-schema`). Table DOM layout is separately enabled with
`tablePresentationExtensions()` (`ui/table-presentation`). Consumers install each
feature explicitly. Features are mount-time configuration, like other extensions.
Opening content whose feature is absent reports a preserved-content error instead
of removing its nodes. The serialization adapter retains the full document contract
for storage compatibility, so these runtime choices do not yet prove bundle removal
of all table/reference dependencies.

Run `mise exec -- pnpm --filter @acme/better-editor bench` for repeatable 100/1,000/5,000-paragraph
benchmarks. The report separates full decoding from the cached engine-delivery
path; neither measures browser input-to-paint latency. Benchmark sources and tests are development tools, separate from the public module
exports.

### Extension contract

Factories return Tiptap extensions, arrays of extensions, or an object containing
an extension and related consumer data. There is no separate BetterEditor plugin
registry. Pass the extensions to `useBetterEditor` (or `createDocumentEditor`);
`EditorRoot` receives the resulting editor instance, not extension factories.
Keep factories outside React render or memoize their results. Extensions are
mount-time configuration; use `resetKey` for an intentional reconfiguration.

```ts
const highlighting = createSyntaxHighlighting({ javascript });
const codeView = createCodeBlockPresentation({ languages: highlighting.languages });
const extensions = [
  highlighting.extension,
  ...documentExtensions()
    .filter((extension) => extension.name === "codeBlock")
    .map((extension) => extension.extend(codeView)),
];
// Inside a React component:
const { editor } = useBetterEditor({ initialBlocks, extensions });
```

Choose unique Tiptap names for additional behaviors. Schema replacements use the
same name intentionally; consumers own compatibility with stored document shapes.
Engine extensions must not import React presentation or application services.
Presentation factories may expose language lists or stores alongside extensions
when the consumer needs to compose corresponding UI.

### Source conventions

Run `mise exec -- pnpm --filter @acme/better-editor test:unit` for engine and UI tests.

`*.spec.ts` and `*.spec.tsx` are executable correctness tests selected by Vitest.
`*.bench.ts` measures performance through the separate `bench` command; benchmark
numbers are not browser latency or correctness assertions. Neither is a public API.

`createEditorId` is used in browser edits and optimistic UI. It uses Web Crypto,
works in compatible server environments, and must not be marked `server-only`.
Server credentials, persistence, and authorization belong in application server
modules, not this helper.

HTML paste tag lists describe external interoperability, not a second document
schema. Keep the detection selector and normalization policy in sync. Transaction
metadata shared across modules belongs in `engine/metadata.ts`; local plugin state
uses typed `PluginKey`s. Standard ProseMirror metadata such as `uiEvent` remains
compatible with upstream consumers.

Base UI Toolbar supplies keyboard/ARIA composition. Floating UI supplies geometry
for text selections, virtual anchors, and drag handles. Shared styled primitives
belong in `@acme/ui`; editor selection behavior belongs here. A triggered popover
is not interchangeable with a selection-anchored toolbar.

Numbered-list items without `props.start` continue the preceding numbered sibling.
A different block type starts a new run at 1. An explicit `start`, including 0,
overrides that item’s ordinal. Display numbering does not rewrite stored props.

## Define content

Use the framework-free specification with synchronous Standard Schema V1
validators. Commands consume validated output. Properties must survive JSON
without coercion. Groups can be spread into a larger definition. An editable
document needs a default inline block whose properties accept an empty object.

```ts
import { defineBlock } from "@acme/better-editor/spec/block"
import { compose } from "@acme/better-editor/spec/compose"
import type { BlockOf } from "@acme/better-editor/spec/types"
import { z } from "zod/v4"

const paragraph = defineBlock("paragraph", {
  content: "inline", default: true, optionalProps: true, props: z.strictObject({}),
})
const callout = defineBlock("callout", {
  content: "inline", props: z.strictObject({ tone: z.enum(["note", "warning"]) }),
})
const handbook = compose(paragraph, callout)
type HandbookBlock = BlockOf<typeof handbook>
```
