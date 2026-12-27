// biome-ignore-all lint/a11y: This is the anchor that Next draws. Its caller gives it a name and a place to go.

import type { LinkProps } from "next/link";
import type { AnchorHTMLAttributes, Ref } from "react";

type Props = AnchorHTMLAttributes<HTMLAnchorElement> &
  Pick<LinkProps, "onNavigate" | "prefetch"> & {
    ref?: Ref<HTMLAnchorElement>;
  };

// Next's link needs the app router. Stories only check where a link leads, or
// that a component handles the click itself.
export default function Link({ onNavigate, prefetch, ...props }: Props) {
  return (
    <a
      {...props}
      onClick={(event) => {
        props.onClick?.(event);
        if (event.defaultPrevented) return;
        onNavigate?.({ preventDefault: () => event.preventDefault() });
      }}
    />
  );
}
