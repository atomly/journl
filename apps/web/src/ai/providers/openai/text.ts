import { openai } from "./client";

export const miniModel = openai("gpt-5-mini");
export const nanoModel = openai("gpt-5-nano");
