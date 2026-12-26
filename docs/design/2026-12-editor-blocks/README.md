# Editor blocks

In December 2026 Journl's editor gained toggle headings that hold their
section, a box for selecting blocks with the mouse, a clearer `/` menu,
callouts and a table of contents. [Anytype](https://doc.anytype.io/anytype/create/editor/block-types)
was the reference. The design was approved on December 24, 2026.

These captures show the app with example content. Match the theme and the
viewport when you compare them.

| Screen | Light | Dark |
| --- | --- | --- |
| Toggle headings, callout and table of contents, 1440 × 900 | ![Blocks in light mode](screenshots/blocks-light.png) | ![Blocks in dark mode](screenshots/blocks-dark.png) |
| An empty note | ![The hint in an empty note in light mode](screenshots/empty-light.png) | ![The hint in an empty note in dark mode](screenshots/empty-dark.png) |
| Selecting blocks with the mouse | ![A box over selected blocks in light mode](screenshots/marquee-light.png) | ![A box over selected blocks in dark mode](screenshots/marquee-dark.png) |
| `/` menu | ![The grouped menu in light mode](screenshots/menu-light.png) | ![The grouped menu in dark mode](screenshots/menu-dark.png) |
| `/` menu while typing | ![Every heading level in light mode](screenshots/menu-typed-light.png) | ![Every heading level in dark mode](screenshots/menu-typed-dark.png) |
| Block menu | ![The block menu in light mode](screenshots/turn-into-light.png) | ![The block menu in dark mode](screenshots/turn-into-dark.png) |
| Block type in the toolbar | ![The toolbar's list in light mode](screenshots/toolbar-light.png) | ![The toolbar's list in dark mode](screenshots/toolbar-dark.png) |
| Phone, 390 × 664 | ![The menu on a phone in light mode](screenshots/phone-light.png) | ![The menu on a phone in dark mode](screenshots/phone-dark.png) |

## What to keep

- A toggle heading holds what is written under it. Every heading level has one,
  written `#> ` to `######> `. `> ` alone stays a quote.
- One arrow opens or closes every selected toggle.
- Dragging from the empty space around the text selects whole blocks. Dragging
  over text still selects text.
- Selected blocks keep a small gap between them. Opening a selected toggle
  shows the blocks inside it selected too.
- "Type text or / for commands" appears in an empty block under the pointer,
  in a tapped one, and in an empty note.
- The `/` menu groups its choices with separators and shows what to type
  instead. It lists heading levels 1 to 3 until people type, then all six.
- "Link to a note" in the `/` menu opens [the `@` list](../2026-12-link-to-a-note/README.md).
- The block menu changes the type and the color of every selected block.
- The toolbar and the block menu show the same list of types, in the groups of
  the `/` menu. A check marks the current type. When the selected blocks have
  different types, nothing is checked and the toolbar says "Block".
- A callout is one box with more blocks inside it. Its icon is always the same.
- The table of contents follows the headings and isn't written by hand.
