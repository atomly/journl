/** `@lucide/icons` has types for all icons together, but not for single ones. */
declare module "@lucide/icons/icons/*" {
  import type { BlockIcon } from "../spec/types";

  const icon: BlockIcon;
  export default icon;
}
