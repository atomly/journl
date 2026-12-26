import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@acme/ui/empty";
import { TriangleAlertIcon } from "lucide-react";

type DocumentProblemProps = {
  title: string;
  /** Whether anything is lost, and what to do. */
  description: string;
  icon?: React.ReactNode;
  /** The buttons and links that help. */
  children?: React.ReactNode;
};

/**
 * Takes the place of a page or journal entry that cannot be shown.
 *
 * A problem with text that is on the screen belongs in the header instead, see
 * `SaveNotice`. There it does not move or cover the text.
 *
 * @example
 * <DocumentProblem
 *   title="This page couldn’t be loaded."
 *   description="Your writing is safe. Check your connection and try again."
 * >
 *   <Button onClick={retry}>Try again</Button>
 * </DocumentProblem>
 */
export function DocumentProblem({
  children,
  description,
  icon = <TriangleAlertIcon />,
  title,
}: DocumentProblemProps) {
  return (
    <Empty role="status">
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {children && (
        <EmptyContent className="flex-row flex-wrap justify-center">
          {children}
        </EmptyContent>
      )}
    </Empty>
  );
}
