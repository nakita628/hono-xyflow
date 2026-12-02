import type { EdgeChangeset, NodeChangeset } from '../utils/index.js';
import type { Child } from 'hono/jsx';

/** The side of a node a handle sits on, and the direction an edge leaves it. */
export const Position = {
  Left: 'left',
  Top: 'top',
  Right: 'right',
  Bottom: 'bottom',
} as const;
export type Position = (typeof Position)[keyof typeof Position];

/** The arrow heads of edges. */
export const MarkerType = {
  Arrow: 'arrow',
  ArrowClosed: 'arrowclosed',
} as const;
export type MarkerType = (typeof MarkerType)[keyof typeof MarkerType];

/** How a connection can be made: `'strict'` from a source handle to a target handle, `'loose'` between any two handles. */
export const ConnectionMode = { Strict: 'strict', Loose: 'loose' } as const;
export type ConnectionMode =
  (typeof ConnectionMode)[keyof typeof ConnectionMode];

/** The shape of the line shown while connecting. */
export const ConnectionLineType = {
  Bezier: 'default',
  Straight: 'straight',
  Step: 'step',
  SmoothStep: 'smoothstep',
  SimpleBezier: 'simplebezier',
} as const;
export type ConnectionLineType =
  (typeof ConnectionLineType)[keyof typeof ConnectionLineType];

/** Whether a selection box selects the nodes it touches or only those it contains. */
export const SelectionMode = { Partial: 'partial', Full: 'full' } as const;
export type SelectionMode = (typeof SelectionMode)[keyof typeof SelectionMode];

/** The directions the wheel pans in, with `panOnScroll`. */
export const PanOnScrollMode = {
  Free: 'free',
  Vertical: 'vertical',
  Horizontal: 'horizontal',
} as const;
export type PanOnScrollMode =
  (typeof PanOnScrollMode)[keyof typeof PanOnScrollMode];

export type ZIndexMode = 'auto' | 'basic' | 'manual';

/** A point of a node, as fractions of its width and height. */
export type NodeOrigin = [number, number];

/** The texts read by screen readers. */
export const defaultAriaLabelConfig = {
  'node.a11yDescription.default':
    'Press enter or space to select a node. Press delete to remove it and escape to cancel.',
  'node.a11yDescription.keyboardDisabled':
    'Press enter or space to select a node. You can then use the arrow keys to move the node around. Press delete to remove it and escape to cancel.',
  'node.a11yDescription.ariaLiveMessage': ({
    direction,
    x,
    y,
  }: {
    direction: string;
    x: number;
    y: number;
  }) => `Moved selected node ${direction}. New position, x: ${x}, y: ${y}`,
  'edge.a11yDescription.default':
    'Press enter or space to select an edge. You can then press delete to remove it or escape to cancel.',
  'controls.ariaLabel': 'Control Panel',
  'controls.zoomIn.ariaLabel': 'Zoom In',
  'controls.zoomOut.ariaLabel': 'Zoom Out',
  'controls.fitView.ariaLabel': 'Fit View',
  'controls.interactive.ariaLabel': 'Toggle Interactivity',
  'minimap.ariaLabel': 'Mini Map',
  'handle.ariaLabel': 'Handle',
};
export type AriaLabelConfig = typeof defaultAriaLabelConfig;

/** Told about what the flow could not do: a node type that is not registered, for example. */
export type OnError = (code: string, message: string) => void;

export const BackgroundVariant = {
  Dots: 'dots',
  Lines: 'lines',
  Cross: 'cross',
} as const;
export type BackgroundVariant =
  (typeof BackgroundVariant)[keyof typeof BackgroundVariant];

export type XYPosition = { x: number; y: number };
export type Dimensions = { width: number; height: number };
export type Rect = XYPosition & Dimensions;
/** `[[minX, minY], [maxX, maxY]]` */
export type CoordinateExtent = [[number, number], [number, number]];
/** The pan (`x`, `y`, in pixels) and the zoom of the view. */
export type Viewport = { x: number; y: number; zoom: number };

export type CSSProperties = Record<string, string | number | undefined>;

export type Node<
  NodeData extends Record<string, unknown> = Record<string, unknown>,
  NodeType extends string | undefined = string | undefined,
> = {
  id: string;
  /** The top left corner, in flow coordinates; relative to the parent for a node with a `parentId`. */
  position: XYPosition;
  data: NodeData;
  /** The key of `nodeTypes` to render it with. @default 'default' */
  type?: NodeType;
  /** The side edges leave from, for the built-in node types. @default 'bottom' */
  sourcePosition?: Position;
  /** The side edges arrive at, for the built-in node types. @default 'top' */
  targetPosition?: Position;
  hidden?: boolean;
  selected?: boolean;
  dragging?: boolean;
  draggable?: boolean;
  selectable?: boolean;
  connectable?: boolean;
  deletable?: boolean;
  /** A selector for the part of the node that drags it. By default the whole node does. */
  dragHandle?: string;
  /** Sets the size of the node. Leave it out to let the content decide. */
  width?: number;
  height?: number;
  /** The size to assume before the node is measured: on the server, for example. */
  initialWidth?: number;
  initialHeight?: number;
  /** The node this one is positioned in, and moves with. */
  parentId?: string;
  zIndex?: number;
  /** `'parent'` keeps the node inside its parent; an extent keeps it inside those coordinates. */
  extent?: 'parent' | CoordinateExtent;
  /** The parent grows when this node is dragged or resized past its border. */
  expandParent?: boolean;
  /** The point of the node its `position` places: `[0, 0]` the top left corner, `[0.5, 0.5]` the middle. Defaults to `nodeOrigin` of the flow. */
  origin?: NodeOrigin;
  style?: CSSProperties;
  className?: string;
  ariaLabel?: string;
  /** The size the node was measured at. Set by the flow. */
  measured?: { width?: number; height?: number };
};

export type HandleType = 'source' | 'target';

export type EdgeMarker = {
  type: MarkerType;
  color?: string;
  width?: number;
  height?: number;
  markerUnits?: string;
  orient?: string;
  strokeWidth?: number;
};
/** A marker, or the id of an SVG marker of your own. */
export type EdgeMarkerType = string | EdgeMarker;

export type Edge<
  EdgeData extends Record<string, unknown> = Record<string, unknown>,
  EdgeType extends string | undefined = string | undefined,
> = {
  id: string;
  /** The id of the node it starts at. */
  source: string;
  /** The id of the node it ends at. */
  target: string;
  /** The id of the handle it starts at, for nodes with several. */
  sourceHandle?: string | null;
  targetHandle?: string | null;
  /** A built-in type (`'default'`, `'straight'`, `'step'`, `'smoothstep'`, `'simplebezier'`) or a key of `edgeTypes`. */
  type?: EdgeType;
  /** Draws it dashed and moving. */
  animated?: boolean;
  hidden?: boolean;
  selected?: boolean;
  selectable?: boolean;
  deletable?: boolean;
  data?: EdgeData;
  label?: Child;
  labelStyle?: CSSProperties;
  labelShowBg?: boolean;
  labelBgStyle?: CSSProperties;
  labelBgPadding?: [number, number];
  labelBgBorderRadius?: number;
  style?: CSSProperties;
  className?: string;
  markerStart?: EdgeMarkerType;
  markerEnd?: EdgeMarkerType;
  zIndex?: number;
  /** The width of the invisible path that makes the edge easier to click. @default 20 */
  interactionWidth?: number;
  /** Options of the path of the built-in types: `curvature`, `borderRadius`, `offset`. */
  pathOptions?: { curvature?: number; borderRadius?: number; offset?: number };
  /** Whether its ends can be dragged to another handle: both, or only `'source'` or `'target'`. Needs `onReconnect` on the flow. */
  reconnectable?: boolean | HandleType;
  ariaLabel?: string;
};

/** Two handles to connect: what `onConnect` receives, and what `addEdge` makes an edge of. */
export type Connection = {
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
};

export type NodeDimensionChange = {
  id: string;
  type: 'dimensions';
  dimensions?: Dimensions;
  /** Whether the user is resizing the node, with a `NodeResizer`. */
  resizing?: boolean;
  /** Sets `width` and `height` of the node, not only what was measured: a resize, as opposed to a measurement. */
  /** Whether the size becomes the `width` and `height` of the node, or one of the two. */
  setAttributes?: boolean | 'width' | 'height';
};
export type NodePositionChange = {
  id: string;
  type: 'position';
  position?: XYPosition;
  dragging?: boolean;
};
export type NodeSelectionChange = {
  id: string;
  type: 'select';
  selected: boolean;
};
export type NodeRemoveChange = { id: string; type: 'remove' };
export type NodeAddChange<NodeType extends Node = Node> = {
  item: NodeType;
  type: 'add';
  index?: number;
};
export type NodeReplaceChange<NodeType extends Node = Node> = {
  id: string;
  item: NodeType;
  type: 'replace';
};
/** What happened to a node: `applyNodeChanges` turns a list of them into the next nodes. */
export type NodeChange<NodeType extends Node = Node> =
  | NodeDimensionChange
  | NodePositionChange
  | NodeSelectionChange
  | NodeRemoveChange
  | NodeAddChange<NodeType>
  | NodeReplaceChange<NodeType>;

export type EdgeSelectionChange = {
  id: string;
  type: 'select';
  selected: boolean;
};
export type EdgeRemoveChange = { id: string; type: 'remove' };
export type EdgeAddChange<EdgeType extends Edge = Edge> = {
  item: EdgeType;
  type: 'add';
  index?: number;
};
export type EdgeReplaceChange<EdgeType extends Edge = Edge> = {
  id: string;
  item: EdgeType;
  type: 'replace';
};
export type EdgeChange<EdgeType extends Edge = Edge> =
  | EdgeSelectionChange
  | EdgeRemoveChange
  | EdgeAddChange<EdgeType>
  | EdgeReplaceChange<EdgeType>;

export type OnNodesChange<NodeType extends Node = Node> = (
  changes: NodeChangeset<NodeType>
) => void;
export type OnEdgesChange<EdgeType extends Edge = Edge> = (
  changes: EdgeChangeset<EdgeType>
) => void;

/** One end of an edge, seen from a node. */
export type NodeConnection = {
  edgeId: string;
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
};

export type ProOptions = {
  account?: string;
  /** Takes the attribution out of the corner of the flow. */
  hideAttribution: boolean;
};
export type OnConnect = (connection: Connection) => void;
export type IsValidConnection = (connection: Connection) => boolean;

/** Where a handle is inside its node, as measured in the page. */
export type HandleBounds = {
  id: string | null;
  type: HandleType;
  position: Position;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** A node as the flow sees it: with its size and its position in the flow, whatever its parent. */
export type InternalNode<NodeType extends Node = Node> = {
  node: NodeType;
  width: number;
  height: number;
  positionAbsolute: XYPosition;
  handleBounds?: { source: HandleBounds[]; target: HandleBounds[] };
  z: number;
};

/** The props a node component receives. */
export type NodeProps<NodeType extends Node = Node> = {
  id: string;
  data: NodeType['data'];
  type: string;
  selected: boolean;
  dragging: boolean;
  isConnectable: boolean;
  draggable: boolean;
  selectable: boolean;
  deletable: boolean;
  positionAbsoluteX: number;
  positionAbsoluteY: number;
  width?: number;
  height?: number;
  sourcePosition?: Position;
  targetPosition?: Position;
  zIndex: number;
  parentId?: string;
  dragHandle?: string;
};

/** The props an edge component receives. */
export type EdgeProps<EdgeType extends Edge = Edge> = {
  id: string;
  source: string;
  target: string;
  type: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition: Position;
  targetPosition: Position;
  sourceHandleId?: string | null;
  targetHandleId?: string | null;
  data?: EdgeType['data'];
  selected: boolean;
  animated: boolean;
  selectable: boolean;
  deletable: boolean;
  label?: Child;
  labelStyle?: CSSProperties;
  labelShowBg?: boolean;
  labelBgStyle?: CSSProperties;
  labelBgPadding?: [number, number];
  labelBgBorderRadius?: number;
  style?: CSSProperties;
  /** `url('#id')`, ready for the `marker-start` attribute of a path. */
  markerStart?: string;
  markerEnd?: string;
  interactionWidth?: number;
  pathOptions?: Edge['pathOptions'];
};

// oxlint-disable-next-line typescript/no-explicit-any -- each node type takes the props of its own node; only `any` accepts them all, as in React Flow
export type NodeTypes = Record<string, (props: NodeProps<any>) => any>;
// oxlint-disable-next-line typescript/no-explicit-any -- each edge type takes the props of its own edge; only `any` accepts them all, as in React Flow
export type EdgeTypes = Record<string, (props: EdgeProps<any>) => any>;

/** A connection being dragged from a handle. */
export type ConnectionState = {
  fromNodeId: string;
  fromHandleId: string | null;
  fromType: HandleType;
  fromPosition: Position;
  from: XYPosition;
  to: XYPosition;
  toPosition: Position;
  /** The handle under the pointer, when there is one. */
  toHandle: { nodeId: string; id: string | null; type: HandleType } | null;
  /** Whether releasing now would connect; `null` when no handle is near. */
  isValid: boolean | null;
  /** Where the pointer is, in the flow: `to` is the handle the line snapped to, when there is one. */
  pointer: XYPosition;
  /** The edge whose end is being dragged to another handle, when this is a reconnection. */
  reconnecting?: string;
};

export type FitViewOptions = {
  /** Space around the nodes: pixels (`20`, `'20px'`), a part of the view (`'5%'`), or one for each side. @default '5%' */
  padding?: Padding;
  includeHiddenNodes?: boolean;
  minZoom?: number;
  maxZoom?: number;
  /** Animates the change, in milliseconds. */
  duration?: number;
  ease?: (t: number) => number;
  interpolate?: 'smooth' | 'linear';
  /** Fits these nodes only. */
  nodes?: { id: string }[];
};

export type PaddingWithUnit = `${number}px` | `${number}%` | number;
export type Padding =
  | PaddingWithUnit
  | {
      top?: PaddingWithUnit;
      right?: PaddingWithUnit;
      bottom?: PaddingWithUnit;
      left?: PaddingWithUnit;
      x?: PaddingWithUnit;
      y?: PaddingWithUnit;
    };

export type ViewportHelperOptions = {
  /** Animates the change, in milliseconds. */
  duration?: number;
  /** How the animation speeds up and slows down: from 0 to 1. @default in and out, cubic */
  ease?: (t: number) => number;
  /** `'smooth'` zooms out, pans and zooms in; `'linear'` goes straight. @default 'smooth' */
  interpolate?: 'smooth' | 'linear';
};

export type PanelPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'center-left'
  | 'center-right';

export type ColorMode = 'light' | 'dark' | 'system';

export type NodeMouseHandler<NodeType extends Node = Node> = (
  event: MouseEvent,
  node: NodeType
) => void;
export type EdgeMouseHandler<EdgeType extends Edge = Edge> = (
  event: MouseEvent,
  edge: EdgeType
) => void;
export type OnNodeDrag<NodeType extends Node = Node> = (
  event: MouseEvent,
  node: NodeType,
  nodes: NodeType[]
) => void;
export type OnMove = (event: Event | null, viewport: Viewport) => void;
export type OnSelectionChange<
  NodeType extends Node = Node,
  EdgeType extends Edge = Edge,
> = (params: { nodes: NodeType[]; edges: EdgeType[] }) => void;

/** The props of a `connectionLineComponent`: it renders SVG, the line from a handle to the pointer. */
export type ConnectionLineComponentProps<NodeType extends Node = Node> = {
  connectionLineStyle?: CSSProperties;
  connectionLineType: ConnectionLineType;
  fromNode: InternalNode<NodeType>;
  fromHandle: { nodeId: string; id: string | null; type: HandleType };
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  fromPosition: Position;
  toPosition: Position;
  /** `null` while the line points at no handle. */
  connectionStatus: 'valid' | 'invalid' | null;
  toNode: InternalNode<NodeType> | null;
  toHandle: { nodeId: string; id: string | null; type: HandleType } | null;
  pointer: XYPosition;
};

/** How a `NodeResizeControl` looks: a square to grab, or a line along a side. */
export const ResizeControlVariant = {
  Line: 'line',
  Handle: 'handle',
} as const;
export type ResizeControlVariant =
  (typeof ResizeControlVariant)[keyof typeof ResizeControlVariant];
