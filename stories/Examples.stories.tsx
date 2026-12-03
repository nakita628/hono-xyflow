import type { Meta, StoryObj } from '@storybook/html-vite';
import { useRef, useState } from 'hono/jsx';
import { expect, waitFor } from 'storybook/test';
import {
  Background,
  Controls,
  Flow,
  FlowProvider,
  MarkerType,
  Panel,
  Position,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  getConnectedEdges,
  getIncomers,
  getOutgoers,
  useEdgesState,
  useFlow,
  useNodesState,
} from '../src';
import type { Edge, EdgeChange, Node, NodeChange } from '../src';
import { mount } from './mount';
import { sampleEdges, sampleNodes } from './sample';

const meta = { title: 'Examples' } satisfies Meta;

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

// A pipeline with two branches, wide enough for a path to stand out.
const step = (id: string, x: number, y: number, type?: string): Node => ({
  id,
  ...(type === undefined ? {} : { type }),
  position: { x, y },
  data: { label: id },
});
const pipelineNodes: Node[] = [
  step('source', 160, 0, 'input'),
  step('validate', 0, 100),
  step('enrich', 320, 100),
  step('dedupe', 0, 200),
  step('score', 320, 200),
  step('store', 0, 300, 'output'),
  step('notify', 320, 300, 'output'),
];
const pipelineEdges: Edge[] = [
  ['source', 'validate'],
  ['source', 'enrich'],
  ['validate', 'dedupe'],
  ['enrich', 'score'],
  ['enrich', 'dedupe'],
  ['dedupe', 'store'],
  ['score', 'notify'],
].map(([source = '', target = '']) => ({
  id: `${source}-${target}`,
  source,
  target,
}));

/** The node and every node before or after it, following the edges. */
const pathThrough = (id: string, nodes: Node[], edges: Edge[]) => {
  const found = new Set([id]);
  const walk = (
    from: string,
    next: typeof getIncomers | typeof getOutgoers
  ): void => {
    for (const node of next({ id: from }, nodes, edges)) {
      if (!found.has(node.id)) {
        found.add(node.id);
        walk(node.id, next);
      }
    }
  };
  walk(id, getIncomers);
  walk(id, getOutgoers);
  return found;
};

const HighlightFlow = () => {
  const [nodes, , onNodesChange] = useNodesState(pipelineNodes);
  const [edges, , onEdgesChange] = useEdgesState(pipelineEdges);
  const [hovered, setHovered] = useState<string | null>(null);
  const onPath = hovered === null ? null : pathThrough(hovered, nodes, edges);
  const pathEdges =
    onPath === null
      ? []
      : getConnectedEdges(
          nodes.filter((node) => onPath.has(node.id)),
          edges
        )
          // both ends on the path: an edge that only touches it stays dim
          .filter((edge) => onPath.has(edge.source) && onPath.has(edge.target));
  // The nodes and edges stay as they are: a style sheet dims what is off the
  // path, by the `data-id` every node and edge carries.
  const css =
    onPath === null
      ? ''
      : [
          '.react-flow__node { opacity: 0.25; }',
          '.react-flow__edge { opacity: 0.15; }',
          ...[...onPath].map(
            (id) => `.react-flow__node[data-id="${id}"] { opacity: 1; }`
          ),
          ...pathEdges.map(
            (edge) =>
              `.react-flow__edge[data-id="${edge.id}"] { opacity: 1; } .react-flow__edge[data-id="${edge.id}"] path { stroke: #2563eb; stroke-width: 2; }`
          ),
        ].join('\n');
  return (
    <Flow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeMouseEnter={(_, node) => {
        setHovered(node.id);
      }}
      onNodeMouseLeave={() => {
        setHovered(null);
      }}
      fitView
    >
      <style>{css}</style>
      <Background />
      <Panel position="top-left" style={panelStyle}>
        Hover a node.
      </Panel>
    </Flow>
  );
};

/**
 * Hovering a node lights up what comes before and after it: `getIncomers`
 * and `getOutgoers` walk the graph, `getConnectedEdges` finds its edges.
 */
export const HighlightPath: Story = {
  render: () => mount(<HighlightFlow />),
};

type Snapshot = { nodes: Node[]; edges: Edge[] };

const UndoFlow = () => {
  const [nodes, setNodes, onNodesChange] = useNodesState(sampleNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(sampleEdges);
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);

  // before a change: the state now goes on the undo stack
  const record = () => {
    setPast((stack) => [...stack.slice(-49), { nodes, edges }]);
    setFuture([]);
  };
  const restore = (
    from: Snapshot[],
    setFrom: (stack: Snapshot[]) => void,
    setTo: (update: (stack: Snapshot[]) => Snapshot[]) => void
  ) => {
    const last = from.at(-1);
    if (!last) {
      return;
    }
    setFrom(from.slice(0, -1));
    setTo((stack) => [...stack, { nodes, edges }]);
    setNodes(last.nodes);
    setEdges(last.edges);
  };

  return (
    <Flow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeDragStart={record}
      onConnect={(connection) => {
        record();
        setEdges((current) => addEdge(connection, current));
      }}
      onBeforeDelete={() => {
        record();
        return true;
      }}
      fitView
    >
      <Background />
      <Controls />
      <Panel position="top-left" style={panelStyle}>
        <button
          type="button"
          disabled={past.length === 0}
          onClick={() => {
            restore(past, setPast, setFuture);
          }}
        >
          Undo ({past.length})
        </button>{' '}
        <button
          type="button"
          disabled={future.length === 0}
          onClick={() => {
            restore(future, setFuture, setPast);
          }}
        >
          Redo ({future.length})
        </button>
        <div>Drag, connect or delete, then undo.</div>
      </Panel>
    </Flow>
  );
};

/**
 * The flow's state is plain arrays, so a history is a stack of them: take a
 * snapshot before a drag, a connection or a deletion, and put one back to undo.
 */
export const UndoRedo: Story = {
  render: () => mount(<UndoFlow />),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.react-flow__node')).toHaveLength(
        4
      )
    );
    await userEvent.click(canvas.getByText('Fetch'));
    await userEvent.keyboard('{Backspace}');
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.react-flow__node')).toHaveLength(
        3
      )
    );
    await userEvent.click(canvas.getByRole('button', { name: /Undo/u }));
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.react-flow__node')).toHaveLength(
        4
      )
    );
  },
};

type Menu = { id: string; x: number; y: number };

const menuButton = {
  display: 'block',
  width: '100%',
  padding: '6px 12px',
  border: 'none',
  background: 'none',
  textAlign: 'left',
  cursor: 'pointer',
};

const MenuFlow = () => {
  const { addNodes, deleteElements, getNode } = useFlow();
  const [menu, setMenu] = useState<Menu | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      style={{ position: 'relative', width: '100%', height: '100%' }}
    >
      <Flow
        defaultNodes={sampleNodes}
        defaultEdges={sampleEdges}
        onNodeContextMenu={(event, node) => {
          // the browser's own menu stays closed
          event.preventDefault();
          const box = ref.current?.getBoundingClientRect();
          setMenu({
            id: node.id,
            x: event.clientX - (box?.left ?? 0),
            y: event.clientY - (box?.top ?? 0),
          });
        }}
        onPaneClick={() => {
          setMenu(null);
        }}
        onMoveStart={() => {
          setMenu(null);
        }}
        fitView
      >
        <Background />
        <Panel position="top-left" style={panelStyle}>
          Right-click a node.
        </Panel>
      </Flow>
      {menu ? (
        <div
          role="menu"
          aria-label={`Actions for ${menu.id}`}
          style={{
            position: 'absolute',
            left: `${menu.x}px`,
            top: `${menu.y}px`,
            zIndex: '10',
            background: '#fff',
            border: '1px solid #ccc',
            borderRadius: '4px',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
            fontSize: '12px',
            minWidth: '120px',
          }}
        >
          <button
            type="button"
            role="menuitem"
            style={menuButton}
            onClick={() => {
              const node = getNode(menu.id);
              if (node) {
                addNodes({
                  ...node,
                  id: `${node.id}-copy-${Date.now()}`,
                  position: {
                    x: node.position.x + 40,
                    y: node.position.y + 40,
                  },
                  selected: false,
                });
              }
              setMenu(null);
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            role="menuitem"
            style={menuButton}
            onClick={() => {
              void deleteElements({ nodes: [{ id: menu.id }] });
              setMenu(null);
            }}
          >
            Delete
          </button>
        </div>
      ) : null}
    </div>
  );
};

/**
 * `onNodeContextMenu` opens a menu of your own where the node was
 * right-clicked; its actions go through `useFlow()`.
 */
export const ContextMenu: Story = {
  render: () =>
    mount(
      <FlowProvider>
        <MenuFlow />
      </FlowProvider>
    ),
};

const firstNode: Node[] = [
  {
    id: '0',
    type: 'input',
    position: { x: 0, y: 0 },
    data: { label: 'Drag from my handle' },
  },
];
const noEdges: Edge[] = [];

const DropFlow = () => {
  const [nodes, setNodes, onNodesChange] = useNodesState(firstNode);
  const [edges, setEdges, onEdgesChange] = useEdgesState(noEdges);
  const [count, setCount] = useState(1);
  return (
    <Flow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={(connection) => {
        setEdges((current) => addEdge(connection, current));
      }}
      onConnectEnd={(_, connection) => {
        // released over a handle: `onConnect` took care of it
        if (connection.toHandle) {
          return;
        }
        const id = `${count}`;
        setCount(count + 1);
        const fromSource = connection.fromType === 'source';
        // the new edge keeps the handle it was dragged from
        const handleKey = fromSource ? 'sourceHandle' : 'targetHandle';
        const handle =
          connection.fromHandleId === null
            ? {}
            : { [handleKey]: connection.fromHandleId };
        setNodes((current) => [
          ...current,
          {
            id,
            // where the pointer was released, in the coordinates of the flow
            position: { x: connection.pointer.x - 75, y: connection.pointer.y },
            data: { label: `Node ${id}` },
            targetPosition: fromSource ? Position.Top : Position.Bottom,
          },
        ]);
        setEdges((current) => [
          ...current,
          {
            id: `${connection.fromNodeId}-${id}`,
            source: fromSource ? connection.fromNodeId : id,
            target: fromSource ? id : connection.fromNodeId,
            ...handle,
            markerEnd: { type: MarkerType.ArrowClosed },
          },
        ]);
      }}
      fitView
      fitViewOptions={{ maxZoom: 1 }}
    >
      <Background />
      <Controls />
    </Flow>
  );
};

/**
 * Drop a connection on the pane and a node appears there, already
 * connected: `onConnectEnd` gives the pointer in the coordinates of the flow.
 */
export const AddNodeOnEdgeDrop: Story = {
  render: () => mount(<DropFlow />),
};

const describe = (change: NodeChange | EdgeChange) =>
  'id' in change ? `${change.type} ${change.id}` : change.type;

const LogFlow = () => {
  const [nodes, setNodes] = useState<Node[]>(sampleNodes);
  const [edges, setEdges] = useState<Edge[]>(sampleEdges);
  const [log, setLog] = useState<{ id: number; text: string }[]>([]);
  const nextId = useRef(0);
  const write = (changes: (NodeChange | EdgeChange)[], kind: string) => {
    // dimensions are measured on every render: leave them out of the log
    const shown = changes.filter((change) => change.type !== 'dimensions');
    if (shown.length > 0) {
      const lines = shown.map((change) => {
        nextId.current += 1;
        return { id: nextId.current, text: `${kind}: ${describe(change)}` };
      });
      setLog((current) => [...lines, ...current].slice(0, 10));
    }
  };
  return (
    <Flow
      nodes={nodes}
      edges={edges}
      onNodesChange={(changes) => {
        write(changes, 'node');
        setNodes((current) => applyNodeChanges(changes, current));
      }}
      onEdgesChange={(changes) => {
        write(changes, 'edge');
        setEdges((current) => applyEdgeChanges(changes, current));
      }}
      onConnect={(connection) => {
        setEdges((current) => addEdge(connection, current));
      }}
      fitView
    >
      <Background />
      <Panel position="top-left" style={{ ...panelStyle, minWidth: '200px' }}>
        <strong>Changes</strong>
        {log.length === 0 ? (
          <div>Drag, select or delete.</div>
        ) : (
          <ol style={{ margin: '0', paddingLeft: '18px' }}>
            {log.map((line) => (
              <li key={line.id}>{line.text}</li>
            ))}
          </ol>
        )}
      </Panel>
    </Flow>
  );
};

/**
 * Without `useNodesState`: the state is `useState`, and `onNodesChange`
 * applies each change with `applyNodeChanges`. The panel lists the changes
 * as they come.
 */
export const ChangesLog: Story = {
  render: () => mount(<LogFlow />),
};
