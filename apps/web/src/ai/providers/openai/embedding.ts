import { openai } from "./client";

export const model = openai.embedding("text-embedding-3-small");
