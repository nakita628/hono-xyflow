import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'hono/jsx';
import type { Child } from 'hono/jsx';
import { Position } from '../types/index.js';
import {
  applyEdgeChanges,
  applyNodeChanges,
  clamp,
  clampViewport,
  getElementsDiffChanges,
  getInternalNodesBounds,
  getOverlappingArea,
  getViewportForBounds,
  pointToFlow,
  pointToView,
  snapPosition,
} from '../utils/index.js';
import type { FlowInstance, FlowProps } from '../types/flow.js';
import type {
  ConnectionState,
  Edge,
  EdgeChange,
  FitViewOptions,
  HandleBounds,
  HandleType,
  InternalNode,
  Node,
  NodeChange,
  NodeDimensionChange,
  Rect,
  Viewport,
  XYPosition,
} from '../types/index.js';

export type FlowState = {
  nodes: Node[];
  edges: Edge[];
  nodeLookup: Map<string, InternalNode>;
  viewport: Viewport;
  /** The size of the view. */
  width: number;
  height: number;
  connection: ConnectionState | null;
  /** The selection box being dragged, in the coordinates of the view. */
  selectionRect: Rect | null;
  /** Whether the view is being dragged. */
  paneDragging: boolean;
  /** Set by the lock button of `Controls`: nothing can be dragged, connected or selected. */
  locked: boolean;
  /** What `EdgeLabelRenderer` and `ViewportPortal` were given to render, by the id of each of them. */
  portals: {
    labels: Map<number, Child>;
    viewport: Map<number, Child>;
    toolbar: Map<number, Child>;
  };
  /** The handle a connection by clicks started from: the next click on a handle connects to it. */
  clickConnectStart: {
    nodeId: string;
    id: string | null;
    type: HandleType;
  } | null;
  props: FlowProps;
};

type Internals = {
  width: number;
  height: number;
  handleBounds: { source: HandleBounds[]; target: HandleBounds[] };
};

const sameHandles = (a: HandleBounds[], b: HandleBounds[]) =>
  a.length === b.length &&
  a.every((handle, index) => {
    const other = b[index];
    return (
      handle.id === other.id &&
      handle.position === other.position &&
      handle.x === other.x &&
      handle.y === other.y &&
      handle.width === other.width &&
      handle.height === other.height
    );
  });

const positions = new Set<string>(Object.values(Position));
const isPosition = (value: string | undefined): value is Position =>
  value !== undefined && positions.has(value);
const toPosition = (value: string | undefined): Position =>
  isPosition(value) ? value : Position.Top;

/** The first size that is known: a size of 0 is one that was not measured. */
const firstSize = (...sizes: (number | undefined)[]) =>
  sizes.find((size) => size !== undefined && size > 0) ?? 0;

function readHandleBounds(
  element: HTMLElement,
  zoom: number
): Internals['handleBounds'] {
  const nodeRect = element.getBoundingClientRect();
  const bounds: Internals['handleBounds'] = { source: [], target: [] };
  for (const handle of element.querySelectorAll<HTMLElement>(
    '.react-flow__handle'
  )) {
    // a flow inside a node has handles of its own
    if (handle.closest('.react-flow__node') !== element) {
      continue;
    }
    const rect = handle.getBoundingClientRect();
    const type: HandleType = handle.classList.contains('target')
      ? 'target'
      : 'source';
    bounds[type].push({
      id: handle.dataset.handleid ?? null,
      type,
      position: toPosition(handle.dataset.handlepos),
      x: (rect.left - nodeRect.left) / zoom,
      y: (rect.top - nodeRect.top) / zoom,
      width: rect.width / zoom,
      height: rect.height / zoom,
    });
  }
  return bounds;
}

/**
 * The point an edge is attached at, and the side it leaves from.
 * Until the handle is measured (on the server, or in a test without layout), it is the middle of the side of the node.
 */
export function getHandleEndpoint(
  internal: InternalNode,
  type: HandleType,
  handleId?: string | null
): XYPosition & { position: Position } {
  const bounds = internal.handleBounds;
  const own = bounds?.[type] ?? [];
  const other = bounds?.[type === 'source' ? 'target' : 'source'] ?? [];
  // with connectionMode 'loose' an edge can start at a target handle: look there too
  const handle =
    handleId !== undefined && handleId !== null && handleId !== ''
      ? (own.find((item) => item.id === handleId) ??
        other.find((item) => item.id === handleId))
      : own[0];
  const position =
    handle?.position ??
    (type === 'source'
      ? (internal.node.sourcePosition ?? Position.Bottom)
      : (internal.node.targetPosition ?? Position.Top));
  const { x: nodeX, y: nodeY } = internal.positionAbsolute;
  const box =
    handle && (handle.width > 0 || handle.height > 0)
      ? {
          x: nodeX + handle.x,
          y: nodeY + handle.y,
          width: handle.width,
          height: handle.height,
        }
      : { x: nodeX, y: nodeY, width: internal.width, height: internal.height };
  switch (position) {
    case Position.Left:
      return { x: box.x, y: box.y + box.height / 2, position };
    case Position.Right:
      return { x: box.x + box.width, y: box.y + box.height / 2, position };
    case Position.Top:
      return { x: box.x + box.width / 2, y: box.y, position };
    case Position.Bottom:
      break;
  }
  return { x: box.x + box.width / 2, y: box.y + box.height, position };
}

const shallowEqualProps = (
  a: Record<string, unknown>,
  b: Record<string, unknown>
) => {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => key === 'children' || Object.is(a[key], b[key]))
  );
};

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

let flowCount = 0;
const nextFlowId = () => {
  flowCount += 1;
  return `${flowCount}`;
};

/** The state of one flow: the nodes, the edges, the viewport, and what the user is doing. */
export class FlowStore {
  id = nextFlowId();
  state: FlowState = {
    nodes: [],
    edges: [],
    nodeLookup: new Map(),
    viewport: { x: 0, y: 0, zoom: 1 },
    width: 0,
    height: 0,
    connection: null,
    selectionRect: null,
    paneDragging: false,
    locked: false,
    portals: { labels: new Map(), viewport: new Map(), toolbar: new Map() },
    clickConnectStart: null,
    props: {},
  };
  /** The element of the flow. */
  domNode: HTMLElement | null = null;

  private readonly listeners = new Set<() => void>();
  private readonly internals = new Map<string, Internals>();
  private readonly elements = new Map<string, HTMLElement>();
  private observer: ResizeObserver | undefined;
  private readonly pendingMeasures = new Set<string>();
  private initialized = false;
  private dirty = false;
  private selection = '';
  private animationFrame = 0;

  get = () => this.state;

  get props() {
    return this.state.props;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  set(partial: Partial<FlowState>) {
    this.state = { ...this.state, ...partial };
    this.notify();
  }

  private notify() {
    this.dirty = false;
    // Listeners may unsubscribe while being notified.
    // oxlint-disable-next-line unicorn/no-useless-spread -- the copy is the point: see above
    for (const listener of [...this.listeners]) {
      listener();
    }
    this.reportSelection();
  }

  /** Sets or removes the content of one `EdgeLabelRenderer` or `ViewportPortal`. */
  setPortal(
    kind: 'labels' | 'viewport' | 'toolbar',
    id: number,
    content?: Child
  ) {
    const next = new Map(this.state.portals[kind]);
    if (content === undefined) {
      next.delete(id);
    } else {
      next.set(id, content);
    }
    this.set({ portals: { ...this.state.portals, [kind]: next } });
  }

  // -------------------------------------------------------------------------
  // Props

  /**
   * Takes the props of `Flow`. Called while `Flow` renders, so nothing is notified here: the components below
   * read the new state as they render, and `flush` tells the ones elsewhere afterwards.
   */
  syncProps(props: FlowProps) {
    if (props.id !== undefined) {
      this.id = props.id;
    }
    const partial: Partial<FlowState> = {};
    if (!this.initialized) {
      this.initialized = true;
      partial.nodes = props.nodes ?? props.defaultNodes ?? this.state.nodes;
      partial.edges = props.edges ?? props.defaultEdges ?? this.state.edges;
      if (props.defaultViewport) {
        partial.viewport = props.defaultViewport;
      }
    } else {
      if (props.nodes !== undefined && props.nodes !== this.state.nodes) {
        partial.nodes = props.nodes;
      }
      if (props.edges !== undefined && props.edges !== this.state.edges) {
        partial.edges = props.edges;
      }
    }
    if (props.viewport && props.viewport !== this.state.viewport) {
      partial.viewport = props.viewport;
    }
    if (!shallowEqualProps(props, this.state.props)) {
      partial.props = props;
    }
    if (Object.keys(partial).length === 0) {
      return;
    }
    this.state = { ...this.state, ...partial };
    if (partial.nodes || partial.props) {
      this.state.nodeLookup = this.buildLookup(
        this.state.nodes,
        this.state.nodeLookup
      );
    }
    this.dirty = true;
  }

  /** Tells the subscribers about what `syncProps` took. */
  flush() {
    if (this.dirty) {
      this.notify();
    }
  }

  get minZoom() {
    return this.props.minZoom ?? 0.5;
  }

  get maxZoom() {
    return this.props.maxZoom ?? 2;
  }

  isDraggable(node: Node) {
    return (
      !this.state.locked &&
      (node.draggable ?? this.props.nodesDraggable ?? true)
    );
  }

  isSelectable(element: Node | Edge) {
    return (
      !this.state.locked &&
      (element.selectable ?? this.props.elementsSelectable ?? true)
    );
  }

  isConnectable(node: Node) {
    return (
      !this.state.locked &&
      (node.connectable ?? this.props.nodesConnectable ?? true)
    );
  }

  // -------------------------------------------------------------------------
  // Nodes and edges

  private buildLookup(
    nodes: Node[],
    previous?: Map<string, InternalNode>
  ): Map<string, InternalNode> {
    const lookup = new Map<string, InternalNode>();
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const visiting = new Set<string>();
    const elevate = this.props.elevateNodesOnSelect ?? true;
    const resolve = (node: Node): InternalNode => {
      const done = lookup.get(node.id);
      if (done) {
        return done;
      }
      visiting.add(node.id);
      const parent =
        node.parentId !== undefined && !visiting.has(node.parentId)
          ? byId.get(node.parentId)
          : undefined;
      const parentInternal = parent ? resolve(parent) : undefined;
      visiting.delete(node.id);

      const measured = this.internals.get(node.id);
      const width = firstSize(
        measured?.width,
        node.measured?.width,
        node.width,
        node.initialWidth
      );
      const height = firstSize(
        measured?.height,
        node.measured?.height,
        node.height,
        node.initialHeight
      );
      const x = (parentInternal?.positionAbsolute.x ?? 0) + node.position.x;
      const y = (parentInternal?.positionAbsolute.y ?? 0) + node.position.y;
      const z =
        (node.zIndex ?? 0) +
        (parentInternal ? parentInternal.z + 1 : 0) +
        (node.selected === true && elevate ? 1000 : 0);
      const handleBounds = measured?.handleBounds;
      const before = previous?.get(node.id);
      // Keep the same object while nothing changed: the node and its edges then do not render again.
      const internal: InternalNode =
        before?.node === node &&
        before.width === width &&
        before.height === height &&
        before.positionAbsolute.x === x &&
        before.positionAbsolute.y === y &&
        before.z === z &&
        before.handleBounds === handleBounds
          ? before
          : {
              node,
              width,
              height,
              positionAbsolute: { x, y },
              z,
              ...(handleBounds ? { handleBounds } : {}),
            };
      lookup.set(node.id, internal);
      return internal;
    };
    for (const node of nodes) {
      resolve(node);
    }
    for (const id of this.internals.keys()) {
      if (!byId.has(id)) {
        this.internals.delete(id);
      }
    }
    return lookup;
  }

  private commitNodes(nodes: Node[]) {
    this.set({
      nodes,
      nodeLookup: this.buildLookup(nodes, this.state.nodeLookup),
    });
  }

  /** Applies changes when the flow keeps the nodes itself, and reports them. */
  triggerNodeChanges(changes: NodeChange[]) {
    if (changes.length === 0) {
      return;
    }
    if (this.props.nodes === undefined) {
      this.commitNodes(applyNodeChanges(changes, this.state.nodes));
    }
    this.props.onNodesChange?.(changes);
  }

  triggerEdgeChanges(changes: EdgeChange[]) {
    if (changes.length === 0) {
      return;
    }
    if (this.props.edges === undefined) {
      this.set({ edges: applyEdgeChanges(changes, this.state.edges) });
    }
    this.props.onEdgesChange?.(changes);
  }

  setNodes = (payload: Node[] | ((nodes: Node[]) => Node[])) => {
    const next =
      typeof payload === 'function' ? payload(this.state.nodes) : payload;
    this.triggerNodeChanges(getElementsDiffChanges(next, this.state.nodes));
  };

  setEdges = (payload: Edge[] | ((edges: Edge[]) => Edge[])) => {
    const next =
      typeof payload === 'function' ? payload(this.state.edges) : payload;
    this.triggerEdgeChanges(getElementsDiffChanges(next, this.state.edges));
  };

  /** Selects exactly these nodes and edges. */
  setSelection(nodeIds: Set<string>, edgeIds: Set<string>) {
    const nodeChanges: NodeChange[] = [];
    for (const node of this.state.nodes) {
      const selected = nodeIds.has(node.id);
      if (Boolean(node.selected) !== selected) {
        nodeChanges.push({ id: node.id, type: 'select', selected });
      }
    }
    const edgeChanges: EdgeChange[] = [];
    for (const edge of this.state.edges) {
      const selected = edgeIds.has(edge.id);
      if (Boolean(edge.selected) !== selected) {
        edgeChanges.push({ id: edge.id, type: 'select', selected });
      }
    }
    this.triggerNodeChanges(nodeChanges);
    this.triggerEdgeChanges(edgeChanges);
  }

  private reportSelection() {
    const { onSelectionChange } = this.props;
    const nodes = this.state.nodes.filter((node) => node.selected === true);
    const edges = this.state.edges.filter((edge) => edge.selected === true);
    const selection = `${nodes.map((node) => node.id).join('\n')}\n\n${edges.map((edge) => edge.id).join('\n')}`;
    if (selection !== this.selection) {
      this.selection = selection;
      onSelectionChange?.({ nodes, edges });
    }
  }

  deleteElements = async ({
    nodes = [],
    edges = [],
  }: {
    nodes?: { id: string }[];
    edges?: { id: string }[];
  }): Promise<{ deletedNodes: Node[]; deletedEdges: Edge[] }> => {
    const nodeIds = new Set(nodes.map((node) => node.id));
    const edgeIds = new Set(edges.map((edge) => edge.id));
    let deletedNodes = this.state.nodes.filter(
      (node) => nodeIds.has(node.id) && node.deletable !== false
    );
    // the children of a removed node go with it
    const removed = new Set(deletedNodes.map((node) => node.id));
    for (let grew = true; grew;) {
      grew = false;
      for (const node of this.state.nodes) {
        if (
          node.parentId !== undefined &&
          removed.has(node.parentId) &&
          !removed.has(node.id)
        ) {
          removed.add(node.id);
          deletedNodes.push(node);
          grew = true;
        }
      }
    }
    let deletedEdges = this.state.edges.filter(
      (edge) =>
        edge.deletable !== false &&
        (edgeIds.has(edge.id) ||
          removed.has(edge.source) ||
          removed.has(edge.target))
    );

    const decision = this.props.onBeforeDelete
      ? await this.props.onBeforeDelete({
          nodes: deletedNodes,
          edges: deletedEdges,
        })
      : true;
    if (decision === false) {
      return { deletedNodes: [], deletedEdges: [] };
    }
    if (typeof decision === 'object') {
      deletedNodes = decision.nodes;
      deletedEdges = decision.edges;
    }
    if (deletedEdges.length > 0) {
      this.props.onEdgesDelete?.(deletedEdges);
      this.triggerEdgeChanges(
        deletedEdges.map((edge) => ({ id: edge.id, type: 'remove' }))
      );
    }
    if (deletedNodes.length > 0) {
      this.props.onNodesDelete?.(deletedNodes);
      this.triggerNodeChanges(
        deletedNodes.map((node) => ({ id: node.id, type: 'remove' }))
      );
    }
    if (deletedNodes.length > 0 || deletedEdges.length > 0) {
      this.props.onDelete?.({ nodes: deletedNodes, edges: deletedEdges });
    }
    return { deletedNodes, deletedEdges };
  };

  // -------------------------------------------------------------------------
  // Measuring

  /** Watches the element of a node: its size and the place of its handles are what edges are drawn from. */
  observeNode(id: string, element: HTMLElement) {
    this.elements.set(id, element);
    if (!this.observer && typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const nodeId =
            entry.target instanceof HTMLElement
              ? entry.target.dataset.id
              : undefined;
          if (nodeId !== undefined) {
            this.updateNodeInternals(nodeId);
          }
        }
      });
    }
    this.observer?.observe(element);
    this.updateNodeInternals(id);
    return () => {
      this.observer?.unobserve(element);
      // The measurements are kept: with `onlyRenderVisibleElements` a node leaves the page while its edges
      // are still drawn. They go when the node itself is removed.
      if (this.elements.get(id) === element) {
        this.elements.delete(id);
      }
    };
  }

  /** Measures nodes again. Many requests in a row are measured together, before the browser paints. */
  updateNodeInternals = (ids: string | string[]) => {
    const first = this.pendingMeasures.size === 0;
    for (const id of typeof ids === 'string' ? [ids] : ids) {
      this.pendingMeasures.add(id);
    }
    if (first) {
      queueMicrotask(() => {
        this.measure();
      });
    }
  };

  private measure() {
    const ids = [...this.pendingMeasures];
    this.pendingMeasures.clear();
    const zoom = this.state.viewport.zoom;
    const changes: NodeDimensionChange[] = [];
    let changed = false;
    for (const id of ids) {
      const element = this.elements.get(id);
      if (!element) {
        continue;
      }
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      const handleBounds = readHandleBounds(element, zoom);
      const before = this.internals.get(id);
      if (
        before?.width === width &&
        before.height === height &&
        sameHandles(before.handleBounds.source, handleBounds.source) &&
        sameHandles(before.handleBounds.target, handleBounds.target)
      ) {
        continue;
      }
      this.internals.set(id, { width, height, handleBounds });
      changed = true;
      const node = this.state.nodeLookup.get(id)?.node;
      if (
        node &&
        width > 0 &&
        height > 0 &&
        (node.measured?.width !== width || node.measured.height !== height)
      ) {
        changes.push({ id, type: 'dimensions', dimensions: { width, height } });
      }
    }
    if (changed) {
      this.set({
        nodeLookup: this.buildLookup(this.state.nodes, this.state.nodeLookup),
      });
    }
    this.triggerNodeChanges(changes);
  }

  /** Reads the size of the view from the page. */
  updateSize() {
    const rect = this.domNode?.getBoundingClientRect();
    if (
      rect &&
      (rect.width !== this.state.width || rect.height !== this.state.height)
    ) {
      this.set({ width: rect.width, height: rect.height });
    }
  }

  // -------------------------------------------------------------------------
  // Viewport

  setViewport = (
    viewport: Viewport,
    options?: { duration?: number },
    event: Event | null = null
  ) => {
    const next = {
      x: viewport.x,
      y: viewport.y,
      zoom: clamp(viewport.zoom, this.minZoom, this.maxZoom),
    };
    if (typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.animationFrame);
    }
    if (
      options?.duration === undefined ||
      options.duration <= 0 ||
      typeof requestAnimationFrame === 'undefined'
    ) {
      this.applyViewport(next, event);
      return;
    }
    const from = this.state.viewport;
    const start = performance.now();
    const duration = options.duration;
    const step = () => {
      const t = clamp((performance.now() - start) / duration);
      const eased = easeInOutCubic(t);
      this.applyViewport(
        {
          x: from.x + (next.x - from.x) * eased,
          y: from.y + (next.y - from.y) * eased,
          zoom: from.zoom + (next.zoom - from.zoom) * eased,
        },
        event
      );
      if (t < 1) {
        this.animationFrame = requestAnimationFrame(step);
      }
    };
    this.animationFrame = requestAnimationFrame(step);
  };

  private applyViewport(requested: Viewport, event: Event | null) {
    const { translateExtent } = this.props;
    const viewport =
      translateExtent && this.state.width > 0 && this.state.height > 0
        ? clampViewport(
            requested,
            translateExtent,
            this.state.width,
            this.state.height
          )
        : requested;
    const current = this.state.viewport;
    if (
      current.x === viewport.x &&
      current.y === viewport.y &&
      current.zoom === viewport.zoom
    ) {
      return;
    }
    // with a viewport of your own, the flow asks for the change and waits for the prop
    if (this.props.viewport && this.props.onViewportChange) {
      this.props.onViewportChange(viewport);
    } else {
      this.set({ viewport });
    }
    this.props.onMove?.(event, viewport);
  }

  /** Zooms, keeping the point of the view under `point` where it is. */
  zoomAt(
    point: XYPosition,
    zoom: number,
    options?: { duration?: number },
    event: Event | null = null
  ) {
    const { viewport } = this.state;
    const nextZoom = clamp(zoom, this.minZoom, this.maxZoom);
    const ratio = nextZoom / viewport.zoom;
    this.setViewport(
      {
        x: point.x - (point.x - viewport.x) * ratio,
        y: point.y - (point.y - viewport.y) * ratio,
        zoom: nextZoom,
      },
      options,
      event
    );
  }

  zoomTo = (zoom: number, options?: { duration?: number }) => {
    this.updateSize();
    this.zoomAt(
      { x: this.state.width / 2, y: this.state.height / 2 },
      zoom,
      options
    );
  };

  fitBounds = (
    bounds: Rect,
    options?: {
      duration?: number;
      padding?: number;
      minZoom?: number;
      maxZoom?: number;
    }
  ) => {
    this.updateSize();
    this.setViewport(
      getViewportForBounds(
        bounds,
        this.state.width,
        this.state.height,
        options?.minZoom ?? this.minZoom,
        options?.maxZoom ?? this.maxZoom,
        options?.padding ?? 0.1
      ),
      options
    );
  };

  fitView = (options: FitViewOptions = {}) => {
    const only = options.nodes
      ? new Set(options.nodes.map((node) => node.id))
      : undefined;
    const nodes = [...this.state.nodeLookup.values()].filter(
      ({ node }) =>
        (options.includeHiddenNodes === true || node.hidden !== true) &&
        (!only || only.has(node.id))
    );
    this.updateSize();
    if (
      nodes.length === 0 ||
      this.state.width === 0 ||
      this.state.height === 0
    ) {
      return false;
    }
    this.fitBounds(getInternalNodesBounds(nodes), options);
    return true;
  };

  setCenter = (
    x: number,
    y: number,
    options?: { duration?: number; zoom?: number }
  ) => {
    this.updateSize();
    const zoom = clamp(
      options?.zoom ?? this.maxZoom,
      this.minZoom,
      this.maxZoom
    );
    this.setViewport(
      {
        x: this.state.width / 2 - x * zoom,
        y: this.state.height / 2 - y * zoom,
        zoom,
      },
      options
    );
  };

  screenToFlowPosition = (
    position: XYPosition,
    options?: { snapToGrid?: boolean }
  ) => {
    const rect = this.domNode?.getBoundingClientRect();
    const point = pointToFlow(
      { x: position.x - (rect?.left ?? 0), y: position.y - (rect?.top ?? 0) },
      this.state.viewport
    );
    return (options?.snapToGrid ?? this.props.snapToGrid ?? false)
      ? snapPosition(point, this.props.snapGrid ?? [15, 15])
      : point;
  };

  flowToScreenPosition = (position: XYPosition) => {
    const rect = this.domNode?.getBoundingClientRect();
    const point = pointToView(position, this.state.viewport);
    return { x: point.x + (rect?.left ?? 0), y: point.y + (rect?.top ?? 0) };
  };

  // -------------------------------------------------------------------------
  // The object of useReactFlow

  private update<Item extends { id: string }>(
    items: Item[],
    id: string,
    update: Partial<Item> | ((item: Item) => Partial<Item>)
  ): Item[] {
    return items.map((item) =>
      item.id === id
        ? { ...item, ...(typeof update === 'function' ? update(item) : update) }
        : item
    );
  }

  instance: FlowInstance = {
    getNodes: () => this.state.nodes,
    getNode: (id) => this.state.nodeLookup.get(id)?.node,
    getEdges: () => this.state.edges,
    getEdge: (id) => this.state.edges.find((edge) => edge.id === id),
    setNodes: this.setNodes,
    setEdges: this.setEdges,
    addNodes: (nodes) => {
      this.setNodes((current) => [
        ...current,
        ...(Array.isArray(nodes) ? nodes : [nodes]),
      ]);
    },
    addEdges: (edges) => {
      this.setEdges((current) => [
        ...current,
        ...(Array.isArray(edges) ? edges : [edges]),
      ]);
    },
    updateNode: (id, update) => {
      this.setNodes((nodes) => this.update(nodes, id, update));
    },
    updateNodeData: (id, update) => {
      this.setNodes((nodes) =>
        this.update(nodes, id, (node) => ({
          data: {
            ...node.data,
            ...(typeof update === 'function' ? update(node) : update),
          },
        }))
      );
    },
    updateEdge: (id, update) => {
      this.setEdges((edges) => this.update(edges, id, update));
    },
    deleteElements: this.deleteElements,
    toObject: () => ({
      nodes: this.state.nodes,
      edges: this.state.edges,
      viewport: this.state.viewport,
    }),
    getIntersectingNodes: (nodeOrRect, partially = true) => {
      const own =
        'id' in nodeOrRect
          ? this.state.nodeLookup.get(nodeOrRect.id)
          : undefined;
      const rect: Rect | undefined =
        'id' in nodeOrRect
          ? own && {
              ...own.positionAbsolute,
              width: own.width,
              height: own.height,
            }
          : nodeOrRect;
      if (!rect) {
        return [];
      }
      return [...this.state.nodeLookup.values()]
        .filter((internal) => {
          if (internal === own) {
            return false;
          }
          const area = getOverlappingArea(
            {
              ...internal.positionAbsolute,
              width: internal.width,
              height: internal.height,
            },
            rect
          );
          return partially
            ? area > 0
            : area >= internal.width * internal.height && area > 0;
        })
        .map((internal) => internal.node);
    },
    getNodesBounds: (nodes) => {
      const ids = new Set(nodes.map((node) => node.id));
      return getInternalNodesBounds(
        [...this.state.nodeLookup.values()].filter((internal) =>
          ids.has(internal.node.id)
        )
      );
    },
    getViewport: () => this.state.viewport,
    setViewport: (viewport, options) => {
      this.setViewport(viewport, options);
    },
    getZoom: () => this.state.viewport.zoom,
    zoomIn: (options) => {
      this.zoomTo(this.state.viewport.zoom * 1.2, options);
    },
    zoomOut: (options) => {
      this.zoomTo(this.state.viewport.zoom / 1.2, options);
    },
    zoomTo: this.zoomTo,
    fitView: this.fitView,
    fitBounds: this.fitBounds,
    setCenter: this.setCenter,
    screenToFlowPosition: this.screenToFlowPosition,
    flowToScreenPosition: this.flowToScreenPosition,
    viewportInitialized: false,
  };

  constructor() {
    // a getter, so that the object of `useReactFlow` stays one object and still tells the truth
    Object.defineProperty(this.instance, 'viewportInitialized', {
      get: () => this.domNode !== null,
      enumerable: true,
    });
  }

  /** Takes the element `Flow` rendered, or `null` when it leaves the page. */
  setDomNode(element: HTMLElement | null) {
    this.domNode = element;
  }
}

export const createFlowStore = () => new FlowStore();

export const StoreContext = createContext<FlowStore | null>(null);

/** The store of the flow around the component. */
export function useFlowStore(): FlowStore {
  const store = useContext(StoreContext);
  if (!store) {
    throw new Error(
      '[hono-xyflow] This component or hook has to be inside <Flow> or <ReactFlowProvider>.'
    );
  }
  return store;
}

/**
 * Selects from the state of the flow and renders the component again when the selection changes.
 * The subscription is a layout effect: `useEffect` of `hono/jsx/dom` can run twice without a cleanup.
 */
export function useFlowSelector<Selected>(
  store: FlowStore,
  selector: (state: FlowState) => Selected,
  equalityFn: (a: Selected, b: Selected) => boolean = Object.is
): Selected {
  const [, rerender] = useState(0);
  const ref = useRef<{
    selector: typeof selector;
    equalityFn: typeof equalityFn;
    selected?: [Selected];
  }>({
    selector,
    equalityFn,
  });
  // The latest selector and what it selected are kept in the ref while rendering: the
  // subscription below compares against them, and a selection that is equal keeps its identity.
  // oxlint-disable react/refs -- see above; this is `useSyncExternalStore` with a selector, written out
  const current = ref.current;
  current.selector = selector;
  current.equalityFn = equalityFn;
  const next = selector(store.get());
  if (!current.selected || !equalityFn(current.selected[0], next)) {
    current.selected = [next];
  }
  const selected = current.selected[0];
  useLayoutEffect(() => {
    const check = () => {
      const latest = ref.current;
      if (
        !latest.selected ||
        !latest.equalityFn(latest.selected[0], latest.selector(store.get()))
      ) {
        rerender((version) => version + 1);
      }
    };
    const unsubscribe = store.subscribe(check);
    check();
    return unsubscribe;
  }, [store]);
  return selected;
  // oxlint-enable react/refs
}
