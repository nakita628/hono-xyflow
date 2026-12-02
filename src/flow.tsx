import { useContext, useLayoutEffect, useMemo, useRef } from 'hono/jsx';
import {
  ConnectionLine,
  EdgeRenderer,
  NamespaceProbe,
  PortalOutlet,
} from './components/edges.js';
import { Panel } from './components/extras.js';
import { NodeRenderer } from './components/nodes.js';
import { attachInteractions, isLeftClickPan } from './helper/interactions.js';
import {
  StoreContext,
  createFlowStore,
  useFlowSelector,
  useFlowStore,
} from './helper/store.js';
import { styles } from './helper/styles.js';
import { cx, getInternalNodesBounds } from './utils/index.js';
import type { Child } from 'hono/jsx';
import type { FlowProps } from './types/flow.js';
import type { Edge, Node, PanelPosition } from './types/index.js';

/** The element that pans and zooms. Only its transform changes while the view moves. */
function Viewport() {
  const store = useFlowStore();
  const { x, y, zoom } = useFlowSelector(store, (state) => state.viewport);
  const style = useMemo(
    () => ({ transform: `translate(${x}px,${y}px) scale(${zoom})` }),
    [x, y, zoom]
  );
  return (
    <div
      class="react-flow__viewport xyflow__viewport react-flow__container"
      style={style}
    >
      <EdgeRenderer />
      <ConnectionLine />
      <PortalOutlet kind="labels" />
      <NodeRenderer />
      <PortalOutlet kind="viewport" />
    </div>
  );
}

function Pane() {
  const store = useFlowStore();
  const dragging = useFlowSelector(store, (state) => state.paneDragging);
  const selecting = useFlowSelector(
    store,
    (state) => state.selectionRect !== null
  );
  const selectionKey = useFlowSelector(
    store,
    (state) => state.selectionKeyPressed
  );
  const panOnDrag = useFlowSelector(
    store,
    (state) => state.panActivationKeyPressed || (state.props.panOnDrag ?? true)
  );
  const selectionOnDrag = useFlowSelector(
    store,
    (state) => state.props.selectionOnDrag === true
  );
  const draggable = isLeftClickPan(panOnDrag);
  return (
    <div
      class={cx(
        'react-flow__pane',
        'react-flow__container',
        draggable && 'draggable',
        dragging && 'dragging',
        (selecting || selectionKey || (selectionOnDrag && !draggable)) &&
          'selection'
      )}
    >
      <Viewport />
      <NodesSelection />
    </div>
  );
}

/** The rectangle around the nodes a selection box selected: dragging it drags them together. */
function NodesSelection() {
  const store = useFlowStore();
  const active = useFlowSelector(
    store,
    (state) => state.nodesSelectionActive && state.selectionRect === null
  );
  const { x, y, zoom } = useFlowSelector(store, (state) => state.viewport);
  const lookup = useFlowSelector(store, (state) => state.nodeLookup);
  const noPanClassName = useFlowSelector(
    store,
    (state) => state.props.noPanClassName ?? 'nopan'
  );
  const keyboard = useFlowSelector(
    store,
    (state) => state.props.disableKeyboardA11y !== true
  );
  const ref = useRef<HTMLDivElement>(null);
  // it takes the focus, so that the arrow keys move the nodes it holds
  useLayoutEffect(() => {
    if (active && keyboard) {
      ref.current?.focus({ preventScroll: true });
    }
  }, [active, keyboard]);
  if (!active) {
    return null;
  }
  const selected = [...lookup.values()].filter(
    (internal) => internal.node.selected === true
  );
  if (selected.length === 0) {
    return null;
  }
  const bounds = getInternalNodesBounds(selected);
  return (
    <div
      class={cx(
        'react-flow__nodesselection',
        'react-flow__container',
        noPanClassName
      )}
      // oxlint-disable-next-line react-perf/jsx-no-new-object-as-prop -- it follows the view and the nodes: it changes with each of them
      style={{
        transform: `translate(${x}px,${y}px) scale(${zoom}) translate(${bounds.x}px,${bounds.y}px)`,
      }}
    >
      <div
        ref={ref}
        class="react-flow__nodesselection-rect"
        tabindex={keyboard ? -1 : undefined}
        // oxlint-disable-next-line react-perf/jsx-no-new-object-as-prop -- see above
        style={{ width: `${bounds.width}px`, height: `${bounds.height}px` }}
      />
    </div>
  );
}

const attributionLink = 'https://reactflow.dev';

/** Where the flow comes from: the library this package is a port of asks for this link to stay. */
function Attribution({
  hidden: isHidden,
  position,
}: {
  hidden: boolean;
  position: PanelPosition;
}) {
  if (isHidden) {
    return null;
  }
  return (
    <Panel
      position={position}
      class="react-flow__attribution"
      data-message={`Please only hide this attribution when you are subscribed to React Flow Pro: ${attributionLink}`}
    >
      <a
        href={attributionLink}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="React Flow attribution"
      >
        React Flow
      </a>
    </Panel>
  );
}

const hidden = { display: 'none' };
const visuallyHidden = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  margin: '-1px',
  border: 0,
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0px, 0px, 0px, 0px)',
  clipPath: 'inset(100%)',
};

/** What a screen reader is told about nodes and edges, which point here with `aria-describedby`, and about a node that was moved. */
function A11yDescriptions() {
  const store = useFlowStore();
  useFlowSelector(store, (state) => state.props.ariaLabelConfig);
  const keyboard = useFlowSelector(
    store,
    (state) => state.props.disableKeyboardA11y !== true
  );
  const message = useFlowSelector(store, (state) => state.ariaLiveMessage);
  const labels = store.ariaLabels;
  return (
    <>
      <div id={`react-flow__node-desc-${store.id}`} style={hidden}>
        {keyboard
          ? labels['node.a11yDescription.keyboardDisabled']
          : labels['node.a11yDescription.default']}
      </div>
      <div id={`react-flow__edge-desc-${store.id}`} style={hidden}>
        {labels['edge.a11yDescription.default']}
      </div>
      {keyboard ? (
        <div
          id={`react-flow__aria-live-${store.id}`}
          aria-live="assertive"
          aria-atomic="true"
          style={visuallyHidden}
        >
          {message}
        </div>
      ) : null}
    </>
  );
}

function SelectionBox() {
  const store = useFlowStore();
  const rect = useFlowSelector(store, (state) => state.selectionRect);
  const style = useMemo(
    () =>
      rect && {
        transform: `translate(${rect.x}px,${rect.y}px)`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      },
    [rect]
  );
  return style ? (
    <div class="react-flow__selection react-flow__container" style={style} />
  ) : null;
}

const styleSheet = { __html: styles };

/**
 * A flow: nodes joined by edges, on a surface that pans and zooms. Give it a size through its parent or its `style`.
 *
 * Keep the nodes and edges in your own state (`nodes`, `edges`, with `onNodesChange` and `onEdgesChange`),
 * or let the flow keep them (`defaultNodes`, `defaultEdges`).
 *
 * @example
 * function App() {
 *   const [nodes, , onNodesChange] = useNodesState(initialNodes)
 *   const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)
 *   return (
 *     <div style={{ width: '100%', height: '500px' }}>
 *       <Flow
 *         nodes={nodes}
 *         edges={edges}
 *         onNodesChange={onNodesChange}
 *         onEdgesChange={onEdgesChange}
 *         onConnect={(connection) => setEdges((edges) => addEdge(connection, edges))}
 *         fitView
 *       >
 *         <Background />
 *         <Controls />
 *       </Flow>
 *     </div>
 *   )
 * }
 */
export function Flow<
  NodeType extends Node = Node,
  EdgeType extends Edge = Edge,
>(props: FlowProps<NodeType, EdgeType>) {
  const provided = useContext(StoreContext);
  const store = useMemo(() => provided ?? createFlowStore(), [provided]);
  // oxlint-disable-next-line typescript/consistent-type-assertions, typescript/no-unsafe-type-assertion -- the store keeps the base types of nodes and edges; the handlers get back the nodes and edges these props gave it
  store.syncProps(props as unknown as FlowProps);

  const ref = useRef<HTMLDivElement>(null);
  // the colors follow the system, unless a scheme is asked for
  const scheme = props.forceColorMode ?? props.colorMode;
  const { style: styleProp, width, height } = props;
  const style = useMemo(
    () =>
      width === undefined && height === undefined
        ? styleProp
        : {
            ...styleProp,
            ...(width === undefined ? {} : { width: `${width}px` }),
            ...(height === undefined ? {} : { height: `${height}px` }),
          },
    [styleProp, width, height]
  );

  // after every render: tell the components outside this one about the props it took
  useLayoutEffect(() => {
    store.flush();
  });

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return undefined;
    }
    store.setDomNode(element);
    store.updateSize();
    const detach = attachInteractions(store, element);
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => {
            store.updateSize();
          });
    observer?.observe(element);
    // The nodes are measured right after they render, before the next frame: by then the view can be fitted to them.
    const ready = () => {
      if (store.props.fitView === true) {
        void store.fitView(store.props.fitViewOptions);
      }
      store.props.onInit?.(store.instance);
    };
    const frame =
      typeof requestAnimationFrame === 'undefined'
        ? undefined
        : requestAnimationFrame(ready);
    return () => {
      detach();
      observer?.disconnect();
      if (frame !== undefined) {
        cancelAnimationFrame(frame);
      }
      store.setDomNode(null);
    };
  }, [store]);

  const content = (
    <div
      ref={ref}
      class={cx(
        'react-flow',
        scheme !== 'system' && scheme,
        props.class,
        props.className
      )}
      style={style}
      data-testid="rf__wrapper"
      role="application"
    >
      {/* oxlint-disable-next-line react/no-danger -- the stylesheet of the flow: a constant of this package, and `>` in a selector must not be escaped */}
      <style dangerouslySetInnerHTML={styleSheet} />
      <NamespaceProbe />
      <div class="react-flow__renderer react-flow__container">
        <Pane />
        <PortalOutlet kind="toolbar" />
        <SelectionBox />
      </div>
      {props.children}
      <Attribution
        hidden={props.proOptions?.hideAttribution === true}
        position={props.attributionPosition ?? 'bottom-right'}
      />
      <A11yDescriptions />
    </div>
  );
  return provided ? (
    content
  ) : (
    <StoreContext.Provider value={store}>{content}</StoreContext.Provider>
  );
}

/**
 * Makes the flow reachable from components next to it: a sidebar that calls `useReactFlow()`, for example.
 * Inside `Flow` itself no provider is needed.
 *
 * @example
 * <ReactFlowProvider>
 *   <Sidebar />
 *   <Flow nodes={nodes} edges={edges} />
 * </ReactFlowProvider>
 */
export function ReactFlowProvider({ children }: { children?: Child }) {
  const store = useMemo(createFlowStore, []);
  return (
    <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
  );
}
