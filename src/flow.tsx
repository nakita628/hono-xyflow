import {
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'hono/jsx';
import { EdgeRenderer, PortalOutlet } from './components/edges.js';
import { NodeRenderer } from './components/nodes.js';
import { attachInteractions } from './helper/interactions.js';
import {
  StoreContext,
  createFlowStore,
  useFlowSelector,
  useFlowStore,
} from './helper/store.js';
import { styles } from './helper/styles.js';
import { cx } from './utils/index.js';
import type { Child } from 'hono/jsx';
import type { FlowProps } from './types/flow.js';
import type { Edge, Node } from './types/index.js';

/** The element that pans and zooms. Only its transform changes while the view moves. */
function Viewport() {
  const store = useFlowStore();
  const { x, y, zoom } = useFlowSelector(store, (state) => state.viewport);
  const style = useMemo(
    () => ({ transform: `translate(${x}px,${y}px) scale(${zoom})` }),
    [x, y, zoom]
  );
  return (
    <div class="react-flow__viewport" style={style}>
      <EdgeRenderer />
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
  const pannable = useFlowSelector(
    store,
    (state) => state.props.panOnDrag ?? true
  );
  return (
    <div
      class={cx(
        'react-flow__pane',
        dragging && 'dragging',
        selecting && 'selection',
        !pannable && 'static'
      )}
    >
      <Viewport />
    </div>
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
  return style ? <div class="react-flow__selection" style={style} /> : null;
}

const styleSheet = { __html: styles };

function useIsDark(colorMode: FlowProps['colorMode']) {
  const [systemDark, setSystemDark] = useState(false);
  useLayoutEffect(() => {
    if (colorMode !== 'system' || typeof matchMedia === 'undefined') {
      return undefined;
    }
    const query = matchMedia('(prefers-color-scheme: dark)');
    const update = () => {
      setSystemDark(query.matches);
    };
    update();
    query.addEventListener('change', update);
    return () => {
      query.removeEventListener('change', update);
    };
  }, [colorMode]);
  return colorMode === 'dark' || (colorMode === 'system' && systemDark);
}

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
  const dark = useIsDark(props.colorMode);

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
        store.fitView(store.props.fitViewOptions);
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
      class={cx('react-flow', dark && 'dark', props.class, props.className)}
      style={props.style}
      data-testid="rf__wrapper"
      role="application"
    >
      {/* oxlint-disable-next-line react/no-danger -- the stylesheet of the flow: a constant of this package, and `>` in a selector must not be escaped */}
      <style dangerouslySetInnerHTML={styleSheet} />
      <div class="react-flow__renderer">
        <Pane />
        <PortalOutlet kind="toolbar" />
        <SelectionBox />
      </div>
      {props.children}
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
