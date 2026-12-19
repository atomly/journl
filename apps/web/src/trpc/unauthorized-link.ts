import type { TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { ApiRouter } from "~/trpc";

/**
 * Report calls the server refused because nobody is signed in.
 *
 * The caller still receives the error. Network failures and other server
 * errors are not reported.
 */
export function unauthorizedLink(
  onUnauthorized: () => void,
): TRPCLink<ApiRouter> {
  return () =>
    ({ next, op }) =>
      observable((observer) =>
        next(op).subscribe({
          complete: () => observer.complete(),
          error(error) {
            if (error.data?.code === "UNAUTHORIZED") onUnauthorized();
            observer.error(error);
          },
          next: (value) => observer.next(value),
        }),
      );
}
