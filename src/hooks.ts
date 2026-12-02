import { useCallback, useState } from 'hono/jsx';
import { useFlowSelector, useFlowStore } from './helper/store.js';
import { applyEdgeChanges, applyNodeChanges } from './utils/index.js';
import type { FlowState } from './helper/store.js';
import type { FlowInstance } from './types/flow.js';
import type {
  ConnectionState,
  Edge,
  InternalNode,
  Node,
  OnEdgesChange,
  OnNodesChange,
  Viewport,
} from './types/index.js';

type SetState<Value> = (value: Value | ((previous: Value) => Value)) => void;

/**
 * The state of the nodes, and the `onNodesChange` that keeps it up to date.
 *
 * @example
 * const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes)
 * <Flow nodes={nodes} onNodesChange={onNodesChange} />
 */
export function useNodesState<NodeType extends Node = Node>(
  initialNodes: NodeType[]
): [
  nodes: NodeType[],
  setNodes: SetState<NodeType[]>,
  onNodesChange: OnNodesChange<NodeType>,
] {
  const [nodes, setNodes] = useState(initialNodes);
  const onNodesChange: OnNodesChange<NodeType> = useCallback((changes) => {
    setNodes((current) => applyNodeChanges(changes, current));
  }, []);
  return [nodes, setNodes, onNodesChange];
}

/**
 * The state of the edges, and the `onEdgesChange` that keeps it up to date.
 *
 * @example
 * const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)
 */
export function useEdgesState<EdgeType extends Edge = Edge>(
  initialEdges: EdgeType[]
): [
  edges: EdgeType[],
  setEdges: SetState<EdgeType[]>,
  onEdgesChange: OnEdgesChange<EdgeType>,
] {
  const [edges, setEdges] = useState(initialEdges);
  const onEdgesChange: OnEdgesChange<EdgeType> = useCallback((changes) => {
    setEdges((current) => applyEdgeChanges(changes, current));
  }, []);
  return [edges, setEdges, onEdgesChange];
}

/**
 * The functions to read and change the flow: `fitView`, `zoomIn`, `setNodes`, `screenToFlowPosition`, ...
 * It does not render the component again when the flow changes; use `useNodes`, `useViewport` or `useStore` for that.
 *
 * @example
 * const { fitView, screenToFlowPosition } = useReactFlow()
 */
export function useReactFlow<
  NodeType extends Node = Node,
  EdgeType extends Edge = Edge,
>(): FlowInstance<NodeType, EdgeType> {
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- the store keeps the base types; the caller names the types it gave the flow, as in React Flow
  return useFlowStore().instance as unknown as FlowInstance<NodeType, EdgeType>;
}

/**
 * Selects from the state of the flow; the component renders again when the selection changes.
 *
 * @example
 * const selectedCount = useStore((state) => state.nodes.filter((node) => node.selected).length)
 */
export function useStore<Selected>(
  selector: (state: FlowState) => Selected,
  equalityFn?: (a: Selected, b: Selected) => boolean
): Selected {
  return useFlowSelector(useFlowStore(), selector, equalityFn);
}

/** The store itself, to read the state in an event handler without subscribing: `useStoreApi().getState()`. */
export function useStoreApi() {
  const store = useFlowStore();
  return {
    getState: store.get,
    subscribe: store.subscribe,
    setState: (partial: Partial<FlowState>) => {
      store.set(partial);
    },
  };
}

/** The nodes. The component renders again on every change of a node, a drag included. */
export const useNodes = <NodeType extends Node = Node>() =>
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- the store keeps the base types; the caller names the types it gave the flow, as in React Flow
  useStore((state) => state.nodes) as NodeType[];

/** The edges. */
export const useEdges = <EdgeType extends Edge = Edge>() =>
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- the store keeps the base types; the caller names the types it gave the flow, as in React Flow
  useStore((state) => state.edges) as EdgeType[];

/** The pan and the zoom. The component renders again while the view moves. */
export const useViewport = (): Viewport => useStore((state) => state.viewport);

/** The connection being dragged, or `null`. */
export const useConnection = (): ConnectionState | null =>
  useStore((state) => state.connection);

/** A node with its size and its position in the flow. */
export const useInternalNode = <NodeType extends Node = Node>(id: string) =>
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- the store keeps the base types; the caller names the types it gave the flow, as in React Flow
  useStore((state) => state.nodeLookup.get(id)) as
    | InternalNode<NodeType>
    | undefined;

const sameItems = <Item>(a: Item[], b: Item[]) =>
  a.length === b.length && a.every((item, index) => item === b[index]);

/**
 * The `data` of other nodes, for a node that computes from what it is connected to.
 *
 * @example
 * const sources = useNodesData(connections.map((connection) => connection.source))
 */
export function useNodesData<NodeType extends Node = Node>(
  ids: string[]
): Pick<NodeType, 'id' | 'type' | 'data'>[] {
  const nodes = useStore(
    (state) =>
      ids
        .map((id) => state.nodeLookup.get(id)?.node)
        .filter((node): node is Node => node !== undefined),
    sameItems
  );
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the store keeps the base types; the caller names the types it gave the flow, as in React Flow
  return nodes.map((node) => ({
    id: node.id,
    type: node.type,
    data: node.data,
  })) as Pick<NodeType, 'id' | 'type' | 'data'>[];
}

/**
 * The edges attached to a node, or to one of its handles.
 *
 * @example
 * const incoming = useNodeConnections({ id, handleType: 'target' })
 */
export function useNodeConnections({
  id,
  handleType,
  handleId,
}: {
  id: string;
  handleType?: 'source' | 'target';
  handleId?: string;
}): {
  edgeId: string;
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
}[] {
  const edges = useStore(
    (state) =>
      state.edges.filter((edge) => {
        const asSource =
          edge.source === id &&
          (handleId === undefined || (edge.sourceHandle ?? null) === handleId);
        const asTarget =
          edge.target === id &&
          (handleId === undefined || (edge.targetHandle ?? null) === handleId);
        if (handleType === 'source') {
          return asSource;
        }
        return handleType === 'target' ? asTarget : asSource || asTarget;
      }),
    sameItems
  );
  return edges.map((edge) => ({
    edgeId: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle ?? null,
    targetHandle: edge.targetHandle ?? null,
  }));
}

/**
 * Returns the function to call after adding, removing or moving the handles of a node: the edges are then drawn from their new place.
 *
 * @example
 * const updateNodeInternals = useUpdateNodeInternals()
 * useLayoutEffect(() => updateNodeInternals(id), [handleCount])
 */
export function useUpdateNodeInternals(): (id: string | string[]) => void {
  return useFlowStore().updateNodeInternals;
}

/** Whether every node has been measured: layouts that need the sizes can run then. */
export const useNodesInitialized = (): boolean =>
  useStore(
    (state) =>
      state.nodes.length > 0 &&
      state.nodes.every(
        (node) =>
          node.hidden === true ||
          (state.nodeLookup.get(node.id)?.width ?? 0) > 0
      )
  );
