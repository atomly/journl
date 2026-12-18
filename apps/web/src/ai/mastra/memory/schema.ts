/**
 * The PostgreSQL schema for Mastra's tables, which Mastra creates itself.
 *
 * Supabase's public API can read `public`, where Mastra puts them by default.
 * Don't add this schema to the exposed schemas in Supabase.
 */
export const MASTRA_SCHEMA = "mastra";
