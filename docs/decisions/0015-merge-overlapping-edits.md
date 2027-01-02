# 0015 · Merge overlapping edits in the browser

Accepted · 2026-12-18 · Retrospective

Since [0018](0018-better-editor-definitions.md#an-edit-is-never-too-old), only the
side that made an edit merges it: the browser for what somebody types, and the
server for its own edits. The merge rules stay.

## Context

One tab deletes a block while another keeps typing into it. Waiting until typing
stops to read the saved result can leave the second tab working from an
increasingly old revision. The server eventually discards that starting state.

## Decision

Use Yjs for ordinary typing. When two edits change the same thing, BetterEditor
replays both sides from their common starting state and reconciles blocks and
text. This runs where the edit was made, because only that side has the starting
state. Page titles save separately, with a merge in the browser.

## When an ancestor is necessary

```mermaid
flowchart TD
    Start[Valid Yjs update] --> Same{Did somebody change<br/>the same thing since?}
    Same -->|No| Result[The server saves the joined Yjs state]
    Same -->|Yes| Behind[The server saves nothing,<br/>and sends what is missing]
    Behind --> Replay[The tab rebuilds both versions from its starting state]
    Replay --> Reconcile[It merges blocks, text and tables]
    Reconcile --> Start
```

Malformed updates fail before saving. For a valid one, the server looks at the
Yjs items that the update adds, removes and builds on, and at those that were
saved since. It asks the tab to repeat the edit in these cases:

| The update | Since then, somebody |
| --- | --- |
| Writes into a block, a cell or a list of blocks | Removed or replaced it |
| Removes a block, or text | Wrote in it, or removed it too |
| Moves, splits, joins or replaces a block | Changed the same block |
| Changes the size of a table | Changed the same table |
| Adds a block that was removed | Brought the same block back |

Anything else joins without a question. Typing in one paragraph never waits for
somebody who moves another one.

A move or type change can rebuild a block. The shared text object that
received another writer’s typing may no longer be the one visible in the
result. In those cases the reconciler can compare block identities and both
versions with the common ancestor. It uses exact typed letters when available.
A server-side writer keeps the version that it started from, so even a
long-running agent can finish.

### A deletion while another tab keeps typing

Start with a paragraph containing `tea`. One tab deletes the block. The
other appends ` tonight`. Reinstating the original paragraph would undo the
deletion. Accepting the removal alone would lose the new typing. The merge
keeps the newly typed characters while applying the deletion of “tea”.

The second tab may already be typing more before it hears of that. What it types
next belongs to text that is saved, so the merge needs to know which part that
is. An edit that stays on the device therefore keeps the edits before it in
`resumes`.

If somebody else saves while the tab repeats an edit, the tab has to do it again.
It always starts from what was typed, never from an earlier repetition. So
letters keep their place, however often it happens.

### Text is followed, not blocks

A block or a Yjs node that is gone does not mean that its text is gone. Joining
two paragraphs puts the text of one into the other. Splitting one puts its end
into a new block. Inserting a reference can make Yjs replace the text beside it.

Two people edit the paragraphs `tea` and `milk`. One joins `milk` onto `tea`. The
other moves `tea` below `milk`, and joins it there. Each of them removed a block
that the other one wrote into. Going by blocks, a word gets lost, although nobody
deleted it.

So the merge follows each letter from the common start to where each side has it:

- A letter goes only if one side removed it and put it nowhere else.
- A letter that one side moved is where that side put it, and only there. If both
  moved it, the saved place wins.
- A typed letter stays behind the letter that it was typed behind, wherever that
  one is now.

| Two people do this | Result |
| --- | --- |
| Join the same paragraphs in opposite directions | One paragraph, in the saved order |
| Split a line in the same place | The text once, and an empty line, as with two presses of Enter |
| One splits a line, the other types behind that place | The typing is in the new line |
| One types in a paragraph, the other puts a reference in it | Both stay |

Nothing records a move, so the text has to tell. Text counts as moved if most of
what a block is missing is at the start or the end of what was added elsewhere.
A line can also be cut more than once, and its parts can go to different blocks.
So a part counts too, if it has at least eight letters and is most of what was
added in one place. In doubt text counts as typed. Two people who each move the
same text in a way that this does not recognize then have it twice. That mostly
happens to parts of a few letters with something typed in between.

How often that happens, in 180 simulated sessions of three people who type, split,
join and move lines at the same time, with about 30,000 letters. Nobody deletes
anything, so each letter has to be there once in the end. The numbers differ from
run to run, as the sessions run in real time:

| | Letters twice | Letters lost |
| --- | --- | --- |
| Before #965 | 290 to 350 | 5 to 20 |
| Now | 95 to 135 | none |

Equal text is not always the same text. If a line is split and joined again, it
reads as before, but Yjs has new letters in it. The cut that somebody else makes
there would only remove the old ones. So the merge also counts the letters that
Yjs deleted. If more are gone than the text shows, it merges by text.

The guess can also be wrong the other way, and then new text loses letters. It
takes a new line that holds more than half of an old one by chance, and a person
who deletes some of those letters in the old line:

| | |
| --- | --- |
| Old line | `back the time most this which` |
| One person replaces the note, with a new line | `for will when time most this w` |
| The other deletes the start of the old line and types `"x` | `this which"x` |
| Result | `for will whenthis w"x` |

The words `time most` are gone from the new line. This happened about once when
1,000 lines of random common words replaced 1,000 others.

Comparing two texts letter by letter is slow if they differ, and somebody can
replace all of a long note while another person types. So the merge looks up
short pieces of a text in an index of the new text, and compares it only with
the block that shares the most.

### Yjs merges tables, except what it cannot follow

Yjs has a node for each row and cell. The node stays when people type in it and
when they add or remove other rows and columns, so both changes survive. When
one side also moved the whole table, which gives it new nodes, that side's
change is repeated on the original nodes, as for text.

Yjs gets four things wrong, and the result still looks valid:

- A move writes the text of one cell into another. Typing in the old cell then
  ends up beside the wrong text.
- A new row has the columns that its writer saw. It is too short or too long if
  somebody else added or removed one.
- Writing in a removed row or column is gone.
- Writing in a cell can be gone if somebody else put a reference into that cell.

Such an edit is not sent. The editor pauses and keeps the text. It is also refused if the cells don't show what happened:

- The result differs from what one person wrote in a cell that the other left
  alone.
- Both changed one cell, and one of them also added or removed a row or column.
- Yjs kept cells of different columns in different rows. The assistant writes
  whole tables, so Yjs finds the cells by their text, and it can't tell empty or
  equal ones apart.

Yjs doesn't say that something was moved, so the text has to tell. A row or
column counts as moved if its cells now hold more of the text of another row or
column that changed too than of their own. A wrong "moved" pauses the editor. A
wrong "not moved" would put text into another row, so in doubt the answer is
"moved".

| Two people do this in the same table | Result |
| --- | --- |
| Type in different cells, or in one cell | Merged |
| Type in one cell, and one adds or removes a row or column | Refused |
| Add or remove different rows, or different columns | Merged |
| One adds a row or column, the other types | Merged |
| One replaces the text of a row, the other types in it | Merged like text in a paragraph |
| One adds a row, the other adds or removes a column | Refused |
| One removes a row or column, the other types in it | Refused |
| One moves a row or column, the other changes the table | Refused |
| Type in a cell, and one puts a reference into it | Refused |
| Change the table into another block while the other types in it | Refused |

Filling up a short row is not an answer. The empty cell has to go under the new
column and not at the end, and a row that is too long can hold text.

Refused edits can also come from a tab that was closed. They have to be on
screen, or nobody can copy them. If they are already, the editor pauses and
leaves the screen as it is. If they are not, it shows the note as the closed tab
had it. Discarding deletes only those edits. The rest stays on the device and is
sent when the note opens again.

Known limit: replacing the screen also hides what was typed since the note
opened. With a connection that is seconds of typing. Without one it can be much
more, if this device already had the other person's table when the note opened.
The typing is kept, and comes back after the discard.

### Titles merge in the browser

A rename says which title it replaces. If the page has another title by then,
the server changes nothing and answers with the current one. The browser merges
the replaced, the saved and the typed title, and sends the result as a new
rename.

An answer can get lost after the title was saved. Somebody else can then add a
word before the browser sends the rename again. Comparing titles can't tell
that the first one arrived, and merging it again would write its words twice. So
each rename has an ID from the browser. The server saves the ID with the title,
beside the IDs of edits, and a known ID changes nothing.

The browser keeps a waiting title on the device, in two parts: the rename as it
was sent, and what was typed after it. The same ID always has the same title. A
closed tab loses nothing, and the next tab sends what it left.

The server keeps IDs only for a page that was opened before. A page can be
renamed from a list without that, and creating its shared state only for an ID
would be a lot of work for a name. The browser therefore remembers, for each
rename, whether the page kept IDs when it was sent. If not, and the title is
another one when the rename is repeated, nobody can tell whether it arrived.
Then the saved title stays, and the list says that the name was not saved.

A tab hears of renames elsewhere only for pages that it has open.

## Consequences

Merging automatically avoids interrupting a writer for ordinary overlaps. The
server never decides between two edits, and keeps no earlier versions for it.

A move, or a join of two lines, waits while others type in that same block
without a pause, because each repetition is late again. With a round trip of
150 ms, we measured 1.5 seconds for one other person, 5 for two and 10 for three.
With four it waits until they pause. The text is on screen and on the device
meanwhile, and the typing of the others never waits.

Moving a row while somebody else types in the same table pauses the second
person, who has to copy their text and add it again.

### Limits of silent reconciliation

Comparing two strings must infer which letters a rewrite introduced. A shared
letter in the old and new word can be classified as old and disappear when
the other writer deletes the original. Two insertions at the same position
can also yield awkward prose. A structurally valid result cannot establish
that the authors intended the combined sentence.

Exercise both commit orders, steady typing across many revisions and an edit
that has to be repeated more than once. Check the cursor and the next keystroke
as well as the final stored text. A correct snapshot with a displaced cursor
still changes what the writer edits next.

## Evidence

- [Text merge implementation](../../packages/better-editor/src/collaboration/merge-text.ts) documents the limits of inferring insertions.
- [Tests of complete writes](../../packages/better-editor/src/collaboration/merge-write.spec.ts) run each case above in both save orders, and random pairs of edits.
- [Tests of the server's check](../../packages/better-editor/src/engine/check-write.spec.ts) say which pairs of edits it joins, and which the tab repeats.
- [Table tests](../../packages/better-editor/src/collaboration/merge-tables.spec.ts) run each case in both save orders.
- [Title tests](../../apps/web/src/components/editor/page-titles.spec.ts) cover lost answers, closed tabs and renames from two devices.
- [#556](https://github.com/atomly/journl/pull/556) added text, table and block merges.
- [#557](https://github.com/atomly/journl/pull/557) applied the rules to complete writes.
- [#558](https://github.com/atomly/journl/pull/558) adopted the merge in Journl and the browser.
- See [mergeWrite](../../packages/better-editor/src/collaboration/merge-write.ts), the [browser document tests](../../packages/better-editor/src/collaboration/collaborative-document.spec.ts) and [title handling](../../apps/web/src/components/editor/page-titles.ts).
