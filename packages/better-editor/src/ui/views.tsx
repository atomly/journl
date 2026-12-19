"use client";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import {
  memo,
  type ReactNode,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import type { DocumentDefinition, NodeDefinition } from "../spec/types";
import { validateProps } from "../spec/validate";
import { type MountedNode, nodeViewStore } from "./node-view-store";

export type { MountedNode } from "./node-view-store";

type ViewOf<N> = N extends NodeDefinition
  ? MountedNode & {
      type: N["name"];
      props: StandardSchemaV1.InferOutput<N["props"]>;
    }
  : never;

export function useNodeViews<const D extends DocumentDefinition>(
  definitions: D,
) {
  return useMemo(() => {
    const nodes = definitions.filter((node) => node.kind !== "mark");
    const store = nodeViewStore(nodes.map((node) => node.name));
    function describe(view: MountedNode): ViewOf<D[number]>;
    function describe(view: MountedNode): unknown {
      const type = view.node.type.name;
      const node = nodes.find((item) => item.name === type);
      if (!node) throw new Error(`Unregistered view: ${type}`);
      return {
        ...view,
        props: validateProps(node.props, view.node.attrs.props ?? {}, type),
        type,
      };
    }
    return { ...store, describe };
  }, [definitions]);
}

type Store = ReturnType<typeof nodeViewStore>;
const empty: readonly number[] = [];
export function NodeViews<V extends MountedNode>({
  store,
  children,
}: {
  store: Store & { describe(view: MountedNode): V };
  children: (node: V) => ReactNode;
}) {
  const ids = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    () => empty,
  );
  const render = useCallback(
    (view: MountedNode) => children(store.describe(view)),
    [children, store],
  );
  return ids.map((id) => (
    <Portal key={id} id={id} store={store} render={render} />
  ));
}
const Portal = memo(function Portal({
  store,
  id,
  render,
}: {
  store: Store;
  id: number;
  render: (node: MountedNode) => ReactNode;
}) {
  const subscribe = useCallback(
    (listener: () => void) => store.subscribeView(id, listener),
    [store, id],
  );
  const snapshot = useCallback(() => store.getView(id), [store, id]);
  const view = useSyncExternalStore(subscribe, snapshot, () => undefined);
  return view ? createPortal(render(view), view.dom, id) : null;
});
