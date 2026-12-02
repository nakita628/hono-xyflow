import type { Child } from 'hono/jsx';
import type {
  AriaLabelConfig,
  CSSProperties,
  ColorMode,
  Connection,
  ConnectionLineComponentProps,
  ConnectionLineType,
  ConnectionMode,
  ConnectionState,
  CoordinateExtent,
  Edge,
  EdgeMouseHandler,
  EdgeTypes,
  FitViewOptions,
  HandleType,
  InternalNode,
  IsValidConnection,
  Node,
  NodeConnection,
  NodeMouseHandler,
  NodeTypes,
  OnConnect,
  OnEdgesChange,
  OnMove,
  OnNodeDrag,
  OnNodesChange,
  OnSelectionChange,
  NodeOrigin,
  OnError,
  Padding,
  PanOnScrollMode,
  PanelPosition,
  ProOptions,
  Rect,
  SelectionMode,
  Viewport,
  ViewportHelperOptions,
  XYPosition,
  ZIndexMode,
} from './index.js';
import type { KeyCode } from '../helper/keys.js';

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
  /** The point of a node its `position` places: `[0.5, 0.5]` places nodes by their middle. @default [0, 0] */
  nodeOrigin?: NodeOrigin;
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
  /** Raises selected edges, and the edges of selected nodes, above the others. @default true */
  elevateEdgesOnSelect?: boolean;
  /**
   * How nodes and edges are stacked: `'basic'` raises what is selected and keeps children above their parent,
   * `'auto'` also keeps each group of nodes together, `'manual'` uses the `zIndex` you give and nothing else.
   * @default 'basic'
   */
  zIndexMode?: ZIndexMode;
  /** Pans the view when a node is dragged to its border. @default true */
  autoPanOnNodeDrag?: boolean;
  /** Pans the view when a connection is dragged to its border. @default true */
  autoPanOnConnect?: boolean;
  /** How fast, in pixels per frame at the very border. @default 15 */
  autoPanSpeed?: number;
  /** The key that draws a selection box while dragging; `null` turns it off. @default 'Shift' */
  selectionKeyCode?: KeyCode | null;
  /** The key that adds to the selection instead of replacing it; `null` turns it off. @default 'Meta' on macOS, 'Control' elsewhere */
  multiSelectionKeyCode?: KeyCode | null;
  /** While this key is held, dragging and scrolling pan the view, whatever `panOnDrag` and `panOnScroll` say; `null` turns it off. @default 'Space' */
  panActivationKeyCode?: KeyCode | null;
  /** While this key is held, the wheel zooms, whatever `zoomOnScroll` and `panOnScroll` say; `null` turns it off. @default 'Meta' on macOS, 'Control' elsewhere */
  zoomActivationKeyCode?: KeyCode | null;
  /** Drags the view with the pointer; an array says with which mouse buttons (`[1, 2]`: the middle and the right one). @default true */
  panOnDrag?: boolean | number[];
  /** How far the pointer moves before the view is dragged, or a selection box drawn, in pixels. @default 1 */
  paneDragThreshold?: number;
  /** The wheel pans instead of zooming. @default false */
  panOnScroll?: boolean;
  /** @default 0.5 */
  panOnScrollSpeed?: number;
  /** The directions the wheel pans in. @default 'free' */
  panOnScrollMode?: PanOnScrollMode;
  /** @default true */
  zoomOnScroll?: boolean;
  /** @default true */
  zoomOnPinch?: boolean;
  /** @default true */
  zoomOnDoubleClick?: boolean;
  /** Keeps the page from scrolling when the wheel is used over the flow. @default true */
  preventScrolling?: boolean;
  /** Dragging on the pane draws a selection box without the selection key; only when the left button does not pan (`panOnDrag={false}` or `[1, 2]`). @default false */
  selectionOnDrag?: boolean;
  /** Pans the view when a selection box is dragged to its border. @default true */
  autoPanOnSelection?: boolean;
  /** Selects a node when a drag of it starts; otherwise only a click selects. @default true */
  selectNodesOnDrag?: boolean;
  /** @default 'full' */
  selectionMode?: SelectionMode;
  /** @default false */
  snapToGrid?: boolean;
  /** @default [15, 15] */
  snapGrid?: [number, number];
  /** How far the pointer moves before a node drag starts, in pixels. @default 1 */
  nodeDragThreshold?: number;
  /** The key that deletes the selection; `null` turns it off. @default 'Backspace' */
  deleteKeyCode?: KeyCode | null;
  /** Brings a node into view when the keyboard gives it the focus. @default true */
  autoPanOnNodeFocus?: boolean;
  /** Turns off the keys of nodes and edges, and what tells screen readers about them. @default false */
  disableKeyboardA11y?: boolean;
  /** The texts read by screen readers: the ones given replace the defaults. */
  ariaLabelConfig?: Partial<AriaLabelConfig>;
  /** An element with this class, inside a node, does not drag it. @default 'nodrag' */
  noDragClassName?: string;
  /** An element with this class does not pan the view. @default 'nopan' */
  noPanClassName?: string;
  /** An element with this class keeps the wheel for itself. @default 'nowheel' */
  noWheelClassName?: string;

  /** @default 'strict' */
  connectionMode?: ConnectionMode;
  /** @default 'default' (bezier) */
  connectionLineType?: ConnectionLineType;
  connectionLineStyle?: CSSProperties;
  /** Renders the line of a connection being dragged, in place of the built-in one. */
  connectionLineComponent?: (
    props: ConnectionLineComponentProps<NodeType>
  ) => Child;
  /** The style of the SVG the connection line is in. */
  connectionLineContainerStyle?: CSSProperties;
  /** How far the pointer moves from a handle before a connection starts, in pixels. @default 1 */
  connectionDragThreshold?: number;
  /** The color of the markers that have none; `null` leaves it to the stylesheet. @default '#b1b1b7' */
  defaultMarkerColor?: string | null;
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
  onNodeMouseMove?: NodeMouseHandler<NodeType>;
  onNodeMouseLeave?: NodeMouseHandler<NodeType>;
  onNodeDragStart?: OnNodeDrag<NodeType>;
  onNodeDrag?: OnNodeDrag<NodeType>;
  onNodeDragStop?: OnNodeDrag<NodeType>;
  onEdgeClick?: EdgeMouseHandler<EdgeType>;
  onEdgeDoubleClick?: EdgeMouseHandler<EdgeType>;
  onEdgeContextMenu?: EdgeMouseHandler<EdgeType>;
  onEdgeMouseEnter?: EdgeMouseHandler<EdgeType>;
  onEdgeMouseMove?: EdgeMouseHandler<EdgeType>;
  onEdgeMouseLeave?: EdgeMouseHandler<EdgeType>;
  onPaneClick?: (event: MouseEvent) => void;
  onPaneContextMenu?: (event: MouseEvent) => void;
  onPaneMouseEnter?: (event: MouseEvent) => void;
  onPaneMouseMove?: (event: MouseEvent) => void;
  onPaneMouseLeave?: (event: MouseEvent) => void;
  /** The wheel is used over the pane itself. */
  onPaneScroll?: (event: WheelEvent) => void;
  /** The nodes a selection box selected are dragged together, by the rectangle around them. */
  onSelectionDragStart?: (event: MouseEvent, nodes: NodeType[]) => void;
  onSelectionDrag?: (event: MouseEvent, nodes: NodeType[]) => void;
  onSelectionDragStop?: (event: MouseEvent, nodes: NodeType[]) => void;
  onSelectionContextMenu?: (event: MouseEvent, nodes: NodeType[]) => void;
  /** A click on a handle starts a connection by clicks, and a second one, or one on the pane, ends it. */
  onClickConnectStart?: (
    event: MouseEvent,
    params: { nodeId: string; handleId: string | null; handleType: HandleType }
  ) => void;
  onClickConnectEnd?: (
    event: MouseEvent,
    connectionState: ConnectionState | null
  ) => void;
  /** Told about what the flow could not do; left out, it is written to the console. */
  onError?: OnError;
  /** A selection box starts to be drawn. */
  onSelectionStart?: (event: MouseEvent) => void;
  onSelectionEnd?: (event: MouseEvent) => void;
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

  /** The color scheme. `'system'`, the default, follows the system, or a `dark` or `light` class or a `data-theme` above the flow. */
  colorMode?: ColorMode;
  /** The same, without `'system'`: left out, the colors follow the system. */
  forceColorMode?: 'light' | 'dark';
  /** Where the attribution is. @default 'bottom-right' */
  attributionPosition?: PanelPosition;
  proOptions?: ProOptions;
  /** Logs the changes of the nodes and of the edges to the console. */
  debug?: boolean;
  /** A fixed size for the flow, in pixels; without one it fills its parent. */
  width?: number;
  height?: number;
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
  /** A node with its size and its position in the flow. */
  getInternalNode: (id: string) => InternalNode<NodeType> | undefined;
  getEdges: () => EdgeType[];
  getEdge: (id: string) => EdgeType | undefined;
  setNodes: (nodes: NodeType[] | ((nodes: NodeType[]) => NodeType[])) => void;
  setEdges: (edges: EdgeType[] | ((edges: EdgeType[]) => EdgeType[])) => void;
  addNodes: (nodes: NodeType | NodeType[]) => void;
  addEdges: (edges: EdgeType | EdgeType[]) => void;
  /** Merges into a node; with `replace`, what is given is the node. */
  updateNode: (
    id: string,
    update: Partial<NodeType> | ((node: NodeType) => Partial<NodeType>),
    options?: { replace: boolean }
  ) => void;
  /** Merges into the `data` of a node; with `replace`, what is given is the data. */
  updateNodeData: (
    id: string,
    update:
      | Partial<NodeType['data']>
      | ((node: NodeType) => Partial<NodeType['data']>),
    options?: { replace: boolean }
  ) => void;
  /** Puts a node in another parent, or in none (`null`), where it is on the page. */
  changeParent: (nodeId: string, parentId: string | null) => void;
  updateEdge: (
    id: string,
    update: Partial<EdgeType> | ((edge: EdgeType) => Partial<EdgeType>),
    options?: { replace: boolean }
  ) => void;
  updateEdgeData: (
    id: string,
    update:
      | Partial<EdgeType['data']>
      | ((edge: EdgeType) => Partial<EdgeType['data']>),
    options?: { replace: boolean }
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
  /** Whether a node, or a rectangle, is in an area: in part, or as a whole. */
  isNodeIntersecting: (
    nodeOrRect: { id: string } | Rect,
    area: Rect,
    partially?: boolean
  ) => boolean;
  /** The connections of a node, or of one of its handles. */
  getNodeConnections: (params: {
    nodeId: string;
    type?: HandleType;
    handleId?: string | null;
  }) => NodeConnection[];
  /** The rectangle around nodes, taking their parents into account. */
  getNodesBounds: (nodes: { id: string }[]) => Rect;

  getViewport: () => Viewport;
  /** These move the view, and tell when they are done: `false` when something else moved it before the end. */
  setViewport: (
    viewport: Viewport,
    options?: ViewportHelperOptions
  ) => Promise<boolean>;
  getZoom: () => number;
  zoomIn: (options?: ViewportHelperOptions) => Promise<boolean>;
  zoomOut: (options?: ViewportHelperOptions) => Promise<boolean>;
  zoomTo: (zoom: number, options?: ViewportHelperOptions) => Promise<boolean>;
  /** Shows all the nodes, or the ones given. */
  fitView: (options?: FitViewOptions) => Promise<boolean>;
  fitBounds: (
    bounds: Rect,
    options?: ViewportHelperOptions & { padding?: Padding }
  ) => Promise<boolean>;
  /** Puts a point of the flow in the middle of the view. */
  setCenter: (
    x: number,
    y: number,
    options?: ViewportHelperOptions & { zoom?: number }
  ) => Promise<boolean>;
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

export type { Connection } from './index.js';
