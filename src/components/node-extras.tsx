import { useCallback, useMemo } from 'hono/jsx';
import { useFlowSelector, useFlowStore } from '../helper/store.js';
import { Position } from '../types/index.js';
import { clamp, cx } from '../utils/index.js';
import { usePortal } from './edges.js';
import { useNodeId } from './nodes.js';
import type { Child } from 'hono/jsx';
import type {
  CSSProperties,
  InternalNode,
  NodeChange,
  Viewport,
} from '../types/index.js';

// ---------------------------------------------------------------------------
// NodeToolbar

export type NodeToolbarProps = {
  /** The node it belongs to. Inside a node component it is that node. */
  nodeId?: string;
  /** By default it shows when its node is the only one selected. */
  isVisible?: boolean;
  /** The side of the node it is on. @default 'top' */
  position?: Position;
  /** The distance from the node, in pixels. @default 10 */
  offset?: number;
  /** Where along that side. @default 'center' */
  align?: 'start' | 'center' | 'end';
  class?: string;
  className?: string;
  style?: CSSProperties;
  children?: Child;
  [attribute: string]: unknown;
};

const alignment = { start: 0, center: 0.5, end: 1 };

/** Where the toolbar goes in the view: next to its node, on the side asked for. */
function toolbarTransform(
  internal: InternalNode,
  viewport: Viewport,
  position: Position,
  offset: number,
  along: number
) {
  const x = internal.positionAbsolute.x * viewport.zoom + viewport.x;
  const y = internal.positionAbsolute.y * viewport.zoom + viewport.y;
  const width = internal.width * viewport.zoom;
  const height = internal.height * viewport.zoom;
  switch (position) {
    case Position.Top:
      return `translate(${x + width * along}px,${y - offset}px) translate(${-100 * along}%,-100%)`;
    case Position.Bottom:
      return `translate(${x + width * along}px,${y + height + offset}px) translate(${-100 * along}%,0)`;
    case Position.Left:
      return `translate(${x - offset}px,${y + height * along}px) translate(-100%,${-100 * along}%)`;
    case Position.Right:
      break;
  }
  return `translate(${x + width + offset}px,${y + height * along}px) translate(0,${-100 * along}%)`;
}

/**
 * A toolbar next to a node, for its actions. It stays the same size whatever the zoom, and is rendered
 * over the flow, not inside the node, so nothing clips it.
 *
 * @example
 * function TaskNode({ data }: NodeProps) {
 *   return (
 *     <>
 *       <NodeToolbar position={Position.Top}>
 *         <button>Edit</button>
 *         <button>Delete</button>
 *       </NodeToolbar>
 *       <div>{data.label}</div>
 *     </>
 *   )
 * }
 */
export function NodeToolbar({
  nodeId,
  isVisible,
  position = Position.Top,
  offset = 10,
  align = 'center',
  class: classProp,
  className,
  style,
  children,
  ...rest
}: NodeToolbarProps) {
  const store = useFlowStore();
  const contextId = useNodeId();
  const id = nodeId ?? contextId ?? undefined;
  const internal = useFlowSelector(store, (state) =>
    id === undefined ? undefined : state.nodeLookup.get(id)
  );
  const viewport = useFlowSelector(store, (state) => state.viewport);
  const onlySelected = useFlowSelector(
    store,
    (state) => state.nodes.filter((node) => node.selected === true).length === 1
  );
  const visible =
    internal !== undefined &&
    internal.node.hidden !== true &&
    (isVisible ?? (internal.node.selected === true && onlySelected));
  const transform = visible
    ? toolbarTransform(internal, viewport, position, offset, alignment[align])
    : undefined;
  const toolbarStyle = useMemo(
    () => ({ ...style, transform }),
    [style, transform]
  );

  const content: Child =
    transform === undefined ? null : (
      <div
        {...rest}
        class={cx('react-flow__node-toolbar', classProp, className)}
        data-id={id}
        style={toolbarStyle}
      >
        {children}
      </div>
    );
  // rendered by the flow in a layer over the nodes
  return usePortal('toolbar', content);
}

// ---------------------------------------------------------------------------
// NodeResizer

export type ResizeParams = {
  x: number;
  y: number;
  width: number;
  height: number;
};
export type ControlPosition =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

type ResizeOptions = {
  /** The node to resize. Inside a node component it is that node. */
  nodeId?: string;
  /** @default 10 */
  minWidth?: number;
  /** @default 10 */
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  /** Keeps the proportions the node has when the resize starts. @default false */
  keepAspectRatio?: boolean;
  /** Resizes one way only. */
  resizeDirection?: 'horizontal' | 'vertical';
  /** A handle keeps its size on the screen when the view is zoomed out. @default true */
  autoScale?: boolean;
  /** Return `false` to refuse a size. */
  shouldResize?: (event: PointerEvent, params: ResizeParams) => boolean;
  onResizeStart?: (event: PointerEvent, params: ResizeParams) => void;
  onResize?: (event: PointerEvent, params: ResizeParams) => void;
  onResizeEnd?: (event: PointerEvent, params: ResizeParams) => void;
};

export type NodeResizeControlProps = {
  /** The side or the corner it is on. @default 'bottom-right' */
  position?: ControlPosition;
  /** A `'handle'` is a square to grab; a `'line'` runs along a side. @default 'handle' */
  variant?: 'handle' | 'line';
  color?: string;
  class?: string;
  className?: string;
  style?: CSSProperties;
  children?: Child;
} & ResizeOptions;

/**
 * One control that resizes its node: a handle on a corner or a side, or a line along a side.
 * `NodeResizer` is eight of them; use this one for a single custom grip.
 *
 * @example
 * <NodeResizeControl position="bottom-right" minWidth={100} minHeight={50}><GripIcon /></NodeResizeControl>
 */
export function NodeResizeControl({
  nodeId,
  position = 'bottom-right',
  variant = 'handle',
  color,
  minWidth = 10,
  minHeight = 10,
  maxWidth = Number.MAX_VALUE,
  maxHeight = Number.MAX_VALUE,
  keepAspectRatio = false,
  resizeDirection,
  autoScale = true,
  shouldResize,
  onResizeStart,
  onResize,
  onResizeEnd,
  class: classProp,
  className,
  style,
  children,
}: NodeResizeControlProps) {
  const store = useFlowStore();
  const contextId = useNodeId();
  const id = nodeId ?? contextId ?? undefined;
  // a handle keeps its size on the screen whatever the zoom
  const zoom = useFlowSelector(store, (state) =>
    variant === 'handle' && autoScale ? state.viewport.zoom : 1
  );
  const sides = position.split('-');
  const left = sides.includes('left');
  const right = sides.includes('right');
  const top = sides.includes('top');
  const bottom = sides.includes('bottom');
  // which way the pointer grows the node: a side that is not dragged does not
  const growX = Number(right) - Number(left);
  const growY = Number(bottom) - Number(top);

  const onPointerDown = useCallback(
    (event: PointerEvent) => {
      const internal =
        id === undefined ? undefined : store.state.nodeLookup.get(id);
      if (!internal || id === undefined || event.button) {
        return;
      }
      // not a drag of the node, nor a pan
      event.stopPropagation();
      event.preventDefault();
      const start = {
        pointerX: event.clientX,
        pointerY: event.clientY,
        x: internal.node.position.x,
        y: internal.node.position.y,
        width: internal.width,
        height: internal.height,
      };
      const aspect = start.height === 0 ? 1 : start.width / start.height;
      // The children are positioned from the top left corner of the node: when that corner moves, they are
      // moved back by as much, and stay where they are on the page.
      const childNodes = store.state.nodes
        .filter((node) => node.parentId === id)
        .map((node) => ({
          id: node.id,
          x: node.position.x,
          y: node.position.y,
        }));
      let current: ResizeParams = {
        x: start.x,
        y: start.y,
        width: start.width,
        height: start.height,
      };

      const resize = (moveEvent: PointerEvent): ResizeParams => {
        const scale = store.state.viewport.zoom;
        const deltaX = (moveEvent.clientX - start.pointerX) / scale;
        const deltaY = (moveEvent.clientY - start.pointerY) / scale;
        let width =
          resizeDirection === 'vertical'
            ? start.width
            : clamp(start.width + growX * deltaX, minWidth, maxWidth);
        let height =
          resizeDirection === 'horizontal'
            ? start.height
            : clamp(start.height + growY * deltaY, minHeight, maxHeight);
        if (keepAspectRatio) {
          const horizontal = left || right;
          const vertical = top || bottom;
          // a corner follows whichever way the pointer moved more
          if (
            horizontal &&
            (!vertical || Math.abs(deltaX) >= Math.abs(deltaY))
          ) {
            height = clamp(width / aspect, minHeight, maxHeight);
            width = height * aspect;
          } else {
            width = clamp(height * aspect, minWidth, maxWidth);
            height = width / aspect;
          }
        }
        return {
          width,
          height,
          // the opposite side stays where it is
          x: left ? start.x + start.width - width : start.x,
          y: top ? start.y + start.height - height : start.y,
        };
      };

      const origin = store.state.nodeLookup.get(id)?.node.origin ??
        store.props.nodeOrigin ?? [0, 0];
      // one way only: the other side of the node is left as it is
      const attributes = { horizontal: 'width', vertical: 'height' } as const;
      const setAttributes =
        resizeDirection === undefined ? true : attributes[resizeDirection];
      const changes = (
        params: ResizeParams,
        resizing: boolean
      ): NodeChange[] => [
        {
          id,
          type: 'dimensions',
          dimensions: { width: params.width, height: params.height },
          resizing,
          setAttributes,
        },
        ...(params.x !== start.x ||
        params.y !== start.y ||
        !resizing ||
        origin[0] !== 0 ||
        origin[1] !== 0
          ? [
              {
                id,
                type: 'position' as const,
                // the position places the origin of the node, which moves in it as the node grows
                position: {
                  x: params.x + (params.width - start.width) * origin[0],
                  y: params.y + (params.height - start.height) * origin[1],
                },
              },
              ...childNodes.map((child) => ({
                id: child.id,
                type: 'position' as const,
                position: {
                  x: child.x - (params.x - start.x),
                  y: child.y - (params.y - start.y),
                },
              })),
            ]
          : []),
      ];

      onResizeStart?.(event, current);
      const move = (moveEvent: PointerEvent) => {
        const next = resize(moveEvent);
        if (shouldResize?.(moveEvent, next) === false) {
          return;
        }
        current = next;
        store.triggerNodeChanges(changes(next, true));
        onResize?.(moveEvent, next);
      };
      const end = (endEvent: PointerEvent) => {
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', end);
        document.removeEventListener('pointercancel', end);
        store.triggerNodeChanges(changes(current, false));
        onResizeEnd?.(endEvent, current);
      };
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', end);
      document.addEventListener('pointercancel', end);
    },
    [
      store,
      id,
      left,
      top,
      right,
      bottom,
      growX,
      growY,
      minWidth,
      minHeight,
      maxWidth,
      maxHeight,
      keepAspectRatio,
      resizeDirection,
      shouldResize,
      onResizeStart,
      onResize,
      onResizeEnd,
    ]
  );

  const controlStyle = useMemo(
    () => ({
      ...style,
      // it does not shrink with the view; zoomed in, it is as large as it is
      ...(variant === 'handle' && autoScale
        ? { scale: String(Math.max(1 / zoom, 1)) }
        : {}),
      ...(color === undefined
        ? {}
        : {
            [variant === 'handle'
              ? 'backgroundColor'
              : '--xy-resize-background-color']: color,
          }),
    }),
    [style, variant, autoScale, zoom, color]
  );

  return (
    <div
      class={cx(
        'react-flow__resize-control',
        'nodrag',
        'nopan',
        ...sides,
        variant,
        classProp,
        className
      )}
      style={controlStyle}
      onPointerDown={onPointerDown}
    >
      {children}
    </div>
  );
}

export type NodeResizerProps = {
  /** Show it only while the node is selected: `isVisible={selected}`. @default true */
  isVisible?: boolean;
  color?: string;
  handleClassName?: string;
  handleStyle?: CSSProperties;
  lineClassName?: string;
  lineStyle?: CSSProperties;
} & ResizeOptions;

const lines: ControlPosition[] = ['top', 'right', 'bottom', 'left'];
const handles: ControlPosition[] = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
];

/**
 * Lets the user resize a node, by its sides and its corners. Put it in a node component.
 *
 * @example
 * function ResizableNode({ data, selected }: NodeProps) {
 *   return (
 *     <>
 *       <NodeResizer isVisible={selected} minWidth={100} minHeight={40} />
 *       <div>{data.label}</div>
 *     </>
 *   )
 * }
 */
export function NodeResizer({
  isVisible = true,
  color,
  handleClassName,
  handleStyle,
  lineClassName,
  lineStyle,
  ...options
}: NodeResizerProps) {
  if (!isVisible) {
    return null;
  }
  return (
    <>
      {lines.map((position) => (
        <NodeResizeControl
          key={position}
          {...options}
          position={position}
          variant="line"
          {...(color === undefined ? {} : { color })}
          {...(lineClassName === undefined ? {} : { class: lineClassName })}
          {...(lineStyle ? { style: lineStyle } : {})}
        />
      ))}
      {handles.map((position) => (
        <NodeResizeControl
          key={position}
          {...options}
          position={position}
          {...(color === undefined ? {} : { color })}
          {...(handleClassName === undefined ? {} : { class: handleClassName })}
          {...(handleStyle ? { style: handleStyle } : {})}
        />
      ))}
    </>
  );
}
