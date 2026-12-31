"use client";

import { Button } from "@acme/ui/button";
import { Field, FieldError, FieldLabel } from "@acme/ui/field";
import { Input } from "@acme/ui/input";
import { cn } from "@acme/ui/utils";
import { ArrowRight } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { normalizeInviteCode } from "~/components/auth/invite-code";

type InviteCodeFormProps = {
  buttonLabel?: string;
  className?: string;
  helperText?: string;
  placeholder?: string;
  initialValue?: string;
  redirectPath?: string;
};

type Refusal = { code: string; reason: string };

/** What someone typed, in capitals and without anything a code can't have. */
function readableCode(typed: FormDataEntryValue | null) {
  return typeof typed === "string"
    ? typed.toUpperCase().replace(/[^A-Z0-9]/g, "")
    : "";
}

export function InviteCodeForm({
  buttonLabel = "Use invite",
  className,
  helperText,
  initialValue,
  placeholder = "Enter invite code",
  redirectPath = "/auth/sign-up",
}: InviteCodeFormProps) {
  const [code, setCode] = useState(initialValue ?? "");
  const inputId = useId();
  // An action, because React keeps a submit from before this code runs. The
  // code can be typed that early too, so read it from the form.
  const [refused, checkCode, isChecking] = useActionState(
    async (_: Refusal | undefined, form: FormData) => {
      const typed = readableCode(form.get("code"));
      setCode(typed);
      const normalizedCode = normalizeInviteCode(typed);
      if (!normalizedCode)
        return { code: typed, reason: "Enter a valid invite code." };

      try {
        const response = await fetch(
          `/api/invite/validate?code=${encodeURIComponent(normalizedCode)}`,
        );
        const result = await response.json();
        if (!response.ok || result?.valid !== true)
          return { code: typed, reason: "That invite code is not valid." };
      } catch {
        return {
          code: typed,
          reason: "Could not verify invite code. Please try again.",
        };
      }

      window.location.assign(
        `${redirectPath}?invite=${encodeURIComponent(normalizedCode)}`,
      );
    },
    undefined,
  );
  // The reason goes away once someone corrects the code.
  const error = refused?.code === code ? refused.reason : undefined;

  return (
    <form className={cn("space-y-3", className)} action={checkCode}>
      <Field>
        <FieldLabel htmlFor={inputId}>Invite code</FieldLabel>
        <Input
          id={inputId}
          name="code"
          aria-label="Invite code"
          aria-invalid={!!error}
          autoCapitalize="characters"
          autoComplete="off"
          inputMode="text"
          className="text-center uppercase"
          disabled={isChecking}
          onChange={(event) => setCode(readableCode(event.target.value))}
          maxLength={128}
          placeholder={placeholder.toUpperCase()}
          value={code}
        />

        <Button className="w-full" disabled={isChecking} type="submit">
          {isChecking ? "Checking..." : buttonLabel}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </Field>

      {error ? <FieldError>{error}</FieldError> : null}
      {helperText ? (
        <p className="text-muted-foreground text-sm">{helperText}</p>
      ) : null}
    </form>
  );
}
