import type { Child } from 'hono/jsx';
import type {
  CSSProperties,
  ColorMode,
  Connection,
  ConnectionLineType,
  ConnectionMode,
  ConnectionState,
  CoordinateExtent,
  Edge,
  EdgeMouseHandler,
  EdgeTypes,
  FitViewOptions,
  HandleType,
  IsValidConnection,
  Node,
  NodeMouseHandler,
  NodeTypes,
  OnConnect,
  OnEdgesChange,
  OnMove,
  OnNodeDrag,
  OnNodesChange,
  OnSelectionChange,
  Rect,
  SelectionMode,
  Viewport,
  ViewportHelperOptions,
  XYPosition,
} from './index.js';

export type FlowProps<
  NodeType extends Node = Node,
  EdgeType extends Edge = Edge,
> = {
  /** The nodes, when you keep them in your own state: update them in `onNodesChange`. */
  nodes?: NodeType[];
  /** The edges, when you keep them in your own state: update them in `onEdgesChange`. */
  edges?: EdgeType[];
  /** The nodes to start with, when the flow keeps them itself. */
  defaultNodes?: NodeType[];
  /** The edges to start with, when the flow keeps them itself. */
  defaultEdges?: EdgeType[];
  /** Called when nodes are moved, selected, measured or removed. Pass the changes to `applyNodeChanges`. */
  onNodesChange?: OnNodesChange<NodeType>;
  /** Called when edges are selected or removed. Pass the changes to `applyEdgeChanges`. */
  onEdgesChange?: OnEdgesChange<EdgeType>;
  /** Called when the user connects two handles. Add the edge with `addEdge`. */
  onConnect?: OnConnect;
  /** The components of your node types, by `node.type`. Define the object outside the component, or memoize it. */
  nodeTypes?: NodeTypes;
  /** The components of your edge types, by `edge.type`. */
  edgeTypes?: EdgeTypes;
  /** Props given to every edge that does not set them. */
  defaultEdgeOptions?: Partial<Omit<EdgeType, 'id' | 'source' | 'target'>>;

  /** @default { x: 0, y: 0, zoom: 1 } */
  defaultViewport?: Viewport;
  /** Shows all the nodes when the flow first renders. */
  fitView?: boolean;
  fitViewOptions?: FitViewOptions;
  /** @default 0.5 */
  minZoom?: number;
  /** @default 2 */
  maxZoom?: number;
  /** Keeps every node inside these coordinates. */
  nodeExtent?: CoordinateExtent;
  /** Keeps the view inside these coordinates of the flow: it cannot be panned further. */
  translateExtent?: CoordinateExtent;
  /** The viewport, when you keep it in your own state: update it in `onViewportChange`. */
  viewport?: Viewport;
  onViewportChange?: (viewport: Viewport) => void;
  /** Renders only the nodes and edges in view. For flows with many of them. @default false */
  onlyRenderVisibleElements?: boolean;

  /** @default true */
  nodesDraggable?: boolean;
  /** @default true */
  nodesConnectable?: boolean;
  /** Whether nodes can be focused and moved with the keyboard. @default true */
  nodesFocusable?: boolean;
  /** @default true */
  edgesFocusable?: boolean;
  /** @default true */
  elementsSelectable?: boolean;
  /** Raises selected nodes above the others. @default true */
  elevateNodesOnSelect?: boolean;
  /** Draws selected edges over the others. @default false */
  elevateEdgesOnSelect?: boolean;
  /** Pans the view when a node is dragged to its border. @default true */
  autoPanOnNodeDrag?: boolean;
  /** Pans the view when a connection is dragged to its border. @default true */
  autoPanOnConnect?: boolean;
  /** How fast, in pixels per frame at the very border. @default 15 */
  autoPanSpeed?: number;
  /** The key that draws a selection box while dragging on the pane; `null` turns it off. @default 'Shift' */
  selectionKeyCode?: ModifierKey | null;
  /** The keys that add to the selection instead of replacing it; `null` turns it off. @default ['Meta', 'Control', 'Shift'] */
  multiSelectionKeyCode?: ModifierKey | ModifierKey[] | null;
  /** Drags the view with the pointer. @default true */
  panOnDrag?: boolean;
  /** The wheel pans instead of zooming. @default false */
  panOnScroll?: boolean;
  /** @default true */
  zoomOnScroll?: boolean;
  /** @default true */
  zoomOnPinch?: boolean;
  /** @default true */
  zoomOnDoubleClick?: boolean;
  /** Keeps the page from scrolling when the wheel is used over the flow. @default true */
  preventScrolling?: boolean;
  /** Dragging on the pane draws a selection box instead of panning (hold Shift otherwise). @default false */
  selectionOnDrag?: boolean;
  /** @default 'full' */
  selectionMode?: SelectionMode;
  /** @default false */
  snapToGrid?: boolean;
  /** @default [15, 15] */
  snapGrid?: [number, number];
  /** How far the pointer moves before a node drag starts, in pixels. @default 1 */
  nodeDragThreshold?: number;
  /** The keys that delete the selection; `null` turns it off. @default ['Backspace', 'Delete'] */
  deleteKeyCode?: string | string[] | null;

  /** @default 'strict' */
  connectionMode?: ConnectionMode;
  /** @default 'default' (bezier) */
  connectionLineType?: ConnectionLineType;
  connectionLineStyle?: CSSProperties;
  /** How close to a handle the pointer has to be to connect to it. @default 20 */
  connectionRadius?: number;
  /** Return `false` to refuse a connection; the line turns red and nothing is connected. */
  isValidConnection?: IsValidConnection;
  /** A click on a handle and then on another one connects them, as a drag does. @default true */
  connectOnClick?: boolean;
  /** Whether the ends of edges can be dragged to another handle, when `onReconnect` is given. @default true */
  edgesReconnectable?: boolean;
  /** How far from the end of an edge a drag still grabs it. @default 10 */
  reconnectRadius?: number;
  /** Called when the end of an edge was dropped on another handle. Update the edge with `reconnectEdge`. */
  onReconnect?: (oldEdge: EdgeType, newConnection: Connection) => void;
  onReconnectStart?: (
    event: MouseEvent,
    edge: EdgeType,
    handleType: HandleType
  ) => void;
  /** Called when the drag ends, reconnected or not: remove the edge here when it was dropped on nothing. */
  onReconnectEnd?: (
    event: MouseEvent,
    edge: EdgeType,
    handleType: HandleType,
    connectionState: ConnectionState
  ) => void;

  onNodeClick?: NodeMouseHandler<NodeType>;
  onNodeDoubleClick?: NodeMouseHandler<NodeType>;
  onNodeContextMenu?: NodeMouseHandler<NodeType>;
  onNodeMouseEnter?: NodeMouseHandler<NodeType>;
  onNodeMouseLeave?: NodeMouseHandler<NodeType>;
  onNodeDragStart?: OnNodeDrag<NodeType>;
  onNodeDrag?: OnNodeDrag<NodeType>;
  onNodeDragStop?: OnNodeDrag<NodeType>;
  onEdgeClick?: EdgeMouseHandler<EdgeType>;
  onEdgeDoubleClick?: EdgeMouseHandler<EdgeType>;
  onEdgeContextMenu?: EdgeMouseHandler<EdgeType>;
  onEdgeMouseEnter?: EdgeMouseHandler<EdgeType>;
  onEdgeMouseLeave?: EdgeMouseHandler<EdgeType>;
  onPaneClick?: (event: MouseEvent) => void;
  onPaneContextMenu?: (event: MouseEvent) => void;
  onConnectStart?: (
    event: MouseEvent,
    params: { nodeId: string; handleId: string | null; handleType: HandleType }
  ) => void;
  /** Called when a connection drag ends, connected or not: use it to add a node where it was dropped. */
  onConnectEnd?: (event: MouseEvent, connectionState: ConnectionState) => void;
  onMoveStart?: OnMove;
  onMove?: OnMove;
  onMoveEnd?: OnMove;
  onSelectionChange?: OnSelectionChange<NodeType, EdgeType>;
  onNodesDelete?: (nodes: NodeType[]) => void;
  onEdgesDelete?: (edges: EdgeType[]) => void;
  onDelete?: (params: { nodes: NodeType[]; edges: EdgeType[] }) => void;
  /** Return `false` to keep the elements, or the ones to delete. */
  onBeforeDelete?: (params: {
    nodes: NodeType[];
    edges: EdgeType[];
  }) =>
    | boolean
    | { nodes: NodeType[]; edges: EdgeType[] }
    | Promise<boolean | { nodes: NodeType[]; edges: EdgeType[] }>;
  /** Called once, when the flow is ready, with the same object as `useReactFlow()`. */
  onInit?: (instance: FlowInstance<NodeType, EdgeType>) => void;

  /** @default 'light' */
  colorMode?: ColorMode;
  /** Used in the ids of the SVG markers and patterns. Set it when the page has several flows rendered on the server. */
  id?: string;
  class?: string;
  className?: string;
  style?: CSSProperties;
  /** `Background`, `Controls`, `MiniMap`, `Panel`. */
  children?: Child;
};

/** What `useReactFlow()` returns: the functions to read and change the flow. */
export type FlowInstance<
  NodeType extends Node = Node,
  EdgeType extends Edge = Edge,
> = {
  getNodes: () => NodeType[];
  getNode: (id: string) => NodeType | undefined;
  getEdges: () => EdgeType[];
  getEdge: (id: string) => EdgeType | undefined;
  setNodes: (nodes: NodeType[] | ((nodes: NodeType[]) => NodeType[])) => void;
  setEdges: (edges: EdgeType[] | ((edges: EdgeType[]) => EdgeType[])) => void;
  addNodes: (nodes: NodeType | NodeType[]) => void;
  addEdges: (edges: EdgeType | EdgeType[]) => void;
  updateNode: (
    id: string,
    update: Partial<NodeType> | ((node: NodeType) => Partial<NodeType>)
  ) => void;
  /** Merges into the `data` of a node. */
  updateNodeData: (
    id: string,
    update:
      | Partial<NodeType['data']>
      | ((node: NodeType) => Partial<NodeType['data']>)
  ) => void;
  updateEdge: (
    id: string,
    update: Partial<EdgeType> | ((edge: EdgeType) => Partial<EdgeType>)
  ) => void;
  /** Removes nodes and edges, and the edges of the removed nodes. */
  deleteElements: (params: {
    nodes?: { id: string }[];
    edges?: { id: string }[];
  }) => Promise<{ deletedNodes: NodeType[]; deletedEdges: EdgeType[] }>;
  toObject: () => { nodes: NodeType[]; edges: EdgeType[]; viewport: Viewport };
  getIntersectingNodes: (
    nodeOrRect: { id: string } | Rect,
    partially?: boolean
  ) => NodeType[];
  /** The rectangle around nodes, taking their parents into account. */
  getNodesBounds: (nodes: { id: string }[]) => Rect;

  getViewport: () => Viewport;
  setViewport: (viewport: Viewport, options?: ViewportHelperOptions) => void;
  getZoom: () => number;
  zoomIn: (options?: ViewportHelperOptions) => void;
  zoomOut: (options?: ViewportHelperOptions) => void;
  zoomTo: (zoom: number, options?: ViewportHelperOptions) => void;
  /** Shows all the nodes, or the ones given. Returns `false` when there is nothing to show. */
  fitView: (options?: FitViewOptions) => boolean;
  fitBounds: (
    bounds: Rect,
    options?: ViewportHelperOptions & { padding?: number }
  ) => void;
  /** Puts a point of the flow in the middle of the view. */
  setCenter: (
    x: number,
    y: number,
    options?: ViewportHelperOptions & { zoom?: number }
  ) => void;
  /** A point of the page (`event.clientX`, `event.clientY`) in flow coordinates: where to put a dropped node. */
  screenToFlowPosition: (
    position: XYPosition,
    options?: { snapToGrid?: boolean }
  ) => XYPosition;
  flowToScreenPosition: (position: XYPosition) => XYPosition;
  /** Whether the flow has rendered and measured its view. */
  viewportInitialized: boolean;
};

/** The keys that can modify what the pointer does. */
export type ModifierKey = 'Shift' | 'Meta' | 'Control' | 'Alt';

export type { Connection } from './index.js';
