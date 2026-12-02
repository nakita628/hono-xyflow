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
  Padding,
  PaddingWithUnit,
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

/** A change names its element, or, when it adds one, carries it. */
type AnyChange = { type: string } & ({ id: string } | { item: { id: string } });
const idOf = (change: AnyChange) =>
  'id' in change ? change.id : change.item.id;

/**
 * The changes of one report, as `onNodesChange` and `onEdgesChange` get them. It is an array of the changes, and it
 * can be asked for those of one element or of one type, and applied.
 *
 * @example
 * const onNodesChange = (changes) => setNodes((nodes) => changes.applyTo(nodes))
 */
export class Changeset<
  Item extends { id: string },
  Change extends AnyChange,
> extends Array<Change> {
  /** What `filter`, `map` and the like return is a plain array. */
  static override get [Symbol.species]() {
    return Array;
  }

  /** Queues a change, or several. An element has one `add` change at most: a later one takes its place. */
  add(change: Change | Change[]) {
    for (const item of Array.isArray(change) ? change : [change]) {
      const existing =
        item.type === 'add'
          ? this.findIndex(
              (other) => other.type === 'add' && idOf(other) === idOf(item)
            )
          : -1;
      if (existing === -1) {
        this.push(item);
      } else {
        this[existing] = item;
      }
    }
  }

  /** Takes out one change: the same object that was added. */
  remove(change: Change) {
    const index = this.indexOf(change);
    if (index !== -1) {
      this.splice(index, 1);
    }
  }

  /** The changes of one element, without the one that adds it. */
  getForElement(id: string): Change[] {
    return this.filter(
      (change) => idOf(change) === id && change.type !== 'add'
    );
  }

  /** Takes out every change of one element. */
  removeForElement(id: string) {
    const kept = this.filter((change) => idOf(change) !== id);
    this.length = 0;
    this.push(...kept);
  }

  clear() {
    this.length = 0;
  }

  isEmpty() {
    return this.length === 0;
  }

  /** The changes of one type: `'position'`, `'select'`, ... */
  getByType<Type extends Change['type']>(
    type: Type
  ): Extract<Change, { type: Type }>[] {
    return this.filter(
      (change): change is Extract<Change, { type: Type }> =>
        change.type === type
    );
  }

  /** The changes as a plain array: those that add an element first. */
  toArray(): Change[] {
    return [
      ...this.filter((change) => change.type === 'add'),
      ...this.filter((change) => change.type !== 'add'),
    ];
  }

  /** The elements the changes add. */
  getNewElements(): Item[] {
    const items: Item[] = [];
    for (const change of this) {
      if (change.type === 'add' && 'item' in change) {
        // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- a change that adds carries the element
        items.push(change.item as Item);
      }
    }
    return items;
  }
}

const applyNodeUpdate = <NodeType extends Node>(
  node: NodeType,
  change: NodeUpdate
): NodeType => {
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
    // a resize by the user sets the size, or one side of it; a measurement only records it
    if (change.setAttributes === true || change.setAttributes === 'width') {
      next.width = change.dimensions.width;
    }
    if (change.setAttributes === true || change.setAttributes === 'height') {
      next.height = change.dimensions.height;
    }
  }
  return next;
};

const applyEdgeUpdate = <EdgeType extends Edge>(
  edge: EdgeType,
  change: EdgeSelectionChange
): EdgeType =>
  edge.selected === change.selected
    ? edge
    : { ...edge, selected: change.selected };

/**
 * Applies the changes the flow reports through `onNodesChange` to your nodes. Nodes that did not change are kept as they are.
 * The two arguments are taken in either order: `(changes, nodes)` or `(nodes, changes)`.
 *
 * @example
 * const onNodesChange = (changes) => setNodes((nodes) => applyNodeChanges(changes, nodes))
 */
export function applyNodeChanges<NodeType extends Node = Node>(
  changes: NodeChange<NodeType>[],
  nodes: NodeType[]
): NodeType[];
export function applyNodeChanges<NodeType extends Node = Node>(
  nodes: NodeType[],
  changes: Changeset<NodeType, NodeChange<NodeType>>
): NodeType[];
export function applyNodeChanges<NodeType extends Node = Node>(
  first: NodeChange<NodeType>[] | NodeType[],
  second: NodeChange<NodeType>[] | NodeType[]
): NodeType[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- one is the nodes, the other the changes: a set of changes says which
  const [changes, nodes] = (
    second instanceof Changeset ? [second, first] : [first, second]
  ) as [NodeChange<NodeType>[], NodeType[]];
  return applyChanges(changes, nodes, isNodeUpdate, applyNodeUpdate);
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
): EdgeType[];
export function applyEdgeChanges<EdgeType extends Edge = Edge>(
  edges: EdgeType[],
  changes: Changeset<EdgeType, EdgeChange<EdgeType>>
): EdgeType[];
export function applyEdgeChanges<EdgeType extends Edge = Edge>(
  first: EdgeChange<EdgeType>[] | EdgeType[],
  second: EdgeChange<EdgeType>[] | EdgeType[]
): EdgeType[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- see `applyNodeChanges`
  const [changes, edges] = (
    second instanceof Changeset ? [second, first] : [first, second]
  ) as [EdgeChange<EdgeType>[], EdgeType[]];
  return applyChanges(changes, edges, isEdgeUpdate, applyEdgeUpdate);
}

/** The changes of the nodes. */
export class NodeChangeset<NodeType extends Node = Node> extends Changeset<
  NodeType,
  NodeChange<NodeType>
> {
  constructor(changes?: NodeChange<NodeType>[]) {
    super();
    if (changes) {
      this.add(changes);
    }
  }

  /** The nodes with the changes applied. */
  applyTo(nodes: NodeType[]): NodeType[] {
    return applyNodeChanges(this, nodes);
  }

  getForNode(id: string) {
    return this.getForElement(id);
  }

  removeForNode(id: string) {
    this.removeForElement(id);
  }

  getNewNodes() {
    return this.getNewElements();
  }
}

/** The changes of the edges. */
export class EdgeChangeset<EdgeType extends Edge = Edge> extends Changeset<
  EdgeType,
  EdgeChange<EdgeType>
> {
  constructor(changes?: EdgeChange<EdgeType>[]) {
    super();
    if (changes) {
      this.add(changes);
    }
  }

  /** The edges with the changes applied. */
  applyTo(edges: EdgeType[]): EdgeType[] {
    return applyEdgeChanges(this, edges);
  }

  getForEdge(id: string) {
    return this.getForElement(id);
  }

  removeForEdge(id: string) {
    this.removeForElement(id);
  }

  getNewEdges() {
    return this.getNewElements();
  }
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
  minZoom = 0,
  maxZoom = Number.POSITIVE_INFINITY,
  padding: Padding = 0
): Viewport {
  const wanted = parsePaddings(padding, width, height);
  const fit = Math.min(
    (width - wanted.left - wanted.right) / bounds.width,
    (height - wanted.top - wanted.bottom) / bounds.height
  );
  const zoom = Number.isFinite(fit)
    ? clamp(fit, minZoom, maxZoom)
    : clamp(1, minZoom, maxZoom);
  const x = width / 2 - (bounds.x + bounds.width / 2) * zoom;
  const y = height / 2 - (bounds.y + bounds.height / 2) * zoom;
  // centered, the space around may be less than a side asks for: the view moves to give it
  const left = Math.min(Math.floor(bounds.x * zoom + x) - wanted.left, 0);
  const top = Math.min(Math.floor(bounds.y * zoom + y) - wanted.top, 0);
  const right = Math.min(
    Math.floor(width - ((bounds.x + bounds.width) * zoom + x)) - wanted.right,
    0
  );
  const bottom = Math.min(
    Math.floor(height - ((bounds.y + bounds.height) * zoom + y)) -
      wanted.bottom,
    0
  );
  return { x: x - left + right, y: y - top + bottom, zoom };
}

/** One padding in pixels: a number is pixels, `'10px'` too, and `'5%'` is a part of the view. */
function parsePadding(padding: PaddingWithUnit, size: number): number {
  if (typeof padding === 'number') {
    return Math.floor(padding);
  }
  const value = Number.parseFloat(padding);
  if (!Number.isNaN(value) && padding.endsWith('px')) {
    return Math.floor(value);
  }
  if (!Number.isNaN(value) && padding.endsWith('%')) {
    return Math.floor(size * value * 0.01);
  }
  // oxlint-disable-next-line no-console -- a padding that cannot be read is a mistake in the code of the app
  console.error(
    `The padding value "${padding}" is invalid. Please provide a number or a string with a valid unit (px or %).`
  );
  return 0;
}

function parsePaddings(padding: Padding, width: number, height: number) {
  if (typeof padding !== 'object') {
    const x = parsePadding(padding, width);
    const y = parsePadding(padding, height);
    return { top: y, right: x, bottom: y, left: x };
  }
  return {
    top: parsePadding(padding.top ?? padding.y ?? 0, height),
    bottom: parsePadding(padding.bottom ?? padding.y ?? 0, height),
    left: parsePadding(padding.left ?? padding.x ?? 0, width),
    right: parsePadding(padding.right ?? padding.x ?? 0, width),
  };
}

/** How far a view may be moved one way, for it to stay in an extent; in the middle when the extent is smaller than the view. */
const constrained = (low: number, high: number) => {
  if (high > low) {
    return (low + high) / 2;
  }
  return Math.min(0, low) || Math.max(0, high);
};

/** The viewport kept inside an extent of the flow, for a view of the given size. */
export function clampViewport(
  viewport: Viewport,
  extent: CoordinateExtent,
  width: number,
  height: number
): Viewport {
  const { x, y, zoom } = viewport;
  // what the view shows, less the extent: on the left and the top it must not be negative, on the other sides not positive
  const moveX = constrained(
    -x / zoom - extent[0][0],
    (width - x) / zoom - extent[1][0]
  );
  const moveY = constrained(
    -y / zoom - extent[0][1],
    (height - y) / zoom - extent[1][1]
  );
  return { x: x + moveX * zoom, y: y + moveY * zoom, zoom };
}

type View = [number, number, number];

/**
 * The path between two views that looks smooth, by van Wijk and Nuij: it zooms out, pans and zooms in.
 * A view is its center and its width, `[x, y, width]`.
 */
function interpolateZoom(from: View, to: View): (t: number) => View {
  const [x0, y0, w0] = from;
  const [x1, y1, w1] = to;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const d2 = dx * dx + dy * dy;
  const rho = Math.SQRT2;
  if (d2 < 1e-12) {
    const length = Math.log(w1 / w0) / rho;
    return (t) => [x0 + t * dx, y0 + t * dy, w0 * Math.exp(rho * t * length)];
  }
  const d1 = Math.sqrt(d2);
  const b0 = (w1 * w1 - w0 * w0 + 4 * d2) / (2 * w0 * 2 * d1);
  const b1 = (w1 * w1 - w0 * w0 - 4 * d2) / (2 * w1 * 2 * d1);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
  const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
  const length = (r1 - r0) / rho;
  return (t) => {
    const s = t * length;
    const cosh0 = Math.cosh(r0);
    const u =
      (w0 / (2 * d1)) * (cosh0 * Math.tanh(rho * s + r0) - Math.sinh(r0));
    return [x0 + u * dx, y0 + u * dy, (w0 * cosh0) / Math.cosh(rho * s + r0)];
  };
}

/**
 * The viewports between two, for an animated move. `point` is the point of the view the move is seen from:
 * its middle, or where the pointer is.
 */
export function interpolateViewport(
  from: Viewport,
  to: Viewport,
  size: { width: number; height: number },
  point: XYPosition,
  linear: boolean
): (t: number) => Viewport {
  const width = Math.max(size.width, size.height);
  if (width === 0) {
    return (t) => ({
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
      zoom: from.zoom + (to.zoom - from.zoom) * t,
    });
  }
  const view = (viewport: Viewport): View => [
    (point.x - viewport.x) / viewport.zoom,
    (point.y - viewport.y) / viewport.zoom,
    width / viewport.zoom,
  ];
  const start = view(from);
  const end = view(to);
  const between = linear
    ? (t: number): View => [
        start[0] + (end[0] - start[0]) * t,
        start[1] + (end[1] - start[1]) * t,
        start[2] + (end[2] - start[2]) * t,
      ]
    : interpolateZoom(start, end);
  return (t) => {
    const [x, y, w] = between(t);
    const zoom = width / w;
    return { x: point.x - x * zoom, y: point.y - y * zoom, zoom };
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
