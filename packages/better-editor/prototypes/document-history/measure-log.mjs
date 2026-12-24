/**
 * Bytes PostgreSQL writes to its log for each save, from the rows that
 * `compare.spec.ts` stores when `ROWS` is set.
 *
 *   npm install @electric-sql/pglite   # in a folder outside this repository
 *   node measure-log.mjs <pglite entry file> <rows folder>
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const [, , pglite, folder] = process.argv;
const { PGlite } = await import(pathToFileURL(pglite).href);
const rowsOf = (characters, name) =>
  JSON.parse(readFileSync(`${folder}/${characters}-${name}.json`, "utf8"));

const designs = {
  "history in two columns": {
    rows: "history",
    async save(db, row, index, _, previousRow) {
      const { checkpoint, recentUpdates } = row.history;
      await db.query("update note set state = $1, recent_updates = $2", [
        row.state,
        JSON.stringify(recentUpdates),
      ]);
      // PostgreSQL reuses the stored copy of a large column that is not set.
      if (checkpoint !== previousRow?.history.checkpoint)
        await db.query("update note set checkpoint = $1", [checkpoint]);
      await db.query("insert into commit values ($1, null)", [index]);
    },
  },
  "main today: a full copy in each commit": {
    rows: "none",
    async save(db, row, index, previous) {
      await db.query("update note set state = $1", [row.state]);
      await db.query("insert into commit values ($1, $2)", [index, previous]);
      await db.query(
        "update commit set previous_state = null where revision <= $1 and previous_state is not null",
        [index - 32],
      );
    },
  },
  "no history": {
    rows: "none",
    async save(db, row, index) {
      await db.query("update note set state = $1", [row.state]);
      await db.query("insert into commit values ($1, null)", [index]);
    },
  },
};

const table = [];
for (const characters of [15_000, 150_000])
  for (const [design, { rows: name, save }] of Object.entries(designs)) {
    const rows = rowsOf(characters, name);
    const db = new PGlite();
    await db.exec(`
      create table note (id int primary key, state text, recent_updates text, checkpoint text);
      create table commit (revision int primary key, previous_state text);
      insert into note values (1, '', '', '');
      checkpoint;`);
    const position = async () =>
      (await db.query("select pg_current_wal_insert_lsn()::text as at")).rows[0]
        .at;
    const start = await position();
    for (const [index, row] of rows.entries())
      await db.transaction((tx) =>
        save(tx, row, index, rows[index - 1]?.state ?? "", rows[index - 1]),
      );
    const {
      rows: [{ bytes }],
    } = await db.query(
      "select pg_wal_lsn_diff(pg_current_wal_insert_lsn(), $1::text::pg_lsn)::float as bytes",
      [start],
    );
    table.push({
      characters,
      design,
      "log per save (KB)": Number((bytes / rows.length / 1024).toFixed(1)),
      saves: rows.length,
    });
    await db.close();
  }
console.table(table);
