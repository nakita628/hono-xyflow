import type {
  Connection,
  CoordinateExtent,
  Dimensions,
  Edge,
  EdgeChange,
  EdgeSelectionChange,
  InternalNode,
  Node,
  NodeChange,
  NodeDimensionChange,
  NodePositionChange,
  NodeSelectionChange,
  Rect,
  Viewport,
  XYPosition,
} from '../types/index.js';

export * from './paths.js';

export const clamp = (value: number, min = 0, max = 1) =>
  Math.min(Math.max(value, min), max);

/** Joins class names, dropping the empty ones. */
export const cx = (...classes: (string | false | null | undefined)[]) =>
  classes.filter(Boolean).join(' ');

/** The position moved to the nearest point of the grid. */
export const snapPosition = (
  position: XYPosition,
  [gridX, gridY]: [number, number] = [1, 1]
): XYPosition => ({
  x: gridX * Math.round(position.x / gridX),
  y: gridY * Math.round(position.y / gridY),
});

const NO_SIZE: Dimensions = { width: 0, height: 0 };

/** The position kept inside an extent, for something of the given size. */
export const clampPosition = (
  position: XYPosition,
  extent: CoordinateExtent,
  size: Dimensions = NO_SIZE
): XYPosition => ({
  x: clamp(
    position.x,
    extent[0][0],
    Math.max(extent[0][0], extent[1][0] - size.width)
  ),
  y: clamp(
    position.y,
    extent[0][1],
    Math.max(extent[0][1], extent[1][1] - size.height)
  ),
});

/** The size of a node: as measured, else as set, else as assumed with `initialWidth` and `initialHeight`. */
export const getNodeDimensions = (
  node: Node
): { width: number; height: number } => ({
  width: node.measured?.width ?? node.width ?? node.initialWidth ?? 0,
  height: node.measured?.height ?? node.height ?? node.initialHeight ?? 0,
});

export const isNode = (element: unknown): element is Node =>
  typeof element === 'object' &&
  element !== null &&
  'id' in element &&
  'position' in element &&
  !('source' in element);

export const isEdge = (element: unknown): element is Edge =>
  typeof element === 'object' &&
  element !== null &&
  'id' in element &&
  'source' in element &&
  'target' in element;

// ---------------------------------------------------------------------------
// Changes

type ItemChange<Item> =
  | { type: 'add'; item: Item; index?: number }
  | { type: 'replace'; id: string; item: Item }
  | { type: 'remove'; id: string };

function applyChanges<
  Item extends { id: string },
  Update extends { id: string },
>(
  changes: readonly (ItemChange<Item> | Update)[],
  items: Item[],
  isUpdate: (change: ItemChange<Item> | Update) => change is Update,
  update: (item: Item, change: Update) => Item
): Item[] {
  if (changes.length === 0) {
    return items;
  }
  const byId = new Map<
    string,
    (Exclude<ItemChange<Item>, { type: 'add' }> | Update)[]
  >();
  const additions: { item: Item; index?: number }[] = [];
  for (const change of changes) {
    if (!isUpdate(change) && change.type === 'add') {
      additions.push(change);
    } else {
      const list = byId.get(change.id);
      if (list) {
        list.push(change);
      } else {
        byId.set(change.id, [change]);
      }
    }
  }

  const next: Item[] = [];
  for (const item of items) {
    const itemChanges = byId.get(item.id);
    if (!itemChanges) {
      // untouched items keep their identity, so components that depend on them do not render again
      next.push(item);
      continue;
    }
    let current: Item | undefined = item;
    for (const change of itemChanges) {
      if (isUpdate(change)) {
        current = update(current, change);
      } else if (change.type === 'replace') {
        current = change.item;
      } else {
        current = undefined;
        break;
      }
    }
    if (current) {
      next.push(current);
    }
  }
  for (const { item, index } of additions) {
    if (index === undefined) {
      next.push(item);
    } else {
      next.splice(index, 0, item);
    }
  }
  return next;
}

type NodeUpdate =
  | NodeDimensionChange
  | NodePositionChange
  | NodeSelectionChange;

const isNodeUpdate = <NodeType extends Node>(
  change: NodeChange<NodeType>
): change is NodeUpdate =>
  change.type === 'select' ||
  change.type === 'position' ||
  change.type === 'dimensions';

const isEdgeUpdate = <EdgeType extends Edge>(
  change: EdgeChange<EdgeType>
): change is EdgeSelectionChange => change.type === 'select';

/**
 * Applies the changes the flow reports through `onNodesChange` to your nodes. Nodes that did not change are kept as they are.
 *
 * @example
 * const onNodesChange = (changes) => setNodes((nodes) => applyNodeChanges(changes, nodes))
 */
export function applyNodeChanges<NodeType extends Node = Node>(
  changes: NodeChange<NodeType>[],
  nodes: NodeType[]
): NodeType[] {
  return applyChanges(changes, nodes, isNodeUpdate, (node, change) => {
    if (change.type === 'select') {
      return node.selected === change.selected
        ? node
        : { ...node, selected: change.selected };
    }
    const next = { ...node };
    if (change.type === 'position') {
      if (change.position !== undefined) {
        next.position = change.position;
      }
      if (change.dragging !== undefined) {
        next.dragging = change.dragging;
      }
      return next;
    }
    if (change.dimensions !== undefined) {
      next.measured = { ...change.dimensions };
      // a resize by the user sets the size; a measurement only records it
      if (change.setAttributes === true) {
        next.width = change.dimensions.width;
        next.height = change.dimensions.height;
      }
    }
    return next;
  });
}

/**
 * Applies the changes the flow reports through `onEdgesChange` to your edges.
 *
 * @example
 * const onEdgesChange = (changes) => setEdges((edges) => applyEdgeChanges(changes, edges))
 */
export function applyEdgeChanges<EdgeType extends Edge = Edge>(
  changes: EdgeChange<EdgeType>[],
  edges: EdgeType[]
): EdgeType[] {
  return applyChanges(changes, edges, isEdgeUpdate, (edge, change) =>
    edge.selected === change.selected
      ? edge
      : { ...edge, selected: change.selected }
  );
}

/** The changes that turn `previous` into `next`: what `setNodes` and `setEdges` report. */
export function getElementsDiffChanges<Item extends { id: string }>(
  next: Item[],
  previous: Item[]
): (
  | { type: 'add'; item: Item; index: number }
  | { type: 'replace'; id: string; item: Item }
  | { type: 'remove'; id: string }
)[] {
  const changes: ReturnType<typeof getElementsDiffChanges<Item>> = [];
  const previousById = new Map(previous.map((item) => [item.id, item]));
  const nextIds = new Set<string>();
  for (const [index, item] of next.entries()) {
    nextIds.add(item.id);
    const before = previousById.get(item.id);
    if (!before) {
      changes.push({ type: 'add', item, index });
    } else if (before !== item) {
      changes.push({ type: 'replace', id: item.id, item });
    }
  }
  for (const item of previous) {
    if (!nextIds.has(item.id)) {
      changes.push({ type: 'remove', id: item.id });
    }
  }
  return changes;
}

// ---------------------------------------------------------------------------
// Graph

const edgeId = ({
  source,
  sourceHandle,
  target,
  targetHandle,
}: Connection | Edge) =>
  `xy-edge__${source}${sourceHandle ?? ''}-${target}${targetHandle ?? ''}`;

/** No handle id, an empty one and `null` all name the only handle of a side. */
const handleKey = (handle: string | null | undefined) =>
  handle === undefined || handle === '' ? null : handle;

/**
 * Adds an edge for a connection, unless the same two handles are connected already.
 *
 * @example
 * const onConnect = (connection) => setEdges((edges) => addEdge(connection, edges))
 */
export function addEdge<EdgeType extends Edge = Edge>(
  edgeParams: EdgeType | Connection,
  edges: EdgeType[]
): EdgeType[] {
  if (edgeParams.source === '' || edgeParams.target === '') {
    return edges;
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- as in React Flow: a connection becomes an edge of the caller's type, which a connection can only satisfy when that type asks for nothing more
  const edge = (
    isEdge(edgeParams)
      ? { ...edgeParams }
      : { ...edgeParams, id: edgeId(edgeParams) }
  ) as EdgeType;
  const exists = edges.some(
    (other) =>
      other.source === edge.source &&
      other.target === edge.target &&
      handleKey(other.sourceHandle) === handleKey(edge.sourceHandle) &&
      handleKey(other.targetHandle) === handleKey(edge.targetHandle)
  );
  if (exists) {
    return edges;
  }
  if (edge.sourceHandle === null) {
    delete edge.sourceHandle;
  }
  if (edge.targetHandle === null) {
    delete edge.targetHandle;
  }
  return [...edges, edge];
}

/**
 * Moves an edge to the handles of a new connection: what to do in `onReconnect`.
 *
 * @example
 * const onReconnect = (oldEdge, connection) => setEdges((edges) => reconnectEdge(oldEdge, connection, edges))
 */
export function reconnectEdge<EdgeType extends Edge = Edge>(
  oldEdge: EdgeType,
  newConnection: Connection,
  edges: EdgeType[],
  options: { shouldReplaceId?: boolean } = {}
): EdgeType[] {
  if (
    newConnection.source === '' ||
    newConnection.target === '' ||
    !edges.some((edge) => edge.id === oldEdge.id)
  ) {
    return edges;
  }
  const {
    id: _id,
    sourceHandle: _sourceHandle,
    targetHandle: _targetHandle,
    ...rest
  } = oldEdge;
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- the old edge with other ends is still an edge of its type; the spread has lost that
  const edge = {
    ...rest,
    id: options.shouldReplaceId === false ? oldEdge.id : edgeId(newConnection),
    source: newConnection.source,
    target: newConnection.target,
    ...(newConnection.sourceHandle === null
      ? {}
      : { sourceHandle: newConnection.sourceHandle }),
    ...(newConnection.targetHandle === null
      ? {}
      : { targetHandle: newConnection.targetHandle }),
  } as EdgeType;
  return [...edges.filter((other) => other.id !== oldEdge.id), edge];
}

/** The nodes that have an edge to `node`. */
export function getIncomers<NodeType extends Node = Node>(
  node: { id: string },
  nodes: NodeType[],
  edges: Edge[]
): NodeType[] {
  const ids = new Set(
    edges.filter((edge) => edge.target === node.id).map((edge) => edge.source)
  );
  return nodes.filter((other) => ids.has(other.id));
}

/** The nodes that `node` has an edge to. */
export function getOutgoers<NodeType extends Node = Node>(
  node: { id: string },
  nodes: NodeType[],
  edges: Edge[]
): NodeType[] {
  const ids = new Set(
    edges.filter((edge) => edge.source === node.id).map((edge) => edge.target)
  );
  return nodes.filter((other) => ids.has(other.id));
}

/** The edges that start or end at one of the nodes. */
export function getConnectedEdges<EdgeType extends Edge = Edge>(
  nodes: { id: string }[],
  edges: EdgeType[]
): EdgeType[] {
  const ids = new Set(nodes.map((node) => node.id));
  return edges.filter((edge) => ids.has(edge.source) || ids.has(edge.target));
}

// ---------------------------------------------------------------------------
// Geometry

const union = (a: Rect | undefined, b: Rect): Rect => {
  if (!a) {
    return b;
  }
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

export const getBoundsOfRects = (a: Rect, b: Rect): Rect => union(a, b);

/** The area two rectangles share. */
export const getOverlappingArea = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** The rectangle around internal nodes: their position in the flow, whatever their parent. */
export function getInternalNodesBounds(nodes: Iterable<InternalNode>): Rect {
  let bounds: Rect | undefined;
  for (const { positionAbsolute, width, height } of nodes) {
    bounds = union(bounds, { ...positionAbsolute, width, height });
  }
  return bounds ?? { x: 0, y: 0, width: 0, height: 0 };
}

/**
 * The rectangle around nodes. It reads `position` as it is, so for nodes with a parent use `useReactFlow().getNodesBounds`.
 */
export function getNodesBounds(nodes: Node[]): Rect {
  let bounds: Rect | undefined;
  for (const node of nodes) {
    bounds = union(bounds, { ...node.position, ...getNodeDimensions(node) });
  }
  return bounds ?? { x: 0, y: 0, width: 0, height: 0 };
}

/**
 * The viewport that shows the bounds in a view of the given size.
 *
 * @example
 * const viewport = getViewportForBounds(getNodesBounds(nodes), 1024, 768, 0.5, 2, 0.1)
 */
export function getViewportForBounds(
  bounds: Rect,
  width: number,
  height: number,
  minZoom: number,
  maxZoom: number,
  padding = 0.1
): Viewport {
  const xZoom = width / (bounds.width * (1 + padding));
  const yZoom = height / (bounds.height * (1 + padding));
  const zoom = clamp(Math.min(xZoom, yZoom), minZoom, maxZoom);
  return {
    x: width / 2 - (bounds.x + bounds.width / 2) * zoom,
    y: height / 2 - (bounds.y + bounds.height / 2) * zoom,
    zoom: Number.isFinite(zoom) ? zoom : clamp(1, minZoom, maxZoom),
  };
}

/** The viewport kept inside an extent of the flow, for a view of the given size. */
export function clampViewport(
  viewport: Viewport,
  extent: CoordinateExtent,
  width: number,
  height: number
): Viewport {
  const { zoom } = viewport;
  return {
    // the left of the view cannot go left of the extent, nor its right beyond it
    x: clamp(viewport.x, width - extent[1][0] * zoom, -extent[0][0] * zoom),
    y: clamp(viewport.y, height - extent[1][1] * zoom, -extent[0][1] * zoom),
    zoom,
  };
}

/** A point of the view, in flow coordinates. */
export const pointToFlow = (
  { x, y }: XYPosition,
  viewport: Viewport
): XYPosition => ({
  x: (x - viewport.x) / viewport.zoom,
  y: (y - viewport.y) / viewport.zoom,
});

/** A point of the flow, in the coordinates of the view. */
export const pointToView = (
  { x, y }: XYPosition,
  viewport: Viewport
): XYPosition => ({
  x: x * viewport.zoom + viewport.x,
  y: y * viewport.zoom + viewport.y,
});
