import { useCallback, useMemo } from 'hono/jsx';
import { useFlowSelector, useFlowStore } from '../helper/store.js';
import { BackgroundVariant } from '../types/index.js';
import {
  cx,
  getBoundsOfRects,
  getInternalNodesBounds,
} from '../utils/index.js';
import type { Child } from 'hono/jsx';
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
  color,
  bgColor,
  id,
  class: classProp,
  className,
  style,
}: BackgroundProps) {
  const store = useFlowStore();
  const { x, y, zoom } = useFlowSelector(store, (state) => state.viewport);
  const [gapX, gapY] = Array.isArray(gap) ? gap : [gap, gap];
  const scaledGapX = gapX * zoom || 1;
  const scaledGapY = gapY * zoom || 1;
  const patternSize = size ?? (variant === BackgroundVariant.Cross ? 6 : 1);
  const scaledSize = patternSize * zoom;
  const isDots = variant === BackgroundVariant.Dots;
  const isCross = variant === BackgroundVariant.Cross;
  const width = isCross ? scaledSize : scaledGapX;
  const height = isCross ? scaledSize : scaledGapY;
  // dots are centered on the grid, and so are crosses; lines run along it
  const centered = isDots ? scaledSize : scaledSize / 2;
  const offsetX = isDots || isCross ? centered : scaledGapX / 2;
  const offsetY = isDots || isCross ? centered : scaledGapY / 2;
  const svgStyle = useMemo(
    () => ({
      ...style,
      ...(bgColor === undefined ? {} : { backgroundColor: bgColor }),
    }),
    [style, bgColor]
  );
  const patternStyle = useMemo(
    () =>
      color === undefined ? undefined : { [isDots ? 'fill' : 'stroke']: color },
    [color, isDots]
  );
  const patternId = `xy-pattern-${store.id}-${id ?? variant}`;
  return (
    <svg
      class={cx('react-flow__background', classProp, className)}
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
        patternTransform={`translate(-${offsetX},-${offsetY})`}
      >
        {isDots ? (
          <circle
            cx={scaledSize}
            cy={scaledSize}
            r={scaledSize}
            class="react-flow__background-pattern dots"
            style={patternStyle}
          />
        ) : (
          <path
            d={`M${width / 2} 0 V${height} M0 ${height / 2} H${width}`}
            stroke-width={lineWidth}
            class={cx('react-flow__background-pattern', variant)}
            style={patternStyle}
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

// drawn on a 24 by 24 grid, as strokes
const icons = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2',
};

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

const Icon = ({ path }: { path: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path d={path} />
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
    store.instance.zoomIn({ duration: 150 });
    onZoomIn?.();
  }, [store, onZoomIn]);
  const zoomOut = useCallback(() => {
    store.instance.zoomOut({ duration: 150 });
    onZoomOut?.();
  }, [store, onZoomOut]);
  const fitView = useCallback(() => {
    store.fitView({ duration: 150, ...fitViewOptions });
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
      {...(style ? { style } : {})}
    >
      {showZoom ? (
        <>
          <ControlButton
            class="react-flow__controls-zoomin"
            title="Zoom in"
            aria-label="Zoom in"
            disabled={atMax}
            onClick={zoomIn}
          >
            <Icon path={icons.plus} />
          </ControlButton>
          <ControlButton
            class="react-flow__controls-zoomout"
            title="Zoom out"
            aria-label="Zoom out"
            disabled={atMin}
            onClick={zoomOut}
          >
            <Icon path={icons.minus} />
          </ControlButton>
        </>
      ) : null}
      {showFitView ? (
        <ControlButton
          class="react-flow__controls-fitview"
          title="Fit view"
          aria-label="Fit view"
          onClick={fitView}
        >
          <Icon path={icons.fit} />
        </ControlButton>
      ) : null}
      {showInteractive ? (
        <ControlButton
          class="react-flow__controls-interactive"
          title="Toggle interactivity"
          aria-label="Toggle interactivity"
          aria-pressed={locked ? 'true' : 'false'}
          onClick={toggleInteractive}
        >
          <Icon path={locked ? icons.lock : icons.unlock} />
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
};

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
  ariaLabel = 'Mini map',
  onClick,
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
  const offset = 5 * scale;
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
      const ratio = (width / box.width) * store.state.viewport.zoom;
      let last = { x: event.clientX, y: event.clientY };
      const move = (moveEvent: PointerEvent) => {
        const current = store.state.viewport;
        store.setViewport(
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
    [store, pannable, width, elementWidth, elementHeight]
  );
  const onWheel = useCallback(
    (event: WheelEvent) => {
      if (!zoomable) {
        return;
      }
      event.preventDefault();
      store.zoomTo(
        store.state.viewport.zoom *
          2 **
            (-event.deltaY *
              (event.deltaMode === 1 ? 0.05 : 0.002) *
              (event.ctrlKey ? 10 : 1))
      );
    },
    [store, zoomable]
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
      ...(bgColor === undefined ? {} : { backgroundColor: bgColor }),
      width: `${elementWidth}px`,
      height: `${elementHeight}px`,
    }),
    [style, bgColor, elementWidth, elementHeight]
  );
  const maskStyle = useMemo(
    () => (maskColor === undefined ? undefined : { fill: maskColor }),
    [maskColor]
  );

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
        aria-label={ariaLabel}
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
            return (
              <rect
                key={node.id}
                class={cx(
                  'react-flow__minimap-node',
                  node.selected === true && 'selected',
                  attribute(nodeClassName, node)
                )}
                x={positionAbsolute.x}
                y={positionAbsolute.y}
                width={nodeWidth}
                height={nodeHeight}
                rx={nodeBorderRadius}
                ry={nodeBorderRadius}
                stroke-width={
                  stroke === undefined ? undefined : nodeStrokeWidth
                }
                // oxlint-disable-next-line react-perf/jsx-no-new-object-as-prop -- one object for each node of the loop: there is no scope to keep it in
                style={{
                  ...(fill === undefined ? {} : { fill }),
                  ...(stroke === undefined ? {} : { stroke }),
                }}
              />
            );
          }
        )}
        <path
          class="react-flow__minimap-mask"
          d={`M${x - offset},${y - offset}h${width + offset * 2}v${height + offset * 2}h${-width - offset * 2}z M${view.x},${view.y}h${view.width}v${view.height}h${-view.width}z`}
          fill-rule="evenodd"
          pointer-events="none"
          style={maskStyle}
        />
      </svg>
    </Panel>
  );
}
