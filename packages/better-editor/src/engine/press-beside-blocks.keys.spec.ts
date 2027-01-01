import "../ui/editor.css";
import { expect, test } from "vitest";
import { type Locator, userEvent } from "vitest/browser";
import type { DocumentBlock } from "../testing/contract";
import { block, click, linesOf, openNote, text } from "../testing/note";

const names = ["Dig the beds", "Plant the beans", "Water them", "Pick them"];

/** Where the words of a line start and end, from the left edge of the line. */
function edgesOf(line: Locator) {
  const element = line.element();
  const words = document.createRange();
  words.selectNodeContents(element);
  const box = element.getBoundingClientRect();
  const { left, right } = words.getBoundingClientRect();
  return { end: right - box.left, start: left - box.left };
}

/** Drag along all words of a line, from its very first or last point. */
async function dragAlong(line: Locator, from: "start" | "end") {
  const edges = edgesOf(line);
  const [source, target] =
    from === "start" ? [edges.start, edges.end] : [edges.end, edges.start];
  await userEvent.dragAndDrop(line, line, {
    sourcePosition: { x: source, y: 12 },
    // A mouse moves by a few pixels at a time. A jump never starts a drag.
    steps: Math.ceil(Math.abs(target - source) / 2),
    targetPosition: { x: target, y: 12 },
  });
}

async function openLines(
  blocks: DocumentBlock[] = names.map((name) => text(name)),
) {
  const note = await openNote(blocks);
  return { line: (name: string) => note.getByText(name), note };
}

test("words can be selected from their start below a selected block", async () => {
  const { line, note } = await openLines();
  await click(line("Plant the beans"));
  await userEvent.keyboard("{Escape}");
  await dragAlong(line("Water them"), "start");
  await userEvent.keyboard("!");
  await expect
    .poll(() => linesOf(note))
    .toEqual(["Dig the beds", "Plant the beans", "!", "Pick them"]);
});

test("words can be selected from their start below two selected blocks", async () => {
  const { line, note } = await openLines();
  await click(line("Dig the beds"));
  await userEvent.keyboard("{Escape}{Shift>}{ArrowDown}{/Shift}");
  await dragAlong(line("Water them"), "start");
  await userEvent.keyboard("!");
  await expect
    .poll(() => linesOf(note))
    .toEqual(["Dig the beds", "Plant the beans", "!", "Pick them"]);
});

test("words can be selected from their start below blocks selected with a box", async () => {
  const { line, note } = await openLines();
  await userEvent.dragAndDrop(line("Dig the beds"), line("Plant the beans"), {
    sourcePosition: { x: 250, y: 12 },
    steps: 8,
    targetPosition: { x: 20, y: 12 },
  });
  await dragAlong(line("Water them"), "start");
  await userEvent.keyboard("!");
  await expect
    .poll(() => linesOf(note))
    .toEqual(["Dig the beds", "Plant the beans", "!", "Pick them"]);
});

test("words can be selected from their end above a selected card", async () => {
  const { line, note } = await openLines([
    text("Dig the beds"),
    block("bookmark", undefined, { props: { label: "Card", source: "test" } }),
    text("Water them"),
  ]);
  await click(line("Card"));
  await dragAlong(line("Dig the beds"), "end");
  await userEvent.keyboard("!");
  await expect.poll(() => linesOf(note)).toEqual(["!", "Card", "Water them"]);
});
