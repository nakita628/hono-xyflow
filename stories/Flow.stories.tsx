import type { Meta, StoryObj } from '@storybook/html-vite';
import { useCallback, useState } from 'hono/jsx';
import {
  Background,
  BackgroundVariant,
  Controls,
  Flow,
  MarkerType,
  MiniMap,
  Panel,
  Position,
  ReactFlowProvider,
  addEdge,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '../src';
import type { ColorMode, Connection, Edge, Node } from '../src';
import { mount } from './mount';

type Args = {
  colorMode: ColorMode;
  background: BackgroundVariant;
  snapToGrid: boolean;
  panOnScroll: boolean;
  miniMap: boolean;
  controls: boolean;
};

const meta = {
  title: 'Flow',
  argTypes: {
    colorMode: {
      control: 'inline-radio',
      options: ['light', 'dark', 'system'],
    },
    background: {
      control: 'inline-radio',
      options: Object.values(BackgroundVariant),
    },
    snapToGrid: { control: 'boolean' },
    panOnScroll: { control: 'boolean' },
    miniMap: { control: 'boolean' },
    controls: { control: 'boolean' },
  },
  args: {
    colorMode: 'light',
    background: BackgroundVariant.Dots,
    snapToGrid: false,
    panOnScroll: false,
    miniMap: true,
    controls: true,
  },
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

const initialNodes: Node[] = [
  {
    id: 'start',
    type: 'input',
    position: { x: 0, y: 0 },
    data: { label: 'Start' },
  },
  { id: 'fetch', position: { x: -120, y: 110 }, data: { label: 'Fetch' } },
  { id: 'parse', position: { x: 120, y: 110 }, data: { label: 'Parse' } },
  {
    id: 'end',
    type: 'output',
    position: { x: 0, y: 230 },
    data: { label: 'End' },
  },
];
const initialEdges: Edge[] = [
  { id: 'start-fetch', source: 'start', target: 'fetch', animated: true },
  { id: 'start-parse', source: 'start', target: 'parse' },
  {
    id: 'fetch-end',
    source: 'fetch',
    target: 'end',
    markerEnd: { type: MarkerType.ArrowClosed },
  },
  { id: 'parse-end', source: 'parse', target: 'end', label: 'done' },
];

const PlaygroundFlow = (args: Args) => {
  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  return (
    <Flow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={(connection) => {
        setEdges((current) => addEdge(connection, current));
      }}
      colorMode={args.colorMode}
      snapToGrid={args.snapToGrid}
      panOnScroll={args.panOnScroll}
      fitView
    >
      <Background variant={args.background} />
      {args.controls ? <Controls /> : null}
      {args.miniMap ? <MiniMap pannable zoomable /> : null}
    </Flow>
  );
};

/**
 * Drag the nodes, drag from a handle to connect, select with a click or with
 * Shift and a drag, delete with Backspace. The controls change the flow.
 */
export const Playground: Story = {
  render: (args) => mount(<PlaygroundFlow {...args} />),
};

const builtinTypes = [
  'default',
  'straight',
  'step',
  'smoothstep',
  'simplebezier',
];
const edgeTypeNodes: Node[] = builtinTypes.flatMap((type, index) => [
  {
    id: `${type}-from`,
    type: 'input',
    position: { x: index * 190, y: 0 },
    data: { label: type },
  },
  {
    id: `${type}-to`,
    type: 'output',
    position: { x: index * 190 + 60, y: 160 },
    data: { label: type },
  },
]);
const edgeTypeEdges: Edge[] = builtinTypes.map((type, index) => ({
  id: type,
  type,
  source: `${type}-from`,
  target: `${type}-to`,
  label: type,
  animated: index === 4,
  markerEnd: {
    type: index % 2 === 0 ? MarkerType.ArrowClosed : MarkerType.Arrow,
  },
}));

/** The five built-in edge types, with labels and arrow heads. */
export const EdgeTypes: Story = {
  render: (args) =>
    mount(
      <Flow
        defaultNodes={edgeTypeNodes}
        defaultEdges={edgeTypeEdges}
        colorMode={args.colorMode}
        fitView
      >
        <Background variant={args.background} />
      </Flow>
    ),
};

const subFlowNodes: Node[] = [
  {
    id: 'outside',
    type: 'input',
    position: { x: 0, y: 40 },
    data: { label: 'Outside' },
    sourcePosition: Position.Right,
  },
  {
    id: 'group',
    type: 'group',
    position: { x: 240, y: 0 },
    data: {},
    style: { width: '340px', height: '200px' },
  },
  {
    id: 'child-1',
    parentId: 'group',
    extent: 'parent',
    position: { x: 20, y: 30 },
    data: { label: 'Kept inside' },
    targetPosition: Position.Left,
  },
  {
    id: 'child-2',
    parentId: 'group',
    position: { x: 170, y: 130 },
    data: { label: 'Free to leave' },
  },
];
const subFlowEdges: Edge[] = [
  { id: 'outside-child-1', source: 'outside', target: 'child-1' },
  {
    id: 'child-1-child-2',
    source: 'child-1',
    target: 'child-2',
    type: 'smoothstep',
  },
];

/**
 * Nodes with a `parentId` are positioned inside that node and move with it;
 * `extent: 'parent'` keeps one from being dragged out.
 */
export const SubFlow: Story = {
  render: (args) =>
    mount(
      <Flow
        defaultNodes={subFlowNodes}
        defaultEdges={subFlowEdges}
        colorMode={args.colorMode}
        fitView
      >
        <Background variant={args.background} />
        <Controls />
      </Flow>
    ),
};

const connectingNodes: Node[] = [
  {
    id: 'a',
    type: 'input',
    position: { x: 0, y: 0 },
    data: { label: 'A' },
  },
  {
    id: 'b',
    type: 'input',
    position: { x: 220, y: 0 },
    data: { label: 'B' },
  },
  { id: 'c', position: { x: 0, y: 140 }, data: { label: 'C (takes one)' } },
  { id: 'd', position: { x: 220, y: 140 }, data: { label: 'D' } },
];
const connectingEdges: Edge[] = [{ id: 'a-c', source: 'a', target: 'c' }];

const ConnectingFlow = (args: Args) => {
  const [nodes, , onNodesChange] = useNodesState(connectingNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(connectingEdges);
  // `C` accepts one incoming edge; nothing connects to itself
  const isValidConnection = useCallback(
    (connection: Connection) =>
      connection.source !== connection.target &&
      !(connection.target === 'c' && edges.some((edge) => edge.target === 'c')),
    [edges]
  );
  return (
    <Flow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={(connection) => {
        setEdges((current) => addEdge(connection, current));
      }}
      onReconnect={(oldEdge, connection) => {
        setEdges((current) => reconnectEdge(oldEdge, connection, current));
      }}
      isValidConnection={isValidConnection}
      colorMode={args.colorMode}
      fitView
    >
      <Background variant={args.background} />
      <Panel position="top-left">
        Drag from B to C: the line turns red, C takes one edge. Drag the end of
        the edge to D to reconnect it.
      </Panel>
    </Flow>
  );
};

/** `isValidConnection` refuses connections, and `onReconnect` lets the ends of an edge be dragged. */
export const Connecting: Story = {
  render: (args) => mount(<ConnectingFlow {...args} />),
};

const Sidebar = () => {
  const flow = useReactFlow();
  const [count, setCount] = useState(0);
  const addNode = () => {
    const next = count + 1;
    setCount(next);
    flow.addNodes({
      id: `added-${next}`,
      position: { x: 40 * next, y: 120 + 30 * next },
      data: { label: `Added ${next}` },
    });
  };
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        padding: '12px',
        borderRight: '1px solid #ddd',
      }}
    >
      <button type="button" onClick={addNode}>
        Add a node
      </button>
      <button
        type="button"
        onClick={() => {
          void flow.fitView({ duration: 300 });
        }}
      >
        Fit view
      </button>
      <button
        type="button"
        onClick={() => {
          void flow.zoomTo(1, { duration: 300 });
        }}
      >
        Zoom to 100%
      </button>
    </div>
  );
};

/**
 * The flow keeps the nodes and edges itself (`defaultNodes`, `defaultEdges`),
 * and a sidebar next to it changes them through `useReactFlow()`.
 */
export const Provider: Story = {
  render: (args) =>
    mount(
      <ReactFlowProvider>
        <div style={{ display: 'flex', width: '100%', height: '100%' }}>
          <Sidebar />
          <div style={{ flex: '1' }}>
            <Flow
              defaultNodes={initialNodes}
              defaultEdges={initialEdges}
              colorMode={args.colorMode}
              fitView
            >
              <Background variant={args.background} />
            </Flow>
          </div>
        </div>
      </ReactFlowProvider>
    ),
};

const side = 40;
const manyNodes: Node[] = Array.from({ length: side * side }, (_, index) => ({
  id: `${index}`,
  position: { x: (index % side) * 180, y: Math.floor(index / side) * 80 },
  data: { label: `Node ${index}` },
  width: 150,
  height: 40,
}));
const manyEdges: Edge[] = manyNodes
  .filter((_, index) => index % side !== side - 1)
  .map((node, index) => ({
    id: `e${node.id}`,
    source: node.id,
    target: `${Number(node.id) + 1}`,
    type: index % 2 === 0 ? 'default' : 'smoothstep',
  }));

/** 1,600 nodes. With `onlyRenderVisibleElements` only the ones in view are on the page. */
export const ManyNodes: Story = {
  render: (args) =>
    mount(
      <Flow
        defaultNodes={manyNodes}
        defaultEdges={manyEdges}
        colorMode={args.colorMode}
        onlyRenderVisibleElements
        minZoom={0.1}
      >
        <Background variant={args.background} />
        <Controls />
        <MiniMap pannable zoomable />
      </Flow>
    ),
};
