"use client";

import { Button } from "@acme/ui/button";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { collaborationProtocol } from "~/components/editor/collaboration-protocol";
import { usePageEditorDraft } from "~/components/editor/page-drafts-provider";
import { useTRPCClient } from "~/trpc/react";

export function EnableCollaborationButton({ pageId }: { pageId: string }) {
  const router = useRouter();
  const api = useTRPCClient().pageCollaboration;
  const { draft } = usePageEditorDraft();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function enable() {
    setBusy(true);
    setError("");
    try {
      await draft.flush();
      const snapshot = draft.getSnapshot();
      if (snapshot.error || snapshot.isDirty) {
        setError("Save your edits before enabling collaboration.");
        return;
      }
      await api.enable.mutate({ pageId, protocol: collaborationProtocol });
      router.refresh();
    } catch {
      setError("Couldn’t enable collaboration. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shrink-0">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={enable}
      >
        {busy ? "Enabling…" : "Enable collaboration"}
      </Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
