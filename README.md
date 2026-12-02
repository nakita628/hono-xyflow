# hono-xyflow

Node-based UIs for [Hono](https://hono.dev/): flow charts, diagrams, workflow editors.
A port of [React Flow](https://reactflow.dev/) (`@xyflow/react`) built on `hono/jsx` — no React, no d3, no extra runtime dependencies.

- 🧩 The API of React Flow: `Handle`, `Background`, `Controls`, `MiniMap`, `Panel`, `useNodesState`, `useReactFlow`, `addEdge`, `getBezierPath`, ...
- 🖱️ Pan, zoom, drag, select, connect, reconnect, resize and delete, with the pointer, touch and the keyboard
- 🎨 The class names and `--xy-*` variables of React Flow, so CSS written for it applies; no stylesheet to import
- 🖥️ Renders on the server with `hono/jsx`, and takes over in the browser with `hono/jsx/dom`
- 🪶 Zero dependencies: all it needs is `hono`

**[Storybook](https://nakita628.github.io/hono-xyflow/)** — the flow, the edge types, sub flows, custom nodes and edges, live.

## Installation

```sh
pnpm add hono-xyflow hono
```

## Usage

A flow is interactive, so `<Flow />` has to run in the browser as a
[client component](https://hono.dev/docs/guides/jsx-dom).

```tsx
import { render } from 'hono/jsx/dom';
import {
  Background,
  Controls,
  Flow,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
} from 'hono-xyflow';
import type { Edge, Node } from 'hono-xyflow';

const initialNodes: Node[] = [
  {
    id: '1',
    type: 'input',
    position: { x: 0, y: 0 },
    data: { label: 'Start' },
  },
  { id: '2', position: { x: 0, y: 100 }, data: { label: 'Step' } },
  {
    id: '3',
    type: 'output',
    position: { x: 200, y: 200 },
    data: { label: 'End' },
  },
];
const initialEdges: Edge[] = [
  { id: '1-2', source: '1', target: '2' },
  { id: '2-3', source: '2', target: '3', animated: true },
];

const App = () => {
  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  return (
    <div style={{ width: '100%', height: '500px' }}>
      <Flow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={(connection) =>
          setEdges((edges) => addEdge(connection, edges))
        }
        fitView
      >
        <Background />
        <Controls />
        <MiniMap />
      </Flow>
    </div>
  );
};

render(<App />, document.getElementById('root')!);
```

Set `"jsxImportSource": "hono/jsx"` (or `"hono/jsx/dom"`) in your `tsconfig.json`.

- **The flow fills its parent**, so the parent needs a height.
- **There is no stylesheet to import.** The flow renders its own `<style>`.
- `Flow` is also exported as `ReactFlow`.

What the user can do, out of the box:

|            |                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------- |
| Pan        | Drag the background; two fingers on a touch screen                                        |
| Zoom       | Wheel, pinch, double click                                                                |
| Move nodes | Drag (the view pans at its border); arrow keys on a focused node (Shift for bigger steps) |
| Select     | Click; Shift, Ctrl or Cmd adds; Shift and drag draws a box; Escape clears                 |
| Connect    | Drag from a handle to another one, or click one and then the other                        |
| Reconnect  | Drag the end of an edge to another handle (with `onReconnect`)                            |
| Resize     | Drag the sides and corners of a node that has a `NodeResizer`                             |
| Delete     | Backspace or Delete                                                                       |

## State

A flow is controlled, like an input: it reports what the user did as **changes**, and you apply them.

```tsx
const [nodes, setNodes] = useState(initialNodes);
const onNodesChange = useCallback(
  (changes) => setNodes((nodes) => applyNodeChanges(changes, nodes)),
  []
);
```

`useNodesState` and `useEdgesState` are exactly that, in one line. Changes are moves, selections, removals and measurements; nodes that did not change keep their identity, so only what changed renders again.

To let the flow keep the state itself, pass `defaultNodes` and `defaultEdges` instead, and read or change them through `useReactFlow()`.

```tsx
<Flow defaultNodes={initialNodes} defaultEdges={initialEdges} />
```

## Nodes

```ts
type Node = {
  id: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
  type?: string; // 'default' | 'input' | 'output' | 'group', or one of yours
  sourcePosition?: Position; // where edges leave the built-in types: 'bottom' by default
  targetPosition?: Position;
  width?: number;
  height?: number;
  parentId?: string; // positioned inside that node, and moves with it
  extent?: 'parent'; // cannot be dragged out of its parent
  draggable?: boolean;
  selectable?: boolean;
  connectable?: boolean;
  deletable?: boolean;
  hidden?: boolean;
  selected?: boolean;
  dragHandle?: string; // a selector: only that part drags the node
  style?: CSSProperties;
  className?: string;
  zIndex?: number;
};
```

### Custom nodes

A node type is a component. Put `Handle`s where edges attach.

```tsx
import { Handle, Position, useReactFlow } from 'hono-xyflow'
import type { Node, NodeProps } from 'hono-xyflow'

type TextNode = Node<{ text: string }, 'text'>

function TextNodeView({ id, data, selected }: NodeProps<TextNode>) {
  const { updateNodeData } = useReactFlow()
  return (
    <div class={selected ? 'text-node selected' : 'text-node'}>
      <Handle type="target" position={Position.Left} />
      <input class="nodrag" value={data.text} onInput={(event) => updateNodeData(id, { text: event.target.value })} />
      <Handle type="source" position={Position.Right} id="a" style={{ top: '30%' }} />
      <Handle type="source" position={Position.Right} id="b" style={{ top: '70%' }} />
    </div>
  )
}

// outside the component: a new object on every render would render every node again
const nodeTypes = { text: TextNodeView }

<Flow nodeTypes={nodeTypes} ... />
```

- With several handles of one type, give them an `id`; edges name it in `sourceHandle` / `targetHandle`.
- Classes that change what the pointer does inside a node: `nodrag` (does not drag the node), `nopan` (does not pan), `nowheel` (does not zoom). Fields, buttons and links never drag the node.
- After adding or moving handles without changing the size of the node, call `useUpdateNodeInternals()(id)`.

### Resizing and toolbars

`NodeResizer` lets the user resize a node by its sides and corners; `NodeToolbar` shows actions next to it.

```tsx
import { NodeResizer, NodeToolbar, Position } from 'hono-xyflow';

function TaskNode({ id, data, selected }: NodeProps) {
  const { deleteElements } = useReactFlow();
  return (
    <>
      <NodeResizer isVisible={selected} minWidth={100} minHeight={40} />
      <NodeToolbar position={Position.Top}>
        <button onClick={() => deleteElements({ nodes: [{ id }] })}>
          Delete
        </button>
      </NodeToolbar>
      <div style={{ width: '100%', height: '100%' }}>{data.label}</div>
      <Handle type="source" position={Position.Right} />
    </>
  );
}
```

- `NodeResizer` sets `width` and `height` of the node, so the content should fill it. Options: `minWidth`, `minHeight`, `maxWidth`, `maxHeight`, `keepAspectRatio`, `shouldResize`, `onResizeStart`, `onResize`, `onResizeEnd`. Put it before the handles: what comes later in the node is on top. `NodeResizeControl` is a single grip.
- `NodeToolbar` shows when its node is the only one selected (or with `isVisible`), on the side given by `position`, `align`ed along it and `offset` from it. It keeps its size whatever the zoom, and is not clipped by the node.

## Edges

```ts
type Edge = {
  id: string
  source: string; target: string // node ids
  sourceHandle?: string; targetHandle?: string
  type?: string // 'default' (bezier) | 'straight' | 'step' | 'smoothstep' | 'simplebezier', or one of yours
  label?: string
  animated?: boolean
  markerEnd?: { type: MarkerType; color?: string } // an arrow head
  markerStart?: ...
  style?: CSSProperties; className?: string
  selectable?: boolean; deletable?: boolean; hidden?: boolean
}
```

`defaultEdgeOptions` on `Flow` sets these for every edge.

### Custom edges

An edge type receives where it starts and ends, and draws a path. `BaseEdge` adds the invisible wide path that makes it clickable, and the label.

```tsx
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  useReactFlow,
} from 'hono-xyflow';
import type { EdgeProps } from 'hono-xyflow';

function ButtonEdge({ id, markerEnd, ...props }: EdgeProps) {
  const { deleteElements } = useReactFlow();
  const [path, labelX, labelY] = getBezierPath(props);
  return (
    <>
      <BaseEdge path={path} markerEnd={markerEnd} />
      <EdgeLabelRenderer>
        <button
          class="nodrag nopan"
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            pointerEvents: 'all',
          }}
          onClick={() => deleteElements({ edges: [{ id }] })}
        >
          ×
        </button>
      </EdgeLabelRenderer>
    </>
  );
}
```

`getBezierPath`, `getSimpleBezierPath`, `getSmoothStepPath` and `getStraightPath` return `[path, labelX, labelY, offsetX, offsetY]`. `EdgeLabelRenderer` renders HTML over the edges, in flow coordinates.

## Connecting

Dragging from a handle draws a line to the pointer; released on another handle, `onConnect` receives the connection.

```tsx
<Flow
  onConnect={(connection) => setEdges((edges) => addEdge(connection, edges))}
  isValidConnection={(connection) => connection.source !== connection.target}
  connectionMode="strict" // source to target only (default); 'loose': any two handles
  connectionLineType="smoothstep"
  connectionRadius={20} // how near a handle the pointer has to be
  onConnectEnd={(event, state) => {
    if (!state.toHandle) addNodeAt(event);
  }} // dropped on the background
/>
```

A connection that `isValidConnection` refuses turns the line red and connects nothing. `addEdge` ignores a connection that already exists. Two clicks connect too: one on a handle, one on another (`connectOnClick={false}` turns it off).

### Reconnecting

With `onReconnect`, the ends of an edge can be dragged to another handle.

```tsx
<Flow
  onReconnect={(oldEdge, connection) =>
    setEdges((edges) => reconnectEdge(oldEdge, connection, edges))
  }
  onReconnectEnd={(event, edge, handleType, state) => {
    if (!state.isValid) removeEdge(edge);
  }} // dropped on nothing
  reconnectRadius={10}
/>
```

`edge.reconnectable` can be `false`, `'source'` or `'target'` to choose the ends.

## The viewport

```tsx
<Flow
  fitView
  fitViewOptions={{ padding: 0.2 }} // show everything at first
  defaultViewport={{ x: 0, y: 0, zoom: 1 }}
  minZoom={0.5}
  maxZoom={2}
  translateExtent={[
    [-1000, -1000],
    [3000, 2000],
  ]} // the view cannot leave these coordinates
  panOnDrag
  zoomOnScroll
  zoomOnPinch
  zoomOnDoubleClick // all true by default
  panOnScroll // the wheel pans instead
  autoPanOnNodeDrag
  autoPanOnConnect // dragging to the border pans the view (default)
  snapToGrid
  snapGrid={[15, 15]}
  onMove={(event, viewport) => {}}
/>
```

To keep the viewport in your own state, pass `viewport` and `onViewportChange`.

### Many nodes

```tsx
<Flow onlyRenderVisibleElements />
```

Only the nodes and edges in view are on the page; panning brings the others in. Without it every node is rendered, which is fine up to around a thousand. Give the nodes a `width` and `height` (or let them be measured once) so the flow knows where they are.

## useReactFlow

The functions to read and change a flow, from any component inside it — or next to it, inside a `ReactFlowProvider`.

```tsx
const flow = useReactFlow()

flow.getNodes(); flow.getNode(id); flow.getEdges()
flow.setNodes((nodes) => [...]); flow.addNodes(node); flow.updateNode(id, { hidden: true }); flow.updateNodeData(id, { text })
flow.setEdges(...); flow.addEdges(edge); flow.updateEdge(id, { animated: true })
await flow.deleteElements({ nodes: [{ id }], edges: [] }) // and the edges of the deleted nodes
flow.getIntersectingNodes(node)
flow.toObject() // { nodes, edges, viewport }: what to save

flow.fitView({ padding: 0.2, duration: 300 }); flow.zoomIn(); flow.zoomOut(); flow.zoomTo(1.5)
flow.setViewport({ x, y, zoom }, { duration: 300 }); flow.setCenter(x, y, { zoom: 1 }); flow.fitBounds(rect)
flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }) // where to put a dropped node
```

```tsx
<ReactFlowProvider>
  <Sidebar /> {/* can call useReactFlow() */}
  <Flow ... />
</ReactFlowProvider>
```

Other hooks: `useNodes`, `useEdges`, `useViewport`, `useStore(selector)` (render again when the selection changes), `useConnection`, `useNodeId`, `useNodesData`, `useNodeConnections`, `useInternalNode`, `useNodesInitialized`, `useUpdateNodeInternals`.

## Around the flow

Children of `Flow`:

```tsx
<Background variant="dots" gap={20} /> {/* 'dots' | 'lines' | 'cross' */}
<Controls /> {/* zoom in, zoom out, fit, lock */}
<MiniMap pannable zoomable nodeColor={(node) => (node.selected ? 'tomato' : '#ddd')} />
<Panel position="top-right"><button>Save</button></Panel>
```

## Events

`onNodeClick`, `onNodeDoubleClick`, `onNodeContextMenu`, `onNodeMouseEnter`, `onNodeMouseLeave`, `onNodeDragStart`, `onNodeDrag`, `onNodeDragStop`, the same for edges (without the drags), `onPaneClick`, `onPaneContextMenu`, `onConnectStart`, `onConnectEnd`, `onMoveStart`, `onMove`, `onMoveEnd`, `onSelectionChange`, `onNodesDelete`, `onEdgesDelete`, `onDelete`, `onBeforeDelete` (return `false` to refuse), `onInit`.

## Styling

```tsx
<Flow colorMode="dark" /> {/* 'light' | 'dark' | 'system' */}
```

The class names and CSS variables are those of React Flow, so CSS written for it applies: `.react-flow__node`, `.react-flow__edge-path`, `.react-flow__handle`, `--xy-edge-stroke`, `--xy-node-background-color`, `--xy-background-color`, ... Set the variables on `.react-flow`.

## On the server

`Flow` renders to HTML with `hono/jsx`: the nodes at their positions, and the edges. Nothing is measured on the server, so give nodes a `width` and `height` (or `initialWidth` and `initialHeight`) for the edges to start in the right place; in the browser they are measured. With several flows in one page, give each an `id`.

## Differences from React Flow

Not included: `EdgeToolbar`, `expandParent`, edges drawn above nodes, key codes other than `deleteKeyCode`, `selectionKeyCode` and `multiSelectionKeyCode`, and the attribution.

Different:

- **`Position`, `MarkerType` and the other constants are objects, not enums**; their values are plain strings, so `position="left"` works as well as `Position.Left`.
- **`EdgeLabelRenderer` and `ViewportPortal` do not carry context.** Their content is rendered in another place of the flow, so a context provided inside the edge does not reach it; contexts provided above `Flow` do, and so does `useReactFlow`.
- **Selecting happens on press**, not on release, and Shift, Ctrl and Cmd all add to the selection.
- **The selection box selects what it contains** (`selectionMode="full"`) by default; `"partial"` selects what it touches.
- **`zIndex` of edges** orders them among themselves (and `elevateEdgesOnSelect` draws the selected ones last): all edges are in one SVG, under the nodes.
- Pan and zoom are written for this package, not `d3-zoom`: there is no inertia.

## Implementation notes

- **One set of listeners.** Pointer and keyboard events are handled on the element of the flow, which finds what was pressed from the event target (`helper/interactions.ts`). Nodes and edges carry no handlers, and `wheel` can be registered as non-passive, which a JSX handler cannot.
- **Edges are drawn from measurements.** After a node renders, its size and the place of its handles are read from the page (and again when it resizes), all nodes of one render together in a microtask, before the browser paints. Until then, and on the server, an edge starts at the middle of the side of the node.
- **Moving the view renders two elements.** The viewport is a CSS transform on one element; the nodes and the edges are memoized and are not rendered when it changes. Dragging a node renders that node and its edges.
- **The store is private** and read with selectors; `Flow` takes its props into it while rendering, so the first render, and the server, already have the nodes.
- **HTML inside the SVG.** A custom edge renders inside the `<svg>` of the edges, where `hono/jsx/dom` creates every element in the SVG namespace, the content of a portal included. `EdgeLabelRenderer` therefore hands its children to the store, and a component in an HTML layer renders them.
- Subscriptions are layout effects: `useEffect` of `hono/jsx/dom` is deferred to the next frame and can run twice without a cleanup.
- The paths of the edges follow the geometry of React Flow, so that a flow looks the same in both.

## Development

```sh
pnpm build            # vp pack: dist/ with type declarations
pnpm test             # vp test run
pnpm check            # format, lint and type-check
pnpm storybook        # the stories, on http://localhost:6006
```

## License

Distributed under the MIT License. See [LICENSE](https://github.com/nakita628/hono-xyflow?tab=MIT-1-ov-file) for more information.
