"use client";

import { Button } from "@acme/ui/button";
import { useState } from "react";
import { collaborationProtocol } from "~/components/editor/collaboration-protocol";
import { useTRPCClient } from "~/trpc/react";

export function PageEditorAccess({ pageId }: { pageId: string }) {
  const api = useTRPCClient().pageCollaboration;
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<{ text: string; failed?: boolean }>();
  const [busy, setBusy] = useState(false);

  async function setEditor(enabled: boolean) {
    setBusy(true);
    setResult(undefined);
    try {
      await api.setEditor.mutate({
        email: email.trim(),
        enabled,
        pageId,
        protocol: collaborationProtocol,
      });
      setResult({
        text: enabled
          ? "Edit access granted. Share this page’s URL with the editor."
          : "Edit access removed.",
      });
    } catch (error) {
      setResult({
        failed: true,
        text:
          error instanceof Error
            ? error.message
            : "Could not update edit access.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details>
      <summary className="cursor-pointer">Manage edit access</summary>
      <form
        className="my-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          void setEditor(submitter?.getAttribute("value") !== "revoke");
        }}
      >
        <label className="grid gap-1">
          Journl email
          <input
            className="rounded-md border bg-background px-2 py-1 text-base"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <Button type="submit" size="sm" disabled={busy}>
          Grant access
        </Button>
        <Button
          type="submit"
          value="revoke"
          size="sm"
          variant="outline"
          disabled={busy}
        >
          Remove access
        </Button>
      </form>
      {result && <p role={result.failed ? "alert" : "status"}>{result.text}</p>}
    </details>
  );
}
