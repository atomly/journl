import { describe, expect, test } from "vitest";
import { markEdit } from "../engine/check-write";
import { openReplica, seedCollaborationState } from "../engine/collaboration";
import type { InlineContent } from "../spec/reader";
import {
  type DocumentOperation,
  parseBlock,
  testDocument,
} from "../testing/contract";
import { createMemoryDocuments } from "../testing/memory-documents";
import { tableCells } from "../testing/table";
import { DocumentError, decodeBytes, encodeBytes } from "./document-transport";
import { replayEdits } from "./replay";
import { saveEdit } from "./save-edit";

/** Rows are separated by `/` and cells by `|`. */
const parse = (rows: string) =>
  rows.split(" / ").map((row) => row.split("|").map((cell) => cell.trim()));
const table = (rows: string) => ({
  content: {
    rows: parse(rows).map((cells) => ({ cells: tableCells(...cells) })),
    type: "tableContent" as const,
  },
  type: "table" as const,
});
const change = (rows: string): DocumentOperation => ({
  data: table(rows),
  id: "table",
  type: "update",
});
const say = (content: string, id = "text"): DocumentOperation => ({
  data: { content, type: "paragraph" },
  id,
  type: "update",
});
const remove = (id: string): DocumentOperation => ({ id, type: "remove" });
const divider = (id: string): DocumentOperation => ({
  data: { type: "divider" },
  id,
  type: "update",
});

const textOf = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((part) => part.text ?? "").join("")
      : "";
const blocksOf = (state: Uint8Array) => {
  const copy = openReplica({ definition: testDocument, update: state });
  const blocks = copy.blocks();
  copy.destroy();
  return blocks;
};
const show = (state: Uint8Array) =>
  blocksOf(state)
    .map((block) =>
      block.type === "table"
        ? block.content?.rows
            .map((row) =>
              row.cells.map((cell) => textOf(cell.content)).join("|"),
            )
            .join(" / ")
        : textOf("content" in block ? block.content : ""),
    )
    .join("\n");

/** One edit, or several that are saved together. */
type Edits = DocumentOperation | readonly DocumentOperation[];

/** Two people edit the same copy. The second one saves later. */
async function edit(rows: string, first: Edits, second: Edits) {
  const base = seedCollaborationState({
    blocks: [
      parseBlock({ content: "Intro", id: "text", type: "paragraph" }),
      parseBlock({ ...table(rows), id: "table" }),
    ],
    definition: testDocument,
  });
  const snapshot = {
    documentId: "note",
    revision: 0,
    state: encodeBytes(base),
  };
  const { documents } = createMemoryDocuments(
    { definition: testDocument },
    snapshot,
  );
  const [mine, theirs] = [second, first].map((edits) => {
    const copy = openReplica({ definition: testDocument, update: base });
    const before = copy.stateVector();
    for (const operation of [edits].flat()) copy.edit([operation]);
    const update = copy.updateSince(before);
    copy.destroy();
    return update;
  });
  if (!mine || !theirs) throw new Error("Missing edits");
  const save = (update: Uint8Array) =>
    saveEdit({
      commit: documents.commit,
      definition: testDocument,
      documentId: "note",
      edit: { base, update: markEdit(update) },
      saved: base,
    });
  await save(theirs);
  const load = async () => decodeBytes((await documents.load("note")).state);
  const saved = await load();
  return {
    blocks: async () => blocksOf(await load()),
    /** What the second person sees when the first save arrives. */
    inBrowser: () => {
      const { state } = replayEdits({
        definition: testDocument,
        from: base,
        onto: saved,
        updates: [mine],
      });
      return show(state);
    },
    read: async () => show(await load()),
    save: () => save(mine),
    saved: show(saved),
  };
}

const BASE = "Name|City / Ann|Rome / Bob|Oslo";

type Case = [string, DocumentOperation, DocumentOperation];

/** Each pair is tried in both orders. */
const refused: Case[] = [
  [
    "one adds a row, the other a column",
    change(`${BASE} / Cas|Lima`),
    change("Name|City|Age / Ann|Rome|40 / Bob|Oslo|50"),
  ],
  [
    "one adds a row, the other removes a column",
    change(`${BASE} / Cas|Lima`),
    change("Name / Ann / Bob"),
  ],
  [
    "one types in a column that the other removes",
    change("Name|City / Ann|Rome, Italy / Bob|Oslo"),
    change("Name / Ann / Bob"),
  ],
  [
    "one adds a row, the other swaps the columns",
    change(`${BASE} / Cas|Lima`),
    change("City|Name / Rome|Ann / Oslo|Bob"),
  ],
  [
    "one types, the other swaps the rows",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    change("Name|City / Bob|Oslo / Ann|Rome"),
  ],
  [
    "one types, the other swaps the columns",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    change("City|Name / Rome|Ann / Oslo|Bob"),
  ],
  [
    "one types in a row that the other removes",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    change("Name|City / Bob|Oslo"),
  ],
  [
    "one types in a table that the other removes",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    remove("table"),
  ],
  [
    "one types in a table that the other replaces with text",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    say("Ann lives in Rome", "table"),
  ],
  [
    "one types in text that the other replaces",
    say("Introduction"),
    divider("text"),
  ],
];

const merged: [...Case, string][] = [
  [
    "both type in different cells",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    change("Name|City / Ann|Rome / Bob|Oslo, Norway"),
    "Name|City / Ann Lee|Rome / Bob|Oslo, Norway",
  ],
  [
    "both type in the same row",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    change("Name|City / Ann|Rome, Italy / Bob|Oslo"),
    "Name|City / Ann Lee|Rome, Italy / Bob|Oslo",
  ],
  [
    "one types, the other adds a row at the end",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    change(`${BASE} / Cas|Lima`),
    "Name|City / Ann Lee|Rome / Bob|Oslo / Cas|Lima",
  ],
  [
    "one types, the other adds a row above",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    change("Name|City / Cas|Lima / Ann|Rome / Bob|Oslo"),
    "Name|City / Cas|Lima / Ann Lee|Rome / Bob|Oslo",
  ],
  [
    "one types, the other removes another row",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    change("Name|City / Ann|Rome"),
    "Name|City / Ann Lee|Rome",
  ],
  [
    "both type in different places of one cell",
    change("Name|City / Dr Ann|Rome / Bob|Oslo"),
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    "Name|City / Dr Ann Lee|Rome / Bob|Oslo",
  ],
  [
    "both type in a row, and one also adds a row",
    change("Name|City / Ann Lee|Rome / Bob|Oslo / Cas|Lima"),
    change("Name|City / Ann|Rome, Italy / Bob|Oslo"),
    "Name|City / Ann Lee|Rome, Italy / Bob|Oslo / Cas|Lima",
  ],
  [
    "each add a row",
    change("Name|City / Cas|Lima / Ann|Rome / Bob|Oslo"),
    change(`${BASE} / Dee|Bonn`),
    "Name|City / Cas|Lima / Ann|Rome / Bob|Oslo / Dee|Bonn",
  ],
  [
    "each add a column",
    change("Age|Name|City / 40|Ann|Rome / 50|Bob|Oslo"),
    change("Name|City|Diet / Ann|Rome|Vegan / Bob|Oslo|None"),
    "Age|Name|City|Diet / 40|Ann|Rome|Vegan / 50|Bob|Oslo|None",
  ],
  [
    "one adds a row, the other removes another row",
    change(`${BASE} / Cas|Lima`),
    change("Name|City / Bob|Oslo"),
    "Name|City / Bob|Oslo / Cas|Lima",
  ],
  [
    "one types, the other adds a column",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    change("Name|City|Age / Ann|Rome|40 / Bob|Oslo|50"),
    "Name|City|Age / Ann Lee|Rome|40 / Bob|Oslo|50",
  ],
  [
    "one types, the other removes another column",
    change("Name|City / Ann Lee|Rome / Bob|Oslo"),
    change("Name / Ann / Bob"),
    "Name / Ann Lee / Bob",
  ],
  [
    "both remove the same row",
    change("Name|City / Bob|Oslo"),
    change("Name|City / Bob|Oslo"),
    "Name|City / Bob|Oslo",
  ],
];

/** Type in the first cell, which can hold a reference as well. */
const fillFirstCell = (
  ...content: Exclude<InlineContent, string>
): DocumentOperation => {
  const data = table(BASE);
  const [first] = data.content.rows[0]?.cells ?? [];
  if (first) Object.assign(first, { content });
  return { data, id: "table", type: "update" };
};
const reference = {
  props: { label: "Ann", source: "ann" },
  type: "citation" as const,
};
const words = (text: string) => ({ styles: {}, text, type: "text" as const });

refused.push(
  [
    "one types in a cell, the other puts a reference in front",
    fillFirstCell(words("Name of each")),
    fillFirstCell(reference, words("Name")),
  ],
  [
    "one types in a cell, the other puts a reference in the middle",
    fillFirstCell(words("Name of each")),
    fillFirstCell(words("Na"), reference, words("me")),
  ],
);

const bothOrders = <Rest extends unknown[]>([name, one, two, ...rest]: [
  string,
  DocumentOperation,
  DocumentOperation,
  ...Rest,
]) =>
  [
    [name, one, two, ...rest],
    [`${name}, saved the other way round`, two, one, ...rest],
  ] as const;

describe("a merge that would drop or misplace writing is refused", () => {
  test.each(refused.flatMap((pair) => bothOrders(pair)))(
    "%s",
    async (_, first, second) => {
      const { inBrowser, read, save, saved } = await edit(BASE, first, second);
      await expect(save()).rejects.toEqual(new DocumentError("refused"));
      expect(await read()).toBe(saved);
      expect(inBrowser).toThrow();
    },
  );
});

describe("a merge that keeps everything in its place goes on silently", () => {
  test.each(merged.flatMap((pair) => bothOrders(pair)))(
    "%s",
    async (_, first, second, expected) => {
      const { inBrowser, read, save } = await edit(BASE, first, second);
      await save();
      expect(await read()).toBe(`Intro\n${expected}`);
      expect(inBrowser()).toBe(`Intro\n${expected}`);
    },
  );

  test("typing in the text beside a changed table", async () => {
    const { read, save } = await edit(
      BASE,
      change("Name|City / Ann Lee|Rome / Bob|Oslo"),
      say("Introduction"),
    );
    await save();
    expect(await read()).toBe(
      "Introduction\nName|City / Ann Lee|Rome / Bob|Oslo",
    );
  });

  test("each adding a row in the same place", async () => {
    const { read, save } = await edit(
      BASE,
      change(`${BASE} / Cas|Lima`),
      change(`${BASE} / Dee|Bonn`),
    );
    await save();
    // Either row can come first.
    expect((await read()).split(" / ").sort()).toEqual([
      "Ann|Rome",
      "Bob|Oslo",
      "Cas|Lima",
      "Dee|Bonn",
      "Intro\nName|City",
    ]);
  });

  test("typing in a cell that the other gives a color", async () => {
    const styled = table("Ann|Rome");
    const [row] = styled.content.rows;
    if (!row) throw new Error("Missing row");
    const props = { backgroundColor: "blue" };
    const content = {
      ...styled.content,
      rows: [{ cells: row.cells.map((cell) => ({ ...cell, props })) }],
    };
    const color: DocumentOperation = {
      data: { ...styled, content },
      id: "table",
      type: "update",
    };
    const typing = change("Ann Lee|Rome");
    for (const [first, second] of [
      [color, typing],
      [typing, color],
    ] as const) {
      const { blocks, save } = await edit("Ann|Rome", first, second);
      await save();
      expect(await blocks()).toMatchObject([
        {},
        {
          content: {
            rows: [
              { cells: [{ content: [{ text: "Ann Lee" }], props }, { props }] },
            ],
          },
        },
      ]);
    }
  });

  test("two people fill a new row together", async () => {
    const { read, save } = await edit(
      `${BASE} / |`,
      change(`${BASE} / Cas|`),
      change(`${BASE} / |Lima`),
    );
    await save();
    expect(await read()).toBe(`Intro\n${BASE} / Cas|Lima`);
  });
});

/** One person moves something, and the other types. Neither may be mixed up. */
test.each([
  [
    "rows with the same words",
    "Task|Done / Wash|Yes / Cook|Yes",
    ["Task|Done / Cook|Yes / Wash|Yes"],
    "Task|Done / Wash up|Yes / Cook|Yes",
  ],
  [
    "rows with short words that are part of longer ones",
    "n|o / Ann|Bob",
    ["Ann|Bob / n|o"],
    "n|o? / Ann|Bob",
  ],
  [
    "columns with the same words",
    "Yes|Yes|No / No|Yes|Yes",
    ["Yes|No|Yes / No|Yes|Yes"],
    "Yes|Yes|Not yet / No|Yes|Yes",
  ],
  [
    "a row and then a column",
    BASE,
    ["Ann|Rome / Bob|Oslo / Name|City", "Rome|Ann / Oslo|Bob / City|Name"],
    "Name|City / Ann Lee|Rome / Bob|Oslo",
  ],
  [
    "a new column",
    BASE,
    [
      "Name|City|Age / Ann|Rome|40 / Bob|Oslo|50",
      "Name|Age|City / Ann|40|Rome / Bob|50|Oslo",
    ],
    "Name|City / Ann|Rome, Italy / Bob|Oslo",
  ],
])("%s are not mixed up after a move", async (_, rows, moves, typing) => {
  for (const [first, second] of [
    [moves, [typing]],
    [[typing], moves],
  ] as const) {
    const { save } = await edit(rows, first.map(change), second.map(change));
    await expect(save()).rejects.toEqual(new DocumentError("refused"));
  }
});

/** Cells without text of their own can be taken for one another. */
test.each([
  [
    "a new row above the empty row that the other fills",
    "Ann|Rome / |",
    ["Ann|Rome / Dee|Bonn / |"],
    ["Ann|Rome / Cas|"],
  ],
  [
    "a removed column next to an empty cell, and typing in it",
    "Ann| / Bob|Oslo",
    [" / Oslo"],
    ["Ann Lee| / Bob|Oslo"],
  ],
  [
    "a removed column with the words of the next one, and typing in it",
    "1|2|3 / Yes|Yes|No",
    ["2|3 / Yes|No"],
    ["1|2|3 / Yes, twice|Yes|No"],
  ],
  [
    "each removes one of two columns",
    "Ann|Rome / Bob|Oslo",
    ["Ann / Bob"],
    ["Rome / Oslo"],
  ],
])("%s is refused", async (_, rows, one, other) => {
  for (const [first, second] of [
    [one, other],
    [other, one],
  ] as const) {
    const { save } = await edit(rows, first.map(change), second.map(change));
    await expect(save()).rejects.toEqual(new DocumentError("refused"));
  }
});

test.each([
  [
    "one column",
    "Ann / Bob",
    "Ann Lee / Bob",
    "Ann / Bob / Cas",
    "Ann Lee / Bob / Cas",
  ],
  [
    "empty cells",
    "Ann| / |",
    "Ann| / |Oslo",
    "Ann|Rome / |",
    "Ann|Rome / |Oslo",
  ],
  [
    "equal cells",
    "Yes|Yes / Yes|Yes",
    "Yes|Yes / Yes|No",
    "Yes, twice|Yes / Yes|Yes",
    "Yes, twice|Yes / Yes|No",
  ],
])(
  "a table with %s keeps both changes",
  async (_, rows, one, other, expected) => {
    for (const [first, second] of [
      [one, other],
      [other, one],
    ] as const) {
      const { read, save } = await edit(rows, change(first), change(second));
      await save();
      expect(await read()).toBe(`Intro\n${expected}`);
    }
  },
);

test("a column that was moved there and back does not mix up what others moved", async () => {
  const moved = "City|Name / Rome|Ann / Oslo|Bob";
  const { read, save, saved } = await edit(
    BASE,
    change(moved),
    [moved, BASE].map(change),
  );
  await expect(save()).rejects.toEqual(new DocumentError("refused"));
  expect(await read()).toBe(saved);
});

test("a change that was undone before the save is compared with the next one", async () => {
  const rows = "Ann|an / an|a";
  const { read, save } = await edit(
    rows,
    ["an|a / Ann|an", rows].map(change),
    change("n|an / an|a"),
  );
  await expect(save()).rejects.toEqual(new DocumentError("refused"));
  expect(await read()).toBe(`Intro\n${rows}`);
});

test.each([
  [
    "a new row stays when the other person replaced the only column",
    "Ann / Bob",
    ["Ann|Rome / Bob|", "Rome / "],
    "Ann / Bob / Cas",
    "Rome /  / Cas",
  ],
  [
    "text in an empty cell stays when the other person replaced a column by an equal one",
    "|an / an| / Ann|",
    ["new||an / an|an| / x|Ann|", "|an / an| / Ann|"],
    "|an / an|an / Ann|",
    "|an / an|an / Ann|",
  ],
])("%s", async (_, rows, one, other, expected) => {
  for (const [first, second] of [
    [one.map(change), change(other)],
    [change(other), one.map(change)],
  ] as const) {
    const { read, save } = await edit(rows, first, second);
    await save();
    expect(await read()).toBe(`Intro\n${expected}`);
  }
});
