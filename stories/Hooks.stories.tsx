import type { Meta, StoryObj } from '@storybook/html-vite';
import { useLayoutEffect, useState } from 'hono/jsx';
import { expect, waitFor } from 'storybook/test';
import {
  Background,
  Controls,
  Flow,
  Handle,
  Panel,
  Position,
  addEdge,
  useConnection,
  useEdges,
  useEdgesState,
  useInternalNode,
  useKeyPress,
  useNodes,
  useNodesInitialized,
  useNodesState,
  useStore,
  useStoreApi,
  useUpdateNodeInternals,
  useViewport,
} from '../src';
import type { Edge, Node, NodeProps } from '../src';
import { mount } from './mount';
import { sampleEdges, sampleNodes } from './sample';

const meta = { title: 'Hooks' } satisfies Meta;

export default meta;
type Story = StoryObj;

const panelStyle = {
  padding: '6px 10px',
  background: '#fff',
  border: '1px solid #ddd',
  borderRadius: '4px',
  fontSize: '12px',
  lineHeight: '1.6',
};

const yesNo = (value: boolean) => (value ? 'yes' : 'no');

const StatePanel = () => {
  const nodes = useNodes();
  const edges = useEdges();
  const { x, y, zoom } = useViewport();
  const initialized = useNodesInitialized();
  // a selector of your own: the component renders again only when its result changes
  const selectedCount = useStore(
    (state) => state.nodes.filter((node) => node.selected === true).length
  );
  const start = useInternalNode('start');
  const store = useStoreApi();
  const [snapshot, setSnapshot] = useState('');
  return (
    <Panel position="top-left" style={panelStyle}>
      <div data-testid="counts">
        useNodes: {nodes.length} nodes · useEdges: {edges.length} edges
      </div>
      <div>
        useViewport: x {Math.round(x)}, y {Math.round(y)}, zoom{' '}
        {zoom.toFixed(2)}
      </div>
      <div>useNodesInitialized: {yesNo(initialized)}</div>
      <div>useStore (selected nodes): {selectedCount}</div>
      <div>
        useInternalNode(&apos;start&apos;):{' '}
        {start
          ? `${start.width} × ${start.height} at ${Math.round(start.positionAbsolute.x)}, ${Math.round(start.positionAbsolute.y)}`
          : 'none'}
      </div>
      <button
        type="button"
        onClick={() => {
          // read once, in a handler, without subscribing
          const state = store.getState();
          setSnapshot(
            `${state.nodes.map((node) => node.id).join(', ')} at zoom ${state.viewport.zoom.toFixed(2)}`
          );
        }}
      >
        Read useStoreApi().getState()
      </button>
      {snapshot === '' ? null : <div>{snapshot}</div>}
    </Panel>
  );
};

/**
 * Components inside the flow read its state with hooks, and render again when
 * what they read changes. Drag, select, pan and zoom to see the panel follow.
 */
export const ReadingState: Story = {
  render: () =>
    mount(
      <Flow defaultNodes={sampleNodes} defaultEdges={sampleEdges} fitView>
        <Background />
        <Controls />
        <StatePanel />
      </Flow>
    ),
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByTestId('counts')).toHaveTextContent(
        'useNodes: 4 nodes · useEdges: 4 edges'
      )
    );
    await waitFor(() =>
      expect(
        canvas.getByText('useNodesInitialized: yes', { exact: false })
      ).toBeInTheDocument()
    );
  },
};

const KeysPanel = () => {
  const shift = useKeyPress('Shift');
  const space = useKeyPress('Space');
  // several keys, or combinations, in one array: any of them counts
  const save = useKeyPress(['Meta+s', 'Control+s'], { preventDefault: true });
  return (
    <Panel position="top-left" style={panelStyle}>
      <div>Click the flow, then hold the keys.</div>
      <div>Shift: {yesNo(shift)}</div>
      <div>Space: {yesNo(space)}</div>
      <div>Cmd+S or Ctrl+S: {yesNo(save)}</div>
    </Panel>
  );
};

/**
 * `useKeyPress` tells whether a key or a combination is held. Typing in a
 * field does not count. Here Cmd+S or Ctrl+S does not open the browser's
 * save dialog: `preventDefault`.
 */
export const KeyPress: Story = {
  render: () =>
    mount(
      <Flow defaultNodes={sampleNodes} defaultEdges={sampleEdges} fitView>
        <Background />
        <KeysPanel />
      </Flow>
    ),
};

const ConnectionPanel = () => {
  const connection = useConnection();
  if (!connection) {
    return (
      <Panel position="top-left" style={panelStyle}>
        Drag from a handle.
      </Panel>
    );
  }
  let verdict = 'no handle near';
  if (connection.isValid === true) {
    verdict = `would connect to ${connection.toHandle?.nodeId ?? ''}`;
  } else if (connection.isValid === false) {
    verdict = 'would not connect';
  }
  return (
    <Panel position="top-left" style={panelStyle}>
      <div>
        From {connection.fromNodeId} ({connection.fromType})
      </div>
      <div>
        Pointer: {Math.round(connection.pointer.x)},{' '}
        {Math.round(connection.pointer.y)}
      </div>
      <div>{verdict}</div>
    </Panel>
  );
};

const noEdges: Edge[] = [];

const ConnectionFlow = () => {
  const [nodes, , onNodesChange] = useNodesState(sampleNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(noEdges);
  return (
    <Flow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={(connection) => {
        setEdges((current) => addEdge(connection, current));
      }}
      // a node does not connect to itself
      isValidConnection={(connection) =>
        connection.source !== connection.target
      }
      fitView
    >
      <Background />
      <ConnectionPanel />
    </Flow>
  );
};

/**
 * `useConnection` gives the connection being dragged: where it starts, where
 * the pointer is, and whether releasing would connect.
 */
export const Connection: Story = {
  render: () => mount(<ConnectionFlow />),
};

type PortsNode = Node<{ label: string; ports: number }, 'ports'>;

const PortsNodeView = ({ id, data }: NodeProps<PortsNode>) => {
  const [ports, setPorts] = useState(data.ports);
  const updateNodeInternals = useUpdateNodeInternals();
  // the handles moved: measure them again so that the edges follow
  useLayoutEffect(() => {
    updateNodeInternals(id);
  }, [id, ports, updateNodeInternals]);
  return (
    <div
      style={{
        padding: '10px 14px',
        border: '1px solid #555',
        borderRadius: '6px',
        background: '#fff',
        fontSize: '12px',
        minWidth: '140px',
      }}
    >
      <Handle type="target" position={Position.Top} />
      <strong>{data.label}</strong>
      <div style={{ display: 'flex', gap: '4px', marginTop: '6px' }}>
        <button
          type="button"
          class="nodrag"
          aria-label="Remove a port"
          disabled={ports <= 1}
          onClick={() => {
            setPorts((count) => count - 1);
          }}
        >
          −
        </button>
        <span data-testid="ports">{ports} ports</span>
        <button
          type="button"
          class="nodrag"
          aria-label="Add a port"
          disabled={ports >= 5}
          onClick={() => {
            setPorts((count) => count + 1);
          }}
        >
          +
        </button>
      </div>
      {Array.from({ length: ports }, (_, index) => (
        <Handle
          key={`port-${index}`}
          type="source"
          position={Position.Bottom}
          id={`port-${index}`}
          style={{ left: `${((index + 1) / (ports + 1)) * 100}%` }}
        />
      ))}
    </div>
  );
};

const portsTypes = { ports: PortsNodeView };

const portsNodes: Node[] = [
  {
    id: 'switch',
    type: 'ports',
    position: { x: 0, y: 0 },
    data: { label: 'Switch', ports: 2 },
  },
  ...['A', 'B', 'C', 'D', 'E'].map((label, index) => ({
    id: label,
    type: 'output',
    position: { x: index * 130 - 200, y: 200 },
    data: { label },
  })),
];
const portsEdges: Edge[] = [
  { id: 's-a', source: 'switch', sourceHandle: 'port-0', target: 'A' },
  { id: 's-b', source: 'switch', sourceHandle: 'port-1', target: 'B' },
];

const PortsFlow = () => {
  const [nodes, , onNodesChange] = useNodesState(portsNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(portsEdges);
  return (
    <Flow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={(connection) => {
        setEdges((current) => addEdge(connection, current));
      }}
      nodeTypes={portsTypes}
      fitView
    >
      <Background />
    </Flow>
  );
};

/**
 * A node that adds and removes its own handles calls
 * `useUpdateNodeInternals` afterwards: the edges then start from the handles'
 * new places. Add a port and the existing edges move with their handles.
 */
export const DynamicHandles: Story = {
  render: () => mount(<PortsFlow />),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('Add a port'));
    await expect(canvas.getByTestId('ports')).toHaveTextContent('3 ports');
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll(
          '[data-id="switch"] .react-flow__handle-bottom'
        )
      ).toHaveLength(3)
    );
  },
};
