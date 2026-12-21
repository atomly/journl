# Upgrade stored table cells

Run this data migration once per database before starting the release that
requires structured table cells. It changes data only. New databases need no
conversion.

1. Back up the database. Let clients finish saving, then pause all writers,
   including older app instances, workers and agents. Keep them stopped until
   the new release is serving requests. An old writer can restore the old format.
2. From the repository root, check that the configured database is the one
   you intend to migrate. Use a database role that can see all documents.
   Preview the counts without updating rows.

   ```sh
   mise exec -- pnpm --filter @acme/web with-env jiti scripts/upgrade-table-cells.ts
   ```

3. Apply the conversion and repeat the preview. All three counts must be zero.

   ```sh
   mise exec -- pnpm --filter @acme/web with-env jiti scripts/upgrade-table-cells.ts --apply
   mise exec -- pnpm --filter @acme/web with-env jiti scripts/upgrade-table-cells.ts
   ```

4. Start the new release. Open a table with references, verify its links and
   formatting, edit a cell and reopen it in a second tab. Older tabs must reload.

Each document is a transaction. On failure, the command reports its ID and
rolls back that document. Inspect the cause, correct the input and rerun the
command. Earlier transactions stay committed. To abandon the upgrade before
reopening writes, restore the backup and the previous release together.
