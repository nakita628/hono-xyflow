import type { Meta, StoryObj } from '@storybook/html-vite';
import { useCallback } from 'hono/jsx';
import {
  Background,
  BaseEdge,
  ConnectionLineType,
  EdgeToolbar,
  Flow,
  MarkerType,
  Panel,
  Position,
  addEdge,
  getSmoothStepPath,
  reconnectEdge,
  useEdgesState,
  useFlow,
  useNodesState,
} from '../src';
import type {
  Connection,
  ConnectionLineComponentProps,
  Edge,
  EdgeProps,
  Node,
} from '../src';
import { mount } from './mount';

type Args = {
  connectionLineType: ConnectionLineType;
};

const meta = {
  title: 'Edges',
  argTypes: {
    connectionLineType: {
      control: 'inline-radio',
      options: Object.values(ConnectionLineType),
    },
  },
  args: {
    connectionLineType: ConnectionLineType.Bezier,
  },
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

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

/**
 * The five built-in edge types, with labels and arrow heads. Connect two
 * nodes to see the line the `connectionLineType` control draws.
 */
export const EdgeTypes: Story = {
  render: (args) =>
    mount(
      <Flow
        defaultNodes={edgeTypeNodes}
        defaultEdges={edgeTypeEdges}
        connectionLineType={args.connectionLineType}
        fitView
      >
        <Background />
      </Flow>
    ),
};

const markerNodes: Node[] = [
  {
    id: 'a',
    position: { x: 0, y: 0 },
    data: { label: 'A' },
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
  },
  {
    id: 'b',
    position: { x: 300, y: -100 },
    data: { label: 'B' },
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
  },
  {
    id: 'c',
    position: { x: 300, y: 0 },
    data: { label: 'C' },
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
  },
  {
    id: 'd',
    position: { x: 300, y: 100 },
    data: { label: 'D' },
    sourcePosition: Position.Right,
    targetPosition: Position.Left,
  },
];
const markerEdges: Edge[] = [
  {
    id: 'a-b',
    source: 'a',
    target: 'b',
    label: 'colored',
    markerEnd: { type: MarkerType.ArrowClosed, color: '#ef4444' },
    style: { stroke: '#ef4444' },
  },
  {
    id: 'a-c',
    source: 'a',
    target: 'c',
    label: 'both ends',
    markerStart: { type: MarkerType.Arrow },
    markerEnd: { type: MarkerType.Arrow },
  },
  {
    id: 'a-d',
    source: 'a',
    target: 'd',
    label: 'large, thick',
    type: 'smoothstep',
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 30,
      height: 30,
      color: '#0ea5e9',
    },
    style: { stroke: '#0ea5e9', strokeWidth: 3 },
    labelStyle: { fill: '#0ea5e9', fontWeight: 700 },
  },
];

/** Arrow heads at the end, at both ends, in a color and a size of their own. */
export const Markers: Story = {
  render: () =>
    mount(
      <Flow defaultNodes={markerNodes} defaultEdges={markerEdges} fitView>
        <Background />
      </Flow>
    ),
};

// A toolbar at the middle of the edge, while the edge is selected.
const ToolbarEdge = ({ id, markerEnd, style, ...props }: EdgeProps) => {
  const { deleteElements, updateEdge } = useFlow();
  const [path, labelX, labelY] = getSmoothStepPath(props);
  return (
    <>
      <BaseEdge path={path} markerEnd={markerEnd} style={style} />
      <EdgeToolbar edgeId={id} x={labelX} y={labelY}>
        <div style={{ display: 'flex', gap: '4px' }}>
          <button
            type="button"
            onClick={() => {
              updateEdge(id, (edge) => ({ animated: edge.animated !== true }));
            }}
          >
            Animate
          </button>
          <button
            type="button"
            onClick={() => {
              void deleteElements({ edges: [{ id }] });
            }}
          >
            Delete
          </button>
        </div>
      </EdgeToolbar>
    </>
  );
};
const toolbarEdgeTypes = { toolbar: ToolbarEdge };
const toolbarNodes: Node[] = [
  {
    id: 'from',
    type: 'input',
    position: { x: 0, y: 0 },
    data: { label: 'From' },
  },
  {
    id: 'to',
    type: 'output',
    position: { x: 200, y: 200 },
    data: { label: 'To' },
  },
];
const toolbarEdges: Edge[] = [
  {
    id: 'from-to',
    source: 'from',
    target: 'to',
    type: 'toolbar',
    selected: true,
  },
];

/**
 * `EdgeToolbar` shows its buttons while the edge is selected, and keeps its
 * size when the view zooms. Click the edge to select it again.
 */
export const Toolbar: Story = {
  render: () =>
    mount(
      <Flow
        defaultNodes={toolbarNodes}
        defaultEdges={toolbarEdges}
        edgeTypes={toolbarEdgeTypes}
        fitView
      >
        <Background />
      </Flow>
    ),
};

// The line drawn while connecting: dashed, red over a handle that refuses it.
const ConnectionLine = ({
  fromX,
  fromY,
  toX,
  toY,
  connectionStatus,
}: ConnectionLineComponentProps) => {
  const color = connectionStatus === 'invalid' ? '#ef4444' : '#0ea5e9';
  return (
    <g>
      <path
        d={`M${fromX},${fromY} L${toX},${toY}`}
        fill="none"
        stroke={color}
        stroke-width={2}
        stroke-dasharray="6 4"
      />
      <circle cx={toX} cy={toY} r={5} fill="#fff" stroke={color} />
    </g>
  );
};

/**
 * `connectionLineComponent` draws the line while connecting. Connecting a
 * node to itself is refused, so the line turns red over its own handle.
 */
export const CustomConnectionLine: Story = {
  render: () =>
    mount(
      <Flow
        defaultNodes={toolbarNodes}
        connectionLineComponent={ConnectionLine}
        isValidConnection={(connection) =>
          connection.source !== connection.target
        }
        connectionMode="loose"
        fitView
      >
        <Background />
        <Panel position="top-left">Drag from a handle.</Panel>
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
      connectionLineType={args.connectionLineType}
      fitView
    >
      <Background />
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
