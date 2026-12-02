import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'hono/jsx';
import { watchKeyPress } from './helper/keys.js';
import type { KeyCode, KeyPressOptions } from './helper/keys.js';
import { useFlowSelector, useFlowStore } from './helper/store.js';
import { applyEdgeChanges, applyNodeChanges } from './utils/index.js';
import type { FlowState } from './helper/store.js';
import type { FlowInstance } from './types/flow.js';
import type {
  ConnectionState,
  EdgeChange,
  NodeChange,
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

/**
 * Whether a key, or a combination of keys, is held: `'Shift'`, `['a', 'Control+b']`. Typing in a field does not count.
 *
 * @example
 * const spacePressed = useKeyPress('Space')
 */
export function useKeyPress(
  keyCode: KeyCode | null = null,
  options: KeyPressOptions = {}
): boolean {
  const [pressed, setPressed] = useState(false);
  // read when a key goes down, so that a key code built while rendering does not listen again every time
  const keyCodeRef = useRef(keyCode);
  useLayoutEffect(() => {
    keyCodeRef.current = keyCode;
  });
  const { target, actInsideInputWithModifier, preventDefault } = options;
  useLayoutEffect(
    () =>
      watchKeyPress(
        () => keyCodeRef.current,
        {
          ...(target === undefined ? {} : { target }),
          ...(actInsideInputWithModifier === undefined
            ? {}
            : { actInsideInputWithModifier }),
          ...(preventDefault === undefined ? {} : { preventDefault }),
        },
        setPressed
      ),
    [target, actInsideInputWithModifier, preventDefault]
  );
  return pressed;
}

/** One node, by its id. The component renders again when that node changes. */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the caller names the type of its nodes
export const useNode = <NodeType extends Node = Node>(id: string) =>
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- the store keeps the base types; the caller names the types it gave the flow
  useStore((state) => state.nodeLookup.get(id)?.node) as NodeType | undefined;

/** One edge, by its id. */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the caller names the type of its edges
export const useEdge = <EdgeType extends Edge = Edge>(id: string) =>
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- see `useNode`
  useStore((state) => state.edges.find((edge) => edge.id === id)) as
    | EdgeType
    | undefined;

/** The nodes with their sizes and their positions in the flow. */
export const useInternalNodes = <NodeType extends Node = Node>() => {
  const lookup = useStore((state) => state.nodeLookup);
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- see `useNode`
  return [...lookup.values()] as InternalNode<NodeType>[];
};

export type UseOnViewportChangeOptions = {
  onStart?: (viewport: Viewport) => void;
  onChange?: (viewport: Viewport) => void;
  onEnd?: (viewport: Viewport) => void;
};

/**
 * Calls back when the view starts to move, moves, and stops.
 *
 * @example
 * useOnViewportChange({ onEnd: (viewport) => save(viewport) })
 */
export function useOnViewportChange({
  onStart,
  onChange,
  onEnd,
}: UseOnViewportChangeOptions) {
  const store = useFlowStore();
  useLayoutEffect(() => {
    const listener = {
      ...(onStart ? { onStart } : {}),
      ...(onChange ? { onChange } : {}),
      ...(onEnd ? { onEnd } : {}),
    };
    store.viewportListeners.add(listener);
    return () => {
      store.viewportListeners.delete(listener);
    };
  }, [store, onStart, onChange, onEnd]);
}

export type UseOnSelectionChangeOptions<
  NodeType extends Node = Node,
  EdgeType extends Edge = Edge,
> = {
  onChange: (selection: { nodes: NodeType[]; edges: EdgeType[] }) => void;
};

/**
 * Calls back when the selection changes. Keep `onChange` the same function between renders (`useCallback`).
 *
 * @example
 * useOnSelectionChange({ onChange: useCallback(({ nodes }) => setSelected(nodes), []) })
 */
export function useOnSelectionChange<
  NodeType extends Node = Node,
  EdgeType extends Edge = Edge,
>({ onChange }: UseOnSelectionChangeOptions<NodeType, EdgeType>) {
  const store = useFlowStore();
  useLayoutEffect(() => {
    // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- see `useNode`
    const listener = onChange as unknown as (selection: {
      nodes: Node[];
      edges: Edge[];
    }) => void;
    store.selectionListeners.add(listener);
    return () => {
      store.selectionListeners.delete(listener);
    };
  }, [store, onChange]);
}

/**
 * Passes every change of the nodes through a function before it is applied and reported: to refuse or to alter some.
 * Keep the function the same between renders (`useCallback`).
 *
 * @example
 * experimental_useOnNodesChangeMiddleware(
 *   useCallback((changes) => changes.filter((change) => change.type !== 'remove'), [])
 * )
 */
export function useOnNodesChangeMiddleware(
  middleware: (changes: NodeChange[]) => NodeChange[]
) {
  const store = useFlowStore();
  useLayoutEffect(() => {
    store.nodeChangeMiddleware.add(middleware);
    return () => {
      store.nodeChangeMiddleware.delete(middleware);
    };
  }, [store, middleware]);
}

/** The same for the changes of the edges. */
export function useOnEdgesChangeMiddleware(
  middleware: (changes: EdgeChange[]) => EdgeChange[]
) {
  const store = useFlowStore();
  useLayoutEffect(() => {
    store.edgeChangeMiddleware.add(middleware);
    return () => {
      store.edgeChangeMiddleware.delete(middleware);
    };
  }, [store, middleware]);
}

const identity = <Value>(value: Value) => value;

/** The whole state of the flow, or what a selector takes from it. `useStore` under the name of the settings. */
export function useOptionsStore(): FlowState;
export function useOptionsStore<Selected>(
  selector: (state: FlowState) => Selected
): Selected;
export function useOptionsStore(
  selector: (state: FlowState) => unknown = identity
) {
  return useFlowSelector(useFlowStore(), selector);
}

export type ViewportStore = {
  paneDragging: boolean;
  /** `[x, y, zoom]` */
  transform: [number, number, number];
  width: number;
  height: number;
};
export type ConnectionStore = {
  connection: ConnectionState | null;
  connectionClickStartHandle: FlowState['clickConnectStart'];
};
export type NodesStore<NodeType extends Node = Node> = {
  nodes: NodeType[];
  nodeLookup: Map<string, InternalNode<NodeType>>;
  nodesInitialized: boolean;
};
export type EdgesStore<EdgeType extends Edge = Edge> = {
  edges: EdgeType[];
  edgeLookup: Map<string, EdgeType>;
};
export type SelectionStore = {
  userSelectionRect: FlowState['selectionRect'];
};

const sameTransform = (a: ViewportStore, b: ViewportStore) =>
  a.paneDragging === b.paneDragging &&
  a.width === b.width &&
  a.height === b.height &&
  a.transform.every((value, index) => value === b.transform[index]);

const sameValues = <Slice extends Record<string, unknown>>(
  a: Slice,
  b: Slice
) => Object.keys(a).every((name) => Object.is(a[name], b[name]));

const initialized = (state: FlowState) =>
  state.nodes.length > 0 &&
  [...state.nodeLookup.values()].every(
    (internal) => internal.width > 0 && internal.height > 0
  );

/** One part of the state of the flow, kept the same object while nothing in it changes. */
function useSlice<Slice>(
  slice: (state: FlowState) => Slice,
  same: (a: Slice, b: Slice) => boolean,
  selector: (state: Slice) => unknown
) {
  const store = useFlowStore();
  const lastRef = useRef<Slice | undefined>(undefined);
  return useFlowSelector(store, (state) => {
    const next = slice(state);
    const last = lastRef.current;
    const kept = last !== undefined && same(last, next) ? last : next;
    lastRef.current = kept;
    return selector(kept);
  });
}

const viewportSlice = (state: FlowState): ViewportStore => ({
  paneDragging: state.paneDragging,
  transform: [state.viewport.x, state.viewport.y, state.viewport.zoom],
  width: state.width,
  height: state.height,
});

/** The view: its transform, its size, and whether it is being dragged. */
export function useViewportStore(): ViewportStore;
export function useViewportStore<Selected>(
  selector: (state: ViewportStore) => Selected
): Selected;
export function useViewportStore(
  selector: (state: ViewportStore) => unknown = identity
) {
  return useSlice(viewportSlice, sameTransform, selector);
}

const connectionSlice = (state: FlowState): ConnectionStore => ({
  connection: state.connection,
  connectionClickStartHandle: state.clickConnectStart,
});

/** The connection being made. */
export function useConnectionStore(): ConnectionStore;
export function useConnectionStore<Selected>(
  selector: (state: ConnectionStore) => Selected
): Selected;
export function useConnectionStore(
  selector: (state: ConnectionStore) => unknown = identity
) {
  return useSlice(connectionSlice, sameValues, selector);
}

const nodesSlice = (state: FlowState): NodesStore => ({
  nodes: state.nodes,
  nodeLookup: state.nodeLookup,
  nodesInitialized: initialized(state),
});

/** The nodes, with their sizes and positions in the flow. */
export function useNodesStore(): NodesStore;
export function useNodesStore<Selected>(
  selector: (state: NodesStore) => Selected
): Selected;
export function useNodesStore(
  selector: (state: NodesStore) => unknown = identity
) {
  return useSlice(nodesSlice, sameValues, selector);
}

const edgeLookups = new WeakMap<Edge[], Map<string, Edge>>();
const edgesSlice = (state: FlowState): EdgesStore => {
  let edgeLookup = edgeLookups.get(state.edges);
  if (!edgeLookup) {
    edgeLookup = new Map(state.edges.map((edge) => [edge.id, edge]));
    edgeLookups.set(state.edges, edgeLookup);
  }
  return { edges: state.edges, edgeLookup };
};

/** The edges. */
export function useEdgesStore(): EdgesStore;
export function useEdgesStore<Selected>(
  selector: (state: EdgesStore) => Selected
): Selected;
export function useEdgesStore(
  selector: (state: EdgesStore) => unknown = identity
) {
  return useSlice(edgesSlice, sameValues, selector);
}

const selectionSlice = (state: FlowState): SelectionStore => ({
  userSelectionRect: state.selectionRect,
});

/** The selection box, while it is drawn. */
export function useSelectionStore(): SelectionStore;
export function useSelectionStore<Selected>(
  selector: (state: SelectionStore) => Selected
): Selected;
export function useSelectionStore(
  selector: (state: SelectionStore) => unknown = identity
) {
  return useSlice(selectionSlice, sameValues, selector);
}

type SliceApi<Slice> = {
  getState: () => Slice;
  subscribe: (listener: () => void) => () => void;
};

/**
 * The stores, to read the state in an event handler without subscribing.
 *
 * @example
 * const { nodesStore } = useReactFlowStoreApi()
 * const nodes = nodesStore.getState().nodes
 */
export function useReactFlowStoreApi() {
  const store = useFlowStore();
  return useMemo(() => {
    const api = <Slice>(
      slice: (state: FlowState) => Slice
    ): SliceApi<Slice> => ({
      getState: () => slice(store.get()),
      subscribe: store.subscribe,
    });
    return {
      optionsStore: {
        getState: store.get,
        subscribe: store.subscribe,
        setState: (partial: Partial<FlowState>) => {
          store.set(partial);
        },
      },
      viewportStore: api(viewportSlice),
      connectionStore: api(connectionSlice),
      nodesStore: api(nodesSlice),
      edgesStore: api(edgesSlice),
      selectionStore: api(selectionSlice),
    };
  }, [store]);
}

function shallow(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (
    typeof a !== 'object' ||
    a === null ||
    typeof b !== 'object' ||
    b === null
  ) {
    return false;
  }
  if (a instanceof Map && b instanceof Map) {
    return (
      a.size === b.size &&
      [...a].every(
        ([name, value]) => b.has(name) && Object.is(value, b.get(name))
      )
    );
  }
  if (a instanceof Set && b instanceof Set) {
    return a.size === b.size && [...a].every((value) => b.has(value));
  }
  const left = Object.entries(a);
  const right = new Map(Object.entries(b));
  return (
    left.length === right.size &&
    left.every(
      ([name, value]) => right.has(name) && Object.is(value, right.get(name))
    )
  );
}

/**
 * Wraps a selector that returns a new object or array every time: the last result is kept while its values are the same.
 *
 * @example
 * const { nodesDraggable, snapToGrid } = useOptionsStore(
 *   useShallow((state) => ({ nodesDraggable: state.props.nodesDraggable, snapToGrid: state.props.snapToGrid }))
 * )
 */
export function useShallow<State, Selected>(
  selector: (state: State) => Selected
): (state: State) => Selected {
  return useEqualSelector(selector, shallow);
}

/** The same, with a comparison of your own. */
export function useEqualSelector<State, Selected>(
  selector: (state: State) => Selected,
  isEqual: (a: Selected, b: Selected) => boolean
): (state: State) => Selected {
  const lastRef = useRef<{ value: Selected } | undefined>(undefined);
  return (state) => {
    const next = selector(state);
    const last = lastRef.current;
    if (last && isEqual(last.value, next)) {
      return last.value;
    }
    lastRef.current = { value: next };
    return next;
  };
}
