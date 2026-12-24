# Link to a note with `@`

In December 2026 Journl gained a list for linking to a page or a journal entry
while writing. Typing `@` opens it. The design was approved on December 24, 2026.

These captures show the app with example content. Match the theme and the
viewport when you compare them.

| Screen | Light | Dark |
| --- | --- | --- |
| Recent notes, 1440 × 900 | ![Recent notes in light mode](screenshots/recent-light.png) | ![Recent notes in dark mode](screenshots/recent-dark.png) |
| Every workspace | ![Notes from every workspace in light mode](screenshots/everywhere-light.png) | ![Notes from every workspace in dark mode](screenshots/everywhere-dark.png) |
| Preview of a note in another workspace | ![A preview that names the workspace in light mode](screenshots/preview-light.png) | ![A preview that names the workspace in dark mode](screenshots/preview-dark.png) |
| Phone, 390 × 664 | ![The list on a phone in light mode](screenshots/phone-light.png) | ![The list on a phone in dark mode](screenshots/phone-dark.png) |

## What to keep

- `@` opens the list at the start of a line, after a space or after an opening
  bracket. It stays plain text in an address and in code.
- Escape closes the list until the next `@`. So does a space when nothing
  matches, which keeps `@sam` as text.
- Pages show their folder at the right. Journal entries show "Yesterday" or the
  weekday. People can search for either way of writing a date.
- The list opens in the current workspace every time. The last row searches
  all of them. Each note then shows its workspace instead of its folder, and
  notes from the current workspace stay first. With one workspace there is no
  such row.
- When nothing matches, the row that searches every workspace is selected.
- The selected row is gray. Accent colors stay for navigation.
- On a phone the list sits above the keyboard, not at the caret.
- A finished link shows only the title. Its preview names the workspace when
  the note is in another one.
- In the toolbar, `@` opens the same list. Links to an address have their own
  button with a link icon.
