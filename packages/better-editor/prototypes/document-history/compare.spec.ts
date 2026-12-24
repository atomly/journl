import { writeFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { seedCollaborationState } from "../../src/engine/collaboration";
import { bulletListItem } from "../../src/nodes/lists";
import { paragraph } from "../../src/nodes/paragraph";
import { compose } from "../../src/spec/compose";
import { openDocument } from "./client";
import { type DocumentTransport, encodeBytes } from "./protocol";
import { createServer, type StoredDocument } from "./server";

/**
 * Compare the two designs in the same simulated session, with a fake clock.
 *
 *   pnpm --filter @acme/better-editor exec vitest run --root prototypes/document-history --silent=false
 *
 * Set `ROWS=<folder>` to also write what each save stores, for `measure-log.mjs`.
 */
const definition = compose(paragraph, bulletListItem);
// biome-ignore lint/style/noProcessEnv: A switch for this prototype only.
const rowsFolder = process.env.ROWS;
const roundTrip = 150;
const seconds = 20;
const keystroke = 130;
const paragraphLength = 300;
const letters = "etaoinshrdlucmfwypvbgk";

/** Made-up words, different in each paragraph, so they compress like prose. */
function textOf(index: number) {
  let seed = index * 7919 + 1;
  const random = (limit: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  let text = "";
  while (text.length < paragraphLength) {
    // Common letters come up more often.
    for (let length = 2 + random(7); length > 0; length--)
      text += letters[Math.min(random(22), random(22))];
    text += " ";
  }
  return text.slice(0, paragraphLength - 1);
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const size = (value: unknown) => JSON.stringify(value).length;

async function simulate(options: {
  history: boolean;
  typists: number;
  /** One person moves a block this often. */
  moveEvery?: number;
  characters: number;
}) {
  const { characters, history, moveEvery, typists } = options;
  const count = characters / paragraphLength;
  const snapshot = {
    documentId: "note",
    revision: 0,
    state: encodeBytes(
      seedCollaborationState({
        blocks: Array.from({ length: count }, (_, index) => ({
          content: textOf(index),
          id: `b${index}`,
          type: "paragraph" as const,
        })),
        definition,
      }),
    ),
  };
  const rows: StoredDocument[] = [];
  const server = createServer({
    definition,
    history,
    onSave: (stored) => rows.push(stored),
    snapshot,
  });
  const total = { down: 0, resent: 0, up: 0 };
  const network = (): DocumentTransport => ({
    async commit(write) {
      if (write.baseState !== undefined) total.resent++;
      total.up += size(write);
      await wait(roundTrip / 2);
      const receipt = await server.transport.commit(write);
      await wait(roundTrip / 2);
      total.down += size(receipt);
      return receipt;
    },
    async read(documentId, stateVector) {
      total.up += size({ documentId, stateVector });
      await wait(roundTrip / 2);
      const update = await server.transport.read(documentId, stateVector);
      await wait(roundTrip / 2);
      total.down += size(update);
      return update;
    },
    subscribe: (listener) =>
      server.transport.subscribe((update) => {
        total.down += size(update);
        setTimeout(() => listener(update), roundTrip / 2);
      }),
  });
  const open = (delay?: number) =>
    openDocument({ definition, delay, snapshot, transport: network() });

  const people = Array.from({ length: typists }, () => open());
  const keystrokes = Math.ceil((seconds * 1000) / keystroke);
  const typing = people.map(async (person, index) => {
    await wait(index * 37);
    for (let typed = 1; typed <= keystrokes; typed++) {
      person.edit([
        {
          data: {
            content: `${textOf(index)} ${"x".repeat(typed)}`,
            type: "paragraph",
          },
          id: `b${index}`,
          type: "update",
        },
      ]);
      await wait(keystroke);
    }
    await person.flush();
  });
  const delays: number[] = [];
  const moving = async (every: number) => {
    const mover = open(0);
    for (let turn = 0; turn < (seconds * 1000) / every; turn++) {
      const started = Date.now();
      const ids = mover.blocks().map(({ id }) => id);
      const id = ids[(turn * 7) % (count - 1)];
      const last = ids.at(-1);
      if (id !== undefined && last !== undefined)
        mover.edit([{ afterId: last, id, parentId: null, type: "move" }]);
      await mover.flush();
      delays.push(Date.now() - started);
      await wait(Math.max(0, every - (Date.now() - started)));
    }
  };
  const done = Promise.all([...typing, moveEvery && moving(moveEvery)]);
  await vi.advanceTimersByTimeAsync(seconds * 3000);
  await done;

  const { revision, state } = server.stored();
  const reader = openDocument({
    definition,
    snapshot: { documentId: "note", revision, state },
    transport: network(),
  });
  const result = JSON.stringify(reader.blocks());
  for (let index = 0; index < count; index++)
    expect(result).toContain(`"id":"b${index}"`);
  for (let index = 0; index < typists; index++)
    expect(result).toContain(`${textOf(index)} ${"x".repeat(keystrokes)}"`);

  if (rowsFolder)
    writeFileSync(
      `${rowsFolder}/${characters}-${history ? "history" : "none"}.json`,
      JSON.stringify(rows),
    );
  delays.sort((a, b) => a - b);
  return {
    characters,
    "downloaded (KB)": Math.round(total.down / 1024),
    history,
    "move every (s)": moveEvery ? moveEvery / 1000 : "never",
    "move saved, median (ms)": delays[delays.length >> 1],
    "move saved, slowest (ms)": delays.at(-1),
    resent: total.resent,
    saves: rows.length,
    typists,
    "uploaded (KB)": Math.round(total.up / 1024),
  };
}

test.each([
  { characters: 15_000, typists: 2 },
  { characters: 15_000, moveEvery: 1000, typists: 1 },
  { characters: 15_000, moveEvery: 10_000, typists: 1 },
  { characters: 15_000, moveEvery: 1000, typists: 4 },
  { characters: 150_000, moveEvery: 1000, typists: 1 },
])(
  "$typists typing, $characters characters, a move every $moveEvery ms",
  async (scenario) => {
    const without = await simulate({ ...scenario, history: false });
    const kept = await simulate({ ...scenario, history: true });

    console.table([without, kept]);
    // Kept history covers every edit in these sessions.
    expect(kept.resent).toBe(0);
  },
  60_000,
);
