# hono-xyflow

Node-based UIs for [Hono](https://hono.dev/): flow charts, diagrams, workflow editors.
Built on `hono/jsx`, with no other runtime dependency.

- 🧩 Components, hooks and helpers: `Handle`, `Background`, `Controls`, `MiniMap`, `Panel`, `useNodesState`, `useFlow`, `addEdge`, `getBezierPath`, ...
- 🖱️ Pan, zoom, drag, select, connect, reconnect, resize and delete, with the pointer, touch and the keyboard
- 🎨 Styled with `--xy-*` variables and `.react-flow__*` class names, light and dark; no stylesheet to import
- 🖥️ Renders on the server with `hono/jsx`, and takes over in the browser with `hono/jsx/dom`
- 🪶 Zero dependencies: all it needs is `hono`

**[Storybook](https://nakita628.github.io/hono-xyflow/)** — every feature below, live: the flow and its options, nodes (built-in, custom, resizable, computed), edges (types, markers, toolbars, connecting), interaction (events, drag and drop, selection), the viewport, styling, components (custom controls, mini map nodes, viewport annotations), hooks, and whole examples (undo and redo, a context menu, adding a node on drop).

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

What the user can do, out of the box:

|                |                                                                                                                                                                |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pan            | Drag the background, or anything that is not dragged itself; hold Space; two fingers on a touch screen                                                         |
| Zoom           | Wheel, pinch, double click (Shift to zoom out)                                                                                                                 |
| Move nodes     | Drag (the view pans at its border); arrow keys on a selected node that has the focus (Shift: 4× steps)                                                         |
| Select         | Click, or start dragging; Cmd (macOS) or Ctrl adds and takes out; Shift and drag draws a box, and the rectangle it leaves around the nodes drags them together |
| Keyboard       | Enter or Space selects the focused node or edge, Escape takes it out of the selection                                                                          |
| Connect        | Drag from a handle to another one, or click one and then the other                                                                                             |
| Screen readers | Nodes and edges say what the keys do, and a move by the keys is announced                                                                                      |
| Reconnect      | Drag the end of an edge to another handle (with `onReconnect`)                                                                                                 |
| Resize         | Drag the sides and corners of a node that has a `NodeResizer`                                                                                                  |
| Delete         | Backspace                                                                                                                                                      |

The keys are props: `deleteKeyCode`, `selectionKeyCode`, `multiSelectionKeyCode`, `panActivationKeyCode` and `zoomActivationKeyCode` take a key (`'Delete'`), several (`['Backspace', 'Delete']`), a combination (`'Control+d'`), or `null` for none. `useKeyPress('Space')` tells a component of yours whether a key is held.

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

The changes are an array with a few methods of its own: `changes.applyTo(nodes)` is the same as `applyNodeChanges(changes, nodes)`, and `changes.getByType('position')` and `changes.getForNode(id)` pick some. `debug` on `Flow` logs them.

To let the flow keep the state itself, pass `defaultNodes` and `defaultEdges` instead, and read or change them through `useFlow()`.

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
  parentId?: string; // positioned in that node, and moves with it
  extent?: 'parent' | CoordinateExtent; // kept inside its parent, or inside these coordinates
  expandParent?: boolean; // the parent grows when the node is dragged past its border
  origin?: [number, number]; // the point of the node its position places: [0, 0] its top left (default), [0.5, 0.5] its center
};
```

### Custom nodes

A node type is a component. Put `Handle`s where edges attach.

```tsx
import { Handle, Position, useFlow } from 'hono-xyflow'
import type { Node, NodeProps } from 'hono-xyflow'

type TextNode = Node<{ text: string }, 'text'>

function TextNodeView({ id, data, selected }: NodeProps<TextNode>) {
  const { updateNodeData } = useFlow()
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
  const { deleteElements } = useFlow();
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
  useFlow,
} from 'hono-xyflow';
import type { EdgeProps } from 'hono-xyflow';

function ButtonEdge({ id, markerEnd, ...props }: EdgeProps) {
  const { deleteElements } = useFlow();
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

`getBezierPath`, `getSimpleBezierPath`, `getSmoothStepPath` and `getStraightPath` return `[path, labelX, labelY, offsetX, offsetY]`. `EdgeLabelRenderer` renders HTML over the edges, in flow coordinates. `EdgeToolbar` is a toolbar at a point of an edge, shown while the edge is selected, that keeps its size when the view zooms:

```tsx
<EdgeToolbar edgeId={id} x={labelX} y={labelY}>
  <button onClick={remove}>Delete</button>
</EdgeToolbar>
```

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

The line starts when the pointer has moved `connectionDragThreshold` pixels (1 by default), so a click on a handle is not a connection. A connection that `isValidConnection` refuses connects nothing; while it is dragged the line has the class `invalid`, and over a handle that takes it, `valid`. `addEdge` ignores a connection that already exists. Two clicks connect too: one on a handle, one on another (`connectOnClick={false}` turns it off), with `onClickConnectStart` and `onClickConnectEnd`.

To draw the line yourself, pass a component; it is rendered in the `<svg>` of the line (`connectionLineContainerStyle` styles that):

```tsx
function Line({
  fromX,
  fromY,
  toX,
  toY,
  connectionStatus,
}: ConnectionLineComponentProps) {
  return (
    <line
      x1={fromX}
      y1={fromY}
      x2={toX}
      y2={toY}
      stroke={connectionStatus === 'invalid' ? 'red' : 'black'}
    />
  );
}

<Flow connectionLineComponent={Line} />;
```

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
  fitViewOptions={{ padding: '10%' }} // show everything at first; 20 or '20px' is pixels, '5%' (default) a part of the view
  defaultViewport={{ x: 0, y: 0, zoom: 1 }}
  minZoom={0.5}
  maxZoom={2}
  translateExtent={[
    [-1000, -1000],
    [3000, 2000],
  ]} // the view cannot leave these coordinates
  panOnDrag // or the mouse buttons that pan: [1, 2] leaves the left one for `selectionOnDrag`
  zoomOnScroll
  zoomOnPinch
  zoomOnDoubleClick // all true by default
  panOnScroll // the wheel pans instead
  panOnScrollMode="free" // or 'vertical', 'horizontal'
  panOnScrollSpeed={0.5}
  preventScrolling // the page does not scroll under the flow (default)
  autoPanOnNodeDrag
  autoPanOnConnect // dragging to the border pans the view (default)
  snapToGrid
  snapGrid={[15, 15]}
  nodeOrigin={[0.5, 0.5]} // positions place the center of the nodes
  nodeExtent={[
    [0, 0],
    [2000, 2000],
  ]} // nodes stay inside these coordinates
  autoPanOnNodeFocus // a node that takes the focus out of view is brought in (default)
  width={800}
  height={600} // a fixed size, instead of the size of the parent
  onMove={(event, viewport) => {}}
/>
```

To keep the viewport in your own state, pass `viewport` and `onViewportChange`.

An element with the class `nodrag` does not drag its node, one with `nopan` does not pan the view, and one with `nowheel` keeps the wheel for itself: a scrolling list in a node, for example. `noDragClassName`, `noPanClassName` and `noWheelClassName` rename them.

Edges are under the nodes. An edge with a `zIndex` above the one of a node is drawn over it; a selected edge is raised by 1000, like a selected node (`elevateEdgesOnSelect`, `elevateNodesOnSelect`), and an edge of a node inside a parent is at the level of that node. `zIndexMode="manual"` leaves only the `zIndex` you give.

### Many nodes

```tsx
<Flow onlyRenderVisibleElements />
```

Only the nodes and edges in view are on the page; panning brings the others in. Without it every node is rendered, which is fine up to around a thousand. Give the nodes a `width` and `height` (or let them be measured once) so the flow knows where they are.

## useFlow

The functions to read and change a flow, from any component inside it — or next to it, inside a `FlowProvider`.

```tsx
const flow = useFlow()

flow.getNodes(); flow.getNode(id); flow.getEdges()
flow.getInternalNode(id) // with its size and its position in the flow
flow.setNodes((nodes) => [...]); flow.addNodes(node); flow.updateNode(id, { hidden: true }); flow.updateNodeData(id, { text })
flow.changeParent(id, parentId) // into another parent, or out of any (null), where it is on the page
flow.setEdges(...); flow.addEdges(edge); flow.updateEdge(id, { animated: true }); flow.updateEdgeData(id, { weight: 2 })
flow.getNodeConnections({ nodeId: id, type: 'target' })
await flow.deleteElements({ nodes: [{ id }], edges: [] }) // and the edges of the deleted nodes
flow.getIntersectingNodes(node); flow.isNodeIntersecting(node, area)
flow.toObject() // { nodes, edges, viewport }: what to save

flow.fitView({ padding: '10%', duration: 300 }); flow.zoomIn(); flow.zoomOut(); flow.zoomTo(1.5)
flow.setViewport({ x, y, zoom }, { duration: 300 }); flow.setCenter(x, y, { zoom: 1 }); flow.fitBounds(rect)
await flow.fitView({ duration: 300 }) // these return a promise: true once the view is there, false when something else moved it first
flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }) // where to put a dropped node
```

```tsx
<FlowProvider>
  <Sidebar /> {/* can call useFlow() */}
  <Flow ... />
</FlowProvider>
```

A move with a `duration` zooms out, pans and zooms in, so that the way is seen. `interpolate: 'linear'` goes straight, and `ease` sets how it speeds up and slows down (`(t) => t` for a constant speed).

Other hooks: `useNodes`, `useEdges`, `useViewport`, `useStore(selector)` (render again when the selection changes), `useConnection`, `useNodeId`, `useNodesData`, `useNodeConnections`, `useInternalNode`, `useNodesInitialized`, `useUpdateNodeInternals`, `useNode(id)`, `useEdge(id)`, `useInternalNodes`, `useKeyPress`. For one part of the state each: `useNodesStore`, `useEdgesStore`, `useViewportStore`, `useConnectionStore`, `useSelectionStore`, `useOptionsStore`, with `useShallow(selector)` for a selector that returns a new object every time, and `useFlowStoreApi()` to read without subscribing.

```tsx
// called as the view moves, and when the selection changes; keep the functions the same between renders
useOnViewportChange({ onStart, onChange, onEnd });
useOnSelectionChange({ onChange: ({ nodes, edges }) => {} });

// every change of the nodes goes through this before it is applied (experimental; there is one for edges)
experimental_useOnNodesChangeMiddleware(
  useCallback(
    (changes) => changes.filter((change) => change.type !== 'remove'),
    []
  )
);
```

## Around the flow

Children of `Flow`:

```tsx
<Background variant="dots" gap={20} offset={10} /> {/* 'dots' | 'lines' | 'cross' */}
<Controls /> {/* zoom in, zoom out, fit, lock */}
<MiniMap
  pannable
  zoomable
  nodeColor={(node) => (node.selected ? 'tomato' : '#ddd')}
  onNodeClick={(event, node) => flow.fitView({ nodes: [node], duration: 300 })}
  maskStrokeColor="#555"
/>
<Panel position="top-right"><button>Save</button></Panel>
```

`MiniMap` draws a node with `nodeComponent` (`MiniMapNode` by default). A small attribution is in the bottom right corner: `attributionPosition` moves it, and `proOptions={{ hideAttribution: true }}` takes it out.

## Events

`onNodeClick`, `onNodeDoubleClick`, `onNodeContextMenu`, `onNodeMouseEnter`, `onNodeMouseMove`, `onNodeMouseLeave`, `onNodeDragStart`, `onNodeDrag`, `onNodeDragStop`, the same for edges (without the drags), `onPaneClick`, `onPaneContextMenu`, `onPaneMouseEnter`, `onPaneMouseMove`, `onPaneMouseLeave`, `onPaneScroll`, `onSelectionStart`, `onSelectionEnd` (of the selection box), `onSelectionDragStart`, `onSelectionDrag`, `onSelectionDragStop`, `onSelectionContextMenu` (of the rectangle around the selected nodes), `onConnectStart`, `onConnectEnd`, `onClickConnectStart`, `onClickConnectEnd`, `onMoveStart`, `onMove`, `onMoveEnd`, `onSelectionChange`, `onNodesDelete`, `onEdgesDelete`, `onDelete`, `onBeforeDelete` (return `false` to refuse), `onInit`, `onError`.

`onError(code, message)` is told what the flow could not do — a node of a type that is not in `nodeTypes`, for example. Without it the message is a warning in the console.

## Styling

The colors follow the color scheme of the system. A `dark` or `light` class, or a `data-theme` attribute, on an element above the flow sets it for the page, and `colorMode` for one flow:

```tsx
<Flow colorMode="dark" /> {/* 'light' | 'dark' | 'system' (default) */}
```

The look is in CSS variables and class names: `--xy-edge-stroke`, `--xy-node-background-color`, `--xy-background-color`, ... and `.react-flow__node`, `.react-flow__edge-path`, `.react-flow__handle`, ... Set the variables on `.react-flow` or on anything above it. `defaultMarkerColor` is the color of the arrows that have none (`null` leaves it to CSS).

The styles of the package are in the cascade layer `components`, so the utilities of Tailwind CSS v4 override them, with nothing to configure:

```tsx
<Flow
  class="h-96"
  nodes={[
    {
      id: '1',
      position: { x: 0, y: 0 },
      data: { label: 'Hello' },
      className: 'rounded-lg border-sky-500 bg-sky-50',
    },
  ]}
/>
```

CSS outside a layer overrides them too. Tailwind CSS v3 does not use cascade layers: its reset removes the borders of the nodes and the background of the buttons.

## On the server

`Flow` renders to HTML with `hono/jsx`: the nodes at their positions, and the edges. Nothing is measured on the server, so give nodes a `width` and `height` (or `initialWidth` and `initialHeight`) for the edges to start in the right place; in the browser they are measured. With several flows in one page, give each an `id`.

## Accessibility

Nodes and edges take the focus with Tab. A hidden text tells a screen reader what the keys do, and a node moved with the arrow keys is announced. `ariaLabelConfig` replaces the texts, those of `Controls` and `MiniMap` included:

```tsx
<Flow ariaLabelConfig={{ 'controls.zoomIn.ariaLabel': 'Closer' }} />
```

`disableKeyboardA11y` turns the keys of nodes and edges off; `nodesFocusable` and `edgesFocusable` take them out of the tab order.

## Good to know

- `Position`, `MarkerType` and the other constants are plain objects of strings: `position="left"` is the same as `Position.Left`.
- What is inside `EdgeLabelRenderer`, `EdgeToolbar`, `NodeToolbar` and `ViewportPortal` is drawn in another layer of the flow, and keeps the contexts of where it is written.

## License

Distributed under the MIT License. See [LICENSE](https://github.com/nakita628/hono-xyflow?tab=MIT-1-ov-file) for more information.
