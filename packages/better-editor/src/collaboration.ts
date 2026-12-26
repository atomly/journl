export {
  type CollaborativeDocument,
  NotSavedError,
} from "./collaboration/collaborative-document";
export { createDocumentClient } from "./collaboration/document-client";
export {
  defineDocumentEvent,
  documentSaved,
} from "./collaboration/document-event";
export { createDocumentSnapshot } from "./collaboration/document-snapshot";
export type { DocumentSnapshot } from "./collaboration/document-transport";
export type { SaveProblem } from "./collaboration/save-state";
