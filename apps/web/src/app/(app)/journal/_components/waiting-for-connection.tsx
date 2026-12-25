import { CloudOffIcon } from "lucide-react";
import { DocumentProblem } from "~/components/editor/document-problem";

/** Shown instead of the editor for a day that this tab has not loaded yet. */
export function WaitingForConnection() {
  return (
    <DocumentProblem
      icon={<CloudOffIcon />}
      title="This day opens once you are online."
      description="It has not been loaded on this device yet. The days that you can see still take writing."
    />
  );
}
