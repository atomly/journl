-- Moves chats from `public` to the `mastra` schema. See docs/decisions/0017.
--
-- Supabase's API can read `public`, where Mastra used to keep its tables. The
-- app now uses `mastra`, so chats from before look missing until this has run.
--
-- Before the deploy, as the app's database role, check that this is true.
-- Otherwise the app can't create the schema, and chat stops working:
--
--   SELECT has_database_privilege(current_database(), 'CREATE');
--
-- To run it:
--   1. Deploy the app and open a chat, so that Mastra creates its new tables.
--   2. Wait until no server runs the previous version. Servers that do fail to
--      save chats after this, and new ones create empty tables in `public`.
--   3. Soon after, run this whole file as the app's database role, at a quiet
--      time. If it stops with "lock timeout", nothing has changed. Run it again.
--   4. Check that this returns no rows:
--
--        SELECT relname FROM pg_class
--        WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
--          AND (relname LIKE 'mastra\_%' OR relname LIKE 'memory\_messages%');
--
-- It keeps every message. If someone has working memory from before and after the
-- deploy, the one from before replaces the newer one.
--
-- The old tables go to a schema named `mastra_old_<time>`, which the API can't
-- read either. Check some old chats in the app, then drop
-- that schema: chats that people delete from now on are still in there.
--
-- It is safe to run again, and has to be if the check finds tables later.

DO $migration$
DECLARE
  old_schema text := 'mastra_old_' || to_char(clock_timestamp(), 'YYYYMMDD_HH24MISS');
  old_table regclass;
  api_role text;
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
      AND (relname LIKE 'mastra\_%' OR relname LIKE 'memory\_messages%')
  ) THEN
    RAISE NOTICE 'Mastra has no tables in public, so there is nothing to move.';
    RETURN;
  END IF;
  IF to_regclass('mastra.mastra_messages') IS NULL
    OR to_regclass('mastra.mastra_resources') IS NULL
    OR to_regclass('mastra.mastra_threads') IS NULL
  THEN
    RAISE EXCEPTION 'The new chat tables do not exist. Deploy the app and open a chat first.';
  END IF;

  -- Give up before PostgreSQL looks for deadlocks (after 1s), so that it never
  -- cancels a chat that is being saved. Mastra writes messages, then threads.
  PERFORM set_config('lock_timeout', '500ms', true);
  LOCK TABLE public.mastra_messages, public.mastra_resources, public.mastra_threads
    IN ACCESS EXCLUSIVE MODE;

  INSERT INTO mastra.mastra_messages
    (id, thread_id, content, role, type, "createdAt", "createdAtZ", "resourceId")
  SELECT id, thread_id, content, role, type, "createdAt", "createdAtZ", "resourceId"
  FROM public.mastra_messages
  ON CONFLICT (id) DO NOTHING;

  -- People keep the same ID for their first thread and their working memory.
  -- Someone who used chat after the deploy has both rows, and the older one has
  -- their history. When this runs again, that is the one already in `mastra`.
  INSERT INTO mastra.mastra_resources AS current
    (id, "workingMemory", metadata, "createdAt", "createdAtZ", "updatedAt", "updatedAtZ")
  SELECT id, "workingMemory", metadata::jsonb, "createdAt", "createdAtZ", "updatedAt", "updatedAtZ"
  FROM public.mastra_resources
  ON CONFLICT (id) DO UPDATE SET
    "workingMemory" = coalesce(nullif(excluded."workingMemory", ''), current."workingMemory"),
    metadata = coalesce(excluded.metadata, current.metadata),
    "createdAt" = excluded."createdAt",
    "createdAtZ" = excluded."createdAtZ"
  WHERE excluded."createdAt" < current."createdAt";

  INSERT INTO mastra.mastra_threads AS current
    (id, "resourceId", title, metadata, "createdAt", "createdAtZ", "updatedAt", "updatedAtZ")
  SELECT id, "resourceId", title, metadata::jsonb, "createdAt", "createdAtZ", "updatedAt", "updatedAtZ"
  FROM public.mastra_threads
  ON CONFLICT (id) DO UPDATE SET
    title = excluded.title,
    metadata = coalesce(excluded.metadata, current.metadata),
    "createdAt" = excluded."createdAt",
    "createdAtZ" = excluded."createdAtZ"
  WHERE excluded."createdAt" < current."createdAt";

  -- Journl doesn't use Mastra's other tables, so they only need to move away.
  EXECUTE format('CREATE SCHEMA %I', old_schema);
  FOR old_table IN
    SELECT oid FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
      AND (relname LIKE 'mastra\_%' OR relname LIKE 'memory\_messages%')
  LOOP
    EXECUTE format('ALTER TABLE %s SET SCHEMA %I', old_table, old_schema);
  END LOOP;

  -- A moved table keeps its grants. The roles only exist on Supabase.
  FOR api_role IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM %I', old_schema, api_role);
  END LOOP;
END
$migration$;
