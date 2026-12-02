import { memo, useLayoutEffect, useMemo, useRef, useState } from 'hono/jsx';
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
import type { Child } from 'hono/jsx';
import type {
  CSSProperties,
  Edge,
  EdgeMarker,
  EdgeMarkerType,
  EdgeProps,
  EdgeTypes,
  InternalNode,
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
}: {
  markers: EdgeMarker[];
  flowId: string;
}) {
  if (markers.length === 0) {
    return null;
  }
  return (
    <defs>
      {markers.map((marker) => {
        const closed = marker.type === MarkerType.ArrowClosed;
        // oxlint-disable-next-line react-perf/jsx-no-new-object-as-prop -- one object for each marker of the loop: there is no scope to keep it in
        const colors =
          marker.color === undefined
            ? {}
            : {
                stroke: marker.color,
                ...(closed ? { fill: marker.color } : {}),
              };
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
    reconnectable,
    reconnectRadius,
    reconnecting,
  }: EdgeWrapperProps) => {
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
      <g
        class={cx(
          'react-flow__edge',
          `react-flow__edge-${type}`,
          edge.className,
          edge.selected === true && 'selected',
          edge.animated === true && 'animated',
          selectable && 'selectable'
        )}
        data-id={edge.id}
        tabindex={focusable ? 0 : undefined}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an edge is a group of SVG shapes; no element says that
        role="group"
        aria-roledescription="edge"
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
              cx={centerX}
              cy={centerY}
              r={reconnectRadius}
              stroke="transparent"
              fill="transparent"
            />
          );
        })}
      </g>
    );
  }
);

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

function ConnectionLine() {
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
  if (!connection) {
    return null;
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
    <g class={cx('react-flow__connection', validity(connection.isValid))}>
      <path
        d={path}
        fill="none"
        class="react-flow__connection-path"
        style={style}
      />
    </g>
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

/** Renders the edges, in one SVG. Memoized like the nodes: moving the viewport does not render it. */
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
    (state) => state.props.elevateEdgesOnSelect ?? false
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

  // All the edges are in one SVG, so what is drawn over what is their order in it.
  const level = (edge: Edge) =>
    (edge.zIndex ?? defaults?.zIndex ?? 0) +
    (elevate && edge.selected === true ? 1000 : 0);
  const ordered = edges.some((edge) => level(edge) !== 0)
    ? edges
        .map((edge, index) => ({ edge, index }))
        .toSorted((a, b) => level(a.edge) - level(b.edge) || a.index - b.index)
        .map((item) => item.edge)
    : edges;
  const shown = visible === null ? undefined : new Set(visible.split('\n'));

  return (
    <svg class="react-flow__edges">
      <MarkerDefinitions markers={markers} flowId={flowId} />
      {ordered.map((edge) => {
        if (
          (edge.hidden ?? defaults?.hidden) === true ||
          (shown && !shown.has(edge.id))
        ) {
          return null;
        }
        const requested = edge.type ?? defaults?.type ?? 'default';
        const Component = edgeTypes?.[requested] ?? builtinEdges.get(requested);
        return (
          <EdgeWrapper
            key={edge.id}
            edge={edge}
            defaults={defaults}
            source={lookup.get(edge.source)}
            target={lookup.get(edge.target)}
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
      <ConnectionLine />
    </svg>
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
) {
  const store = useFlowStore();
  const [id] = useState(nextPortalId);
  // children are new objects on every render: hand them over each time
  useLayoutEffect(() => {
    store.setPortal(kind, id, children ?? null);
  });
  useLayoutEffect(
    () => () => {
      store.setPortal(kind, id);
    },
    [store, kind, id]
  );
}

// oxlint-disable-next-line react/jsx-no-useless-fragment -- the content is any renderable; the fragment makes it a component's return value, and the component gives it a key
const PortalSlot = ({ children }: { children?: Child }) => <>{children}</>;

/** Where the content of `EdgeLabelRenderer` or `ViewportPortal` is rendered: an HTML layer of the viewport. */
export function PortalOutlet({
  kind,
}: {
  kind: 'labels' | 'viewport' | 'toolbar';
}) {
  const store = useFlowStore();
  const contents = useFlowSelector(store, (state) => state.portals[kind]);
  const classes = {
    labels: 'react-flow__edgelabel-renderer',
    viewport: 'react-flow__viewport-portal',
    toolbar: 'react-flow__toolbars',
  };
  return (
    <div class={classes[kind]}>
      {[...contents].map(([id, content]) => (
        <PortalSlot key={id}>{content}</PortalSlot>
      ))}
    </div>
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
  usePortal('labels', children);
  return null;
}

/** Renders its children in the viewport, in flow coordinates: they pan and zoom with the nodes. */
export function ViewportPortal({ children }: { children?: Child }) {
  usePortal('viewport', children);
  return null;
}
