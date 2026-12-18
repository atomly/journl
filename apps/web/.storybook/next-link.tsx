import type { AnchorHTMLAttributes } from "react";

// Next's link needs the app router. Stories only check where a link leads.
export default function Link(props: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...props} />;
}
