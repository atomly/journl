import { pgSequence } from "drizzle-orm/pg-core";

// Mastra owns the memory_messages table, so it is excluded from Drizzle's
// table diff. Declare its owned sequence explicitly so `drizzle-kit push`
// doesn't treat it as an orphan and try to drop it. Remove it together with
// `tablesFilter` once 20261218_move_mastra_chats.sql has run everywhere.
export const memoryMessagesIdSequence = pgSequence("memory_messages_id_seq", {
  maxValue: 2_147_483_647,
});
