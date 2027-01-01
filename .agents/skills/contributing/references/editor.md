# Change the editor

Our editor is made of three libraries. Know which one owns what you change.

| Library | Owns | Guide | What changed |
| --- | --- | --- | --- |
| ProseMirror | The text on the screen, the cursor, keys, pasting, undo steps | [Guide](https://prosemirror.net/docs/guide/), [reference](https://prosemirror.net/docs/ref/) | [Change list](https://prosemirror.net/docs/changelog/), [tracker](https://code.haverbeke.berlin/prosemirror/prosemirror/issues) |
| Tiptap | Extensions, commands and the React parts around ProseMirror | [Docs](https://tiptap.dev/docs), and its `tiptap` skill | [Releases](https://github.com/ueberdosis/tiptap/releases) |
| Yjs | The shared text, and how two people's changes become one | [Docs](https://docs.yjs.dev) | [Releases](https://github.com/yjs/yjs/releases) |

ProseMirror and Yjs have no official skill. Read their guides instead of working from
memory. ProseMirror's tracker isn't on GitHub, and the copy there is out of date.

## Rules

- **The Yjs document is the one source of truth.** The blocks, the Markdown and what is
  on the screen come from it. Don't keep a second copy of the text in React.
- **Change the document with a transaction.** Never change the page's elements
  yourself: ProseMirror reads them back as if somebody had typed.
- **The browser moves the cursor first, and ProseMirror hears of it a moment later.**
  In that moment its selection is old. Before you work around that, read
  [libraries.md](libraries.md).
- **A position is only valid in the document it was read from.** After a change, map it
  through the transaction, or find the block by its ID.
- **Somebody else can write at any moment,** also between two lines of your handler
  that wait for something. Read the state again after each `await`.
- **One action of a person is one undo step,** and undo takes back only their own
  changes.
- **Typing on a phone often sends no key.** Some keyboards only change the text. Don't
  build a feature on `keydown` alone.
- **The stored format outlives the code.** Read
  [the document contract](../../../../packages/document/README.md) before you change
  what is stored.

## Test it

Keys, the cursor and pasting belong in a key test. See [write-tests.md](write-tests.md).
Try each change with

- Chromium and WebKit
- the first and the last block, an empty note, and a note that ends with a card
- two people in the same note
- undo and redo right after it
- a finger, if it reacts to a press

The API of our package is in the `better-editor` skill:
`mise exec -- pnpm exec intent load @acme/better-editor#better-editor`.
