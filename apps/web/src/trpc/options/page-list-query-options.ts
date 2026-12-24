import type { PageListInput } from "~/trpc";

/** The Pages screen always starts from the unfiltered page list. */
export function getPageListQueryOptions(query = ""): PageListInput {
  return { query };
}
