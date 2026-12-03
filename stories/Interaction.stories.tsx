import type { Meta, StoryObj } from '@storybook/html-vite';
import { useCallback, useState } from 'hono/jsx';
import { expect, fn, waitFor } from 'storybook/test';
import {
  Background,
  ConnectionMode,
  Controls,
  Flow,
  FlowProvider,
  Panel,
  PanOnScrollMode,
  SelectionMode,
  addEdge,
  useEdgesState,
  useFlow,
  useNodesState,
  useOnSelectionChange,
} from '../src';
import type { Edge, FlowProps, Node } from '../src';
import { mount } from './mount';
import { sampleEdges, sampleNodes } from './sample';

const meta = { title: 'Interaction' } satisfies Meta;

export default meta;

type Options = Required<
  Pick<
    FlowProps,
    | 'nodesDraggable'
    | 'nodesConnectable'
    | 'elementsSelectable'
    | 'selectNodesOnDrag'
    | 'selectionOnDrag'
    | 'selectionMode'
    | 'panOnDrag'
    | 'panOnScroll'
    | 'panOnScrollMode'
    | 'zoomOnScroll'
    | 'zoomOnPinch'
    | 'zoomOnDoubleClick'
    | 'connectOnClick'
    | 'connectionMode'
    | 'snapToGrid'
    | 'autoPanOnNodeDrag'
    | 'elevateNodesOnSelect'
  >
>;

const OptionsFlow = (options: Options) => {
  const [nodes, , onNodesChange] = useNodesState(sampleNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(sampleEdges);
  return (
    <Flow
      {...options}
      nodes={nodes}
      edges={edges}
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

/** The props that turn what the pointer and the wheel do on and off. */
export const Options: StoryObj<Options> = {
  argTypes: {
    panOnDrag: { control: 'boolean' },
    selectionMode: {
      control: 'inline-radio',
      options: Object.values(SelectionMode),
    },
    panOnScrollMode: {
      control: 'inline-radio',
      options: Object.values(PanOnScrollMode),
    },
    connectionMode: {
      control: 'inline-radio',
      options: Object.values(ConnectionMode),
    },
  },
  args: {
    nodesDraggable: true,
    nodesConnectable: true,
    elementsSelectable: true,
    selectNodesOnDrag: true,
    selectionOnDrag: false,
    selectionMode: SelectionMode.Full,
    panOnDrag: true,
    panOnScroll: false,
    panOnScrollMode: PanOnScrollMode.Free,
    zoomOnScroll: true,
    zoomOnPinch: true,
    zoomOnDoubleClick: true,
    connectOnClick: true,
    connectionMode: ConnectionMode.Strict,
    snapToGrid: false,
    autoPanOnNodeDrag: true,
    elevateNodesOnSelect: true,
  },
  render: (args) => mount(<OptionsFlow {...args} />),
};

type Events = Required<
  Pick<
    FlowProps,
    | 'onNodeClick'
    | 'onNodeDoubleClick'
    | 'onNodeDragStart'
    | 'onNodeDragStop'
    | 'onEdgeClick'
    | 'onPaneClick'
    | 'onConnect'
    | 'onMoveEnd'
    | 'onSelectionChange'
    | 'onDelete'
  >
>;

const EventsFlow = (handlers: Events) => {
  const [nodes, , onNodesChange] = useNodesState(sampleNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(sampleEdges);
  return (
    <Flow
      {...handlers}
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={(connection) => {
        handlers.onConnect(connection);
        setEdges((current) => addEdge(connection, current));
      }}
      fitView
    >
      <Background />
      <Panel position="top-left">
        Open the Actions panel, then click around.
      </Panel>
    </Flow>
  );
};

/** Each event the flow calls is logged in the Actions panel of Storybook. */
export const Events: StoryObj<Events> = {
  args: {
    onNodeClick: fn(),
    onNodeDoubleClick: fn(),
    onNodeDragStart: fn(),
    onNodeDragStop: fn(),
    onEdgeClick: fn(),
    onPaneClick: fn(),
    onConnect: fn(),
    onMoveEnd: fn(),
    onSelectionChange: fn(),
    onDelete: fn(),
  },
  render: (args) => mount(<EventsFlow {...args} />),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Fetch'));
    await waitFor(() =>
      expect(args.onNodeClick).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: 'fetch' })
      )
    );
    await waitFor(() =>
      expect(args.onSelectionChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          nodes: [expect.objectContaining({ id: 'fetch' })],
        })
      )
    );
  },
};

const paletteTypes = ['input', 'default', 'output'] as const;
const dragFormat = 'application/x-hono-xyflow';

const DropArea = () => {
  const { screenToFlowPosition, addNodes } = useFlow();
  const [count, setCount] = useState(0);
  return (
    <div
      style={{ flex: '1' }}
      onDragOver={(event: DragEvent) => {
        event.preventDefault();
      }}
      onDrop={(event: DragEvent) => {
        event.preventDefault();
        const type = event.dataTransfer?.getData(dragFormat) ?? '';
        if (type === '') {
          return;
        }
        const next = count + 1;
        setCount(next);
        addNodes({
          id: `dropped-${next}`,
          type,
          // where the pointer is, in the coordinates of the flow
          position: screenToFlowPosition({
            x: event.clientX,
            y: event.clientY,
          }),
          data: { label: `${type} ${next}` },
        });
      }}
    >
      <Flow defaultNodes={[]} defaultEdges={[]}>
        <Background />
        <Controls />
      </Flow>
    </div>
  );
};

const Palette = () => (
  <aside
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      padding: '12px',
      borderRight: '1px solid #ddd',
      fontSize: '12px',
    }}
  >
    Drag onto the flow:
    {paletteTypes.map((type) => (
      <div
        key={type}
        draggable
        style={{
          padding: '8px',
          border: '1px solid #555',
          borderRadius: '4px',
          background: '#fff',
          cursor: 'grab',
        }}
        onDragStart={(event: DragEvent) => {
          event.dataTransfer?.setData(dragFormat, type);
        }}
      >
        {type}
      </div>
    ))}
  </aside>
);

/** Nodes dragged in from a sidebar land where they are dropped, with `screenToFlowPosition`. */
export const DragAndDrop: StoryObj = {
  render: () =>
    mount(
      <FlowProvider>
        <div style={{ display: 'flex', width: '100%', height: '100%' }}>
          <Palette />
          <DropArea />
        </div>
      </FlowProvider>
    ),
};

const ConfirmFlow = () => {
  const [nodes, , onNodesChange] = useNodesState(sampleNodes);
  const [edges, , onEdgesChange] = useEdgesState(sampleEdges);
  return (
    <Flow
      nodes={nodes}
      edges={edges}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      // the start node is never deleted; anything else is, after a confirmation
      onBeforeDelete={({ nodes: deleted, edges: removed }) => {
        const kept = deleted.filter((node) => node.id !== 'start');
        if (kept.length === 0 && removed.length === 0) {
          return false;
        }
        return globalThis.confirm(
          `Delete ${kept.length} nodes and ${removed.length} edges?`
        )
          ? { nodes: kept, edges: removed }
          : false;
      }}
      fitView
    >
      <Background />
      <Panel position="top-left">
        Select something and press Backspace. Start cannot be deleted.
      </Panel>
    </Flow>
  );
};

/** `onBeforeDelete` decides what is deleted: everything, some, or nothing. */
export const ConfirmDelete: StoryObj = {
  render: () => mount(<ConfirmFlow />),
};

const SelectionPanel = () => {
  const [selected, setSelected] = useState<{ nodes: Node[]; edges: Edge[] }>({
    nodes: [],
    edges: [],
  });
  // a state setter keeps its identity, as `onChange` has to
  useOnSelectionChange({ onChange: setSelected });
  const names = [
    ...selected.nodes.map((node) => `node ${node.id}`),
    ...selected.edges.map((edge) => `edge ${edge.id}`),
  ];
  return (
    <Panel position="top-left">
      <strong>Selected:</strong> {names.length > 0 ? names.join(', ') : 'none'}
    </Panel>
  );
};

/**
 * `useOnSelectionChange` tells any component in the flow what is selected.
 * Shift and drag draws a box; Cmd or Ctrl adds to the selection.
 */
export const Selection: StoryObj = {
  render: () =>
    mount(
      <Flow defaultNodes={sampleNodes} defaultEdges={sampleEdges} fitView>
        <Background />
        <SelectionPanel />
      </Flow>
    ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByText('Parse'));
    await expect(await canvas.findByText('node parse')).toBeInTheDocument();
  },
};

const zoneNodes: Node[] = [
  {
    id: 'zone',
    position: { x: 0, y: 0 },
    data: { label: 'Drop zone' },
    width: 240,
    height: 160,
    draggable: false,
    selectable: false,
    style: { borderStyle: 'dashed' },
  },
  { id: 'a', position: { x: 300, y: 0 }, data: { label: 'Drag me' } },
  { id: 'b', position: { x: 300, y: 100 }, data: { label: 'Or me' } },
];

const IntersectionsFlow = () => {
  const { getIntersectingNodes } = useFlow();
  const [nodes, setNodes, onNodesChange] = useNodesState(zoneNodes);
  const highlight = useCallback(() => {
    const inside = new Set(
      getIntersectingNodes({ id: 'zone' }).map((node) => node.id)
    );
    setNodes((current) =>
      current.map((node) => {
        const className = inside.has(node.id) ? 'inside' : '';
        return node.id === 'zone' || (node.className ?? '') === className
          ? node
          : { ...node, className };
      })
    );
  }, [getIntersectingNodes, setNodes]);
  return (
    <Flow
      nodes={nodes}
      onNodesChange={onNodesChange}
      onNodeDrag={highlight}
      onNodeDragStop={highlight}
      fitView
    >
      <style>{'.inside { background: #bbf7d0 !important; }'}</style>
      <Background />
    </Flow>
  );
};

/** `getIntersectingNodes` finds the nodes that overlap another: drag a node into the zone. */
export const Intersections: StoryObj = {
  render: () =>
    mount(
      <FlowProvider>
        <IntersectionsFlow />
      </FlowProvider>
    ),
};
