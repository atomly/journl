import { db } from "./client.ts";

// Run offline between the expansion and final Drizzle pushes. Only fill the
// temporary marker. A retry must never put a moved document back in Personal.
const tables = [
  "document",
  "page",
  "folder",
  "journal_entry",
  "journal_reservation",
  "tree_node",
  "tree_edge",
  "block_node",
  "block_edge",
  "block_search_text",
  "document_reference",
  "document_embedding",
  "folder_deletion_outbox",
];

const client = db.$client;
try {
  await client.begin("isolation level serializable", async (sql) => {
    await sql`insert into workspace (id, owner_id, name, icon, is_original)
      select id, id, 'Personal', 'House', true from "user" u
      where not exists (select 1 from workspace where owner_id = u.id)`;
    await sql`insert into workspace_member (workspace_id, user_id, position)
      select id, owner_id, 0 from workspace where is_original
      on conflict (user_id, workspace_id) do nothing`;

    const invalidAccounts = await sql`
      select 1 from workspace w left join workspace_member m
      on m.workspace_id = w.id and m.user_id = w.owner_id
      where m.user_id is null or w.id = '' or (w.is_original and w.id <> w.owner_id)
      limit 1`;
    if (invalidAccounts.length)
      throw new Error("Check workspace ownership before retrying");

    for (const table of tables) {
      // Compare per-account counts and row identities, including both links
      // of every placement. Do not hash document bodies or embedding vectors.
      const identity =
        table === "tree_edge"
          ? ["id", "node_id", "parent_node_id", "prev_edge_id", "next_edge_id"]
          : table === "block_edge"
            ? ["from_id", "to_id"]
            : table === "journal_reservation"
              ? ["document_id", "date"]
              : table === "block_search_text"
                ? ["block_id"]
                : ["id"];
      const snapshot = () => sql`
        select user_id, count(*), bit_xor(hash_record_extended(row(${sql(identity)}), 0)) as checksum
        from ${sql(table)} group by user_id order by user_id`;
      const before = await snapshot();
      const updated =
        await sql`update ${sql(table)} set workspace_id = user_id where workspace_id = ''`;
      const invalid = await sql`select 1 from ${sql(table)} t
        left join workspace w on w.id = t.workspace_id and w.owner_id = t.user_id
        where w.id is null limit 1`;
      if (
        invalid.length ||
        JSON.stringify(before) !== JSON.stringify(await snapshot())
      )
        throw new Error(`Check ownership and row identities in ${table}`);
      console.log(`${table} assigned ${updated.count} rows`);
    }

    for (const table of [
      "page",
      "journal_entry",
      "journal_reservation",
      "block_node",
      "block_edge",
      "block_search_text",
      "document_reference",
      "document_embedding",
    ]) {
      const key =
        table === "document_reference" ? "source_document_id" : "document_id";
      const invalid =
        await sql`select 1 from ${sql(table)} t left join document d
        on d.id = t.${sql(key)} and d.workspace_id = t.workspace_id
        where d.id is null limit 1`;
      if (invalid.length)
        throw new Error(`Check document ownership in ${table}`);
    }

    const invalidTree = await sql`
      with recursive reachable(id) as (
        select id from tree_edge where parent_node_id is null and prev_edge_id is null
        union
        select e.id from reachable r join tree_edge p on p.id = r.id
        join tree_edge e on e.id = p.next_edge_id or
          (e.parent_node_id = p.node_id and e.prev_edge_id is null)
      )
      select 1 from tree_node n
      left join page p on p.id = n.page_id and p.workspace_id = n.workspace_id
      left join folder f on f.id = n.folder_id and f.workspace_id = n.workspace_id
      left join tree_edge e on e.node_id = n.id and e.workspace_id = n.workspace_id
      left join tree_node parent on parent.id = e.parent_node_id and parent.workspace_id = e.workspace_id
      left join tree_edge prev on prev.id = e.prev_edge_id and prev.workspace_id = e.workspace_id
      left join tree_edge following on following.id = e.next_edge_id and following.workspace_id = e.workspace_id
      left join reachable r on r.id = e.id
      where (p.id is null and f.id is null) or r.id is null
        or (e.parent_node_id is not null and parent.folder_id is null)
        or (e.prev_edge_id is not null and (prev.next_edge_id is distinct from e.id
          or prev.parent_node_id is distinct from e.parent_node_id))
        or (e.next_edge_id is not null and (following.prev_edge_id is distinct from e.id
          or following.parent_node_id is distinct from e.parent_node_id))
      union all
      select 1 from tree_edge where prev_edge_id is null
      group by workspace_id, parent_node_id having count(*) > 1
      limit 1`;
    if (invalidTree.length)
      throw new Error("Check page tree targets, parents and sibling order");
  });
  console.log("Workspace backfill committed");
} finally {
  await client.end();
}
