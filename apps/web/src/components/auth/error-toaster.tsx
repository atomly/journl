"use client";

import { toast } from "@acme/ui/toast";
import {
  authMutationKeys,
  authQueryKeys,
  getAuthErrorCode,
  getAuthErrorMessage,
  getAuthErrorPresentation,
  isPasswordCompromisedError,
} from "@better-auth-ui/core";
import { oneTapMutationKeys } from "@better-auth-ui/core/plugins/one-tap";
import { useAuth } from "@better-auth-ui/react";
import {
  matchMutation,
  matchQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";

/**
 * Show a message when an auth request fails.
 *
 * It only hears requests made through the nearest `QueryClientProvider`, so
 * each layout that has its own query client needs one. Where two of them watch
 * the same client, the message ID keeps it to one message.
 */
export function ErrorToaster() {
  const { localization } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    const queryCache = queryClient.getQueryCache();
    const previousQueryOnError = queryCache.config.onError;

    queryCache.config.onError = (error, query) => {
      previousQueryOnError?.(error, query);

      if (!matchQuery({ queryKey: authQueryKeys.all }, query)) return;
      if (getAuthErrorPresentation(query.meta) !== "toast") return;

      if (getAuthErrorCode(error) === "EMAIL_NOT_VERIFIED") return;
      const message = getAuthErrorMessage(error, localization);
      if (message) {
        console.error("[Better Auth UI]", error);
        toast.add({
          description: message,
          id: `auth:${message}`,
          priority: "high",
          type: "error",
        });
      }
    };

    const mutationCache = queryClient.getMutationCache();
    const previousMutationOnError = mutationCache.config.onError;

    mutationCache.config.onError = (
      error,
      variables,
      onMutateResult,
      mutation,
      context,
    ) => {
      previousMutationOnError?.(
        error,
        variables,
        onMutateResult,
        mutation,
        context,
      );

      if (!matchMutation({ mutationKey: authMutationKeys.all }, mutation)) {
        return;
      }
      if (getAuthErrorPresentation(mutation.meta) !== "toast") return;
      // Every form that sets a new password renders this one against the
      // password field, so a toast would just repeat it.
      if (isPasswordCompromisedError(error)) return;

      if (
        getAuthErrorCode(error) === "EMAIL_NOT_VERIFIED" &&
        !matchMutation({ mutationKey: oneTapMutationKeys.prompt }, mutation)
      ) {
        return;
      }
      const message = getAuthErrorMessage(
        error,
        localization,
        mutation.options.mutationKey,
      );
      if (message) {
        console.error("[Better Auth UI]", error);
        toast.add({
          description: message,
          id: `auth:${message}`,
          priority: "high",
          type: "error",
        });
      }
    };

    return () => {
      // Restore the previous handlers, or remove ours when there were none.
      if (previousQueryOnError) {
        queryCache.config.onError = previousQueryOnError;
      } else {
        delete queryCache.config.onError;
      }
      if (previousMutationOnError) {
        mutationCache.config.onError = previousMutationOnError;
      } else {
        delete mutationCache.config.onError;
      }
    };
  }, [queryClient, localization]);

  return null;
}
