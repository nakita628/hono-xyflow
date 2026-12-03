import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'hono/jsx';
import {
  getHandleEndpoint,
  useFlowSelector,
  useFlowStore,
} from '../helper/store.js';
import type { FlowState } from '../helper/store.js';
import { ConnectionLineType, MarkerType, Position } from '../types/index.js';
import {
  cx,
  getBezierPath,
  getSimpleBezierPath,
  getSmoothStepPath,
  getStraightPath,
} from '../utils/index.js';
import { createPortal } from 'hono/jsx/dom';
import type { Child, Context } from 'hono/jsx';
import type {
  CSSProperties,
  Edge,
  EdgeMarker,
  EdgeMarkerType,
  EdgeProps,
  EdgeTypes,
  InternalNode,
  ZIndexMode,
} from '../types/index.js';

type EdgeLabelProps = Pick<
  EdgeProps,
  | 'label'
  | 'labelStyle'
  | 'labelShowBg'
  | 'labelBgStyle'
  | 'labelBgPadding'
  | 'labelBgBorderRadius'
>;

const defaultLabelBgPadding: [number, number] = [2, 4];

/** The label of an edge: SVG text centered on a point, on a background sized to the text. */
export function EdgeText({
  x,
  y,
  label,
  labelStyle,
  labelShowBg = true,
  labelBgStyle,
  labelBgPadding = defaultLabelBgPadding,
  labelBgBorderRadius = 2,
}: EdgeLabelProps & { x: number; y: number }) {
  const ref = useRef<SVGTextElement>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(
    null
  );
  useLayoutEffect(() => {
    const element = ref.current;
    // not every DOM measures SVG: the ones tests run in, for example
    const measured =
      element && 'getBBox' in element ? element.getBBox() : undefined;
    if (measured && measured.width > 0) {
      const { width: measuredWidth, height: measuredHeight } = measured;
      setBox((previous) =>
        previous?.width === measuredWidth && previous.height === measuredHeight
          ? previous
          : { width: measuredWidth, height: measuredHeight }
      );
    }
  }, [label]);
  // until the text is measured (and on the server), a size guessed from its length
  const width =
    box?.width ??
    (typeof label === 'string' || typeof label === 'number'
      ? String(label).length * 6
      : 0);
  const height = box?.height ?? 12;
  return (
    <g
      transform={`translate(${x - width / 2} ${y - height / 2})`}
      class="react-flow__edge-textwrapper"
    >
      {labelShowBg ? (
        <rect
          width={width + 2 * labelBgPadding[0]}
          x={-labelBgPadding[0]}
          y={-labelBgPadding[1]}
          height={height + 2 * labelBgPadding[1]}
          class="react-flow__edge-textbg"
          style={labelBgStyle}
          rx={labelBgBorderRadius}
          ry={labelBgBorderRadius}
        />
      ) : null}
      <text
        class="react-flow__edge-text"
        y={height / 2}
        dy="0.3em"
        ref={ref}
        style={labelStyle}
      >
        {label}
      </text>
    </g>
  );
}

export type BaseEdgeProps = {
  /** The `d` of the path: from `getBezierPath`, `getSmoothStepPath`, `getStraightPath`, or your own. */
  path: string;
  id?: string;
  /** Where the label goes. */
  labelX?: number;
  labelY?: number;
  markerStart?: string | undefined;
  markerEnd?: string | undefined;
  /** @default 20 */
  interactionWidth?: number | undefined;
  style?: CSSProperties | undefined;
  class?: string;
  className?: string;
} & EdgeLabelProps;

/**
 * The path of an edge, with the wider invisible path that makes it easy to click, and its label.
 * Custom edges render it with a path of their own.
 *
 * @example
 * function MyEdge(props: EdgeProps) {
 *   const [path, labelX, labelY] = getBezierPath(props)
 *   return <BaseEdge path={path} labelX={labelX} labelY={labelY} label={props.label} markerEnd={props.markerEnd} />
 * }
 */
export function BaseEdge({
  path,
  id,
  labelX,
  labelY,
  label,
  labelStyle,
  labelShowBg,
  labelBgStyle,
  labelBgPadding,
  labelBgBorderRadius,
  markerStart,
  markerEnd,
  interactionWidth = 20,
  style,
  class: classProp,
  className,
}: BaseEdgeProps) {
  return (
    <>
      <path
        id={id}
        d={path}
        fill="none"
        class={cx('react-flow__edge-path', classProp, className)}
        style={style}
        marker-start={markerStart}
        marker-end={markerEnd}
      />
      {interactionWidth ? (
        <path
          d={path}
          fill="none"
          stroke-opacity="0"
          stroke-width={interactionWidth}
          class="react-flow__edge-interaction"
        />
      ) : null}
      {label !== undefined &&
      label !== null &&
      label !== '' &&
      labelX !== undefined &&
      labelY !== undefined ? (
        <EdgeText
          x={labelX}
          y={labelY}
          label={label}
          {...(labelStyle ? { labelStyle } : {})}
          {...(labelShowBg === undefined ? {} : { labelShowBg })}
          {...(labelBgStyle ? { labelBgStyle } : {})}
          {...(labelBgPadding ? { labelBgPadding } : {})}
          {...(labelBgBorderRadius === undefined
            ? {}
            : { labelBgBorderRadius })}
        />
      ) : null}
    </>
  );
}

const builtinEdge =
  (getPath: (props: EdgeProps) => [string, number, number, number, number]) =>
  (props: EdgeProps) => {
    const [path, labelX, labelY] = getPath(props);
    return (
      <BaseEdge
        path={path}
        labelX={labelX}
        labelY={labelY}
        label={props.label}
        markerStart={props.markerStart}
        markerEnd={props.markerEnd}
        interactionWidth={props.interactionWidth}
        style={props.style}
        {...(props.labelStyle ? { labelStyle: props.labelStyle } : {})}
        {...(props.labelShowBg === undefined
          ? {}
          : { labelShowBg: props.labelShowBg })}
        {...(props.labelBgStyle ? { labelBgStyle: props.labelBgStyle } : {})}
        {...(props.labelBgPadding
          ? { labelBgPadding: props.labelBgPadding }
          : {})}
        {...(props.labelBgBorderRadius === undefined
          ? {}
          : { labelBgBorderRadius: props.labelBgBorderRadius })}
      />
    );
  };

type PathOptions = NonNullable<Edge['pathOptions']>;

/** The options of the path that were given, without the ones left out: `undefined` is not a value for the path functions. */
const withOptions = <Key extends keyof PathOptions>(
  options: PathOptions | undefined,
  ...keys: Key[]
) => {
  const given: { [K in Key]?: number } = {};
  for (const key of keys) {
    const value = options?.[key];
    if (value !== undefined) {
      given[key] = value;
    }
  }
  return given;
};

/** The default edge: a curve. */
export const BezierEdge = builtinEdge((props) =>
  getBezierPath({ ...props, ...withOptions(props.pathOptions, 'curvature') })
);
export const SimpleBezierEdge = builtinEdge((props) =>
  getSimpleBezierPath(props)
);
export const StraightEdge = builtinEdge((props) => getStraightPath(props));
/** Horizontal and vertical segments with rounded corners. */
export const SmoothStepEdge = builtinEdge((props) =>
  getSmoothStepPath({
    ...props,
    ...withOptions(props.pathOptions, 'borderRadius', 'offset'),
  })
);
/** Horizontal and vertical segments with square corners. */
export const StepEdge = builtinEdge((props) =>
  getSmoothStepPath({
    ...props,
    ...withOptions(props.pathOptions, 'offset'),
    borderRadius: 0,
  })
);

export const builtinEdgeTypes = {
  default: BezierEdge,
  straight: StraightEdge,
  step: StepEdge,
  smoothstep: SmoothStepEdge,
  simplebezier: SimpleBezierEdge,
};

const builtinEdges = new Map<string, EdgeTypes[string]>(
  Object.entries(builtinEdgeTypes)
);

// ---------------------------------------------------------------------------
// Markers

const markerKey = (marker: EdgeMarker, flowId: string) => {
  const description = Object.entries(marker)
    .toSorted(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
  return `xy-marker-${flowId}__${description}`.replaceAll(
    /[^a-zA-Z0-9_-]/gu,
    '_'
  );
};

/** The id of the SVG marker for an edge marker: markers that look the same share one. */
export function getMarkerId(
  marker: EdgeMarkerType | undefined,
  flowId: string
): string | undefined {
  if (marker === undefined || marker === '') {
    return undefined;
  }
  if (typeof marker === 'string') {
    return marker;
  }
  return markerKey(marker, flowId);
}

const markerUrl = (marker: EdgeMarkerType | undefined, flowId: string) => {
  const id = getMarkerId(marker, flowId);
  return id === undefined ? undefined : `url('#${id}')`;
};

function MarkerDefinitions({
  markers,
  flowId,
  defaultColor,
}: {
  markers: EdgeMarker[];
  flowId: string;
  /** The color of the markers that have none; `null` leaves it to the stylesheet. */
  defaultColor: string | null;
}) {
  if (markers.length === 0) {
    return null;
  }
  return (
    <svg class="react-flow__marker" aria-hidden="true">
      <defs>
        {markers.map((marker) => {
          const closed = marker.type === MarkerType.ArrowClosed;
          const color = marker.color ?? defaultColor;
          // oxlint-disable-next-line react-perf/jsx-no-new-object-as-prop -- one object for each marker of the loop: there is no scope to keep it in
          const colors =
            color === null
              ? {}
              : { stroke: color, ...(closed ? { fill: color } : {}) };
          return (
            <marker
              key={getMarkerId(marker, flowId)}
              id={getMarkerId(marker, flowId)}
              class="react-flow__arrowhead"
              markerWidth={marker.width ?? 12.5}
              markerHeight={marker.height ?? 12.5}
              viewBox="-10 -10 20 20"
              markerUnits={marker.markerUnits ?? 'strokeWidth'}
              orient={marker.orient ?? 'auto-start-reverse'}
              refX="0"
              refY="0"
            >
              <polyline
                class={closed ? 'arrowclosed' : 'arrow'}
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width={marker.strokeWidth ?? 1}
                fill={closed ? undefined : 'none'}
                points={closed ? '-5,-4 0,0 -5,4 -5,-4' : '-5,-4 0,0 -5,4'}
                style={colors}
              />
            </marker>
          );
        })}
      </defs>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Edges

type EdgeWrapperProps = {
  edge: Edge;
  defaults: Partial<Edge> | undefined;
  source: InternalNode | undefined;
  target: InternalNode | undefined;
  Component: EdgeTypes[string];
  type: string;
  selectable: boolean;
  focusable: boolean;
  flowId: string;
  /** Where it is stacked, among the edges and the nodes. */
  zIndex: number;
  noPanClassName: string;
  describedBy: string | undefined;
  /** Whether a click on it is listened to: an edge that is neither selected nor clicked lets the pointer through. */
  clickable: boolean;
  /** Which ends can be dragged to another handle. */
  reconnectable: boolean | 'source' | 'target';
  reconnectRadius: number;
  /** Its end is being dragged: the connection line stands in for it. */
  reconnecting: boolean;
};

/** The middle of the circle that grabs an end of an edge: moved off the handle, along the direction the edge leaves it. */
const anchorCenter = (
  x: number,
  y: number,
  position: Position,
  radius: number
): [number, number] => {
  switch (position) {
    case Position.Left:
      return [x - radius, y];
    case Position.Right:
      return [x + radius, y];
    case Position.Top:
      return [x, y - radius];
    case Position.Bottom:
      break;
  }
  return [x, y + radius];
};

const EdgeWrapper = memo(
  ({
    edge: own,
    defaults,
    source,
    target,
    Component,
    type,
    selectable,
    focusable,
    flowId,
    zIndex,
    noPanClassName,
    describedBy,
    clickable,
    reconnectable,
    reconnectRadius,
    reconnecting,
  }: EdgeWrapperProps) => {
    // the pointer is over an end that can be dragged to another handle
    const [updating, setUpdating] = useState(false);
    const startUpdating = useCallback(() => {
      setUpdating(true);
    }, []);
    const stopUpdating = useCallback(() => {
      setUpdating(false);
    }, []);
    // an edge to a node that does not exist (yet) is not drawn
    if (!source || !target || reconnecting) {
      return null;
    }
    const edge = defaults ? { ...defaults, ...own } : own;
    const from = getHandleEndpoint(source, 'source', edge.sourceHandle);
    const to = getHandleEndpoint(target, 'target', edge.targetHandle);
    const markerStart = markerUrl(edge.markerStart, flowId);
    const markerEnd = markerUrl(edge.markerEnd, flowId);
    const props: EdgeProps = {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type,
      sourceX: from.x,
      sourceY: from.y,
      targetX: to.x,
      targetY: to.y,
      sourcePosition: from.position,
      targetPosition: to.position,
      selected: edge.selected ?? false,
      animated: edge.animated ?? false,
      selectable,
      deletable: edge.deletable ?? true,
      ...(edge.sourceHandle === undefined
        ? {}
        : { sourceHandleId: edge.sourceHandle }),
      ...(edge.targetHandle === undefined
        ? {}
        : { targetHandleId: edge.targetHandle }),
      ...(edge.data === undefined ? {} : { data: edge.data }),
      ...(edge.label === undefined ? {} : { label: edge.label }),
      ...(edge.labelStyle ? { labelStyle: edge.labelStyle } : {}),
      ...(edge.labelShowBg === undefined
        ? {}
        : { labelShowBg: edge.labelShowBg }),
      ...(edge.labelBgStyle ? { labelBgStyle: edge.labelBgStyle } : {}),
      ...(edge.labelBgPadding ? { labelBgPadding: edge.labelBgPadding } : {}),
      ...(edge.labelBgBorderRadius === undefined
        ? {}
        : { labelBgBorderRadius: edge.labelBgBorderRadius }),
      ...(edge.style ? { style: edge.style } : {}),
      ...(markerStart === undefined ? {} : { markerStart }),
      ...(markerEnd === undefined ? {} : { markerEnd }),
      ...(edge.interactionWidth === undefined
        ? {}
        : { interactionWidth: edge.interactionWidth }),
      ...(edge.pathOptions ? { pathOptions: edge.pathOptions } : {}),
    };
    return (
      // each edge has an SVG of its own, so that it can be stacked among the nodes
      // oxlint-disable-next-line react-perf/jsx-no-new-object-as-prop -- the component is memoized: it renders when the edge changes
      <svg style={{ zIndex }}>
        <g
          class={cx(
            'react-flow__edge',
            `react-flow__edge-${type}`,
            edge.className,
            // an edge is clicked, not dragged: a press on it does not pan the view
            noPanClassName,
            edge.selected === true && 'selected',
            edge.animated === true && 'animated',
            !selectable && !clickable && 'inactive',
            updating && 'updating',
            selectable && 'selectable'
          )}
          data-id={edge.id}
          tabindex={focusable ? 0 : undefined}
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an edge is a group of SVG shapes; no element says that
          role="group"
          aria-roledescription="edge"
          aria-describedby={describedBy}
          aria-label={
            edge.ariaLabel ?? `Edge from ${edge.source} to ${edge.target}`
          }
        >
          <Component {...props} />
          {(['source', 'target'] as const).map((end) => {
            if (reconnectable !== true && reconnectable !== end) {
              return null;
            }
            const point = end === 'source' ? from : to;
            const [centerX, centerY] = anchorCenter(
              point.x,
              point.y,
              point.position,
              reconnectRadius
            );
            return (
              <circle
                key={end}
                class={`react-flow__edgeupdater react-flow__edgeupdater-${end}`}
                onMouseEnter={startUpdating}
                onMouseOut={stopUpdating}
                cx={centerX}
                cy={centerY}
                r={reconnectRadius}
                stroke="transparent"
                fill="transparent"
              />
            );
          })}
        </g>
      </svg>
    );
  }
);

/**
 * Where an edge is stacked: above the others when it is selected, and at the level of its nodes when they are
 * inside a parent or selected, so that it is not drawn under the parent.
 */
export function getElevatedEdgeZIndex(
  edge: Pick<Edge, 'selected' | 'zIndex'>,
  source: InternalNode,
  target: InternalNode,
  elevateOnSelect: boolean,
  zIndexMode: ZIndexMode
): number {
  const zIndex = edge.zIndex ?? 0;
  if (zIndexMode === 'manual') {
    return zIndex;
  }
  const level = ({ node, z }: InternalNode) =>
    node.parentId !== undefined || (elevateOnSelect && node.selected === true)
      ? z
      : 0;
  return (
    (elevateOnSelect && edge.selected === true ? zIndex + 1000 : zIndex) +
    Math.max(level(source), level(target))
  );
}

function connectionPath(
  type: ConnectionLineType,
  params: Parameters<typeof getStraightPath>[0] &
    Parameters<typeof getBezierPath>[0]
) {
  switch (type) {
    case ConnectionLineType.Straight:
      return getStraightPath(params);
    case ConnectionLineType.Step:
      return getSmoothStepPath({ ...params, borderRadius: 0 });
    case ConnectionLineType.SmoothStep:
      return getSmoothStepPath(params);
    case ConnectionLineType.SimpleBezier:
      return getSimpleBezierPath(params);
    case ConnectionLineType.Bezier:
      break;
  }
  return getBezierPath(params);
}

/** The class of a connection line: nothing while it points at no handle. */
const validity = (isValid: boolean | null) => {
  if (isValid === null) {
    return undefined;
  }
  return isValid ? 'valid' : 'invalid';
};

export function ConnectionLine() {
  const store = useFlowStore();
  const connection = useFlowSelector(store, (state) => state.connection);
  const type = useFlowSelector(
    store,
    (state) => state.props.connectionLineType ?? ConnectionLineType.Bezier
  );
  const style = useFlowSelector(
    store,
    (state) => state.props.connectionLineStyle
  );
  const containerStyle = useFlowSelector(
    store,
    (state) => state.props.connectionLineContainerStyle
  );
  const Custom = useFlowSelector(
    store,
    (state) => state.props.connectionLineComponent
  );
  const fromNode = useFlowSelector(store, (state) =>
    state.connection
      ? state.nodeLookup.get(state.connection.fromNodeId)
      : undefined
  );
  const toNode = useFlowSelector(store, (state) =>
    state.connection?.toHandle
      ? state.nodeLookup.get(state.connection.toHandle.nodeId)
      : undefined
  );
  if (!connection) {
    return null;
  }
  const status = validity(connection.isValid);
  const line = () => {
    if (Custom && fromNode) {
      return (
        <Custom
          connectionLineType={type}
          {...(style ? { connectionLineStyle: style } : {})}
          fromNode={fromNode}
          // oxlint-disable-next-line react-perf/jsx-no-new-object-as-prop -- the line renders with every move of the pointer anyway
          fromHandle={{
            nodeId: connection.fromNodeId,
            id: connection.fromHandleId,
            type: connection.fromType,
          }}
          fromX={connection.from.x}
          fromY={connection.from.y}
          toX={connection.to.x}
          toY={connection.to.y}
          fromPosition={connection.fromPosition}
          toPosition={connection.toPosition}
          connectionStatus={status ?? null}
          toNode={toNode ?? null}
          toHandle={connection.toHandle}
          pointer={connection.pointer}
        />
      );
    }
    const [path] = connectionPath(type, {
      sourceX: connection.from.x,
      sourceY: connection.from.y,
      sourcePosition: connection.fromPosition,
      targetX: connection.to.x,
      targetY: connection.to.y,
      targetPosition: connection.toPosition,
    });
    return (
      <path
        d={path}
        fill="none"
        class="react-flow__connection-path"
        style={style}
      />
    );
  };
  return (
    <svg
      class="react-flow__connectionline react-flow__container"
      style={containerStyle}
    >
      <g class={cx('react-flow__connection', status)}>{line()}</g>
    </svg>
  );
}

const viewRect = (state: FlowState) => ({
  x: -state.viewport.x / state.viewport.zoom,
  y: -state.viewport.y / state.viewport.zoom,
  width: state.width / state.viewport.zoom,
  height: state.height / state.viewport.zoom,
});

/**
 * With `onlyRenderVisibleElements`: the ids of the edges whose nodes span a rectangle that reaches into the view,
 * as one string, so that a pan that changes nothing does not render the edges again.
 */
function visibleEdges(state: FlowState): string | null {
  if (
    state.props.onlyRenderVisibleElements !== true ||
    state.width === 0 ||
    state.height === 0
  ) {
    return null;
  }
  const view = viewRect(state);
  const ids: string[] = [];
  for (const edge of state.edges) {
    const source = state.nodeLookup.get(edge.source);
    const target = state.nodeLookup.get(edge.target);
    if (!source || !target) {
      continue;
    }
    const left = Math.min(source.positionAbsolute.x, target.positionAbsolute.x);
    const top = Math.min(source.positionAbsolute.y, target.positionAbsolute.y);
    const right = Math.max(
      source.positionAbsolute.x + source.width,
      target.positionAbsolute.x + target.width
    );
    const bottom = Math.max(
      source.positionAbsolute.y + source.height,
      target.positionAbsolute.y + target.height
    );
    if (
      right >= view.x &&
      left <= view.x + view.width &&
      bottom >= view.y &&
      top <= view.y + view.height
    ) {
      ids.push(edge.id);
    }
  }
  return ids.join('\n');
}

/** Renders the edges, each in an SVG of its own. Memoized like the nodes: moving the viewport does not render it. */
export const EdgeRenderer = memo(() => {
  const store = useFlowStore();
  const edges = useFlowSelector(store, (state) => state.edges);
  const lookup = useFlowSelector(store, (state) => state.nodeLookup);
  const edgeTypes = useFlowSelector(store, (state) => state.props.edgeTypes);
  const defaults = useFlowSelector(
    store,
    (state) => state.props.defaultEdgeOptions
  );
  const focusable = useFlowSelector(
    store,
    (state) => state.props.edgesFocusable ?? true
  );
  const elevate = useFlowSelector(
    store,
    (state) => state.props.elevateEdgesOnSelect ?? true
  );
  const zIndexMode = useFlowSelector(
    store,
    (state) => state.props.zIndexMode ?? 'basic'
  );
  const noPanClassName = useFlowSelector(
    store,
    (state) => state.props.noPanClassName ?? 'nopan'
  );
  const defaultMarkerColor = useFlowSelector(store, (state) =>
    state.props.defaultMarkerColor === undefined
      ? '#b1b1b7'
      : state.props.defaultMarkerColor
  );
  const keyboard = useFlowSelector(
    store,
    (state) => state.props.disableKeyboardA11y !== true
  );
  const clickable = useFlowSelector(
    store,
    (state) => state.props.onEdgeClick !== undefined
  );
  // ends can be dragged when the flow says what to do with them
  const canReconnect = useFlowSelector(
    store,
    (state) =>
      !state.locked &&
      state.props.onReconnect !== undefined &&
      (state.props.edgesReconnectable ?? true)
  );
  const reconnectRadius = useFlowSelector(
    store,
    (state) => state.props.reconnectRadius ?? 10
  );
  const reconnecting = useFlowSelector(
    store,
    (state) => state.connection?.reconnecting
  );
  const visible = useFlowSelector(store, visibleEdges);
  useFlowSelector(store, (state) => state.locked);
  useFlowSelector(store, (state) => state.props.elementsSelectable);

  const flowId = store.id;
  // markers that look the same are defined once
  const markers = useMemo(() => {
    const byId = new Map<string, EdgeMarker>();
    for (const edge of edges) {
      for (const marker of [
        edge.markerStart ?? defaults?.markerStart,
        edge.markerEnd ?? defaults?.markerEnd,
      ]) {
        if (marker !== undefined && typeof marker !== 'string') {
          byId.set(markerKey(marker, flowId), marker);
        }
      }
    }
    return [...byId.values()];
  }, [edges, defaults, flowId]);

  const shown = visible === null ? undefined : new Set(visible.split('\n'));

  return (
    <div class="react-flow__edges">
      <MarkerDefinitions
        markers={markers}
        flowId={flowId}
        defaultColor={defaultMarkerColor}
      />
      {edges.map((edge) => {
        if (
          (edge.hidden ?? defaults?.hidden) === true ||
          (shown && !shown.has(edge.id))
        ) {
          return null;
        }
        const requested = edge.type ?? defaults?.type ?? 'default';
        const Component = edgeTypes?.[requested] ?? builtinEdges.get(requested);
        if (!Component) {
          store.error(
            '011',
            `Edge type "${requested}" not found. Using fallback type "default".`
          );
        }
        const source = lookup.get(edge.source);
        const target = lookup.get(edge.target);
        return (
          <EdgeWrapper
            key={edge.id}
            edge={edge}
            defaults={defaults}
            source={source}
            target={target}
            zIndex={
              source && target
                ? getElevatedEdgeZIndex(
                    defaults?.zIndex === undefined
                      ? edge
                      : { zIndex: defaults.zIndex, ...edge },
                    source,
                    target,
                    elevate,
                    zIndexMode
                  )
                : 0
            }
            noPanClassName={noPanClassName}
            clickable={clickable}
            describedBy={
              focusable && keyboard
                ? `react-flow__edge-desc-${store.id}`
                : undefined
            }
            Component={Component ?? BezierEdge}
            type={Component ? requested : 'default'}
            selectable={store.isSelectable(
              defaults?.selectable === undefined
                ? edge
                : { selectable: defaults.selectable, ...edge }
            )}
            focusable={focusable}
            flowId={store.id}
            reconnectable={
              canReconnect
                ? (edge.reconnectable ?? defaults?.reconnectable ?? true)
                : false
            }
            reconnectRadius={reconnectRadius}
            reconnecting={reconnecting === edge.id}
          />
        );
      })}
    </div>
  );
});

// ---------------------------------------------------------------------------
// Portals

let portalCount = 0;
const nextPortalId = () => {
  portalCount += 1;
  return portalCount;
};

/**
 * Hands content over to be rendered elsewhere in the flow. A custom edge renders inside the `<svg>` of the edges,
 * where `hono/jsx/dom` creates every element as an SVG element, a portal's included: HTML has to be rendered by
 * a component outside it. The content is kept in the store and `PortalOutlet` renders it.
 */
export function usePortal(
  kind: 'labels' | 'viewport' | 'toolbar',
  children: Child | undefined
): Child {
  const store = useFlowStore();
  const [id] = useState(nextPortalId);
  const target = useFlowSelector(store, (state) => state.portalTargets[kind]);
  const direct = useFlowSelector(store, (state) => state.portalsDirect);
  const portal = direct && target !== null;
  // children are new objects on every render: hand them over each time
  useLayoutEffect(() => {
    if (!portal) {
      store.setPortal(kind, id, children ?? null);
    } else if (store.state.portals[kind].has(id)) {
      store.setPortal(kind, id);
    }
  });
  useLayoutEffect(
    () => () => {
      if (store.state.portals[kind].has(id)) {
        store.setPortal(kind, id);
      }
    },
    [store, kind, id]
  );
  if (!portal || children === undefined || children === null) {
    return null;
  }
  // rendered from here, the content keeps the contexts of where it is written
  const Namespace = store.namespace;
  return createPortal(
    Namespace ? (
      <Namespace.Provider value="">{children}</Namespace.Provider>
    ) : (
      children
    ),
    target
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** The namespace context, read from an `<svg>` element `hono/jsx/dom` has rendered: it wraps the children in its provider. */
function namespaceOf(element: unknown): Context<string> | undefined {
  if (!isRecord(element) || !isRecord(element.props)) {
    return undefined;
  }
  const { children } = element.props;
  const first: unknown = Array.isArray(children) ? children[0] : undefined;
  if (!isRecord(first)) {
    return undefined;
  }
  const { tag } = first;
  if (
    typeof tag === 'function' &&
    'values' in tag &&
    Array.isArray(tag.values) &&
    tag.values[0] === '' &&
    'Provider' in tag
  ) {
    // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- checked just above to be the context of the namespace
    return tag as unknown as Context<string>;
  }
  return undefined;
}

const probeStyle = { display: 'none' };

/**
 * Finds the namespace context, with an `<svg>` that shows nothing. Until it is found, and if a version of Hono
 * keeps it elsewhere, the content of portals is rendered by `PortalOutlet`, without the contexts of where it is written.
 */
export const NamespaceProbe = memo(() => {
  const store = useFlowStore();
  // A new element on every render: `hono/jsx/dom` keeps its own state in the element objects it renders,
  // and the same object returned again stops every component above this one from rendering again.
  const probe = (
    <svg class="react-flow__probe" aria-hidden="true" style={probeStyle} />
  );
  // after a render, the element of that render carries the provider
  useLayoutEffect(() => {
    if (store.namespace) {
      return;
    }
    const namespace = namespaceOf(probe);
    if (namespace) {
      store.setNamespace(namespace);
    }
  });
  return probe;
});

// oxlint-disable-next-line react/jsx-no-useless-fragment -- the content is any renderable; the fragment makes it a component's return value, and the component gives it a key
const PortalSlot = ({ children }: { children?: Child }) => <>{children}</>;

const portalClasses = {
  labels: 'react-flow__edgelabel-renderer',
  viewport: 'react-flow__viewport-portal',
  toolbar: 'react-flow__toolbars',
};

/** Where the content of `EdgeLabelRenderer` or `ViewportPortal` is rendered: an HTML layer of the viewport. */
export function PortalOutlet({
  kind,
}: {
  kind: 'labels' | 'viewport' | 'toolbar';
}) {
  const store = useFlowStore();
  const contents = useFlowSelector(store, (state) => state.portals[kind]);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    store.setPortalTarget(kind, ref.current);
    return () => {
      store.setPortalTarget(kind, null);
    };
  }, [store, kind]);
  return (
    <>
      {contents.size > 0 ? (
        <div class={portalClasses[kind]}>
          {[...contents].map(([id, content]) => (
            <PortalSlot key={id}>{content}</PortalSlot>
          ))}
        </div>
      ) : null}
      {/* what portals render into: nothing is rendered in it from here */}
      <div ref={ref} class={portalClasses[kind]} />
    </>
  );
}

/**
 * Renders HTML on top of the edges, in flow coordinates: for edge labels that are more than text.
 * Position the content yourself, and give it `pointer-events: all` to make it interactive.
 *
 * @example
 * <EdgeLabelRenderer>
 *   <div style={{ position: 'absolute', transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: 'all' }} class="nodrag nopan">
 *     <button onClick={remove}>×</button>
 *   </div>
 * </EdgeLabelRenderer>
 */
export function EdgeLabelRenderer({ children }: { children?: Child }) {
  return usePortal('labels', children);
}

/** Renders its children in the viewport, in flow coordinates: they pan and zoom with the nodes. */
export function ViewportPortal({ children }: { children?: Child }) {
  return usePortal('viewport', children);
}

export type EdgeToolbarProps = {
  /** The edge the toolbar belongs to. */
  edgeId: string;
  /** Where it is, in the flow: the `labelX` and `labelY` a path function returns, for the middle of the edge. */
  x: number;
  y: number;
  /** Which side of the toolbar is at `x`. @default 'center' */
  alignX?: 'left' | 'center' | 'right';
  /** @default 'center' */
  alignY?: 'top' | 'center' | 'bottom';
  /** Shows the toolbar whether the edge is selected or not. */
  isVisible?: boolean;
  class?: string;
  className?: string;
  style?: CSSProperties;
  children?: Child;
};

const alignPercent = { left: 0, top: 0, center: 50, right: 100, bottom: 100 };

/**
 * A toolbar at an edge, shown while the edge is selected. It keeps its size when the view zooms.
 * Render it from a custom edge.
 *
 * @example
 * function ButtonEdge(props: EdgeProps) {
 *   const [path, labelX, labelY] = getBezierPath(props)
 *   return (
 *     <>
 *       <BaseEdge path={path} />
 *       <EdgeToolbar edgeId={props.id} x={labelX} y={labelY}>
 *         <button onClick={remove}>Delete</button>
 *       </EdgeToolbar>
 *     </>
 *   )
 * }
 */
export function EdgeToolbar({
  edgeId,
  x,
  y,
  alignX = 'center',
  alignY = 'center',
  isVisible,
  class: classProp,
  className,
  style,
  children,
}: EdgeToolbarProps) {
  const store = useFlowStore();
  const edge = useFlowSelector(store, (state) =>
    state.edges.find((item) => item.id === edgeId)
  );
  const zoom = useFlowSelector(store, (state) => state.viewport.zoom);
  const source = useFlowSelector(store, (state) =>
    edge ? state.nodeLookup.get(edge.source) : undefined
  );
  const target = useFlowSelector(store, (state) =>
    edge ? state.nodeLookup.get(edge.target) : undefined
  );
  const elevate = useFlowSelector(
    store,
    (state) => state.props.elevateEdgesOnSelect ?? true
  );
  const zIndexMode = useFlowSelector(
    store,
    (state) => state.props.zIndexMode ?? 'basic'
  );
  const active = edge !== undefined && (isVisible ?? edge.selected === true);
  // at the level of its edge: the labels come after the edges, so it is over the edge and under the nodes of that level
  const zIndex =
    edge && source && target
      ? getElevatedEdgeZIndex(edge, source, target, elevate, zIndexMode)
      : (edge?.zIndex ?? 0);
  return usePortal(
    'labels',
    active ? (
      <div
        class={cx('react-flow__edge-toolbar', classProp, className)}
        data-id={edgeId}
        // oxlint-disable-next-line react-perf/jsx-no-new-object-as-prop -- handed to the store on every render anyway
        style={{
          position: 'absolute',
          transform: `translate(${x}px, ${y}px) scale(${1 / zoom}) translate(${-alignPercent[alignX]}%, ${-alignPercent[alignY]}%)`,
          zIndex,
          pointerEvents: 'all',
          transformOrigin: '0 0',
          ...style,
        }}
      >
        {children}
      </div>
    ) : undefined
  );
}
