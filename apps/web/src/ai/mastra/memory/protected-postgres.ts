import { PgVector, PostgresStore } from "@mastra/pg";

type Pool = Pick<PostgresStore["pool"], "query">;

/**
 * Turn on row-level security for the tables that Mastra creates.
 *
 * Mastra makes its own tables in `public` while the app runs, without row-level
 * security. Supabase's public API could then read everyone's chats. With it on
 * and no policies, only the role that owns the tables can: the app's own.
 *
 * The lock keeps servers that start together from changing a table at once.
 */
export async function protectChatTables(pool: Pool) {
  await pool.query(`
    DO $$
    DECLARE chat_table regclass;
    BEGIN
      PERFORM pg_advisory_xact_lock(hashtext('journl:protect-chat-tables'));
      FOR chat_table IN
        SELECT oid FROM pg_class
        WHERE relnamespace = 'public'::regnamespace
          AND relkind IN ('r', 'p')
          AND NOT relrowsecurity
          AND (relname LIKE 'mastra\\_%' OR relname LIKE 'memory\\_messages%')
      LOOP
        EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', chat_table);
      END LOOP;
    END $$;
  `);
}

/** Chat storage whose tables are protected before the first chat is stored. */
export class ProtectedPostgresStore extends PostgresStore {
  private protection?: Promise<void>;

  override async init() {
    await super.init();
    this.protection ??= protectChatTables(this.pool);
    try {
      await this.protection;
    } catch (error) {
      // Try again on the next request instead of storing chats unprotected.
      this.protection = undefined;
      throw error;
    }
  }
}

/** Embeddings of chat messages, protected like the messages. */
export class ProtectedPgVector extends PgVector {
  override async createIndex(params: Parameters<PgVector["createIndex"]>[0]) {
    await super.createIndex(params);
    await protectChatTables(this.pool);
  }
}
