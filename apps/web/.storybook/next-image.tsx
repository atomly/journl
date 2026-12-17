import type { ImgHTMLAttributes } from "react";

// Brand only uses unoptimized static SVGs. Preserve native image semantics in Vite.
export default function Image({
  unoptimized: _unoptimized,
  alt,
  src,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & { unoptimized?: boolean }) {
  // Public files live under the base path when Storybook is in a folder.
  const url =
    typeof src === "string" && src.startsWith("/")
      ? `${import.meta.env.BASE_URL}${src.slice(1)}`
      : src;
  return <img alt={alt} src={url} {...props} />;
}
