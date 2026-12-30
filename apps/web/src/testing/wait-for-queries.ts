import type { QueryClient } from "@tanstack/react-query";
import { act } from "react";

/**
 * Wait until no query is loading and React has shown the answers.
 *
 * One answer can start the next query, once React has drawn it. So this looks
 * again after each turn, and stops when two turns in a row had nothing to load.
 * A fixed time instead would be too short on a busy computer.
 */
export async function waitForQueries(client: QueryClient) {
  for (let quiet = 0; quiet < 2; ) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    quiet = client.isFetching() ? 0 : quiet + 1;
  }
}
