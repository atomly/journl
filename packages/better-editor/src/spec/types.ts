import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { BlockList, HtmlFormat, MarkdownFormat } from "./formats";

export type ContentKind = "inline" | "text" | "none" | "table";
export type Fallback = { text: string; href?: string };
/**
 * An icon as plain data, in the format of `@lucide/icons`. The server reads
 * definitions too, so they cannot hold a component.
 */
export type BlockIcon = {
  readonly name: string;
  readonly node: [tag: string, attributes: Record<string, string | number>][];
};
/** One way to add a block, or to turn another block into it. */
export type BlockMenuEntry<Props = unknown> = {
  readonly title: string;
  /** Entries with the same group are listed together, under this heading. */
  readonly group: string;
  readonly icon?: BlockIcon;
  /** Other words that find it. */
  readonly keywords?: readonly string[];
  /** Leave it out of the `/` menu until something is typed after the `/`. */
  readonly onlyWhenTyped?: boolean;
  /** What the new block starts with. */
  readonly props?: Props;
  /** What to type at the start of a line for the same block. Menus show it. */
  readonly shortcut?: string;
};
/**
 * What a block says about keys. All of it is optional: a block that says
 * nothing splits, joins the line above it, and is copied.
 */
export type BlockKeys<Props = Record<string, unknown>> = {
  /**
   * Enter at the end. `"text"` goes on with ordinary text, which takes over the
   * blocks inside. `"text below"` leaves them where they are. `"text inside"`
   * adds the line in front of them.
   */
  enterAtEnd?: "text" | "text below" | "text inside";
  /** Enter in an empty one moves it out, or makes it ordinary text. */
  enterWhenEmpty?: "leave";
  /** Backspace at the start. */
  backspaceAtStart?: "become text" | "move out";
  /** Enter on an empty last line inside it moves that line out. */
  emptyLastLineInside?: "leave";
  /** Mod+Enter changes these properties. */
  modEnter?: Partial<Props>;
  /** Properties that the next one doesn't take over, such as a tick. */
  notCopied?: readonly (keyof Props & string)[];
};
/** What a block knows about itself in an open note. */
export type BlockNow = {
  /** Whether the blocks inside it show. */
  open: boolean;
};
export type NodeDefinition = {
  readonly kind: "block" | "inline";
  readonly name: string;
  readonly props: StandardSchemaV1;
  readonly content: ContentKind;
  readonly default?: boolean;
  readonly optionalProps?: boolean;
  readonly keys?: (props: unknown, now: BlockNow) => BlockKeys;
  readonly fallback?: (input: unknown) => Fallback;
  /** What the menus of the editor offer for it. */
  readonly menu?: readonly BlockMenuEntry[];
  /** Set it if neighbours of this kind are the items of one list. */
  readonly list?: BlockList;
  /** How it is written as Markdown, and which Markdown makes it. */
  readonly markdown?: MarkdownFormat;
  /** How it is written as HTML for other programs. */
  readonly html?: HtmlFormat;
  // These run for every block while someone types. They get the properties of
  // an open document, which were checked when it was read.
  /** What to write in it while it is empty. */
  placeholder?(props: unknown): string;
  /** Its level in the outline of a document, or nothing if it is not a heading. */
  outline?(props: unknown): number | undefined;
  /** Whether it has an arrow that hides the blocks inside it. */
  collapsible?(props: unknown): boolean;
};
export type MarkDefinition = {
  readonly kind: "mark";
  readonly name: string;
  readonly value: "boolean" | "string" | "link";
};
export type Definition = NodeDefinition | MarkDefinition;
export type DocumentDefinition = readonly Definition[];
type OfKind<
  D extends DocumentDefinition,
  K extends Definition["kind"],
> = Extract<D[number], { kind: K }>;
type Props<N extends NodeDefinition> = StandardSchemaV1.InferOutput<N["props"]>;
type Styles<D extends DocumentDefinition> = {
  [M in OfKind<D, "mark"> as M["value"] extends "link"
    ? never
    : M["name"]]?: M["value"] extends "string" ? string : boolean;
};
type TextOf<D extends DocumentDefinition> = {
  type: "text";
  text: string;
  styles: Styles<D>;
};
type AtomOf<N> = N extends NodeDefinition
  ? { type: N["name"]; props: Props<N> }
  : never;
export type InlineOf<D extends DocumentDefinition> =
  | string
  | TextOf<D>
  | AtomOf<OfKind<D, "inline">>
  | ("link" extends OfKind<D, "mark">["name"]
      ? { type: "link"; href: string; content: string | TextOf<D>[] }
      : never);
type Rich<D extends DocumentDefinition> = string | InlineOf<D>[];
export type TableOf<D extends DocumentDefinition> = {
  type: "tableContent";
  columnWidths?: (number | undefined)[];
  headerRows?: number;
  headerCols?: number;
  rows: {
    cells: {
      type: "tableCell";
      content?: Rich<D>;
      props?: {
        colspan?: number;
        rowspan?: number;
        textAlignment?: "left" | "center" | "right" | "justify";
        textColor?: string;
        backgroundColor?: string;
      };
    }[];
  }[];
};
type BodyOf<D extends DocumentDefinition, N> = N extends NodeDefinition
  ? { type: N["name"] } & (true extends N["optionalProps"]
      ? { props?: Props<N> }
      : { props: Props<N> }) &
      (N["content"] extends "none"
        ? { content?: never }
        : N["content"] extends "table"
          ? { content?: TableOf<D> }
          : N["content"] extends "text"
            ? {
                content?:
                  | string
                  | (
                      | string
                      | {
                          type: "text";
                          text: string;
                          styles: Record<string, never>;
                        }
                    )[];
              }
            : { content?: Rich<D> })
  : never;
export type DataOf<D extends DocumentDefinition> = BodyOf<
  D,
  OfKind<D, "block">
>;
export type BlockOf<D extends DocumentDefinition> = DataOf<D> & {
  id: string;
  children?: BlockOf<D>[];
};
export type DocumentOf<D extends DocumentDefinition> = BlockOf<D>[];
type Position = { parentId: string | null; afterId: string | null };
export type OperationOf<D extends DocumentDefinition> =
  | ({ type: "insert"; block: BlockOf<D> } & Position)
  | ({ type: "move"; id: string } & Position)
  | { type: "remove"; id: string }
  | { type: "update"; id: string; data: DataOf<D> };
