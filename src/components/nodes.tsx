import {
  createContext,
  memo,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'hono/jsx';
import { useFlowSelector, useFlowStore } from '../helper/store.js';
import type { FlowState } from '../helper/store.js';
import { Position } from '../types/index.js';
import { cx } from '../utils/index.js';
import type { Child } from 'hono/jsx';
import type {
  CSSProperties,
  HandleType,
  InternalNode,
  NodeProps,
  NodeTypes,
} from '../types/index.js';

export const NodeIdContext = createContext<string | null>(null);
const NodeConnectableContext = createContext(true);

// oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- `data` is whatever the app put in the node; the built-in types render its `label`, as in React Flow
const labelOf = (data: Record<string, unknown>) => data.label as Child;

/** The id of the node a component is rendered in. */
export const useNodeId = () => useContext(NodeIdContext);

export type HandleProps = {
  /** `'source'` handles start edges, `'target'` handles receive them. @default 'source' */
  type?: HandleType;
  /** The side of the node it sits on. @default 'top' */
  position?: Position;
  /** Needed when a node has several handles of the same type: edges name it in `sourceHandle` or `targetHandle`. */
  id?: string;
  /** @default true */
  isConnectable?: boolean;
  /** Whether a connection can start here. @default true */
  isConnectableStart?: boolean;
  /** Whether a connection can end here. @default true */
  isConnectableEnd?: boolean;
  class?: string;
  className?: string;
  style?: CSSProperties;
  children?: Child;
  [attribute: string]: unknown;
};

/**
 * A point of a node that edges attach to. Use it in your node components.
 *
 * @example
 * function TextNode({ data }: NodeProps) {
 *   return (
 *     <div>
 *       <Handle type="target" position={Position.Left} />
 *       {data.label}
 *       <Handle type="source" position={Position.Right} />
 *     </div>
 *   )
 * }
 */
export function Handle({
  type = 'source',
  position = Position.Top,
  id,
  isConnectable = true,
  isConnectableStart = true,
  isConnectableEnd = true,
  class: classProp,
  className,
  style,
  children,
  ...rest
}: HandleProps) {
  const store = useFlowStore();
  const nodeId = useContext(NodeIdContext);
  const nodeConnectable = useContext(NodeConnectableContext);
  const connectable = isConnectable && nodeConnectable;
  // only the handles a connection starts from or points at render again while it is dragged
  const connecting = useFlowSelector(
    store,
    ({ connection, clickConnectStart: clicked, props }) => {
      const handleId = id ?? null;
      const clickConnecting =
        clicked?.nodeId === nodeId &&
        clicked.id === handleId &&
        clicked.type === type;
      if (!connection) {
        return cx(
          // the first click of a connection by clicks
          clickConnecting && 'connectingfrom clickconnecting',
          // where a connection can start
          connectable &&
            (clickConnecting ? isConnectableEnd : isConnectableStart) &&
            'connectionindicator'
        );
      }
      const possibleEnd =
        (props.connectionMode ?? 'strict') === 'strict'
          ? connection.fromType !== type
          : connection.fromNodeId !== nodeId ||
            connection.fromHandleId !== handleId;
      const from =
        connection.fromNodeId === nodeId &&
        connection.fromHandleId === handleId &&
        connection.fromType === type;
      const to =
        connection.toHandle?.nodeId === nodeId &&
        connection.toHandle.id === handleId &&
        connection.toHandle.type === type;
      return cx(
        from && 'connectingfrom',
        to && 'connectingto',
        to && connection.isValid === true && 'valid',
        // and where the one being made can end
        connectable && possibleEnd && isConnectableEnd && 'connectionindicator'
      );
    }
  );
  return (
    <div
      {...rest}
      data-handleid={id}
      data-nodeid={nodeId ?? undefined}
      data-handlepos={position}
      class={cx(
        'react-flow__handle',
        `react-flow__handle-${position}`,
        'nodrag',
        'nopan',
        type,
        connectable && 'connectable',
        connectable && isConnectableStart && 'connectablestart',
        connectable && isConnectableEnd && 'connectableend',
        connecting,
        classProp,
        className
      )}
      style={style}
    >
      {children}
    </div>
  );
}

function DefaultNode({
  data,
  isConnectable,
  targetPosition = Position.Top,
  sourcePosition = Position.Bottom,
}: NodeProps) {
  return (
    <>
      <Handle
        type="target"
        position={targetPosition}
        isConnectable={isConnectable}
      />
      {labelOf(data)}
      <Handle
        type="source"
        position={sourcePosition}
        isConnectable={isConnectable}
      />
    </>
  );
}

function InputNode({
  data,
  isConnectable,
  sourcePosition = Position.Bottom,
}: NodeProps) {
  return (
    <>
      {labelOf(data)}
      <Handle
        type="source"
        position={sourcePosition}
        isConnectable={isConnectable}
      />
    </>
  );
}

function OutputNode({
  data,
  isConnectable,
  targetPosition = Position.Top,
}: NodeProps) {
  return (
    <>
      <Handle
        type="target"
        position={targetPosition}
        isConnectable={isConnectable}
      />
      {labelOf(data)}
    </>
  );
}

const GroupNode = () => null;

export const builtinNodeTypes = {
  default: DefaultNode,
  input: InputNode,
  output: OutputNode,
  group: GroupNode,
};

const builtinNodes = new Map<string, NodeTypes[string]>(
  Object.entries(builtinNodeTypes)
);

type NodeWrapperProps = {
  internal: InternalNode;
  type: string;
  Component: NodeTypes[string];
  draggable: boolean;
  selectable: boolean;
  connectable: boolean;
  focusable: boolean;
  noPanClassName: string;
  /** The id of the element that tells a screen reader what the keys do. */
  describedBy: string | undefined;
};

const NodeWrapper = memo(
  ({
    internal,
    type,
    Component,
    draggable,
    selectable,
    connectable,
    focusable,
    noPanClassName,
    describedBy,
  }: NodeWrapperProps) => {
    const store = useFlowStore();
    const { node, positionAbsolute, z } = internal;
    const ref = useRef<HTMLDivElement>(null);

    useLayoutEffect(
      () => (ref.current ? store.observeNode(node.id, ref.current) : undefined),
      [store, node.id]
    );
    // A handle can move without the node changing size, and the observer only reports sizes.
    useLayoutEffect(() => {
      store.updateNodeInternals(node.id);
    }, [store, node.id, type, node.sourcePosition, node.targetPosition]);

    const nodeProps: NodeProps = {
      id: node.id,
      data: node.data,
      type,
      selected: node.selected ?? false,
      dragging: node.dragging ?? false,
      isConnectable: connectable,
      draggable,
      selectable,
      deletable: node.deletable ?? true,
      positionAbsoluteX: positionAbsolute.x,
      positionAbsoluteY: positionAbsolute.y,
      zIndex: z,
      ...(internal.width ? { width: internal.width } : {}),
      ...(internal.height ? { height: internal.height } : {}),
      ...(node.sourcePosition ? { sourcePosition: node.sourcePosition } : {}),
      ...(node.targetPosition ? { targetPosition: node.targetPosition } : {}),
      ...(node.parentId === undefined ? {} : { parentId: node.parentId }),
      ...(node.dragHandle === undefined ? {} : { dragHandle: node.dragHandle }),
    };

    const { x, y } = positionAbsolute;
    const style = useMemo(
      () => ({
        ...node.style,
        transform: `translate(${x}px,${y}px)`,
        zIndex: z,
        ...(node.width === undefined ? {} : { width: `${node.width}px` }),
        ...(node.height === undefined ? {} : { height: `${node.height}px` }),
      }),
      [node.style, x, y, z, node.width, node.height]
    );

    return (
      <div
        ref={ref}
        data-id={node.id}
        class={cx(
          'react-flow__node',
          `react-flow__node-${type}`,
          node.className,
          node.selected === true && 'selected',
          selectable && 'selectable',
          draggable && 'draggable',
          // a press on a node that can be dragged does not pan the view
          draggable && noPanClassName,
          node.dragging === true && 'dragging',
          node.parentId !== undefined && 'child'
        )}
        style={style}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a node takes the focus: the arrow keys move it, Enter selects it
        tabindex={focusable ? 0 : undefined}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a node is a group of whatever its type renders; no element says that
        role="group"
        aria-roledescription="node"
        aria-describedby={describedBy}
        aria-label={node.ariaLabel}
      >
        <NodeIdContext.Provider value={node.id}>
          <NodeConnectableContext.Provider value={connectable}>
            <Component {...nodeProps} />
          </NodeConnectableContext.Provider>
        </NodeIdContext.Provider>
      </div>
    );
  }
);

/**
 * With `onlyRenderVisibleElements`: the ids of the nodes in view, as one string, so that a pan that brings
 * nothing in or out does not render the nodes again. A node that was not measured yet counts as in view.
 */
function visibleNodes(state: FlowState): string | null {
  if (
    state.props.onlyRenderVisibleElements !== true ||
    state.width === 0 ||
    state.height === 0
  ) {
    return null;
  }
  const { x, y, zoom } = state.viewport;
  const left = -x / zoom;
  const top = -y / zoom;
  const right = left + state.width / zoom;
  const bottom = top + state.height / zoom;
  const ids: string[] = [];
  for (const {
    node,
    positionAbsolute,
    width,
    height,
  } of state.nodeLookup.values()) {
    const inView =
      width === 0 ||
      height === 0 ||
      (positionAbsolute.x + width >= left &&
        positionAbsolute.x <= right &&
        positionAbsolute.y + height >= top &&
        positionAbsolute.y <= bottom);
    // a node being dragged stays, wherever it is: taking it off the page would end the drag
    if (inView || node.dragging === true || node.selected === true) {
      ids.push(node.id);
    }
  }
  return ids.join('\n');
}

/** Renders the nodes. It is memoized, so panning and zooming, which only move the viewport, do not render it. */
export const NodeRenderer = memo(() => {
  const store = useFlowStore();
  const nodes = useFlowSelector(store, (state) => state.nodes);
  const lookup = useFlowSelector(store, (state) => state.nodeLookup);
  const nodeTypes = useFlowSelector(store, (state) => state.props.nodeTypes);
  // read through the store, which knows the defaults; selected so that a change renders the nodes again
  useFlowSelector(store, (state) => state.locked);
  useFlowSelector(store, (state) => state.props.nodesDraggable);
  useFlowSelector(store, (state) => state.props.nodesConnectable);
  useFlowSelector(store, (state) => state.props.elementsSelectable);
  const focusable = useFlowSelector(
    store,
    (state) => state.props.nodesFocusable ?? true
  );
  const noPanClassName = useFlowSelector(
    store,
    (state) => state.props.noPanClassName ?? 'nopan'
  );
  const keyboard = useFlowSelector(
    store,
    (state) => state.props.disableKeyboardA11y !== true
  );
  const visible = useFlowSelector(store, visibleNodes);
  const shown = visible === null ? undefined : new Set(visible.split('\n'));

  return (
    <div class="react-flow__nodes react-flow__container">
      {nodes.map((node) => {
        const internal = lookup.get(node.id);
        if (
          node.hidden === true ||
          !internal ||
          (shown && !shown.has(node.id))
        ) {
          return null;
        }
        const requested = node.type ?? 'default';
        const Component = nodeTypes?.[requested] ?? builtinNodes.get(requested);
        if (!Component) {
          store.error(
            '003',
            `Node type "${requested}" not found. Using fallback type "default".`
          );
        }
        return (
          <NodeWrapper
            key={node.id}
            internal={internal}
            type={Component ? requested : 'default'}
            Component={Component ?? DefaultNode}
            draggable={store.isDraggable(node)}
            selectable={store.isSelectable(node)}
            connectable={store.isConnectable(node)}
            focusable={focusable}
            noPanClassName={noPanClassName}
            describedBy={
              keyboard ? `react-flow__node-desc-${store.id}` : undefined
            }
          />
        );
      })}
    </div>
  );
});
