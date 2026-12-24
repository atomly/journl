import { editorColor as color } from "./colors";

/** Only says what a person chose, so a block can have its own look. */
export const textStyle = (props: Record<string, unknown> | null) => {
  const styles = [`text-align:${props?.textAlignment ?? "left"}`];
  if (props?.textColor && props.textColor !== "default")
    styles.push(`color:${color(props.textColor)}`);
  if (props?.backgroundColor && props.backgroundColor !== "default")
    styles.push(`background-color:${color(props.backgroundColor, true)}`);
  return styles.join(";");
};
export const parseAttrs = (element: HTMLElement) => {
  const value = element.getAttribute("data-better-editor-attrs");
  return value ? JSON.parse(value) : null;
};
export const htmlAttrs = (attrs: Record<string, unknown>) => ({
  "data-better-editor-attrs": JSON.stringify(attrs),
});

export const propsAttribute = () => ({
  props: { default: null, rendered: false },
});
