import { memo, useCallback, useMemo } from 'hono/jsx';
import { isMacOs } from '../helper/keys.js';
import { useFlowSelector, useFlowStore } from '../helper/store.js';
import { BackgroundVariant } from '../types/index.js';
import {
  cx,
  getBoundsOfRects,
  getInternalNodesBounds,
} from '../utils/index.js';
import type { Child, FC } from 'hono/jsx';
import type {
  CSSProperties,
  FitViewOptions,
  Node,
  PanelPosition,
} from '../types/index.js';

export type PanelProps = {
  /** @default 'top-left' */
  position?: PanelPosition;
  class?: string;
  className?: string;
  style?: CSSProperties;
  children?: Child;
  [attribute: string]: unknown;
};

/**
 * Content placed over the flow at one of its corners or sides. It does not move with the viewport.
 *
 * @example
 * <Panel position="top-right"><button onClick={save}>Save</button></Panel>
 */
export function Panel({
  position = 'top-left',
  class: classProp,
  className,
  style,
  children,
  ...rest
}: PanelProps) {
  return (
    <div
      {...rest}
      class={cx(
        'react-flow__panel',
        ...position.split('-'),
        classProp,
        className
      )}
      style={style}
    >
      {children}
    </div>
  );
}

export type BackgroundProps = {
  /** @default 'dots' */
  variant?: BackgroundVariant;
  /** The distance between the dots or the lines; `[x, y]` for a different one each way. @default 20 */
  gap?: number | [number, number];
  /** The radius of the dots, or the length of the crosses. @default 1 (dots), 6 (cross) */
  size?: number;
  /** @default 1 */
  lineWidth?: number;
  /** The color of the pattern. */
  color?: string;
  /** The color behind the pattern. */
  bgColor?: string;
  /** Moves the pattern: one number, or `[x, y]`. @default 0 */
  offset?: number | [number, number];
  /** A class for the dots or the lines themselves. */
  patternClassName?: string;
  /** Needed for several backgrounds in one flow. */
  id?: string;
  class?: string;
  className?: string;
  style?: CSSProperties;
};

/**
 * A pattern of dots, lines or crosses behind the nodes, that pans and zooms with them.
 *
 * @example
 * <Flow nodes={nodes} edges={edges}><Background variant="lines" gap={24} /></Flow>
 */
export function Background({
  variant = BackgroundVariant.Dots,
  gap = 20,
  size,
  lineWidth = 1,
  offset = 0,
  color,
  bgColor,
  patternClassName,
  id,
  class: classProp,
  className,
  style,
}: BackgroundProps) {
  const store = useFlowStore();
  const { x, y, zoom } = useFlowSelector(store, (state) => state.viewport);
  const isDots = variant === BackgroundVariant.Dots;
  const isCross = variant === BackgroundVariant.Cross;
  const patternSize = size ?? (isCross ? 6 : 1);
  const [gapX, gapY] = Array.isArray(gap) ? gap : [gap, gap];
  const scaledGapX = gapX * zoom || 1;
  const scaledGapY = gapY * zoom || 1;
  const scaledSize = patternSize * zoom;
  const [offsetX, offsetY] = Array.isArray(offset) ? offset : [offset, offset];
  // a cross is as large as its size; dots and lines fill the gap
  const width = isCross ? scaledSize : scaledGapX;
  const height = isCross ? scaledSize : scaledGapY;
  const scaledOffsetX = offsetX * zoom + width / 2;
  const scaledOffsetY = offsetY * zoom + height / 2;
  const svgStyle = useMemo(
    () => ({
      ...style,
      ...(bgColor === undefined
        ? {}
        : { '--xy-background-color-props': bgColor }),
      ...(color === undefined
        ? {}
        : { '--xy-background-pattern-color-props': color }),
    }),
    [style, bgColor, color]
  );
  const patternId = `xy-pattern-${store.id}-${id ?? variant}`;
  return (
    <svg
      class={cx(
        'react-flow__background',
        'react-flow__container',
        classProp,
        className
      )}
      style={svgStyle}
      data-testid="rf__background"
    >
      <pattern
        id={patternId}
        x={x % scaledGapX}
        y={y % scaledGapY}
        width={scaledGapX}
        height={scaledGapY}
        patternUnits="userSpaceOnUse"
        patternTransform={`translate(-${scaledOffsetX},-${scaledOffsetY})`}
      >
        {isDots ? (
          <circle
            cx={scaledSize / 2}
            cy={scaledSize / 2}
            r={scaledSize / 2}
            class={cx(
              'react-flow__background-pattern',
              'dots',
              patternClassName
            )}
          />
        ) : (
          <path
            d={`M${width / 2} 0 V${height} M0 ${height / 2} H${width}`}
            stroke-width={lineWidth}
            class={cx(
              'react-flow__background-pattern',
              variant,
              patternClassName
            )}
          />
        )}
      </pattern>
      <rect
        x="0"
        y="0"
        width="100%"
        height="100%"
        fill={`url(#${patternId})`}
      />
    </svg>
  );
}

// the icons of React Flow: filled shapes, each in a box of its own
const icons = {
  plus: [
    '0 0 32 32',
    'M32 18.133H18.133V32h-4.266V18.133H0v-4.266h13.867V0h4.266v13.867H32z',
  ],
  minus: ['0 0 32 5', 'M0 0h32v4.2H0z'],
  fit: [
    '0 0 32 30',
    'M3.692 4.63c0-.53.4-.938.939-.938h5.215V0H4.708C2.13 0 0 2.054 0 4.63v5.216h3.692V4.631zM27.354 0h-5.2v3.692h5.17c.53 0 .984.4.984.939v5.215H32V4.631A4.624 4.624 0 0027.354 0zm.954 24.83c0 .532-.4.94-.939.94h-5.215v3.768h5.215c2.577 0 4.631-2.13 4.631-4.707v-5.139h-3.692v5.139zm-23.677.94c-.531 0-.939-.4-.939-.94v-5.138H0v5.139c0 2.577 2.13 4.707 4.708 4.707h5.138V25.77H4.631z',
  ],
  lock: [
    '0 0 25 32',
    'M21.333 10.667H19.81V7.619C19.81 3.429 16.38 0 12.19 0 8 0 4.571 3.429 4.571 7.619v3.048H3.048A3.056 3.056 0 000 13.714v15.238A3.056 3.056 0 003.048 32h18.285a3.056 3.056 0 003.048-3.048V13.714a3.056 3.056 0 00-3.048-3.047zM12.19 24.533a3.056 3.056 0 01-3.047-3.047 3.056 3.056 0 013.047-3.048 3.056 3.056 0 013.048 3.048 3.056 3.056 0 01-3.048 3.047zm4.724-13.866H7.467V7.619c0-2.59 2.133-4.724 4.723-4.724 2.591 0 4.724 2.133 4.724 4.724v3.048z',
  ],
  unlock: [
    '0 0 25 32',
    'M21.333 10.667H19.81V7.619C19.81 3.429 16.38 0 12.19 0c-4.114 1.828-1.37 2.133.305 2.438 1.676.305 4.42 2.59 4.42 5.181v3.048H3.047A3.056 3.056 0 000 13.714v15.238A3.056 3.056 0 003.048 32h18.285a3.056 3.056 0 003.048-3.048V13.714a3.056 3.056 0 00-3.048-3.047zM12.19 24.533a3.056 3.056 0 01-3.047-3.047 3.056 3.056 0 013.047-3.048 3.056 3.056 0 013.048 3.048 3.056 3.056 0 01-3.048 3.047z',
  ],
} as const;

export type ControlButtonProps = {
  class?: string;
  className?: string;
  children?: Child;
  [attribute: string]: unknown;
};

/** A button for `Controls`: pass it as a child to add your own. */
export function ControlButton({
  class: classProp,
  className,
  children,
  ...rest
}: ControlButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      class={cx('react-flow__controls-button', classProp, className)}
    >
      {children}
    </button>
  );
}

export type ControlsProps = {
  /** @default true */
  showZoom?: boolean;
  /** @default true */
  showFitView?: boolean;
  /** The lock button, which turns dragging, connecting and selecting off and on. @default true */
  showInteractive?: boolean;
  fitViewOptions?: FitViewOptions;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onFitView?: () => void;
  onInteractiveChange?: (interactive: boolean) => void;
  /** @default 'bottom-left' */
  position?: PanelPosition;
  /** @default 'vertical' */
  orientation?: 'vertical' | 'horizontal';
  class?: string;
  className?: string;
  style?: CSSProperties;
  /** More buttons: `ControlButton`. */
  children?: Child;
};

const Icon = ({ name }: { name: keyof typeof icons }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox={icons[name][0]}>
    <path d={icons[name][1]} />
  </svg>
);

/**
 * Buttons to zoom in and out, fit the view, and lock the flow.
 *
 * @example
 * <Flow nodes={nodes} edges={edges}><Controls /></Flow>
 */
export function Controls({
  showZoom = true,
  showFitView = true,
  showInteractive = true,
  fitViewOptions,
  onZoomIn,
  onZoomOut,
  onFitView,
  onInteractiveChange,
  position = 'bottom-left',
  orientation = 'vertical',
  class: classProp,
  className,
  style,
  children,
}: ControlsProps) {
  const store = useFlowStore();
  useFlowSelector(store, (state) => state.props.ariaLabelConfig);
  const labels = store.ariaLabels;
  const locked = useFlowSelector(store, (state) => state.locked);
  const atMin = useFlowSelector(
    store,
    (state) => state.viewport.zoom <= (state.props.minZoom ?? 0.5)
  );
  const atMax = useFlowSelector(
    store,
    (state) => state.viewport.zoom >= (state.props.maxZoom ?? 2)
  );
  const zoomIn = useCallback(() => {
    void store.instance.zoomIn({ duration: 150 });
    onZoomIn?.();
  }, [store, onZoomIn]);
  const zoomOut = useCallback(() => {
    void store.instance.zoomOut({ duration: 150 });
    onZoomOut?.();
  }, [store, onZoomOut]);
  const fitView = useCallback(() => {
    void store.fitView({ duration: 150, ...fitViewOptions });
    onFitView?.();
  }, [store, fitViewOptions, onFitView]);
  const toggleInteractive = useCallback(() => {
    store.set({ locked: !locked });
    onInteractiveChange?.(locked);
  }, [store, locked, onInteractiveChange]);
  return (
    <Panel
      position={position}
      class={cx('react-flow__controls', orientation, classProp, className)}
      data-testid="rf__controls"
      aria-label={labels['controls.ariaLabel']}
      {...(style ? { style } : {})}
    >
      {showZoom ? (
        <>
          <ControlButton
            class="react-flow__controls-zoomin"
            title={labels['controls.zoomIn.ariaLabel']}
            aria-label={labels['controls.zoomIn.ariaLabel']}
            disabled={atMax}
            onClick={zoomIn}
          >
            <Icon name="plus" />
          </ControlButton>
          <ControlButton
            class="react-flow__controls-zoomout"
            title={labels['controls.zoomOut.ariaLabel']}
            aria-label={labels['controls.zoomOut.ariaLabel']}
            disabled={atMin}
            onClick={zoomOut}
          >
            <Icon name="minus" />
          </ControlButton>
        </>
      ) : null}
      {showFitView ? (
        <ControlButton
          class="react-flow__controls-fitview"
          title={labels['controls.fitView.ariaLabel']}
          aria-label={labels['controls.fitView.ariaLabel']}
          onClick={fitView}
        >
          <Icon name="fit" />
        </ControlButton>
      ) : null}
      {showInteractive ? (
        <ControlButton
          class="react-flow__controls-interactive"
          title={labels['controls.interactive.ariaLabel']}
          aria-label={labels['controls.interactive.ariaLabel']}
          aria-pressed={locked ? 'true' : 'false'}
          onClick={toggleInteractive}
        >
          <Icon name={locked ? 'lock' : 'unlock'} />
        </ControlButton>
      ) : null}
      {children}
    </Panel>
  );
}

type NodeAttribute<Value> = Value | ((node: Node) => Value);

export type MiniMapProps = {
  /** The fill of the nodes, or a function of the node. */
  nodeColor?: NodeAttribute<string>;
  nodeStrokeColor?: NodeAttribute<string>;
  nodeClassName?: NodeAttribute<string>;
  /** @default 5 */
  nodeBorderRadius?: number;
  /** @default 2 */
  nodeStrokeWidth?: number;
  /** The color of what is outside the view. */
  maskColor?: string;
  bgColor?: string;
  /** Dragging on the map pans the flow. @default false */
  pannable?: boolean;
  /** The wheel over the map zooms the flow. @default false */
  zoomable?: boolean;
  /** @default 'bottom-right' */
  position?: PanelPosition;
  /** The size of the map: `{ width: 200, height: 150 }` by default. */
  style?: CSSProperties & { width?: number; height?: number };
  class?: string;
  className?: string;
  ariaLabel?: string;
  onClick?: (event: MouseEvent, position: { x: number; y: number }) => void;
  onNodeClick?: (event: MouseEvent, node: Node) => void;
  /** The component that draws a node: `MiniMapNode` by default. */
  nodeComponent?: FC<MiniMapNodeProps>;
  /** The line around the part in view. */
  maskStrokeColor?: string;
  /** @default 1 */
  maskStrokeWidth?: number;
  /** The margin around the nodes, in pixels of the map. @default 5 */
  offsetScale?: number;
  /** Dragging the map moves the view the other way. */
  inversePan?: boolean;
  /** How fast the wheel zooms. @default 1 */
  zoomStep?: number;
};

export type MiniMapNodeProps = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  borderRadius: number;
  class?: string;
  className?: string;
  color?: string;
  shapeRendering: string;
  strokeColor?: string;
  strokeWidth?: number;
  style?: CSSProperties;
  selected: boolean;
  onClick?: (event: MouseEvent, id: string) => void;
};

/** A node of the mini map: a rectangle. Pass a component of your own as `nodeComponent` to draw something else. */
export const MiniMapNode = memo(
  ({
    id,
    x,
    y,
    width,
    height,
    style,
    color,
    strokeColor,
    strokeWidth,
    class: classProp,
    className,
    borderRadius,
    shapeRendering,
    selected,
    onClick,
  }: MiniMapNodeProps) => {
    const fill = color ?? style?.background ?? style?.backgroundColor;
    const click = useMemo(
      () =>
        onClick &&
        ((event: MouseEvent) => {
          onClick(event, id);
        }),
      [onClick, id]
    );
    return (
      <rect
        class={cx(
          'react-flow__minimap-node',
          selected && 'selected',
          classProp,
          className
        )}
        x={x}
        y={y}
        rx={borderRadius}
        ry={borderRadius}
        width={width}
        height={height}
        // oxlint-disable-next-line react-perf/jsx-no-new-object-as-prop -- the component is memoized
        style={{
          ...(fill === undefined ? {} : { fill: String(fill) }),
          ...(strokeColor === undefined ? {} : { stroke: strokeColor }),
          ...(strokeWidth === undefined ? {} : { strokeWidth }),
        }}
        shape-rendering={shapeRendering}
        onClick={click}
      />
    );
  }
);

const attribute = (value: NodeAttribute<string> | undefined, node: Node) =>
  typeof value === 'function' ? value(node) : value;

/** Where the element an event was listened on is, with the size it was given until the page has laid it out. */
const boxOf = (event: Event, width: number, height: number) => {
  const rect =
    event.currentTarget instanceof Element
      ? event.currentTarget.getBoundingClientRect()
      : undefined;
  return {
    left: rect?.left ?? 0,
    top: rect?.top ?? 0,
    width: rect !== undefined && rect.width > 0 ? rect.width : width,
    height: rect !== undefined && rect.height > 0 ? rect.height : height,
  };
};

/**
 * A small view of the whole flow, with the part that is visible left clear.
 *
 * @example
 * <Flow nodes={nodes} edges={edges}><MiniMap pannable zoomable nodeColor={(node) => (node.selected ? 'tomato' : '#ddd')} /></Flow>
 */
export function MiniMap({
  nodeColor,
  nodeStrokeColor,
  nodeClassName,
  nodeBorderRadius = 5,
  nodeStrokeWidth = 2,
  maskColor,
  bgColor,
  pannable = false,
  zoomable = false,
  position = 'bottom-right',
  style,
  class: classProp,
  className,
  ariaLabel,
  onClick,
  onNodeClick,
  nodeComponent: NodeComponent = MiniMapNode,
  maskStrokeColor,
  maskStrokeWidth,
  offsetScale = 5,
  inversePan = false,
  zoomStep = 1,
}: MiniMapProps) {
  const store = useFlowStore();
  const lookup = useFlowSelector(store, (state) => state.nodeLookup);
  const viewport = useFlowSelector(store, (state) => state.viewport);
  const viewWidth = useFlowSelector(store, (state) => state.width);
  const viewHeight = useFlowSelector(store, (state) => state.height);

  const elementWidth = style?.width ?? 200;
  const elementHeight = style?.height ?? 150;
  const nodes = [...lookup.values()].filter(
    ({ node, width, height }) => node.hidden !== true && width > 0 && height > 0
  );
  const view = {
    x: -viewport.x / viewport.zoom,
    y: -viewport.y / viewport.zoom,
    width: viewWidth / viewport.zoom,
    height: viewHeight / viewport.zoom,
  };
  const bounds =
    nodes.length > 0
      ? getBoundsOfRects(getInternalNodesBounds(nodes), view)
      : view;
  // how many units of the flow one pixel of the map shows
  const scale =
    Math.max(bounds.width / elementWidth, bounds.height / elementHeight) || 1;
  const offset = offsetScale * scale;
  const x = bounds.x - (scale * elementWidth - bounds.width) / 2 - offset;
  const y = bounds.y - (scale * elementHeight - bounds.height) / 2 - offset;
  const width = scale * elementWidth + offset * 2;
  const height = scale * elementHeight + offset * 2;

  const onPointerDown = useCallback(
    (event: PointerEvent) => {
      if (!pannable) {
        return;
      }
      event.preventDefault();
      const box = boxOf(event, elementWidth, elementHeight);
      // a pixel of the map is this many pixels of the view
      const ratio =
        (width / box.width) * store.state.viewport.zoom * (inversePan ? -1 : 1);
      let last = { x: event.clientX, y: event.clientY };
      const move = (moveEvent: PointerEvent) => {
        const current = store.state.viewport;
        void store.setViewport(
          {
            ...current,
            x: current.x - (moveEvent.clientX - last.x) * ratio,
            y: current.y - (moveEvent.clientY - last.y) * ratio,
          },
          undefined,
          moveEvent
        );
        last = { x: moveEvent.clientX, y: moveEvent.clientY };
      };
      const up = () => {
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', up);
      };
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up);
    },
    [store, pannable, inversePan, width, elementWidth, elementHeight]
  );
  const onWheel = useCallback(
    (event: WheelEvent) => {
      if (!zoomable) {
        return;
      }
      event.preventDefault();
      void store.zoomTo(
        store.state.viewport.zoom *
          2 **
            (-event.deltaY *
              (event.deltaMode === 1 ? 0.05 : 0.002) *
              zoomStep *
              (event.ctrlKey && isMacOs() ? 10 : 1))
      );
    },
    [store, zoomable, zoomStep]
  );
  const onMapClick = useMemo(
    () =>
      onClick &&
      ((event: MouseEvent) => {
        const box = boxOf(event, elementWidth, elementHeight);
        onClick(event, {
          x: x + ((event.clientX - box.left) / box.width) * width,
          y: y + ((event.clientY - box.top) / box.height) * height,
        });
      }),
    [onClick, x, y, width, height, elementWidth, elementHeight]
  );
  const panelStyle = useMemo(
    () => ({
      ...style,
      ...(bgColor === undefined
        ? {}
        : { '--xy-minimap-background-color-props': bgColor }),
      ...(maskColor === undefined
        ? {}
        : { '--xy-minimap-mask-background-color-props': maskColor }),
      ...(maskStrokeColor === undefined
        ? {}
        : { '--xy-minimap-mask-stroke-color-props': maskStrokeColor }),
      ...(maskStrokeWidth === undefined
        ? {}
        : { '--xy-minimap-mask-stroke-width-props': maskStrokeWidth * scale }),
      ...(typeof nodeColor === 'string'
        ? { '--xy-minimap-node-background-color-props': nodeColor }
        : {}),
      ...(typeof nodeStrokeColor === 'string'
        ? { '--xy-minimap-node-stroke-color-props': nodeStrokeColor }
        : {}),
      '--xy-minimap-node-stroke-width-props': nodeStrokeWidth,
      width: `${elementWidth}px`,
      height: `${elementHeight}px`,
    }),
    [
      style,
      bgColor,
      maskColor,
      maskStrokeColor,
      maskStrokeWidth,
      scale,
      nodeColor,
      nodeStrokeColor,
      nodeStrokeWidth,
      elementWidth,
      elementHeight,
    ]
  );
  const onMapNodeClick = useMemo(
    () =>
      onNodeClick &&
      ((event: MouseEvent, id: string) => {
        const clicked = store.state.nodeLookup.get(id);
        if (clicked) {
          onNodeClick(event, clicked.node);
        }
      }),
    [store, onNodeClick]
  );
  // Chrome draws the small rectangles sharper this way
  const shapeRendering =
    typeof globalThis === 'undefined' || 'chrome' in globalThis
      ? 'crispEdges'
      : 'geometricPrecision';

  return (
    <Panel
      position={position}
      class={cx('react-flow__minimap', classProp, className)}
      data-testid="rf__minimap"
      style={panelStyle}
    >
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the map is a shortcut for the pointer; the keyboard moves the view with the controls */}
      <svg
        width={elementWidth}
        height={elementHeight}
        viewBox={`${x} ${y} ${width} ${height}`}
        class="react-flow__minimap-svg"
        role="img"
        aria-label={ariaLabel ?? store.ariaLabels['minimap.ariaLabel']}
        onPointerDown={onPointerDown}
        onWheel={onWheel}
        onClick={onMapClick}
      >
        {nodes.map(
          ({
            node,
            positionAbsolute,
            width: nodeWidth,
            height: nodeHeight,
          }) => {
            const fill = attribute(nodeColor, node);
            const stroke = attribute(nodeStrokeColor, node);
            const nodeClass = attribute(nodeClassName, node);
            return (
              <NodeComponent
                key={node.id}
                id={node.id}
                x={positionAbsolute.x}
                y={positionAbsolute.y}
                width={nodeWidth}
                height={nodeHeight}
                borderRadius={nodeBorderRadius}
                shapeRendering={shapeRendering}
                selected={node.selected === true}
                strokeWidth={nodeStrokeWidth}
                {...(node.style ? { style: node.style } : {})}
                {...(nodeClass === undefined ? {} : { className: nodeClass })}
                {...(fill === undefined ? {} : { color: fill })}
                {...(stroke === undefined ? {} : { strokeColor: stroke })}
                {...(onMapNodeClick ? { onClick: onMapNodeClick } : {})}
              />
            );
          }
        )}
        <path
          class="react-flow__minimap-mask"
          d={`M${x - offset},${y - offset}h${width + offset * 2}v${height + offset * 2}h${-width - offset * 2}z M${view.x},${view.y}h${view.width}v${view.height}h${-view.width}z`}
          fill-rule="evenodd"
          pointer-events="none"
        />
      </svg>
    </Panel>
  );
}
