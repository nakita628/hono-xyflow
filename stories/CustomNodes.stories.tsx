import type { Meta, StoryObj } from '@storybook/html-vite';
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Flow,
  Handle,
  NodeResizer,
  NodeToolbar,
  Position,
  addEdge,
  getBezierPath,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '../src';
import type { Edge, EdgeProps, Node, NodeProps } from '../src';
import { mount } from './mount';

const meta = { title: 'Custom nodes and edges' } satisfies Meta;

export default meta;
type Story = StoryObj;

// A node type is a component; the type of its `data` is its own.
type ColorNode = Node<{ label: string; color: string }, 'color'>;

const ColorNodeView = ({ id, data, selected }: NodeProps<ColorNode>) => {
  const { updateNodeData, deleteElements } = useReactFlow();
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
  const { deleteElements } = useReactFlow();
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
export const Editing: Story = {
  render: () => mount(<Editor />),
};
