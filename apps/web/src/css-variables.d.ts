import "react";

declare module "react" {
  /** Lets `style` set CSS variables, which React supports but does not type. */
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
