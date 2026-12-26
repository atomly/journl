# 0018 · Compose document definitions and keep application behavior outside BetterEditor

Accepted · 2026-12-18 · Revised 2026-12-24

[0019](0019-structured-table-cells.md) supersedes the table cell compatibility rule.

## Decision

**Journl defines what a note can contain. BetterEditor uses that definition
everywhere it edits, reads or merges the note.** A small specification inside
BetterEditor describes how to define and combine content. BetterEditor supplies
built-in content, editing operations, collaboration and optional React controls.
Journl adds references, chooses the experience and decides what becomes durable.

**An application opens a document and edits it. BetterEditor keeps the edits,
sends them, merges them and restores them after a reload.** The application
supplies the server calls and the account. It never handles a write, a retry
or a connection state.

This supersedes [0008](0008-editor-composition.md). Keep direct composition and
one package with explicit leaf exports. Avoid root barrels and application
presets. Remove BetterEditor's dependency on Journl's document and
reference packages. Preserve the stored format and
recovery guarantees of [0005](0005-document-contract.md).

The examples show the accepted design. The
[integration guide](../../packages/better-editor/skills/better-editor/SKILL.md) describes the available API. The snippets omit unrelated imports and application wiring.
The revision covers [opening and saving](#open-a-saved-copy-and-edit-it) and
[how the server saves](#the-server-saves-in-one-transaction). Journl uses both.

Jump to the [glossary](#glossary), [ownership](#who-owns-each-part), [definitions](#a-definition-describes-authored-content),
[editing and React](#from-a-paste-to-a-visible-reference),
[opening and saving](#open-a-saved-copy-and-edit-it),
[collaboration](#when-another-tab-moves-the-paragraph),
[compatibility](#compatibility-and-adoption) or
[verification](#consequences-and-verification).

## Glossary

| Term | Meaning in this decision |
| --- | --- |
| Definition | A named rule for a block, inline node or mark. A document definition combines the rules an editor accepts. |
| Schema | A validator checks data, such as the properties of a heading. The editor also compiles a ProseMirror schema that constrains the live tree. |
| Block | An item with a stable ID, one body and optional children. Moving a paragraph moves its children with it. |
| Inline node | Content inside a text flow, such as a mention between two words. |
| Mark | Formatting applied to a text range, such as bold or a link. |
| Atom | A node the editor selects, moves or deletes as one unit. A reference card is a block atom. A mention is an inline atom. |
| Occurrence | One placement of content. Two references to the same destination are separate occurrences. |
| Fallback | Text and an optional URL that represent an atom when its interactive view is unavailable. |
| Replica | A local Yjs copy of a document, including the shared identities needed to exchange edits. |
| Snapshot and update | A snapshot captures shared state. An update carries changes that another replica can apply to its own state. |
| Saved copy | What the server last saved for a document, as plain JSON. Queries return it as a `DocumentSnapshot`, and an application opens a document with it. |
| Write | One batch of edits, with an ID that a retry repeats and the saved revision it was typed on. BetterEditor creates it. |
| Transport | The functions that read, save and announce documents. The application supplies them. |
| Edit storage | Where one account's unsent edits wait on a device. BetterEditor ships one for IndexedDB. |
| State vector | A short Yjs marker that says which changes a copy already has. |
| Replay | Applying edits to a temporary replica of an earlier state to reconcile concurrent changes. |

## Why a reference crosses so many boundaries

A writer pastes a page URL halfway through paragraph P. Another tab moves P
under a heading before the first tab saves. The URL lookup finishes after
the move. Both tabs should show one reference in P's new location. The next
keystroke should land where the writer left the caret.

At the time of this decision, the [mounted editor](../../packages/better-editor/src/engine/editor.ts)
can choose extensions. The [adapter](../../packages/better-editor/src/serialization/tiptap.ts)
constructs a separate schema that always includes tables and references.
[Shared documents](../../packages/better-editor/src/engine/collaboration.ts)
use that schema, including temporary copies made to replay concurrent edits.
A custom node can therefore display correctly and still fail on the first
server write. A React view alone cannot solve this problem.

There is a second risk. The [text merge](../../packages/better-editor/src/collaboration/merge-text.ts)
identifies inline atoms by their properties. A mention and a citation with
identical properties could compare equal. The [block merge](../../packages/better-editor/src/collaboration/merge-blocks.ts)
infers text from the presence of a content field and handles tables by name.
Both algorithms need the same content rules as the editor.

## Who owns each part

```mermaid
flowchart TD
    Spec[BetterEditor specification] -->|Defines the contract for| Built[Built-in nodes and marks]
    Spec -->|Defines the contract for| Custom[Journl reference nodes]
    Built -->|Journl selects| Model[Journl document definition]
    Custom -->|Journl adds| Model
    Model -->|Configures| View[Browser editor and clipboard]
    Model -->|Configures| Merge[Browser and server merge]
    Model -->|Configures| Ops[Headless operations]
```

The arrows show how a definition is assembled and used. Each process loads
the same trusted definitions locally. Clients send data and updates. They
cannot supply executable rules or pick the server's schema.

| Owner | Responsibility |
| --- | --- |
| BetterEditor `spec` | Framework-free definitions, composition, validation and inferred types. No React, DOM, Tiptap, ProseMirror or Yjs imports. |
| BetterEditor `nodes` | Built-in paragraphs, headings, lists, quotes, code, dividers, media, tables and formatting. A heading declares its levels here. |
| BetterEditor `engine` | Compile the schema, execute commands and transactions, track identity and selection. Turning a paragraph into a heading belongs here. |
| BetterEditor `serialization` | Convert between defined content and editor state. Preserve rich clipboard slices and supply readable interchange formats. |
| BetterEditor `collaboration` | Manage Yjs replicas, history, batching, retries, synchronization, shared event connections and reconciliation. Keep unsent edits on the device. Merge a write on the server. |
| BetterEditor `ui` | Mount the editor and offer node views, focus handling, controls and optional presentation. A heading picker belongs here. |
| Journl | Compose the document, define reference behavior and choose available actions, layout, styling, routes and services. Own access, tables, transactions and derived rows. Say whose unsent edits are on the device and when to delete them. |
| `@acme/ui` | Supply shared visual primitives with [native Base UI composition](0007-shared-ui.md). |

### Avoid circular dependencies

Journl's [document package](../../packages/document/README.md) owns the versioned
Journl contract, historical decoding, row and edge codecs and public headless
operations. It can delegate generic tree operations to framework-free
BetterEditor modules. Keep the existing Journl entry points for readers such
as search and AI. Reading rows must never initialize an editor. Conversely,
the engine and merge code work on ordered trees of blocks. They should not
call `documentRows` to discover parents or compare siblings.

Keep the pure reference definitions beside the Journl contract. The application
owns URL rules, insertion, conversion, navigation, provider requests and React
views. [Reference previews](../../packages/references/README.md) provide transient
metadata and reusable display parts. Neither previews nor provider credentials
belong in the document.

During adoption, pass Journl's existing validators and operations from the
application into the generic paths. Keep current package dependencies explicit
until their callers move. Remove BetterEditor's imports of `@acme/document` and
`@acme/references` before adding any reverse dependency, including through
fixtures. Put cross-package compatibility tests where both sides can be
imported without a cycle. Move each shared validator once and reuse it from
both the built-in definition and Journl's codec. Never maintain two writable
schemas for the same notes.

## A definition describes authored content

Use plain definitions with typed helpers. The name is the serialized type.
A block has an ID, a body and optional child blocks. An inline node sits
inside a body. A mark describes formatting over a range of text. An atom is
an indivisible node. A block with an atomic body can still have children.

```ts
import { defineBlock } from "@acme/better-editor/spec/block"
import { defineInline } from "@acme/better-editor/spec/inline"
import { compose } from "@acme/better-editor/spec/compose"

function referenceFallback({ label, url }: ReferenceProps) {
  return { text: label || url || "Reference", href: url }
}

const contentReference = defineInline("contentReference", {
  props: zReferenceProps,
  content: "none",
  fallback: referenceFallback,
})
const referenceCard = defineBlock("referenceCard", {
  props: zReferenceProps,
  content: "none",
  fallback: referenceFallback,
})
const contentEmbed = defineBlock("contentEmbed", {
  props: zEmbedProps,
  content: "none",
  fallback: referenceFallback,
})

export const references = compose(contentReference, referenceCard, contentEmbed)
```

All three reuse [Journl's reference validator](../../packages/document/src/reference.ts).
They differ in placement and display. Journl also checks target semantics.
For example, only a document target can be embedded. Registering a type
does not enable automatic URL conversion or network requests.

Each custom atom supplies a pure fallback from validated properties to
text and an optional URL. The plain editor, clipboard and exporters can
then describe the atom without React or a lookup. The output adapter
escapes the text for its format and checks the URL before emitting a link.
An unsafe URL leaves readable text. The fallback never replaces the
authored properties in JSON or rich clipboard data.

### Validate synchronously and keep the output type

Accept [Standard Schema V1](https://standardschema.dev/schema) validators.
The validator may supply a default or transform a historical input. Commands
and views receive its validated output. For example, an omitted
`resolutionToken` becomes an empty string.

```ts
import type { StandardSchemaV1 } from "@standard-schema/spec"

type PropsOf<D extends { props: StandardSchemaV1 }> =
  StandardSchemaV1.InferOutput<D["props"]>

function validateProps<T>(schema: StandardSchemaV1<unknown, T>, input: unknown) {
  const result = schema["~standard"].validate(input)
  if ("then" in result) {
    // Handle a later rejection even though this edit fails immediately.
    void result.catch(() => undefined)
    throw new TypeError("Editor validation must be synchronous")
  }
  return result
}
```

Document validators must be deterministic, synchronous and safe to run again
on decoded content. Keep asynchronous lookups outside transactions. Treat a
promise as a configuration error. On invalid content, retain the original
input and report the node, location and validation issues. Reject unknown
Journl properties before a validator can strip them. Defaults must never
trigger a write simply because a note opened.

After validation, require custom properties to round-trip through JSON
without losing information. Check this before dispatch or save. For
example, a validator that returns a `Map`, `Date` or `bigint` cannot rely on
[clipboard serialization](../../packages/better-editor/src/engine/schema-attributes.ts)
to preserve it. Use a stable JSON representation instead. Keep the
interpretation of historical omissions and nulls in Journl's codec.

Journl can keep Zod. Its [AI writer](../../apps/web/src/ai/server/document-writer-schema.ts)
inspects Zod variants and builds a narrower provider schema for code and
tables. Standard Schema's validation interface alone cannot enumerate those
variants. Keep that conversion in Journl and validate generated operations
against the same document before applying them.

### Build the stored schemas from the definition

A list of blocks in the editor and another one in the server's validators can
disagree. Then the server refuses what somebody wrote, or stores what the editor
can't show. So Journl has no list of its own:
[`documentSchemas`](../../packages/better-editor/src/spec/schemas.ts) makes the
Zod schemas of blocks, tables and edits from the definition.

```ts
import { documentSchemas } from "@acme/better-editor/spec/schemas"

const { block, data, operation } = documentSchemas(journlDocument)
```

The cells of a table accept the same inline content as the surrounding
document. The [content rules](../../packages/better-editor/src/spec/content.ts)
for plain text and tables live below the built-ins, so a server can validate a
body without loading an editor.

The generic reader uses the same layout rules and checks each cell against
the selected nodes and marks. Applications using other Standard Schema
validators can select the table node too.
A custom atom with invalid properties fails in a cell just as it would
in a paragraph. Keep the two row representations and the persisted Yjs
row attribute until a change to the storage contract explicitly replaces them.

### Compose independent groups

```ts
import { paragraph } from "@acme/better-editor/nodes/paragraph"
import type {
  BlockOf, DocumentOf, InlineOf, OperationOf,
} from "@acme/better-editor/spec/types"

const lists = compose(
  bulletListItem, numberedListItem, checkListItem, toggleListItem,
)
const formatting = compose(
  bold, italic, underline, strike, inlineCode, link, textColor, backgroundColor,
)

export const journlDocument = compose(
  paragraph, heading, quote, divider, codeBlock, table,
  ...lists, ...media, ...formatting, ...references,
)

type JournlBlock = BlockOf<typeof journlDocument>
type JournlInline = InlineOf<typeof journlDocument>
type JournlDocument = DocumentOf<typeof journlDocument>
type JournlOperation = OperationOf<typeof journlDocument>
```

Composition preserves literal names and the relationship between each type,
its properties and allowed content. Reject duplicate names, incompatible
marks and missing dependencies before mounting or creating a replica.
Presentation can decorate a node without registering a second definition.

A group such as `references` needs no default block. A complete editable
document needs a block that can accept the first keystroke. The built-in
`paragraph` supplies that default in these examples. Reject an editable
configuration without a valid default. Use the default on initial creation,
deletion of the last block and recovery from concurrent removals. Never
use it to replace unreadable content.

Another consumer can choose different content through the same public API.

```ts
const callout = defineBlock("callout", {
  props: z.strictObject({ tone: z.enum(["note", "warning", "danger"]) }),
  content: "inline",
})
const mention = defineInline("mention", {
  props: z.strictObject({ userId: z.string(), label: z.string() }),
  content: "none",
  fallback: ({ label }) => ({ text: "@" + label }),
})

const handbook = compose(paragraph, heading, callout, mention, bold)
const comments = compose(paragraph, mention, bold)
```

A callout is legal in `BlockOf<typeof handbook>`. Both TypeScript and the
runtime reader must reject it in `comments`. Neither example requires a
change to BetterEditor or expands the set of blocks Journl accepts.

## From a paste to a visible reference

BetterEditor compiles the definition into a Tiptap schema and uses it in
both directions at the serialization boundary. Every replica, including a
temporary replay, uses the same definition. A standalone editor can mount
with a DOM element and no React. Headless operations need neither.

```ts
const doc = toTiptapDocument(journlDocument, blocks)
const restored = fromTiptapDocument(journlDocument, doc)

const editor = createEditor({
  definition: journlDocument,
  element,
  initialBlocks: restored,
})
```

The example above mounts a plain editor. Journl opts into the paste
behavior separately. The writer in paragraph P sees the following sequence.

1. **Choose the action.** Journl installs a native Tiptap extension for
   reference paste and drop. It checks the URL, selection and destination.
   In P it inserts an inline reference. An empty top-level paragraph can
   become a card with a new paragraph after it. Code stays plain text.
   Table cells accept inline references and cannot contain cards.
2. **Apply the edit.** BetterEditor validates the transaction, maps the
   selection and records local history. A move preserves P's ID. A copy
   gets fresh IDs throughout its subtree and keeps authored link targets.
   Conversion to plain code must refuse a change that would erase an atom.
3. **Resolve the target.** Journl starts the lookup outside the edit.
   On completion, find the pending occurrence by token and URL in the
   current document. Check the editor, permissions and target again. Follow
   a move. Ignore a deleted, replaced or ambiguous target. A copied token
   must never redirect a result to a different occurrence.
4. **Separate resolution from preview.** Completing a target can update
   authored properties without adding an extra undo step. If resolution
   fails, retain a card's usable URL or restore the original styled alias
   or plain URL inline. A preview failure leaves an established target
   intact. Preview metadata never creates an edit.

The library supplies targeting, selection, insertion and cancellation
mechanics. Journl supplies the paste policy through a Tiptap extension.
Run application paste and drop handlers before the
[generic copy handler](../../packages/better-editor/src/engine/identity.ts).
It consumes a paste to assign fresh block IDs. A handler that declines a
paste must leave the original slice available to that fallback. A native
move bypasses both reference insertion and copying.

```ts
const referencePaste = Extension.create({
  name: "journlReferencePaste",
  priority: 200, // Run before the default-priority copy handler.
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handlePaste(view, event) {
          if (!view.editable) return false
          const url = getReferenceUrl(event, view.state.selection)
          return url ? insertReference(view, url, resolveUrl) : false
        },
      },
    })]
  },
})
```

Here `getReferenceUrl`, `insertReference` and the live `resolveUrl` callback
belong to Journl. Keep application options such as `referenceBehavior` out
of the generic engine. There is no second plugin registry.

### React renders the optional view

The [node view store](../../packages/better-editor/src/ui/node-view-store.ts) tracks mounted nodes.
BetterEditor owns the ProseMirror node view, DOM lifecycle, selection,
event handling and subscriptions. Journl renders ordinary components in
its existing React tree. Each portal retains the host's theme and services.

### Choose a hook by who owns the draft

A local draft and a shared document have different owners. A single options
union offered every view options that only one of them could use. Give each
binding its own public leaf. Keep the [engine lifecycle](../../packages/better-editor/src/ui/use-editor-engine.ts)
private. It mounts and destroys Tiptap, updates accessibility and permissions,
and publishes callbacks only after React commits a compatible render.

| Hook | Inputs and ownership |
| --- | --- |
| [`useEditor`](../../packages/better-editor/src/ui/use-editor.ts) | `UseEditorOptions<D>` supplies the definition, initial blocks and optional commit callback. The host saves. |
| [`useCollaborativeEditor`](../../packages/better-editor/src/ui/use-collaborative-editor.ts) | `UseCollaborativeEditorOptions<D>` takes the document that `useDocument` returns. That document owns its definition and edits, and keeps saving when the view closes. |

Use a separate component for each hook. For example, an embedded note is
a read-only preview, and the note around it is a shared document.

```tsx
function DocumentPreview({ blocks }: PreviewProps) {
  const { editor } = useEditor({
    definition: journlDocument,
    initialBlocks: blocks,
    editable: false,
  })
  return <EditorContent editor={editor} />
}
```

Give a standalone component a React key for its draft. Changing the key
discards local history. Finish pending writes first. TypeScript cannot
distinguish two notes with the same definition. A callback change updates
the writer for the current draft, so a different note needs its own key. A
preview whose blocks can change needs a key for its content too.

A shared view follows the document instance. Switching from Monday to
Tuesday replaces the view and its binding. Monday's document can finish
saving. Replacing the toolbar or changing permissions keeps the view.
Mount the shared editor as soon as there is a saved copy. `editable` says
only whether the user may write.

Outside React, [`createEditor`](../../packages/better-editor/src/engine/editor.ts)
and [`createCollaborativeEditor`](../../packages/better-editor/src/collaboration/collaborative-editor.ts)
keep the same boundary. Only the latter installs the document's collaboration
extension. It also follows the document until the editor is destroyed, and
becomes read-only if the edits are discarded. Reject a second binding, even inside an extension bundle, before
it can redirect edits. TypeScript can check the hook arguments, but only
Tiptap can expand the full set of extensions at mount.

A [read failure](../../packages/better-editor/src/serialization/tiptap.ts) retains
the original content and stops unsafe writes. Journl uses its [header](../../apps/web/src/components/editor/save-status.tsx)
to show recovery instructions. A dialog opens when the open document fails. A
damaged journal entry among others says so in its own place. The header adds an
icon for it, as the least urgent problem. The icon stays while other entries are
being saved, because it would otherwise change with every save. Its text says
whether they are saved. A save that fails takes its place. Invalid extensions, validators that throw or return promises, and unexpected construction errors reach the React error
boundary so developers can diagnose them.

```tsx
function DocumentEditor({ document, editable, referencePaste }: EditorProps) {
  const views = useNodeViews(references)
  const { editor, error } = useCollaborativeEditor({
    document,
    editable,
    extensions: [views.extension, referencePaste],
  })

  return (
    <EditorRoot editor={editor}>
      {editor && editable && !error && <DocumentToolbar />}
      <EditorContent editor={editor} />
      <NodeViews store={views}>
        {node => {
          switch (node.type) {
            case "referenceCard":
              return <ReferenceCard reference={node.props} />
            case "contentEmbed":
              return <ContentEmbed reference={node.props} />
            case "contentReference":
              return <InlineReference reference={node.props} />
          }
        }}
      </NodeViews>
    </EditorRoot>
  )
}
```

An atom can use a non-editable portal. A callout needs a stable editable
`contentDOM` where ProseMirror owns the text and selection. React can
render controls around it. A component factory or a provider that injects
replacement controls would force the library to define product-specific
slots. Instead, the host places menus, toolbar actions, notices and table
controls directly. Destroying a view releases its subscriptions and DOM.
Closing a view never closes its document.

Without a rich view, a known reference still has a readable label and safe
link. Without an embed renderer, offer the source link and skip the fetch.
Guard against recursive embeds. A missing **definition** is a read error,
even when a generic visual fallback could display some text.

### What survives a change in the view

| Event | Required behavior |
| --- | --- |
| Resize, switch toolbar layout or replace a callback | Keep the engine, selection, history and pending edits. Use current callbacks and services. Subscribe only to the state each control needs. |
| Change the standalone definition or mounted extensions | Preserve the current draft and warn in development. Apply permission revocations immediately. After saving, use a new React key to install the changes. |
| Replace the shared document | Rebind the view to the new instance. The previous document stays alive while it saves. |
| A menu outlives its block or the editor becomes read-only | Resolve the current target and editability before dispatch. Release stale presses, menus and drags. Canceling a gesture leaves order and selection intact. Continue to apply remote synchronization. |
| A toolbar press or keyboard action changes focus | Preserve the caret on toolbar presses, including disabled controls and gaps. Let popup inputs receive focus. Keep keyboard traversal, accessible names, IME composition and focus restoration intact. |
| Saving a standalone draft fails | The host keeps the latest blocks from `onCommit` and saves them again. The callback itself must not throw. |

## Open a saved copy and edit it

Someone on a train opens today's date and starts typing. The connection drops
halfway through a sentence, and the phone discards the tab. Later they open
Journl again. Every word should be there, saved once. At no point should the
editor have refused a key.

The original session API left that work to the application. Journl opened a
session, watched its status and decided when typing was safe. Keeping unsent
edits the same way would also make Journl store writes and hand them back. An
editing surface should only have to say which document it shows. BetterEditor
does the rest.

```tsx
function Note({ snapshot }: { snapshot: DocumentSnapshot }) {
  const { document, editable } = useDocument(snapshot)
  const { editor } = useCollaborativeEditor({ document, editable })
  return <EditorContent editor={editor} />
}
```

`useDocument` comes from one [client](../../apps/web/src/documents/client.ts) for
the whole application:

```ts
export const documentClient = createDocumentClient({
  definition: journlDocument,
  fetch: fetchAndCheckSession,
  url: "/api/documents",
})
export const { DocumentProvider, useDocument, useSaveState } =
  createDocumentHooks(documentClient)
```

`fetch` is Journl's own. After a 401 it checks whether somebody is still signed
in. The package only sends requests, and knows nothing about signing in.

`DocumentProvider` names the account that is signed in. The saved copy is
ordinary data. A page query or a Journal feed row returns it with
the title and dates. The document exists at once and can be edited at once.
Loading belongs to the query, so the document has no loading state. Nothing in
this code asks whether the browser is online.

We measured a feed that sent only dates and loaded each note after. The first
entry stayed blank until its own request finished, so readable text took about
twice as long. Sending the saved copy with the row keeps the text immediate and
mounts one editor per entry.

### One document per call

```ts
function createCollaborativeDocument<D>(options: {
  definition: D
  snapshot: DocumentSnapshot
  transport: DocumentTransport
  storage?: EditStorage
}): CollaborativeDocument<D>

type DocumentSnapshot = {
  documentId: string
  revision: number
  state: string
}

type CollaborativeDocument<D> = {
  readonly id: string
  readonly definition: D
  blocks(): BlockOf<D>[]
  edit(operations: readonly OperationOf<D>[]): boolean
  sync(): () => void
  saveNow(): Promise<void>
}
```

This document belongs to the browser. It types ahead of the server, retries and
follows other writers. The client passes it the transport and the storage of the
account. `useDocument` syncs it while the component is mounted. A server agent has nothing to
send over a network, so it [opens a draft](#server-agents-open-a-draft) instead.

- **`edit`** applies every operation or none, and says whether anything changed.
  It throws after the person discarded this document's edits. Open the document
  again to go on. It then starts from the last saved copy that the tab knew, even
  if the page still holds an older one.
- **`sync`** sends edits as they are made and follows other writers. It returns
  a function that stops following. Edits made before that are still sent.
- **`saveNow`** resolves when every edit made so far is saved. It throws a
  `NotSavedError` with the reason if that fails, and the edits stay queued.

Two views of one note share its edits when they pass the same `storage` and the
snapshots have the same ID. An older snapshot never replaces a newer one. A
damaged one is reported through the view's existing read error. `indexedDbStorage`
returns the same object for the same account, so a component can call it freely.

The document and its editor are two calls, because the document is needed
where no editor is. Journl opens it in the page, which saves it before an agent
edits it. The editor is built further down, where the menus and extensions are.

An editor that is not collaborative needs no document. It passes `initialBlocks`
and `onCommit` to `useEditor`. The two starting points keep different names
because they behave differently. `initialBlocks` is read once. A newer `snapshot`
is taken over, and one with another ID switches to that document.

The last 32 documents stay in memory after their views close. A page that comes
back from the router's cache can hold an older saved copy than the document had
when it closed. Without this, going back showed the old text for a moment.

At first every view passed the transport and the storage. Journl then needed its
own provider, hooks and session checks around each call. One client per
application holds them now. It keeps the accounts apart, and all documents in a
tab share its event stream.

### Edits wait on the device

```ts
type EditStorage = {
  take(): Promise<UnsentEdits[]>
  put(edits: UnsentEdits): Promise<void>
  remove(id: string): Promise<void>
  count(): Promise<number>
  clear(): Promise<void>
  onClear(listener: () => void): () => void
}

type UnsentEdits = {
  id: string
  documentId: string
  edits: readonly { write: DocumentWrite; snapshot: DocumentSnapshot }[]
}
```

Only notes with unsent edits are stored. Each edit is kept with the saved copy
it was typed on, because merging it later may need that copy.

- **`take`** hands over edits left by closed tabs, oldest first. Edits of a tab
  that is still open stay with that tab.
- **`count`** says how many notes have unsent edits, so signing out can ask first.
- **`clear`** deletes them in every tab. Later edits by the same account can be
  stored again.

`sendUnsentEdits({ definition, transport, storage })` sends edits left by closed
tabs even if nobody opens those notes again.

### Saved or not, and what to do about it

`useSaveState()` covers every document of the account.

```ts
type SaveState = {
  state: "nothing yet" | "saving" | "saved"
  problem?: {
    kind: "offline" | "outdated" | "missing" | "refused" | "stopped"
    documentId?: string
    href?: string // Where that document is shown.
    unsaved: boolean
    discard?(): Promise<void>
  }
}
```

| `problem.kind` | Meaning | What the application offers |
| --- | --- | --- |
| None | Edits are saved, or on their way | Nothing |
| `offline` | There is no connection, or an attempt failed. A retry is scheduled. | Say that edits are not saved yet. Typing continues. |
| `outdated` | This tab runs an editor the server no longer accepts | Reload. Unsent edits come back. |
| `missing` | The note is gone, or access was lost | Copy the text from the editor, then `discard()` |
| `refused` | The server can never save this edit, for example because it is damaged | The same |
| `stopped` | The editor failed | Copy the text, then open the note again |

They are in the order of the table, and only the first one shows. The `href` is
the address of the open page. A journal shows several notes on one page, so it
passes the address of each day.

Journl has two problems of its own: a page's title that was not saved, and a
journal entry that can't be shown. Its [save state](../../apps/web/src/components/editor/use-save-state.ts)
puts them between those of the documents, so the header shows one.

`outdated`, `missing`, `refused` and `stopped` end the editing. A bare 404 or 413
can come from the host, for example during a deployment. The client only
believes a reason that the document server wrote, and tries again otherwise.

### Titles belong to Journl

Journl keeps the title of a page in its own row, because lists, search and links
read it without the document. People still change it like text: they type, go
offline, close the tab, and rename the same page twice at once.
[0015](0015-merge-overlapping-edits.md#titles-merge-in-the-browser) describes
how two renames merge.

Other tabs hear of a new title through an event that Journl defines, on the
connection that brings the edits:

```ts
export const titleChanged = defineDocumentEvent(
  "title",
  z.object({ title: z.string(), updated_at: z.string() }),
)
```

We first moved titles into BetterEditor, so that one place sends and keeps
everything that a person types. The package then had an interface for saving
titles, a second storage and more kinds of problems. An editor doesn't need any
of them, and another application can name its documents in another way. What
titles share with edits is small: the merge of two texts, and the list of
[open tabs](../../packages/better-editor/src/collaboration/open-tabs.ts), which
decides who sends what a closed tab left.

We also considered a title inside the shared state. It would merge by itself,
but every list would have to open the document, or keep a copy of the title that
can be wrong.

### The transport

```ts
type DocumentTransport = {
  read(documentId: string, stateVector: string): Promise<DocumentUpdate>
  commit(write: DocumentWrite): Promise<DocumentReceipt>
  subscribe?(documentId: string, listener: DocumentListener): () => void
}

type DocumentWrite = {
  id: string
  documentId: string
  base: number
  stateVector: string
  update: string
  baseState?: string // The saved copy at `base`, on a second attempt.
  resumes?: string // The part of `update` that an earlier write already saved.
}

type DocumentUpdate = { revision: number; update?: string }
type DocumentReceipt = { saved: boolean; latest: DocumentUpdate }
type DocumentListener = {
  connected(connected: boolean): void
  update(update: DocumentUpdate): void
}
```

The transport is how a browser reaches the server. The client brings
[one for `fetch`](../../packages/better-editor/src/collaboration/http-transport.ts). It calls the functions with the
same names on the [document server](#the-server-saves-in-one-transaction).

`stateVector` says what the reader has, so the answer holds only the rest. A
live event may leave `update` out when it is large. The reader then calls `read`.

When the live connection drops, the document is read once. A note that was
deleted or a sign-in that ended closes the connection too, and only a request
says which one it was. Hiding the page also closes the connection, but causes no read.

The transport throws a `DocumentError` with the reason `outdated`, `refused` or
`missing` when trying again cannot help. Anything else is retried. An expired
sign-in is not one of them. Journl sends the person to sign in, and their edits
wait on the device.

A saved copy is plain JSON. The application passes `state` on without reading it.

### Typing offline, then reloading

```mermaid
sequenceDiagram
    participant Editor
    participant BE as BetterEditor
    participant Device as IndexedDB
    participant API as Journl server
    Editor->>BE: Type "Morning"
    BE->>Device: put(a1 with its saved copy)
    BE--xAPI: commit(a1) fails
    Note over Editor,BE: Typing continues. The save state is unreachable.
    Note over Editor,Device: The tab closes. A new one opens later.
    API-->>Editor: The query returns the snapshot, without "Morning"
    Editor->>BE: useDocument(snapshot)
    Device-->>BE: take() returns a1, left by a closed tab
    BE-->>Editor: Show "Morning" on top of the snapshot
    BE->>API: commit(a1), same ID
    API-->>BE: Receipt
    BE->>Device: remove(a1)
```

A kept edit is a write waiting to be sent. It never decides whether a note
can open. BetterEditor shows it early only if it applies cleanly to the snapshot.
Otherwise the text appears when the server has merged it.

A write keeps its ID from the first attempt on. If more is typed before that
attempt, the larger edit gets a new ID, so one ID always names the same bytes.

The library asks before the page unloads only if an edit is not yet on the
device, for example because storage is full or still opening.

### Every document has an ID from the server

A date with no writing still needs a document, or two tabs would start two.
The feed reserves one for each empty date it returns, and for the next seven
days, so a tab left open overnight can start the new day. Showing an empty
date already reserved its document before this change. Only the moment moved.

The reservation takes the owner lock and checks again before it inserts. A
first write can otherwise turn the reservation into an entry in between, and
the date would get a second document.

### An empty document has one paragraph

An editor needs a paragraph to type in. If each tab made its own, two tabs that
start the same day would leave two. The saved copy of a new document therefore
already holds one empty paragraph, and its ID follows from the document's ID.
The same blocks give the same bytes, so a second copy made anywhere still merges.
Two tabs that type at the same moment type in the same paragraph.

Opening, focusing or selecting writes nothing. The paragraph's row and the
journal entry are stored with the first edit.

We considered an empty document with no blocks, where the paragraph exists only
on screen until the first edit. It keeps the saved copy empty, but the editor
then has to show a block that no document contains. Two tabs that type at the
same moment also end up with two paragraphs.

### An edit stays with its document

You type in Tuesday's entry on a laptop while your phone turns it into a page.
The page takes over the entry's document. Tuesday gets a new document that
holds a reference to the page. The laptop's text names the document it was
typed in, so it lands on the page, whether it was sent before, during or a day
after the change. This also holds when Tuesday looked empty on the laptop.

On reconnect, the event stream says which documents belong to pages. A journal
row that learns this reloads its date and shows the reference.

## When another tab moves the paragraph

Keep [one document writer](0014-document-sessions.md) for Pages, Journal
and server agents. BetterEditor batches local changes and sends one write
at a time for each document, so one refused note never holds up another. Local
Undo tracks the writer's own edits. Applying a remote update must neither
echo it back nor add it to local history. The
[server-sent events transport](../../packages/better-editor/src/collaboration/sse.ts)
can share one connection across documents and reconnect after a gap.
Journl owns access checks and recovery UI. [Titles](#titles-belong-to-journl)
have their own requests.

```mermaid
sequenceDiagram
    participant A as Tab A
    participant W as Journl writer
    participant M as BetterEditor
    participant B as Tab B
    Note over A,B: Both start at revision 7
    A->>A: Paste a reference into P
    B->>W: Move P, then edit other blocks
    W-->>B: Acknowledge through revision N
    A->>W: Send paste with write ID and base 7
    W->>M: Merge against N with the definition
    M-->>W: Blocks moved since 7, so the version at 7 is needed
    W-->>A: Not saved yet, send your version 7
    A->>W: Send the same write with its version 7
    W->>M: Merge again
    M-->>W: Moved P containing the reference
    W->>W: Commit blocks, shared state, update and receipt
    W-->>B: Announce revision N + 1
    W-->>A: Return receipt for N + 1
    A->>W: Read missing changes
    W-->>A: Send update or saved state
    A->>A: Restore caret and continue typing
```

Here N is the latest saved revision when the paste arrives. It can be one
revision later or thousands.

### The server saves in one transaction

The rules for revisions and merging have to match on both sides, so BetterEditor
owns both. Journl owns the transaction, because the note's rows, references and
embeddings must be saved with the edit or not at all.

```ts
const documents = createDocumentServer({
  definition: journlDocument,
  notifications, // Tells every server process, with PostgreSQL NOTIFY.
  storage: documentStorage, // Where documents are kept, and who may edit them.
})

// The browser: reads, writes and the event stream.
export const { GET, POST } = documents.handlers({ authorize })

const mine = documents.for(userId)
await mine.load(documentId) // The complete saved copy, for a page or a feed.
await mine.open(documentId) // A draft for an agent.
```

[Journl's storage](../../apps/web/src/documents/storage.ts) has three functions.
Each one gets the account that asks:

```ts
const documentStorage = {
  load: (documentId, userId) => readStored(db, documentId, userId),
  revisions: (documentIds, userId) => readRevisions(documentIds, userId),
  transaction: (documentId, userId, run) =>
    db.transaction(async (tx) => {
      const document = await lockDocument(tx, documentId, userId) // Checks access.
      return run({
        tx,
        load: () => readStored(tx, documentId, userId),
        loadBlocks: () => readBlocks(tx, documentId),
        hasWrite: (writeId) => hasCommit(tx, documentId, writeId),
        addWrite: (writeId) => addCommit(tx, documentId, writeId),
        save: (stored, change) => save(tx, document, stored, change),
      })
    }),
}
```

| BetterEditor | Journl |
| --- | --- |
| Decides what happens in a transaction, and in which order | Opens the transaction, checks access and takes the locks. Explore's owner lock comes before the document lock. |
| Merges a write, counts revisions and answers repeated writes | Stores the change with its block rows, references, embeddings and outbox |
| Makes the first saved copy, and decides what a reader is missing | When to create a document |
| Requests, answers, the event stream and the version check | Who is signed in, and how server processes reach each other |

Each storage function does one thing. BetterEditor calls them in the right
order, so an application cannot forget to check for a repeated write. If
anything throws, the transaction undoes all of it.

We considered a storage with only `load` and `save`, where `save` fails if
someone else saved first and BetterEditor tries again. It needs no callback, but
people who edit the same note keep undoing each other's work. In a measurement
with ten simultaneous writers and a note of 15,000 characters, the median save
took 293 ms instead of 29 ms, and one write was tried 34 times. A lock makes each
writer wait once.

The first version left requests and the event stream to Journl. Its tRPC
procedures repeated the shape of every write, turned errors into tRPC errors
and back, and carried a protocol number. None of that was about Journl. The
handlers are plain functions from `Request` to `Response` instead, as in Better
Auth. They are a second HTTP layer beside tRPC, with one route file.

There are no database adapters and no hooks, because Journl needs its block rows
in the same transaction. `storage.transaction` gives it that directly.

### An edit is never too old

Yjs alone cannot merge every late edit. Text typed in a paragraph that someone
else moved can disappear, because a move replaces the paragraph's shared text.
The merge needs the version the edit was typed on.

The browser that typed the edit still has that version. The server asks for it
only when blocks were moved, removed or retyped after the edit's base:

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    B->>S: commit(write)
    alt Nobody changed the structure since
        S-->>B: saved
    else Blocks moved since
        S-->>B: not saved, base needed
        B->>S: commit(same write and ID, with baseState)
        S-->>B: saved
    end
```

The second attempt always has what it needs, however much was saved in between.
Before, the server kept its last 32 full states, which a few seconds of typing on
another device could use up. An edit older than that was refused.

The server refuses a `baseState` that is damaged or holds changes it never saved.
It cannot recognize every copy of another note, because all new notes start from
the same Yjs client. A wrong base can only misplace the writer's own edit. The
merge applies what the edit changed relative to its base, so text that others
saved stays. The writer needs access to the note either way.

This costs one more request, and one upload of the note, for each such conflict.
Typing and adding paragraphs never cause one. In a simulated session with a
150 ms round trip, a move by one person while another types took 300 ms to save
instead of 150 ms. A note of 15,000 characters uploads about 30 KB each time.
Keeping recent versions on the server avoids that, and costs every save instead.
[#700](https://github.com/atomly/journl/issues/700) has the measurements and a prototype. History can be added
there later without changing any interface in this record.

Figma [reapplies offline edits](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/)
to a fresh copy in the client, which also relies on what the client kept. Google Docs keeps the
[complete history of processed changes](https://drive.googleblog.com/2010/09/whats-different-about-new-google-docs.html)
on the server. Notion [moved to a CRDT](https://www.notion.com/blog/how-notion-handles-concurrent-editing-with-crdts)
because someone offline could lose their changes.

### How concurrent edits combine

Yjs handles ordinary typing. A move can replace the underlying Yjs text
while retaining P's block ID. For a stale structural edit, replay both
versions from the common base. If a replaced block overlaps the other
writer's changes, reconcile by identity and validate the result. Preserve
the [existing merge rules](0015-merge-overlapping-edits.md) for moves,
joins, deletions, formatting and tables.

Yjs does not know those rules, so its result is not enough even when the two
writers touched different blocks. If both nest a first block under the same
parent, for example, the parent gets two lists of children. The schema allows
one, and the parent used to disappear with everything in it. Accept the Yjs
result only if every block that neither writer removed is still there. Otherwise
merge by identity as above.

| Defined content | Merge rule |
| --- | --- |
| `inline` | Merge text, links and marks. Keep each inline atom whole. Preserve both insertions at the same position, saved side first in the text reconciler. |
| `text` | Merge plain text without introducing marks or embedded nodes. |
| `table` | Reconcile table structure and cell content with the table rules. Keep spans, headers and widths valid. |
| `none` | Treat an atomic body as a unit. Preserve independent child moves. Never splice fields from conflicting targets into a new destination. |

```ts
function inlineKey(node: InlineAtom) {
  return canonicalEncode([node.type, node.props])
}
```

Use a distinct comparison domain for text. Compare validated properties
deterministically, ignoring object key order and preserving array order.
This key compares content. Identical references in different places remain
separate occurrences. During structural reconciliation, if both writers
replace the target of the same card, take the incoming writer's complete
replacement. This extends the field conflict rule to the whole target.
One writer's change can lose, but the URL and block ID stay together.
If the result cannot be validated, reject the write without changing saved
state.

If one writer deletes P while another adds text, preserve the added text
without restoring the deleted prose. Prefer exact Yjs insertions where
available. Comparing rewritten strings can only approximate intent. Restore
a displaced caret by block ID and surrounding text. Local Undo cannot
always remove typing reconstructed in a server-created node.

### What the receipt guarantees

Journl commits the validated shared state, revision and receipt together.
It translates the before and after trees into [ordered row changes](../../apps/web/src/documents/save-transactions.ts).
Move surviving children before deleting their old parent. On the first
write to a reserved journal date, save its first paragraph with the text
and create the entry. Conversion to a page transfers the
document so a tab with pending edits can still reach the same blocks.
For a body change, the same transaction updates affected blocks and edges,
[reference occurrences, backlinks and search](0004-reference-projections.md)
and [pending embedding work](0002-app-workflows.md). A change confined to
Yjs state can advance the revision without rewriting blocks or scheduling
embeddings. Publish only committed changes and recheck access before
delivering content to a subscriber.

- **Lost response.** Retry the same write ID. The server does not apply it again,
  and answers with what the writer is missing. An event can arrive before the
  receipt. `latest` has no `update` when the saved document is the base plus
  exactly this write.
- **Continuous typing.** Text typed during a request is merged in the browser
  onto the new saved copy, with the same rules. Use `resumes` to distinguish
  repeated acknowledged edits from new edits.
- **Missed events.** On reconnect, [read what is missing](0010-document-events.md).
  Typing continues meanwhile. A malformed update or future revision is
  refused and never advances the saved state.
- **Restored edits.** A later write can build on an earlier one from the same
  closed tab. Mark the repeated part with `resumes`, or the merge mistakes
  the tab's own text for someone else's.

### Server agents open a draft

```ts
const draft = await documents.for(userId).open(documentId)
const operations = await generate(draft.blocks)
await draft.save(operations, { id: runId, signal })
```

A draft stays at the version the agent read, so its operations still
match. The server that opened it knows that version. A slow agent therefore
merges like any late edit, without a second request. Repeating `id` saves the
work once, and `signal` cancels it until it is stored. Apply the whole operation batch
or leave the original intact. Model calls stay outside the transaction. Journl
owns authorization, quota, validation of intent, cancellation and
[selection previews](0009-chat-and-writing.md). A preview stays local until
accepted against a still-valid target.

### When something fails

| Event | Expected result |
| --- | --- |
| The connection drops, or the server is down | Typing continues. The save state is `unreachable` until a retry succeeds. |
| The tab reloads, closes or crashes | Unsent edits are sent by the next tab of the same account |
| Two tabs restore the same edits | Both send the same write IDs. Each is saved once. |
| A write is refused | Only that document stops, and it is not retried. The person can copy the text. |
| The sign-in expires | Edits stay on the device until the same account returns |
| Another account signs in, in another tab | Every request names its account, so the server refuses to mix them. Nothing is offered for deletion. |
| Someone signs out with unsent edits in any tab | Journl asks first. Then they are deleted, and other tabs cannot store them again. |
| Storage is missing or full | Edits are kept in memory, and the browser asks before leaving. Mobile browsers often skip that question. |
| A saved copy is damaged | That page or journal entry says so in its place. It never opens as a blank editor, and other notes still work. |
| A page or the journal does not load | It says so in its place and offers to try again |

Problems with text that is on the screen show in the header, so nothing covers
or moves the text. [`SaveNotice`](../../apps/web/src/components/editor/save-notice.tsx)
is that icon. When there is no text to show,
[`DocumentProblem`](../../apps/web/src/components/editor/document-problem.tsx)
takes its place. Both have a story for each case.

## Compatibility and adoption

The refactor requires no rewrite of stored notes. Check three independent
contracts before changing what a writer emits.

| Boundary | What must survive |
| --- | --- |
| [Stored content](0005-document-contract.md) | The versioned JSON envelope, legacy rows and sibling edges, stable IDs, nesting, optional fields, both table cell encodings, historical code arrays, lists, media and exact reference targets. |
| Shared state | The Yjs `body` field, block wrappers, node and mark names, attributes and shared identities. Initialize from rows once. Open subsequent replicas from the existing snapshot. Rebuilding from equivalent JSON loses shared history. |
| [Document version](../../packages/better-editor/src/collaboration/wire.ts) | Old tabs must either read and write safely or be told to reload before incompatible writes. BetterEditor derives the version from the definition and checks it on every request. A document revision, a package release and an app build each change for other reasons. |

```mermaid
flowchart TD
    Version{Same document version?} -->|No| Reload[Block writes and request reload]
    Version -->|Yes| Read{All content readable?}
    Read -->|No| Recover[Keep original and diagnostics]
    Read -->|Yes| View{Rich view available?}
    View -->|Yes| Rich[Render component]
    View -->|No| Basic[Render readable fallback]
```

A missing renderer changes presentation. Unknown types, malformed data,
duplicate IDs, missing parents, cycles or ambiguous sibling order stop the
read. Preserve an independent complete copy of the original input before
normalization. Never save a partial document or silently accept a repaired
Yjs read. Let the user recover unsaved work before reloading.

Keep JSON lossless. Rich clipboard content preserves structure and authored
targets between compatible editors. Plain text, Markdown and HTML exports
can reduce references to readable labels and URLs. Keep those lossy formats
out of storage and recovery.

Introduce compatible readers before new writers. Compare old and new
readers on the same fixtures and saved snapshots. Switch all paths for a
document together, including browser catch-up and server replay. Retire old
adapters only after consumers migrate. If a future change requires a new
format, specify migration and rollback before emitting it. A new version
alone cannot make an unreadable saved snapshot recoverable.

## Consequences and verification

A consumer can add a node without modifying BetterEditor's selection,
clipboard or merge code. It must describe what that node can contain and
supply any product behavior. Adding a genuinely new content shape requires
rules for editing, export and reconciliation before the library can support
it. Do not expose arbitrary merge callbacks merely to anticipate that case.

Saving works without any application code for retries, storage or restoring. In
return, every query that shows a note must return a saved copy. The costs and limits are:

- An edit that conflicts with a move costs one more request and one upload of the note.
- That upload has to fit in one request. BetterEditor allows 4 million base64 characters,
  because Vercel refuses requests over 4.5 MB. That was about 2 million letters
  when we measured it with paragraphs of 300 letters, and 1.3 million with
  paragraphs of 100. In a longer note, an edit that conflicts with a move is
  refused, and its text can be copied.
- The device keeps a full saved copy with each note that has unsent edits.
- Pages still need the network to load. Only unsent edits are on the device,
  so an unopened note cannot be read offline. Someone offline for more than
  seven days cannot start a new day.
- Safari deletes stored data for sites not used for seven days, including
  unsent edits.
- Undoing the first line of an empty note also removes what others added to that line.
- If a write is refused while its note is closed, Journl can say so, but has nothing yet
  to show or copy that text without opening the note.
- Moving a journal entry to a blank date deletes the document that was reserved for
  that date. Text typed there on another device at that moment is reported as `missing`.
- Merging keeps the text of both writers. It cannot know what they meant together.
- If a note was deleted before a closed tab's edits were sent, their text cannot be shown again.

Keeping a fixed schema in the library would simplify setup but make every
new application type a library release. Moving reconciliation into each
application would duplicate the most failure-prone logic. One package
allows the engine and adapters to evolve together, at the cost of installing
editor dependencies even for some headless consumers. Revisit a separate
specification package if measured installation cost or a runtime dependency
prevents independent use.

The following checks distinguish a working extension boundary from a
successful render. Linked tests establish the existing behavior to preserve.
The independent consumer and concurrent reference cases also need coverage
as the design is implemented.

| Exercise | Evidence to require |
| --- | --- |
| Build Journl references and an independent consumer through public exports | Exercise all three reference types and, separately, a callout and mention. Both consumers must support standalone editing, headless operations and collaborative replay. The second must need no Journl imports or private helpers. |
| Validate the extension boundary | Reject invalid properties, duplicate names and unsupported nodes. Distinguish two inline types with equal properties. Race two card replacements and verify the saved destination matches one complete input. |
| Run without React | Copy and export a reference and a mention. Check escaped labels, safe links and unsafe URLs. |
| Check validator output | Reject values that lose information in JSON. Verify that both resolving and rejecting async validators fail synchronously without an unhandled rejection. |
| Exercise competing paste and drop handlers | A recognized URL inserts one reference. A declined rich paste preserves formatting and refreshes nested IDs. A native move retains the originals. |
| Round-trip the [stored content fixtures](../../packages/document/src/fixtures.ts) | Compare stored rows, headless edits, [editor conversion](../../apps/web/src/documents/adapter.spec.ts), rich copy and paste, old Yjs snapshots and recovery evidence. Check a move and a copy of the same nested block. |
| Paste the reference and move P in both commit orders | The [browser document](../../packages/better-editor/src/collaboration/collaborative-document.spec.ts) and [server writer](../../apps/web/src/documents/collaboration.integration.spec.ts) converge on the same blocks. Check the next keystroke, target, occurrence count and saved rows after reload. Repeat with a failed lookup, a deleted occurrence and a lost receipt. |
| [Merge random edits](../../packages/better-editor/src/collaboration/merge-write.spec.ts) from several writers | Check that every block and every typed letter is present. Include nested blocks. Counting refused writes misses text that a merge drops silently. |
| Send a wrong base state | A damaged one, or one with unsaved edits, is refused and changes nothing. Another note's copy never removes text that others saved. |
| Restore edits after a reload | Type offline, join two lines and reload. Repeat with two closed tabs, a lost receipt, a changed block type and a saved copy older than the edit. |
| Open an empty document | Opening, focusing and moving the caret write nothing. The first key, an input method, undo and a remote first edit each leave the expected blocks. |
| Write to a reserved date from two requests against PostgreSQL | The date has one document and one entry holding both texts. |
| Exercise real Pages and Journal routes | Verify a shared first paragraph for an empty date, conversion to a page, an agent edit, [access isolation](0012-database-access.md), reconnects and [save safety](../../apps/web/src/components/editor/save-safety.browser.spec.ts). |
| Change presentation during editing | Check [lifetime and retries](../../packages/better-editor/src/ui/use-editor.spec.tsx), [document switches](../../packages/better-editor/src/ui/use-collaborative-editor.spec.tsx), read-only mode, keyboard and touch focus, assistive technology, selection and remote deletion mid-drag. Check real devices and IME separately from automated browser tests. |
| Compare performance before and after adoption | Preserve immutable snapshot reuse, targeted edits, bounded geometry work and narrow subscriptions. Measure [conversion and cached delivery](../../packages/better-editor/src/engine/changes.bench.ts), browser input latency and production bundle size separately. Keep highlighting and rich views optional. |

## Evidence

- [#431](https://github.com/atomly/journl/pull/431) established consumer composition. The [Journl editor](../../apps/web/src/components/editor/document-editor-view.tsx) shows how the application assembles controls and extensions.
- [#554](https://github.com/atomly/journl/pull/554) and [#555](https://github.com/atomly/journl/pull/555) unified sessions and tested the writer against PostgreSQL. The revision replaced the application's session with the [browser document](../../packages/better-editor/src/collaboration/collaborative-document.ts). Requests are answered by its [server](../../packages/better-editor/src/server/document-server.ts). The transaction stays in [Journl's storage](../../apps/web/src/documents/storage.ts).
- [#672](https://github.com/atomly/journl/issues/672) and [#585](https://github.com/atomly/journl/issues/585) set the goals for the revision. [#688](https://github.com/atomly/journl/pull/688) made the change.
- [#556](https://github.com/atomly/journl/pull/556), [#557](https://github.com/atomly/journl/pull/557) and [#558](https://github.com/atomly/journl/pull/558) established the [shared merge](../../packages/better-editor/src/collaboration/merge-write.ts) and [structural replay](../../packages/better-editor/src/collaboration/reconcile.ts).
- [Reference insertion tests](../../apps/web/src/components/editor/reference-insertion.spec.ts) and [preview journeys](../../apps/web/src/components/editor/reference-previews.browser.spec.ts) distinguish editing a target from displaying its preview.
