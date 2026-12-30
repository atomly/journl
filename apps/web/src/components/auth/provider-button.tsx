"use client";

import { Button } from "@acme/ui/button";
import { Spinner } from "@acme/ui/spinner";
import { toast } from "@acme/ui/toast";
import { cn } from "@acme/ui/utils";
import {
  type AuthSocialProvider,
  type AuthView,
  authMutationKeys,
  getAuthCallbackURL,
  getProviderId,
  getProviderName,
  type OAuthPopupAuthClient,
} from "@better-auth-ui/core";
import {
  renderProviderIcon,
  useAuth,
  useFetchOptions,
  useSignInOAuthPopup,
  useSignInSocial,
} from "@better-auth-ui/react";
import { useIsMutating } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { LastUsedBadge } from "./last-login-method/last-used-badge";

export type ProviderButtonProps = {
  provider: AuthSocialProvider;
  display?: "full" | "name" | "icon";
  view?: AuthView;
} & Omit<ComponentProps<typeof Button>, "formAction" | "children" | "disabled">;

/**
 * Social provider sign-in button. It needs a form around it.
 *
 * It submits instead of listening for a click. The server draws the button
 * before its code runs, and React keeps a submit from that time for later. A
 * click would be lost.
 *
 * @param provider - Provider to sign in with.
 * @param display - `"full"` (e.g. "Continue with Google"), `"name"` (just the provider name), or `"icon"` (icon only).
 */
export function ProviderButton({
  provider,
  display = "full",
  view = "signIn",
  variant = "outline",
  className,
  ...props
}: ProviderButtonProps) {
  const auth = useAuth<OAuthPopupAuthClient>();
  const { authClient, baseURL, localization, navigate, socialSignInMode } =
    auth;
  const { fetchOptions, resetFetchOptions } = useFetchOptions();

  const { mutate: signInSocial, isPending: signInSocialPending } =
    useSignInSocial(authClient, { onError: resetFetchOptions });
  const { mutate: signInPopup, isPending: signInPopupPending } =
    useSignInOAuthPopup(authClient, {
      onError: resetFetchOptions,
    });

  const providerId = getProviderId(provider);
  const providerIcon = renderProviderIcon(provider);

  const signInMutating = useIsMutating({
    mutationKey: authMutationKeys.signIn.all,
  });
  const signUpMutating = useIsMutating({
    mutationKey: authMutationKeys.signUp.all,
  });
  const isPending = signInMutating + signUpMutating > 0;

  const handleSignIn = () => {
    const inviteCode = new URLSearchParams(window.location.search)
      .get("invite")
      ?.trim()
      .toUpperCase()
      .replace(/[\s-]+/g, "");

    if (view === "signUp" && !inviteCode) {
      toast.add({
        description: "An invite code is required to sign up.",
        priority: "high",
        type: "error",
      });
      return;
    }

    // Better Auth UI reads this from the address each time. Read it on click:
    // after a client navigation, the first render still sees the old address.
    const { redirectTo } = auth;
    const callbackURL = getAuthCallbackURL(baseURL, redirectTo);

    if (socialSignInMode === "popup") {
      signInPopup(
        {
          callbackURL,
          provider: providerId,
          requestSignUp: view === "signUp",
        },
        {
          onSuccess: () => {
            navigate({ to: redirectTo });
          },
        },
      );
      return;
    }

    signInSocial({
      callbackURL,
      provider: providerId,
      requestSignUp: view === "signUp",
      ...(view === "signUp" ? { additionalData: { inviteCode } } : {}),
      fetchOptions,
    });
  };

  return (
    <Button
      type="submit"
      variant={variant}
      disabled={isPending}
      formAction={handleSignIn}
      className={cn("relative overflow-visible", className)}
      {...props}
    >
      {signInSocialPending || signInPopupPending ? <Spinner /> : providerIcon}

      {display === "full"
        ? localization.auth.continueWith.replace(
            "{{provider}}",
            getProviderName(provider),
          )
        : display === "name"
          ? getProviderName(provider)
          : null}

      {display === "icon" && (
        <span className="sr-only">{getProviderName(provider)}</span>
      )}

      {view !== "signUp" && <LastUsedBadge method={providerId} floating />}
    </Button>
  );
}
