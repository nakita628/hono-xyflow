import type { Meta, StoryObj } from '@storybook/html-vite';
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Flow,
  Handle,
  NodeResizeControl,
  NodeResizer,
  NodeToolbar,
  Position,
  addEdge,
  getBezierPath,
  useEdgesState,
  useFlow,
  useNodeConnections,
  useNodesData,
  useNodesState,
} from '../src';
import type { Edge, EdgeProps, Node, NodeProps } from '../src';
import { mount } from './mount';

const meta = { title: 'Nodes' } satisfies Meta;

export default meta;
type Story = StoryObj;

// A node type is a component; the type of its `data` is its own.
type ColorNode = Node<{ label: string; color: string }, 'color'>;

const ColorNodeView = ({ id, data, selected }: NodeProps<ColorNode>) => {
  const { updateNodeData, deleteElements } = useFlow();
  return (
    <div
      style={{
        // fills the size the NodeResizer gives the node
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        padding: '10px',
        borderRadius: '8px',
        background: '#fff',
        border: `2px solid ${selected ? '#111' : data.color}`,
        fontSize: '12px',
      }}
    >
      <NodeResizer isVisible={selected} minWidth={110} minHeight={70} />
      <NodeToolbar position={Position.Top}>
        <button
          type="button"
          onClick={() => {
            void deleteElements({ nodes: [{ id }] });
          }}
        >
          Delete
        </button>
      </NodeToolbar>
      <Handle type="target" position={Position.Left} />
      <strong>{data.label}</strong>
      <div>
        {/* `nodrag`: dragging in the field does not drag the node */}
        <input
          class="nodrag"
          type="color"
          aria-label="Color"
          value={data.color}
          onInput={(event) => {
            if (event.target instanceof HTMLInputElement) {
              updateNodeData(id, { color: event.target.value });
            }
          }}
        />
      </div>
      {/* several handles of one type are told apart by their id */}
      <Handle
        type="source"
        position={Position.Right}
        id="a"
        style={{ top: '30%' }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="b"
        style={{ top: '70%' }}
      />
    </div>
  );
};

// An edge type draws a path; this one puts a delete button in its middle.
const ButtonEdge = ({ id, markerEnd, style, ...props }: EdgeProps) => {
  const { deleteElements } = useFlow();
  const [path, labelX, labelY] = getBezierPath(props);
  return (
    <>
      <BaseEdge path={path} markerEnd={markerEnd} style={style} />
      <EdgeLabelRenderer>
        <button
          type="button"
          class="nodrag nopan"
          aria-label="Delete the edge"
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            pointerEvents: 'all',
            width: '20px',
            height: '20px',
            borderRadius: '50%',
            border: '1px solid #999',
            background: '#fff',
            cursor: 'pointer',
            lineHeight: '1',
            padding: '0',
          }}
          onClick={() => {
            void deleteElements({ edges: [{ id }] });
          }}
        >
          ×
        </button>
      </EdgeLabelRenderer>
    </>
  );
};

// Outside the component: a new object on every render would render every node again.
const nodeTypes = { color: ColorNodeView };
const edgeTypes = { button: ButtonEdge };

const initialNodes: Node[] = [
  {
    id: 'in',
    type: 'input',
    position: { x: 0, y: 80 },
    data: { label: 'Input' },
    sourcePosition: Position.Right,
  },
  {
    id: 'color',
    type: 'color',
    position: { x: 220, y: 50 },
    data: { label: 'Pick a color', color: '#f97316' },
    width: 140,
    height: 90,
  },
  {
    id: 'a',
    type: 'output',
    position: { x: 460, y: 0 },
    data: { label: 'A' },
    targetPosition: Position.Left,
  },
  {
    id: 'b',
    type: 'output',
    position: { x: 460, y: 150 },
    data: { label: 'B' },
    targetPosition: Position.Left,
  },
];
const initialEdges: Edge[] = [
  { id: 'in-color', source: 'in', target: 'color', animated: true },
  { id: 'color-a', source: 'color', sourceHandle: 'a', target: 'a' },
  {
    id: 'color-b',
    source: 'color',
    sourceHandle: 'b',
    target: 'b',
    type: 'button',
  },
];

const Editor = () => {
  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  return (
    <Flow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={(connection) => {
        setEdges((current) => addEdge(connection, current));
      }}
      fitView
    >
      <Background />
      <Controls />
    </Flow>
  );
};

/**
 * Select the color node: it can be resized by its sides and corners, and a
 * toolbar shows above it. The lower edge carries a button, rendered as HTML
 * over the edges by `EdgeLabelRenderer`.
 */
export const CustomNodesAndEdges: Story = {
  render: () => mount(<Editor />),
};

const builtinNodes: Node[] = [
  {
    id: 'input',
    type: 'input',
    position: { x: 0, y: 0 },
    data: { label: 'input: a source handle only' },
  },
  {
    id: 'default',
    position: { x: 0, y: 110 },
    data: { label: 'default: a target and a source' },
  },
  {
    id: 'output',
    type: 'output',
    position: { x: 0, y: 220 },
    data: { label: 'output: a target handle only' },
  },
  {
    id: 'group',
    type: 'group',
    position: { x: 260, y: 0 },
    data: {},
    style: { width: '220px', height: '270px' },
  },
  {
    id: 'grouped',
    parentId: 'group',
    position: { x: 35, y: 110 },
    data: { label: 'inside a group' },
  },
  {
    id: 'locked',
    position: { x: 540, y: 0 },
    data: { label: 'draggable: false' },
    draggable: false,
  },
  {
    id: 'unselectable',
    position: { x: 540, y: 110 },
    data: { label: 'selectable: false' },
    selectable: false,
  },
  {
    id: 'undeletable',
    position: { x: 540, y: 220 },
    data: { label: 'deletable: false' },
    deletable: false,
  },
];
const builtinEdges: Edge[] = [
  { id: 'input-default', source: 'input', target: 'default' },
  { id: 'default-output', source: 'default', target: 'output' },
];

/**
 * The four built-in node types, and what the flags of a node turn off: try
 * to drag, select and delete (Backspace) the nodes on the right.
 */
export const BuiltInTypes: Story = {
  render: () =>
    mount(
      <Flow defaultNodes={builtinNodes} defaultEdges={builtinEdges} fitView>
        <Background />
      </Flow>
    ),
};

// `dragHandle` is a selector: only the part of the node it matches drags it.
const CardNodeView = ({ data }: NodeProps<Node<{ label: string }>>) => (
  <div
    style={{
      width: '160px',
      border: '1px solid #bbb',
      borderRadius: '6px',
      background: '#fff',
      fontSize: '12px',
      overflow: 'hidden',
    }}
  >
    <div
      class="card-handle"
      style={{
        padding: '4px 8px',
        background: '#e5e7eb',
        cursor: 'grab',
        fontWeight: 'bold',
      }}
    >
      ⠿ drag here
    </div>
    <div style={{ padding: '8px' }}>
      {data.label}
      <textarea
        aria-label="Notes"
        rows={2}
        style={{ width: '100%', boxSizing: 'border-box', marginTop: '6px' }}
      >
        Text can be selected here.
      </textarea>
    </div>
    <Handle type="target" position={Position.Top} />
    <Handle type="source" position={Position.Bottom} />
  </div>
);
const cardTypes = { card: CardNodeView };
const cardNodes: Node[] = [
  {
    id: 'card-1',
    type: 'card',
    position: { x: 0, y: 0 },
    data: { label: 'The body does not drag the node.' },
    dragHandle: '.card-handle',
  },
  {
    id: 'card-2',
    type: 'card',
    position: { x: 240, y: 140 },
    data: { label: 'Neither does this one.' },
    dragHandle: '.card-handle',
  },
];
const cardEdges: Edge[] = [
  { id: 'card-1-card-2', source: 'card-1', target: 'card-2' },
];

/** With `dragHandle`, only the grey bar drags the node: the rest of it is free for text and fields. */
export const DragHandle: Story = {
  render: () =>
    mount(
      <Flow
        defaultNodes={cardNodes}
        defaultEdges={cardEdges}
        nodeTypes={cardTypes}
        fitView
      >
        <Background />
      </Flow>
    ),
};

// A single grip in the corner, which keeps the proportions of the node.
const ImageNodeView = ({ data }: NodeProps<Node<{ label: string }>>) => (
  <div
    style={{
      width: '100%',
      height: '100%',
      boxSizing: 'border-box',
      display: 'grid',
      placeItems: 'center',
      borderRadius: '6px',
      background: 'linear-gradient(135deg, #fb923c, #a855f7)',
      color: '#fff',
      fontSize: '12px',
    }}
  >
    <NodeResizeControl
      position="bottom-right"
      keepAspectRatio
      minWidth={80}
      minHeight={50}
      color="#fff"
    />
    {data.label}
  </div>
);
const imageNodes: Node[] = [
  {
    id: 'image',
    type: 'image',
    position: { x: 0, y: 0 },
    data: { label: '16 : 10' },
    width: 160,
    height: 100,
  },
  {
    id: 'lines',
    type: 'lines',
    position: { x: 220, y: 0 },
    data: { label: 'Drag a side' },
    width: 140,
    height: 100,
  },
];

// Lines along the four sides, instead of the eight squares of `NodeResizer`.
const LinesNodeView = ({ data }: NodeProps<Node<{ label: string }>>) => (
  <div
    style={{
      width: '100%',
      height: '100%',
      boxSizing: 'border-box',
      display: 'grid',
      placeItems: 'center',
      border: '1px solid #555',
      borderRadius: '6px',
      background: '#fff',
      fontSize: '12px',
    }}
  >
    {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
      <NodeResizeControl
        key={side}
        position={side}
        variant="line"
        color="#0ea5e9"
        minWidth={80}
        minHeight={40}
      />
    ))}
    {data.label}
  </div>
);
const resizeTypes = { image: ImageNodeView, lines: LinesNodeView };

/**
 * `NodeResizeControl` is one grip: in a corner with `keepAspectRatio`, or a
 * line along a side (`variant="line"`).
 */
export const ResizeControls: Story = {
  render: () =>
    mount(
      <Flow defaultNodes={imageNodes} nodeTypes={resizeTypes} fitView>
        <Background />
      </Flow>
    ),
};

// A node that computes from the nodes connected to it.
type NumberNode = Node<{ value: number }, 'number'>;
type SumNode = Node<Record<string, never>, 'sum'>;

const numberBox = {
  padding: '8px',
  border: '1px solid #bbb',
  borderRadius: '6px',
  background: '#fff',
  fontSize: '12px',
};

const NumberNodeView = ({ id, data }: NodeProps<NumberNode>) => {
  const { updateNodeData } = useFlow();
  return (
    <div style={numberBox}>
      <input
        class="nodrag"
        type="number"
        aria-label="Value"
        value={data.value}
        style={{ width: '70px' }}
        onInput={(event) => {
          if (event.target instanceof HTMLInputElement) {
            updateNodeData(id, { value: Number(event.target.value) });
          }
        }}
      />
      <Handle type="source" position={Position.Right} />
    </div>
  );
};

const SumNodeView = ({ id }: NodeProps<SumNode>) => {
  const connections = useNodeConnections({ id, handleType: 'target' });
  const sources = useNodesData<NumberNode>(
    connections.map((connection) => connection.source)
  );
  let total = 0;
  for (const source of sources) {
    if (Number.isFinite(source.data.value)) {
      total += source.data.value;
    }
  }
  return (
    <div style={{ ...numberBox, background: '#ecfccb' }}>
      <Handle type="target" position={Position.Left} />
      Sum of {sources.length}: <strong>{total}</strong>
    </div>
  );
};

const computeTypes = { number: NumberNodeView, sum: SumNodeView };
const computeNodes: Node[] = [
  { id: 'n1', type: 'number', position: { x: 0, y: 0 }, data: { value: 3 } },
  { id: 'n2', type: 'number', position: { x: 0, y: 80 }, data: { value: 4 } },
  { id: 'n3', type: 'number', position: { x: 0, y: 160 }, data: { value: 5 } },
  { id: 'sum', type: 'sum', position: { x: 220, y: 80 }, data: {} },
];
const computeEdges: Edge[] = [
  { id: 'n1-sum', source: 'n1', target: 'sum', animated: true },
  { id: 'n2-sum', source: 'n2', target: 'sum', animated: true },
];

const ComputeFlow = () => {
  const [nodes, , onNodesChange] = useNodesState(computeNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(computeEdges);
  return (
    <Flow
      nodes={nodes}
      edges={edges}
      nodeTypes={computeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={(connection) => {
        setEdges((current) => addEdge(connection, current));
      }}
      fitView
    >
      <Background />
    </Flow>
  );
};

/**
 * The sum node reads the edges coming in with `useNodeConnections` and the
 * data of their sources with `useNodesData`. Change a number, connect the
 * third one, or delete an edge.
 */
export const ComputedData: Story = {
  render: () => mount(<ComputeFlow />),
};
