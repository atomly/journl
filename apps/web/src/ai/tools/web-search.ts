import { openai } from "~/ai/providers/openai/client";

export const webSearch = openai.tools.webSearch();
