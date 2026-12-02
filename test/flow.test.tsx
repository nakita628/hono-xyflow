import { useState } from 'hono/jsx';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vite-plus/test';
import {
  applyNodeChanges,
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Flow,
  Handle,
  MarkerType,
  MiniMap,
  NodeResizer,
  NodeToolbar,
  Panel,
  Position,
  ReactFlowProvider,
  addEdge,
  reconnectEdge,
  getStraightPath,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useStore,
  useViewport,
} from '../src/index.js';
import type {
  Connection,
  Edge,
  EdgeProps,
  FlowProps,
  Node,
  NodeProps,
  ReactFlowInstance,
} from '../src/index.js';
import {
  mount,
  must,
  query,
  queryAll,
  renderHtml,
  sleep,
  waitFor,
} from './utils.js';

// happy-dom does no layout: every element measures 0 by 0. Nodes are given a size, and the flow one through this.
const viewSize = { width: 800, height: 600 };
beforeEach(() => {
  document.body.innerHTML = '';
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      const size = this.classList.contains('react-flow')
        ? viewSize
        : { width: 0, height: 0 };
      return {
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: size.width,
        bottom: size.height,
        ...size,
        toJSON: () => ({}),
      };
    }
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});

const initialNodes: Node[] = [
  {
    id: 'a',
    position: { x: 0, y: 0 },
    data: { label: 'A' },
    width: 100,
    height: 40,
  },
  {
    id: 'b',
    position: { x: 200, y: 100 },
    data: { label: 'B' },
    width: 100,
    height: 40,
  },
  {
    id: 'c',
    position: { x: 0, y: 200 },
    data: { label: 'C' },
    width: 100,
    height: 40,
  },
];
const initialEdges: Edge[] = [{ id: 'a-b', source: 'a', target: 'b' }];

const pointer = (
  target: Element | Document,
  type: string,
  x = 0,
  y = 0,
  init: MouseEventInit = {}
) =>
  target.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      ...init,
    })
  );

const drag = (
  target: Element,
  from: [number, number],
  to: [number, number],
  init: MouseEventInit = {}
) => {
  pointer(target, 'pointerdown', from[0], from[1], init);
  pointer(
    document,
    'pointermove',
    (from[0] + to[0]) / 2,
    (from[1] + to[1]) / 2,
    init
  );
  pointer(document, 'pointermove', to[0], to[1], init);
  pointer(document, 'pointerup', to[0], to[1], init);
};

const node = (root: Element, id: string) =>
  query(root, `.react-flow__node[data-id="${id}"]`);
const edgePath = (root: Element, id: string) =>
  root
    .querySelector(`.react-flow__edge[data-id="${id}"] .react-flow__edge-path`)
    ?.getAttribute('d');
const transform = (element: HTMLElement) => element.style.transform;

/** A flow that keeps its nodes and edges in state, as an app does. */
function mountFlow(
  props: Partial<FlowProps> = {},
  nodes = initialNodes,
  edges = initialEdges
) {
  let initialized: ReactFlowInstance | undefined;
  const api = {
    nodes,
    edges,
    get instance() {
      return must(initialized, 'the flow to be ready');
    },
  };
  function App() {
    const [currentNodes, , onNodesChange] = useNodesState(nodes);
    const [currentEdges, setEdges, onEdgesChange] = useEdgesState(edges);
    api.nodes = currentNodes;
    api.edges = currentEdges;
    return (
      <Flow
        nodes={currentNodes}
        edges={currentEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={(connection) => {
          setEdges((current) => addEdge(connection, current));
        }}
        onInit={(instance) => {
          initialized = instance;
        }}
        {...props}
      />
    );
  }
  const root = mount(<App />);
  return { root, api };
}

const ready = async (root: Element) => {
  await waitFor(() => {
    expect(root.querySelector('.react-flow__node')).not.toBeNull();
  });
  // the nodes are measured in a microtask and the flow is ready in the next frame
  await sleep(30);
};

describe('rendering', () => {
  test('nodes are placed by their position and edges join their handles', async () => {
    const { root } = mountFlow();
    await ready(root);
    expect(root.querySelectorAll('.react-flow__node')).toHaveLength(3);
    expect(transform(node(root, 'b'))).toBe('translate(200px,100px)');
    expect(node(root, 'a').textContent).toBe('A');
    expect(node(root, 'a').className).toContain('react-flow__node-default');
    // from the middle of the bottom of a (50, 40) to the middle of the top of b (250, 100)
    expect(edgePath(root, 'a-b')).toBe('M50,40 C50,70 250,70 250,100');
    expect(query(root, '.react-flow__viewport svg').namespaceURI).toBe(
      'http://www.w3.org/2000/svg'
    );
    expect(root.querySelectorAll('.react-flow__handle')).toHaveLength(6);
  });

  test('renders on the server, with the stylesheet', async () => {
    const html = await renderHtml(
      <Flow defaultNodes={initialNodes} defaultEdges={initialEdges} id="ssr">
        <Background />
      </Flow>
    );
    expect(html).toContain('<style>.react-flow{');
    expect(html).toContain('data-id="a"');
    expect(html).toContain('transform:translate(200px,100px)');
    expect(html).toContain('d="M50,40 C50,70 250,70 250,100"');
    expect(html).toContain('id="xy-pattern-ssr-dots"');
  });

  test('source and target positions, edge types, labels, markers and hidden elements', async () => {
    const { root } = mountFlow(
      {},
      [
        { ...initialNodes[0], sourcePosition: Position.Right },
        { ...initialNodes[1], targetPosition: Position.Left },
        { ...initialNodes[2], hidden: true },
      ],
      [
        {
          id: 'a-b',
          source: 'a',
          target: 'b',
          type: 'straight',
          label: 'hello',
          animated: true,
          markerEnd: { type: MarkerType.ArrowClosed, color: 'red' },
        },
        { id: 'gone', source: 'a', target: 'b', hidden: true },
        { id: 'dangling', source: 'a', target: 'nowhere' },
      ]
    );
    await ready(root);
    expect(root.querySelectorAll('.react-flow__node')).toHaveLength(2);
    expect(edgePath(root, 'a-b')).toBe('M 100,20L 200,120');
    const edge = query(root, '.react-flow__edge[data-id="a-b"]');
    expect(edge.getAttribute('class')).toContain(
      'react-flow__edge-straight animated'
    );
    expect(query(edge, '.react-flow__edge-text').textContent).toBe('hello');
    const marker = query(root, 'marker');
    expect(
      query(edge, '.react-flow__edge-path').getAttribute('marker-end')
    ).toBe(`url('#${marker.id}')`);
    expect(query(marker, 'polyline').getAttribute('class')).toBe('arrowclosed');
    expect(root.querySelector('[data-id="gone"]')).toBeNull();
    // an edge to a node that does not exist is not drawn
    expect(root.querySelector('[data-id="dangling"]')).toBeNull();
  });

  test('a child is positioned inside its parent', async () => {
    const { root } = mountFlow(
      {},
      [
        {
          id: 'group',
          type: 'group',
          position: { x: 100, y: 100 },
          data: {},
          width: 300,
          height: 200,
        },
        {
          id: 'child',
          parentId: 'group',
          position: { x: 20, y: 30 },
          data: { label: 'child' },
          width: 100,
          height: 40,
        },
      ],
      []
    );
    await ready(root);
    expect(transform(node(root, 'child'))).toBe('translate(120px,130px)');
    expect(node(root, 'child').className).toContain('child');
    // above its parent
    expect(Number(node(root, 'child').style.zIndex)).toBeGreaterThan(
      Number(node(root, 'group').style.zIndex)
    );
  });

  test('custom nodes and edges, with handles named by id', async () => {
    function Card({ data, selected }: NodeProps<Node<{ title: string }>>) {
      return (
        <div class={selected ? 'card on' : 'card'}>
          <Handle type="target" position={Position.Left} />
          {data.title}
          <Handle type="source" position={Position.Right} id="yes" />
          <Handle type="source" position={Position.Bottom} id="no" />
        </div>
      );
    }
    function Line(props: EdgeProps) {
      const [path, labelX, labelY] = getStraightPath(props);
      return (
        <>
          <BaseEdge path={path} class="mine" />
          <EdgeLabelRenderer>
            <button
              type="button"
              class="on-edge"
              style={{ transform: `translate(${labelX}px,${labelY}px)` }}
            >
              {props.id}
            </button>
          </EdgeLabelRenderer>
        </>
      );
    }
    const { root } = mountFlow(
      { nodeTypes: { card: Card }, edgeTypes: { line: Line } },
      [
        {
          id: 'a',
          type: 'card',
          position: { x: 0, y: 0 },
          data: { title: 'Question' },
          width: 100,
          height: 40,
        },
        {
          id: 'b',
          position: { x: 300, y: 0 },
          data: { label: 'B' },
          width: 100,
          height: 40,
        },
      ],
      [
        {
          id: 'a-b',
          source: 'a',
          sourceHandle: 'no',
          target: 'b',
          type: 'line',
        },
      ]
    );
    await ready(root);
    expect(query(node(root, 'a'), '.card').textContent).toBe('Question');
    const yes = query(node(root, 'a'), '[data-handleid="yes"]');
    expect(yes.classList.contains('react-flow__handle-right')).toBe(true);
    expect(yes.classList.contains('source')).toBe(true);
    expect(root.querySelector('.react-flow__edge-line .mine')).not.toBeNull();
    // HTML given to EdgeLabelRenderer is rendered outside the SVG, as HTML
    const button = await waitFor(() =>
      query(root, '.react-flow__edgelabel-renderer .on-edge')
    );
    expect(button.namespaceURI).toBe('http://www.w3.org/1999/xhtml');
    expect(button.textContent).toBe('a-b');
  });
});

describe('dragging nodes', () => {
  test('moves the node and reports it', async () => {
    const onNodeDragStart = vi.fn();
    const onNodeDragStop = vi.fn();
    const { root, api } = mountFlow({ onNodeDragStart, onNodeDragStop });
    await ready(root);
    drag(node(root, 'a'), [10, 10], [60, 40]);
    await waitFor(() => {
      expect(transform(node(root, 'a'))).toBe('translate(50px,30px)');
    });
    expect(api.nodes[0]).toMatchObject({
      position: { x: 50, y: 30 },
      dragging: false,
      selected: true,
    });
    expect(onNodeDragStart).toHaveBeenCalledOnce();
    expect(onNodeDragStop.mock.calls[0][1]).toMatchObject({
      id: 'a',
      position: { x: 50, y: 30 },
    });
    // the edge follows
    expect(edgePath(root, 'a-b')).toBe('M100,70 C100,85 250,85 250,100');
  });

  test('the distance is divided by the zoom, and snaps to the grid', async () => {
    const { root, api } = mountFlow({
      defaultViewport: { x: 0, y: 0, zoom: 2 },
      snapToGrid: true,
      snapGrid: [20, 20],
    });
    await ready(root);
    drag(node(root, 'a'), [10, 10], [110, 70]);
    await waitFor(() => {
      expect(api.nodes[0].position).toStrictEqual({ x: 60, y: 40 });
    });
  });

  test('selected nodes move together', async () => {
    const { root, api } = mountFlow({}, [
      { ...initialNodes[0], selected: true },
      { ...initialNodes[1], selected: true },
      initialNodes[2],
    ]);
    await ready(root);
    drag(node(root, 'a'), [10, 10], [20, 30]);
    await waitFor(() => {
      expect(api.nodes[0].position).toStrictEqual({ x: 10, y: 20 });
    });
    expect(api.nodes[1].position).toStrictEqual({ x: 210, y: 120 });
    expect(api.nodes[2].position).toStrictEqual({ x: 0, y: 200 });
  });

  test('nodes that are not draggable, and the nodrag class, do not move', async () => {
    function WithInput() {
      return <span class="nodrag">field</span>;
    }
    const { root, api } = mountFlow({ nodeTypes: { input2: WithInput } }, [
      { ...initialNodes[0], draggable: false },
      { ...initialNodes[1], type: 'input2' },
    ]);
    await ready(root);
    drag(node(root, 'a'), [10, 10], [60, 40]);
    drag(query(node(root, 'b'), '.nodrag'), [210, 110], [260, 140]);
    await sleep(20);
    expect(api.nodes[0].position).toStrictEqual({ x: 0, y: 0 });
    expect(api.nodes[1].position).toStrictEqual({ x: 200, y: 100 });
    // pressing it still selects it
    expect(api.nodes[0].selected).toBe(true);
  });

  test('extent: parent keeps a child inside', async () => {
    const { root, api } = mountFlow(
      {},
      [
        {
          id: 'group',
          type: 'group',
          position: { x: 0, y: 0 },
          data: {},
          width: 300,
          height: 200,
        },
        {
          id: 'child',
          parentId: 'group',
          extent: 'parent',
          position: { x: 20, y: 30 },
          data: {},
          width: 100,
          height: 40,
        },
      ],
      []
    );
    await ready(root);
    drag(node(root, 'child'), [30, 40], [900, -500]);
    await waitFor(() => {
      expect(api.nodes[1].position).toStrictEqual({ x: 200, y: 0 });
    });
  });

  test('a flow that keeps the nodes itself needs no handlers', async () => {
    const root = mount(
      <Flow defaultNodes={initialNodes} defaultEdges={initialEdges} />
    );
    await ready(root);
    drag(node(root, 'c'), [10, 210], [40, 260]);
    await waitFor(() => {
      expect(transform(node(root, 'c'))).toBe('translate(30px,250px)');
    });
  });

  test('only the dragged node renders again', async () => {
    const renders: Record<string, number> = {};
    function Counted({ id }: NodeProps) {
      renders[id] = (renders[id] ?? 0) + 1;
      return <span>{id}</span>;
    }
    const { root } = mountFlow(
      { nodeTypes: { counted: Counted } },
      initialNodes.map((item) => ({ ...item, type: 'counted' }))
    );
    await ready(root);
    const before = { ...renders };
    drag(node(root, 'a'), [10, 10], [60, 40]);
    await waitFor(() => {
      expect(transform(node(root, 'a'))).toBe('translate(50px,30px)');
    });
    expect(renders.a).toBeGreaterThan(before.a);
    expect(renders.b).toBe(before.b);
    expect(renders.c).toBe(before.c);
  });
});

describe('selecting and deleting', () => {
  test('a press selects one node, with a modifier it adds, and the pane deselects', async () => {
    const onSelectionChange =
      vi.fn<NonNullable<FlowProps['onSelectionChange']>>();
    const { root, api } = mountFlow({ onSelectionChange });
    await ready(root);
    pointer(node(root, 'a'), 'pointerdown');
    pointer(document, 'pointerup');
    await waitFor(() => {
      expect(node(root, 'a').className).toContain('selected');
    });
    pointer(node(root, 'b'), 'pointerdown', 0, 0, { shiftKey: true });
    pointer(document, 'pointerup');
    await waitFor(() => {
      expect(
        api.nodes
          .filter((item) => item.selected === true)
          .map((item) => item.id)
      ).toStrictEqual(['a', 'b']);
    });
    expect(
      must(onSelectionChange.mock.lastCall, 'a selection')[0].nodes.map(
        (item) => item.id
      )
    ).toStrictEqual(['a', 'b']);
    pointer(node(root, 'c'), 'pointerdown');
    pointer(document, 'pointerup');
    await waitFor(() => {
      expect(
        api.nodes
          .filter((item) => item.selected === true)
          .map((item) => item.id)
      ).toStrictEqual(['c']);
    });
    pointer(query(root, '.react-flow__pane'), 'click');
    await waitFor(() => {
      expect(api.nodes.some((item) => item.selected === true)).toBe(false);
    });
  });

  test('a click selects an edge', async () => {
    const onEdgeClick = vi.fn<NonNullable<FlowProps['onEdgeClick']>>();
    const { root, api } = mountFlow({ onEdgeClick });
    await ready(root);
    pointer(
      query(
        root,
        '.react-flow__edge[data-id="a-b"] .react-flow__edge-interaction'
      ),
      'click'
    );
    await waitFor(() => {
      expect(api.edges[0].selected).toBe(true);
    });
    expect(query(root, '.react-flow__edge').getAttribute('class')).toContain(
      'selected'
    );
    expect(onEdgeClick.mock.calls[0][1].id).toBe('a-b');
  });

  test('shift and drag on the pane selects the nodes in the box', async () => {
    const { root, api } = mountFlow({ selectionMode: 'partial' });
    await ready(root);
    const pane = query(root, '.react-flow__pane');
    pointer(pane, 'pointerdown', 150, 50, { shiftKey: true });
    pointer(document, 'pointermove', 400, 300, { shiftKey: true });
    await waitFor(() => {
      expect(root.querySelector('.react-flow__selection')).not.toBeNull();
    });
    expect(
      api.nodes.filter((item) => item.selected === true).map((item) => item.id)
    ).toStrictEqual(['b']);
    // the box now runs from the start to the left: it leaves b and reaches c
    pointer(document, 'pointermove', -10, 300, { shiftKey: true });
    await waitFor(() => {
      expect(
        api.nodes
          .filter((item) => item.selected === true)
          .map((item) => item.id)
      ).toStrictEqual(['c']);
    });
    pointer(document, 'pointermove', -10, 60, { shiftKey: true });
    await waitFor(() => {
      expect(api.nodes.filter((item) => item.selected === true)).toHaveLength(
        0
      );
    });
    pointer(document, 'pointermove', -10, 300, { shiftKey: true });
    await waitFor(() => {
      expect(
        api.nodes
          .filter((item) => item.selected === true)
          .map((item) => item.id)
      ).toStrictEqual(['c']);
    });
    pointer(document, 'pointerup', -10, 300);
    // the browser sends a click right after the release: it must not be taken for a click on the pane
    pointer(pane, 'click');
    await waitFor(() => {
      expect(root.querySelector('.react-flow__selection')).toBeNull();
    });
    await sleep(10);
    expect(
      api.nodes.filter((item) => item.selected === true).map((item) => item.id)
    ).toStrictEqual(['c']);
  });

  test('Backspace deletes the selection and the edges of deleted nodes, but not while typing', async () => {
    const onNodesDelete = vi.fn<NonNullable<FlowProps['onNodesDelete']>>();
    const { root, api } = mountFlow({ onNodesDelete }, [
      { ...initialNodes[0], selected: true },
      ...initialNodes.slice(1),
    ]);
    await ready(root);
    const input = document.createElement('input');
    document.body.append(input);
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })
    );
    await sleep(10);
    expect(api.nodes).toHaveLength(3);
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })
    );
    await waitFor(() => {
      expect(api.nodes.map((item) => item.id)).toStrictEqual(['b', 'c']);
    });
    expect(api.edges).toStrictEqual([]);
    expect(onNodesDelete.mock.calls[0][0][0].id).toBe('a');
  });

  test('onBeforeDelete can refuse, and deletable: false is kept', async () => {
    const { root, api } = mountFlow(
      {
        onBeforeDelete: ({ nodes }) =>
          Promise.resolve(!nodes.some((item) => item.id === 'a')),
      },
      [
        { ...initialNodes[0], selected: true },
        { ...initialNodes[1], deletable: false },
        initialNodes[2],
      ]
    );
    await ready(root);
    const refused = await api.instance.deleteElements({ nodes: [{ id: 'a' }] });
    expect(refused.deletedNodes).toStrictEqual([]);
    const deleted = await api.instance.deleteElements({
      nodes: [{ id: 'b' }, { id: 'c' }],
    });
    expect(deleted.deletedNodes.map((item) => item.id)).toStrictEqual(['c']);
    await waitFor(() => {
      expect(api.nodes.map((item) => item.id)).toStrictEqual(['a', 'b']);
    });
  });

  test('the arrow keys move the focused node', async () => {
    const { root, api } = mountFlow();
    await ready(root);
    node(root, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
    );
    await waitFor(() => {
      expect(api.nodes[0].position).toStrictEqual({ x: 5, y: 0 });
    });
    node(root, 'a').dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        shiftKey: true,
      })
    );
    await waitFor(() => {
      expect(api.nodes[0].position).toStrictEqual({ x: 5, y: 20 });
    });
  });
});

describe('connecting', () => {
  const handle = (root: Element, id: string, type: 'source' | 'target') =>
    query(node(root, id), `.react-flow__handle.${type}`);

  test('dragging from a source handle to a target handle connects them', async () => {
    const onConnectStart = vi.fn();
    const onConnectEnd = vi.fn<NonNullable<FlowProps['onConnectEnd']>>();
    const { root, api } = mountFlow({ onConnectStart, onConnectEnd });
    await ready(root);
    pointer(handle(root, 'b', 'source'), 'pointerdown', 250, 140);
    await waitFor(() => {
      expect(root.querySelector('.react-flow__connection-path')).not.toBeNull();
    });
    expect(onConnectStart.mock.calls[0][1]).toStrictEqual({
      nodeId: 'b',
      handleId: null,
      handleType: 'source',
    });
    pointer(document, 'pointermove', 100, 180);
    await waitFor(() => {
      expect(
        query(root, '.react-flow__connection-path')
          .getAttribute('d')
          ?.startsWith('M250,140 C')
      ).toBe(true);
    });
    pointer(handle(root, 'c', 'target'), 'pointermove', 50, 200);
    await waitFor(() => {
      expect(
        query(root, '.react-flow__connection').getAttribute('class')
      ).toContain('valid');
    });
    expect(handle(root, 'c', 'target').className).toContain(
      'connectingto valid'
    );
    pointer(handle(root, 'c', 'target'), 'pointerup', 50, 200);
    await waitFor(() => {
      expect(api.edges).toHaveLength(2);
    });
    expect(api.edges[1]).toMatchObject({ source: 'b', target: 'c' });
    expect(root.querySelector('.react-flow__connection-path')).toBeNull();
    expect(onConnectEnd.mock.calls[0][1]).toMatchObject({
      isValid: true,
      toHandle: { nodeId: 'c', type: 'target' },
    });
  });

  test('starting from a target handle still makes an edge from the source', async () => {
    const onConnect = vi.fn<(connection: Connection) => void>();
    const { root } = mountFlow({ onConnect });
    await ready(root);
    pointer(handle(root, 'c', 'target'), 'pointerdown', 50, 200);
    pointer(handle(root, 'b', 'source'), 'pointerup', 250, 140);
    expect(onConnect).toHaveBeenCalledWith({
      source: 'b',
      sourceHandle: null,
      target: 'c',
      targetHandle: null,
    });
  });

  test('two source handles do not connect, unless the mode is loose', async () => {
    const onConnect = vi.fn();
    const { root } = mountFlow({ onConnect });
    await ready(root);
    pointer(handle(root, 'a', 'source'), 'pointerdown', 50, 40);
    pointer(handle(root, 'c', 'source'), 'pointermove', 50, 240);
    await waitFor(() => {
      expect(
        query(root, '.react-flow__connection').getAttribute('class')
      ).toContain('invalid');
    });
    pointer(handle(root, 'c', 'source'), 'pointerup', 50, 240);
    expect(onConnect).not.toHaveBeenCalled();

    document.body.innerHTML = '';
    const loose = mountFlow({ onConnect, connectionMode: 'loose' });
    await ready(loose.root);
    pointer(handle(loose.root, 'a', 'source'), 'pointerdown', 50, 40);
    pointer(handle(loose.root, 'c', 'source'), 'pointerup', 50, 240);
    expect(onConnect).toHaveBeenCalledWith({
      source: 'a',
      sourceHandle: null,
      target: 'c',
      targetHandle: null,
    });
  });

  test('isValidConnection refuses, and dropping on the pane connects nothing', async () => {
    const onConnect = vi.fn();
    const onConnectEnd = vi.fn<NonNullable<FlowProps['onConnectEnd']>>();
    const { root } = mountFlow({
      onConnect,
      onConnectEnd,
      isValidConnection: (connection) => connection.target !== 'c',
    });
    await ready(root);
    pointer(handle(root, 'a', 'source'), 'pointerdown', 50, 40);
    pointer(handle(root, 'c', 'target'), 'pointerup', 50, 200);
    pointer(handle(root, 'a', 'source'), 'pointerdown', 50, 40);
    pointer(query(root, '.react-flow__pane'), 'pointerup', 400, 400);
    expect(onConnect).not.toHaveBeenCalled();
    expect(onConnectEnd.mock.calls[0][1].isValid).toBe(false);
    expect(onConnectEnd.mock.calls[1][1]).toMatchObject({
      isValid: null,
      toHandle: null,
      to: { x: 400, y: 400 },
    });
  });

  test('handles and nodes that are not connectable start nothing', async () => {
    const { root } = mountFlow({ nodesConnectable: false });
    await ready(root);
    expect(handle(root, 'a', 'source').className).not.toContain('connectable');
    pointer(handle(root, 'a', 'source'), 'pointerdown', 50, 40);
    await sleep(10);
    expect(root.querySelector('.react-flow__connection-path')).toBeNull();
    pointer(document, 'pointerup');
  });
});

describe('the viewport', () => {
  const viewport = (root: Element) =>
    transform(query(root, '.react-flow__viewport'));

  test('dragging the pane pans, without rendering the nodes', async () => {
    let renders = 0;
    function Counted() {
      renders += 1;
      return <span>node</span>;
    }
    const onMoveEnd = vi.fn();
    const { root } = mountFlow(
      { nodeTypes: { counted: Counted }, onMoveEnd },
      initialNodes.map((item) => ({ ...item, type: 'counted' }))
    );
    await ready(root);
    const before = renders;
    drag(query(root, '.react-flow__pane'), [400, 300], [450, 280]);
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(50px,-20px) scale(1)');
    });
    expect(onMoveEnd.mock.calls[0][1]).toStrictEqual({
      x: 50,
      y: -20,
      zoom: 1,
    });
    expect(renders).toBe(before);
  });

  test('the wheel zooms around the pointer, within the limits', async () => {
    const { root } = mountFlow({ maxZoom: 4 });
    await ready(root);
    const wheel = (deltaY: number) => {
      const event = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY,
      });
      // happy-dom does not take the pointer position of a wheel event from its init
      Object.defineProperties(event, {
        clientX: { value: 100 },
        clientY: { value: 100 },
      });
      query(root, '.react-flow__pane').dispatchEvent(event);
    };
    wheel(-500);
    // 2 ** (500 * 0.002) = 2: the point under the pointer stays where it is
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(-100px,-100px) scale(2)');
    });
    wheel(-5000);
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(-300px,-300px) scale(4)');
    });
    wheel(100_000);
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(50px,50px) scale(0.5)');
    });
  });

  test('panOnDrag and zoomOnScroll can be turned off', async () => {
    const { root } = mountFlow({ panOnDrag: false, zoomOnScroll: false });
    await ready(root);
    const pane = query(root, '.react-flow__pane');
    drag(pane, [400, 300], [450, 280]);
    const event = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -500,
    });
    pane.dispatchEvent(event);
    await sleep(10);
    expect(viewport(root)).toBe('translate(0px,0px) scale(1)');
    expect(event.defaultPrevented).toBe(false);
  });

  test('fitView shows all the nodes', async () => {
    const { root, api } = mountFlow({
      fitView: true,
      fitViewOptions: { padding: 0 },
    });
    await ready(root);
    // the nodes span 300 by 240: the 800 by 600 view fits them at the maximum zoom, 2, centered
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(100px,60px) scale(2)');
    });
    api.instance.fitView({ padding: 0, nodes: [{ id: 'b' }], maxZoom: 1 });
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(150px,180px) scale(1)');
    });
  });

  test('useReactFlow moves the view and converts coordinates', async () => {
    const { root, api } = mountFlow();
    await ready(root);
    const flow = api.instance;
    flow.setViewport({ x: 100, y: 50, zoom: 2 });
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(100px,50px) scale(2)');
    });
    expect(flow.screenToFlowPosition({ x: 300, y: 250 })).toStrictEqual({
      x: 100,
      y: 100,
    });
    expect(flow.flowToScreenPosition({ x: 100, y: 100 })).toStrictEqual({
      x: 300,
      y: 250,
    });
    flow.setCenter(0, 0, { zoom: 1 });
    expect(flow.getViewport()).toStrictEqual({ x: 400, y: 300, zoom: 1 });
    flow.zoomTo(100);
    expect(flow.getZoom()).toBe(2);
  });
});

describe('useReactFlow', () => {
  test('changes nodes and edges from a component next to the flow', async () => {
    let flow!: ReactFlowInstance;
    let count = 0;
    function Sidebar() {
      flow = useReactFlow();
      count = useStore((state) => state.nodes.length);
      const { zoom } = useViewport();
      return (
        <aside>
          {count} nodes at {zoom}
        </aside>
      );
    }
    function App() {
      const [nodes, , onNodesChange] = useNodesState(initialNodes);
      const [edges, , onEdgesChange] = useEdgesState(initialEdges);
      return (
        <ReactFlowProvider>
          <Sidebar />
          <Flow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
          />
        </ReactFlowProvider>
      );
    }
    const root = mount(<App />);
    await ready(root);
    await waitFor(() => {
      expect(query(root, 'aside').textContent).toBe('3 nodes at 1');
    });
    flow.addNodes({
      id: 'd',
      position: { x: 10, y: 10 },
      data: { label: 'D' },
      width: 10,
      height: 10,
    });
    await waitFor(() => {
      expect(query(root, 'aside').textContent).toBe('4 nodes at 1');
    });
    flow.updateNodeData('d', { label: 'Changed' });
    await waitFor(() => {
      expect(node(root, 'd').textContent).toBe('Changed');
    });
    flow.updateNode('d', { position: { x: 30, y: 40 } });
    await waitFor(() => {
      expect(transform(node(root, 'd'))).toBe('translate(30px,40px)');
    });
    flow.addEdges({ id: 'd-c', source: 'd', target: 'c' });
    await waitFor(() => {
      expect(root.querySelectorAll('.react-flow__edge')).toHaveLength(2);
    });
    expect(
      flow
        .getIntersectingNodes({ x: 0, y: 0, width: 50, height: 50 })
        .map((item) => item.id)
    ).toStrictEqual(['a', 'd']);
    expect(flow.toObject().edges).toHaveLength(2);
    flow.setNodes((nodes) => nodes.filter((item) => item.id !== 'a'));
    await waitFor(() => {
      expect(root.querySelectorAll('.react-flow__node')).toHaveLength(3);
    });
    flow.zoomTo(2);
    await waitFor(() => {
      expect(query(root, 'aside').textContent).toBe('3 nodes at 2');
    });
  });

  test('outside a flow the hooks say what is missing', () => {
    const useZoom = () => useReactFlow().getZoom();
    expect(useZoom).toThrow(/inside <Flow> or <ReactFlowProvider>/u);
  });
});

describe('the extras', () => {
  test('Controls zoom, fit and lock', async () => {
    const { root, api } = mountFlow({ children: <Controls /> });
    await ready(root);
    const click = (name: string) => {
      query(root, `.react-flow__controls-${name}`).click();
    };
    click('zoomin');
    await waitFor(() => {
      expect(api.instance.getZoom()).toBeCloseTo(1.2);
    });
    click('interactive');
    await waitFor(() => {
      expect(node(root, 'a').className).not.toContain('draggable');
    });
    drag(node(root, 'a'), [10, 10], [60, 40]);
    await sleep(10);
    expect(api.nodes[0].position).toStrictEqual({ x: 0, y: 0 });
    expect(api.nodes[0].selected).toBeFalsy();
    click('interactive');
    await waitFor(() => {
      expect(node(root, 'a').className).toContain('draggable');
    });
  });

  test('MiniMap draws the nodes and the view, and Background follows the viewport', async () => {
    const { root, api } = mountFlow({
      children: (
        <>
          <MiniMap nodeColor={(item) => (item.id === 'a' ? 'red' : 'blue')} />
          <Background variant="lines" gap={10} />
          <Panel position="top-right">panel</Panel>
        </>
      ),
    });
    await ready(root);
    const rects = queryAll(root, '.react-flow__minimap-node');
    expect(rects).toHaveLength(3);
    expect(rects[1].getAttribute('x')).toBe('200');
    expect(rects[0].style.fill).toBe('red');
    expect(
      query(root, '.react-flow__minimap-mask').getAttribute('d')
    ).toContain('M0,0h800v600h-800z');
    expect(query(root, '.react-flow__panel.top.right').textContent).toBe(
      'panel'
    );
    const pattern = query(root, '.react-flow__background pattern');
    expect(pattern.getAttribute('width')).toBe('10');
    api.instance.setViewport({ x: 13, y: 0, zoom: 2 });
    await waitFor(() => {
      expect(pattern.getAttribute('width')).toBe('20');
    });
    expect(pattern.getAttribute('x')).toBe('13');
    expect(
      query(root, '.react-flow__minimap-mask').getAttribute('d')
    ).toContain('M-6.5,0h400v300h-400z');
  });

  test('colorMode and class', async () => {
    const root = mount(
      <Flow defaultNodes={[]} colorMode="dark" class="mine" />
    );
    await waitFor(() => {
      expect(query(root, '.react-flow').className).toBe('react-flow dark mine');
    });
  });
});

describe('with state of your own', () => {
  test('nodes can be replaced from outside', async () => {
    let setNodes!: (nodes: Node[]) => void;
    function App() {
      const [nodes, set] = useState(initialNodes);
      setNodes = set;
      return <Flow nodes={nodes} edges={initialEdges} />;
    }
    const root = mount(<App />);
    await ready(root);
    setNodes([
      {
        id: 'only',
        position: { x: 7, y: 8 },
        data: { label: 'only' },
        width: 10,
        height: 10,
      },
    ]);
    await waitFor(() => {
      expect(root.querySelectorAll('.react-flow__node')).toHaveLength(1);
    });
    expect(transform(node(root, 'only'))).toBe('translate(7px,8px)');
    expect(root.querySelector('.react-flow__edge')).toBeNull();
  });

  test('without onNodesChange a controlled flow does not move', async () => {
    const root = mount(<Flow nodes={initialNodes} edges={initialEdges} />);
    await ready(root);
    drag(node(root, 'a'), [10, 10], [60, 40]);
    await sleep(20);
    expect(transform(node(root, 'a'))).toBe('translate(0px,0px)');
  });
});

describe('NodeResizer', () => {
  function Resizable({ data, selected }: NodeProps) {
    return (
      <>
        <NodeResizer
          isVisible={selected}
          minWidth={60}
          minHeight={30}
          keepAspectRatio={Boolean(data.keepAspectRatio)}
        />
        <span>{data.label}</span>
      </>
    );
  }
  const resizable: Node[] = [
    {
      id: 'a',
      type: 'resizable',
      position: { x: 100, y: 100 },
      data: { label: 'A' },
      width: 100,
      height: 40,
      selected: true,
    },
    {
      id: 'child',
      parentId: 'a',
      position: { x: 10, y: 10 },
      data: { label: 'child' },
      width: 20,
      height: 10,
    },
    {
      id: 'b',
      type: 'resizable',
      position: { x: 300, y: 100 },
      data: { label: 'B' },
      width: 100,
      height: 40,
    },
  ];
  const control = (root: Element, id: string, position: string) =>
    query(
      node(root, id),
      `.react-flow__resize-control.handle.${position.split('-').join('.')}`
    );

  test('shows its controls while visible, and resizes from the bottom right', async () => {
    const { root, api } = mountFlow(
      { nodeTypes: { resizable: Resizable } },
      resizable,
      []
    );
    await ready(root);
    expect(
      node(root, 'a').querySelectorAll('.react-flow__resize-control')
    ).toHaveLength(8);
    expect(
      node(root, 'b').querySelectorAll('.react-flow__resize-control')
    ).toHaveLength(0);
    drag(control(root, 'a', 'bottom-right'), [200, 140], [250, 170]);
    await waitFor(() => {
      expect(api.nodes[0]).toMatchObject({
        width: 150,
        height: 70,
        position: { x: 100, y: 100 },
      });
    });
    expect(node(root, 'a').style.width).toBe('150px');
    expect(node(root, 'a').style.height).toBe('70px');
    // the press on the control did not drag the node
    expect(api.nodes[0].dragging).toBeFalsy();
  });

  test('from the top left, the opposite corner stays, and the children stay where they are', async () => {
    const { root, api } = mountFlow(
      { nodeTypes: { resizable: Resizable } },
      resizable,
      []
    );
    await ready(root);
    drag(control(root, 'a', 'top-left'), [100, 100], [80, 90]);
    await waitFor(() => {
      expect(api.nodes[0]).toMatchObject({
        width: 120,
        height: 50,
        position: { x: 80, y: 90 },
      });
    });
    // the child is positioned from the corner that moved by (-20, -10): its position grows by as much
    expect(api.nodes[1].position).toStrictEqual({ x: 30, y: 20 });
    expect(transform(node(root, 'child'))).toBe('translate(110px,110px)');
  });

  test('the minimum size, the zoom, and keepAspectRatio', async () => {
    const { root, api } = mountFlow(
      {
        nodeTypes: { resizable: Resizable },
        defaultViewport: { x: 0, y: 0, zoom: 2 },
      },
      [{ ...resizable[0], data: { label: 'A', keepAspectRatio: true } }],
      []
    );
    await ready(root);
    // 100 pixels of the page are 50 of the flow at this zoom; the height follows the proportions, 100 to 40
    drag(control(root, 'a', 'bottom-right'), [0, 0], [100, 0]);
    await waitFor(() => {
      expect(api.nodes[0]).toMatchObject({ width: 150, height: 60 });
    });
    drag(control(root, 'a', 'bottom-right'), [0, 0], [-1000, 0]);
    // the height cannot go under 30, so the width stops at 75
    await waitFor(() => {
      expect(api.nodes[0]).toMatchObject({ width: 75, height: 30 });
    });
  });

  test('applyNodeChanges sets the size for a resize, and only records a measurement', () => {
    const before: Node[] = [{ id: 'a', position: { x: 0, y: 0 }, data: {} }];
    const measured = applyNodeChanges(
      [{ id: 'a', type: 'dimensions', dimensions: { width: 10, height: 20 } }],
      before
    );
    expect(measured[0]).toMatchObject({ measured: { width: 10, height: 20 } });
    expect(measured[0].width).toBeUndefined();
    const resized = applyNodeChanges(
      [
        {
          id: 'a',
          type: 'dimensions',
          dimensions: { width: 10, height: 20 },
          setAttributes: true,
        },
      ],
      before
    );
    expect(resized[0]).toMatchObject({
      width: 10,
      height: 20,
      measured: { width: 10, height: 20 },
    });
  });
});

describe('NodeToolbar', () => {
  function WithToolbar({
    data,
  }: NodeProps<
    Node<{ label: string; position?: Position; always?: boolean }>
  >) {
    return (
      <>
        <NodeToolbar
          position={data.position ?? Position.Top}
          offset={8}
          {...(data.always === true ? { isVisible: true } : {})}
        >
          <button type="button" class="tool">
            {data.label}
          </button>
        </NodeToolbar>
        <span>{data.label}</span>
      </>
    );
  }
  const withToolbars: Node[] = [
    {
      id: 'a',
      type: 'tool',
      position: { x: 100, y: 100 },
      data: { label: 'A' },
      width: 100,
      height: 40,
    },
    {
      id: 'b',
      type: 'tool',
      position: { x: 300, y: 100 },
      data: { label: 'B', always: true, position: 'right' },
      width: 100,
      height: 40,
    },
  ];
  const toolbar = (root: Element, id: string) =>
    root.querySelector<HTMLElement>(
      `.react-flow__node-toolbar[data-id="${id}"]`
    );

  test('shows for the selected node, over the flow and not inside the node', async () => {
    const { root, api } = mountFlow(
      { nodeTypes: { tool: WithToolbar } },
      withToolbars,
      []
    );
    await ready(root);
    expect(toolbar(root, 'a')).toBeNull();
    pointer(node(root, 'a'), 'pointerdown');
    pointer(document, 'pointerup');
    const element = await waitFor(() =>
      must(toolbar(root, 'a'), 'the toolbar of a')
    );
    expect(element.closest('.react-flow__node')).toBeNull();
    expect(element.closest('.react-flow__viewport')).toBeNull();
    expect(element.textContent).toBe('A');
    // above the middle of the top side
    expect(element.style.transform).toBe(
      'translate(150px,92px) translate(-50%,-100%)'
    );
    // it follows the view, without being scaled
    api.instance.setViewport({ x: 10, y: 20, zoom: 2 });
    await waitFor(() => {
      expect(element.style.transform).toBe(
        'translate(310px,212px) translate(-50%,-100%)'
      );
    });
    // a press on it is not a press on the pane: the node stays selected
    pointer(query(element, '.tool'), 'pointerdown');
    pointer(query(element, '.tool'), 'click');
    await sleep(10);
    expect(api.nodes[0].selected).toBe(true);
  });

  test('isVisible and the other sides', async () => {
    const { root } = mountFlow(
      { nodeTypes: { tool: WithToolbar } },
      withToolbars,
      []
    );
    await ready(root);
    expect(toolbar(root, 'b')?.style.transform).toBe(
      'translate(408px,120px) translate(0,-50%)'
    );
  });
});

describe('reconnecting edges', () => {
  const handle = (root: Element, id: string, type: 'source' | 'target') =>
    query(node(root, id), `.react-flow__handle.${type}`);
  const updater = (root: Element, id: string, end: 'source' | 'target') =>
    query(
      root,
      `.react-flow__edge[data-id="${id}"] .react-flow__edgeupdater-${end}`
    );

  test('the end of an edge can be dragged to another handle', async () => {
    const onReconnectEnd = vi.fn<NonNullable<FlowProps['onReconnectEnd']>>();
    function App() {
      const [nodes, , onNodesChange] = useNodesState(initialNodes);
      const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
      return (
        <>
          <Flow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onReconnect={(oldEdge, connection) => {
              setEdges((current) =>
                reconnectEdge(oldEdge, connection, current)
              );
            }}
            onReconnectEnd={onReconnectEnd}
          />
          <output>
            {edges.map((edge) => `${edge.source}>${edge.target}`).join(' ')}
          </output>
        </>
      );
    }
    const root = mount(<App />);
    await ready(root);
    expect(query(root, 'output').textContent).toBe('a>b');
    // the grip of the target end is moved off the handle, upwards, by the radius
    expect(updater(root, 'a-b', 'target').getAttribute('cy')).toBe('90');
    pointer(updater(root, 'a-b', 'target'), 'pointerdown', 250, 100);
    pointer(document, 'pointermove', 100, 180);
    // while its end is dragged, the edge is the connection line, from the end that stays
    await waitFor(() => {
      expect(root.querySelector('.react-flow__edge[data-id="a-b"]')).toBeNull();
    });
    expect(
      query(root, '.react-flow__connection-path')
        .getAttribute('d')
        ?.startsWith('M50,40 C')
    ).toBe(true);
    pointer(handle(root, 'c', 'target'), 'pointerup', 50, 200);
    await waitFor(() => {
      expect(query(root, 'output').textContent).toBe('a>c');
    });
    expect(onReconnectEnd.mock.calls[0][1].id).toBe('a-b');
    expect(onReconnectEnd.mock.calls[0][2]).toBe('target');
    expect(onReconnectEnd.mock.calls[0][3].isValid).toBe(true);
  });

  test('dropped on nothing, the edge stays; without onReconnect there is nothing to grab', async () => {
    const onReconnect = vi.fn();
    const onReconnectEnd = vi.fn<NonNullable<FlowProps['onReconnectEnd']>>();
    const { root, api } = mountFlow({ onReconnect, onReconnectEnd });
    await ready(root);
    pointer(updater(root, 'a-b', 'source'), 'pointerdown', 50, 40);
    pointer(query(root, '.react-flow__pane'), 'pointerup', 500, 500);
    await waitFor(() => {
      expect(
        root.querySelector('.react-flow__edge[data-id="a-b"]')
      ).not.toBeNull();
    });
    expect(onReconnect).not.toHaveBeenCalled();
    expect(onReconnectEnd.mock.calls[0][3].toHandle).toBeNull();
    expect(api.edges).toHaveLength(1);

    document.body.innerHTML = '';
    const plain = mountFlow();
    await ready(plain.root);
    expect(plain.root.querySelector('.react-flow__edgeupdater')).toBeNull();
  });

  test('reconnectable chooses the ends, and reconnectEdge keeps the rest of the edge', () => {
    const edges: Edge[] = [
      { id: 'a-b', source: 'a', target: 'b', animated: true, label: 'kept' },
    ];
    const next = reconnectEdge(
      edges[0],
      { source: 'a', target: 'c', sourceHandle: null, targetHandle: 'in' },
      edges
    );
    expect(next).toStrictEqual([
      {
        id: 'xy-edge__a-cin',
        source: 'a',
        target: 'c',
        targetHandle: 'in',
        animated: true,
        label: 'kept',
      },
    ]);
    expect(
      reconnectEdge(
        edges[0],
        { source: 'a', target: 'c', sourceHandle: null, targetHandle: null },
        edges,
        { shouldReplaceId: false }
      )[0].id
    ).toBe('a-b');
  });
});

describe('more ways to connect and to move', () => {
  const handle = (root: Element, id: string, type: 'source' | 'target') =>
    query(node(root, id), `.react-flow__handle.${type}`);
  const viewport = (root: Element) =>
    transform(query(root, '.react-flow__viewport'));
  const click = (element: Element, x: number, y: number) => {
    pointer(element, 'pointerdown', x, y);
    pointer(element, 'pointerup', x, y);
    pointer(element, 'click', x, y);
  };

  test('two clicks on handles connect them', async () => {
    const { root, api } = mountFlow();
    await ready(root);
    click(handle(root, 'b', 'source'), 250, 140);
    await waitFor(() => {
      expect(handle(root, 'b', 'source').className).toContain(
        'clickconnecting'
      );
    });
    click(handle(root, 'c', 'target'), 50, 200);
    await waitFor(() => {
      expect(api.edges).toHaveLength(2);
    });
    expect(api.edges[1]).toMatchObject({ source: 'b', target: 'c' });
    expect(handle(root, 'b', 'source').className).not.toContain(
      'clickconnecting'
    );
    // a click on the pane forgets a first click
    click(handle(root, 'a', 'source'), 50, 40);
    pointer(query(root, '.react-flow__pane'), 'click');
    click(handle(root, 'c', 'target'), 50, 200);
    await sleep(10);
    expect(api.edges).toHaveLength(2);
  });

  test('connectOnClick={false} turns it off', async () => {
    const onConnect = vi.fn();
    const { root } = mountFlow({ onConnect, connectOnClick: false });
    await ready(root);
    click(handle(root, 'b', 'source'), 250, 140);
    click(handle(root, 'c', 'target'), 50, 200);
    await sleep(10);
    expect(onConnect).not.toHaveBeenCalled();
  });

  test('a node dragged to the border pans the view, and keeps up with the pointer', async () => {
    const { root, api } = mountFlow();
    await ready(root);
    pointer(node(root, 'a'), 'pointerdown', 10, 10);
    // 5 pixels from the right border of the 800 wide view
    pointer(document, 'pointermove', 795, 10);
    await waitFor(() => {
      expect(api.instance.getViewport().x).toBeLessThan(-30);
    });
    pointer(document, 'pointerup', 795, 10);
    // the pointer moved 785 pixels; the node moved as much further as the view was panned, and is still under it
    const panned = api.instance.getViewport().x;
    await waitFor(() => {
      expect(api.nodes[0].position.x).toBeCloseTo(785 - panned);
    });
    expect(api.nodes[0].dragging).toBe(false);
    // the panning stopped with the drag
    await sleep(40);
    expect(api.instance.getViewport().x).toBe(panned);
  });

  test('autoPanOnNodeDrag={false} leaves the view alone', async () => {
    const { root, api } = mountFlow({ autoPanOnNodeDrag: false });
    await ready(root);
    pointer(node(root, 'a'), 'pointerdown', 10, 10);
    pointer(document, 'pointermove', 795, 10);
    await sleep(60);
    expect(api.instance.getViewport().x).toBe(0);
    pointer(document, 'pointerup', 795, 10);
  });

  test('translateExtent keeps the view inside', async () => {
    const { root, api } = mountFlow({
      translateExtent: [
        [-100, -100],
        [1000, 800],
      ],
    });
    await ready(root);
    drag(query(root, '.react-flow__pane'), [400, 300], [900, 700]);
    // the left of the view cannot go left of -100
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(100px,100px) scale(1)');
    });
    api.instance.setViewport({ x: -5000, y: -5000, zoom: 1 });
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(-200px,-200px) scale(1)');
    });
  });

  test('a viewport of your own is asked to change, and followed', async () => {
    const requests: { x: number; y: number; zoom: number }[] = [];
    let setViewport!: (viewport: {
      x: number;
      y: number;
      zoom: number;
    }) => void;
    function App() {
      const [current, set] = useState({ x: 0, y: 0, zoom: 1 });
      setViewport = set;
      return (
        <Flow
          defaultNodes={initialNodes}
          viewport={current}
          onViewportChange={(next) => requests.push(next)}
        />
      );
    }
    const root = mount(<App />);
    await ready(root);
    drag(query(root, '.react-flow__pane'), [400, 300], [450, 320]);
    await sleep(10);
    // it asked, and did not move by itself
    expect(requests.at(-1)).toStrictEqual({ x: 50, y: 20, zoom: 1 });
    expect(viewport(root)).toBe('translate(0px,0px) scale(1)');
    setViewport({ x: 50, y: 20, zoom: 1 });
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(50px,20px) scale(1)');
    });
  });

  test('onlyRenderVisibleElements leaves what is out of view off the page', async () => {
    const far: Node[] = [
      ...initialNodes,
      {
        id: 'far',
        position: { x: 5000, y: 5000 },
        data: { label: 'far' },
        width: 100,
        height: 40,
      },
      {
        id: 'further',
        position: { x: 5300, y: 5000 },
        data: { label: 'further' },
        width: 100,
        height: 40,
      },
    ];
    const edges: Edge[] = [
      ...initialEdges,
      { id: 'far-further', source: 'far', target: 'further' },
      { id: 'a-far', source: 'a', target: 'far' },
    ];
    const { root, api } = mountFlow(
      { onlyRenderVisibleElements: true },
      far,
      edges
    );
    await ready(root);
    const ids = (selector: string) =>
      queryAll(root, selector).map((element) => element.dataset.id);
    expect(ids('.react-flow__node')).toStrictEqual(['a', 'b', 'c']);
    // an edge is drawn when the rectangle its two nodes span reaches into the view
    expect(ids('.react-flow__edge')).toStrictEqual(['a-b', 'a-far']);
    api.instance.setViewport({ x: -4900, y: -4900, zoom: 1 });
    await waitFor(() => {
      expect(ids('.react-flow__node')).toStrictEqual(['far', 'further']);
    });
    expect(ids('.react-flow__edge')).toStrictEqual(['far-further', 'a-far']);
    // the edge to the node that left is still drawn, to where that node is
    expect(edgePath(root, 'a-far')?.startsWith('M50,40 C')).toBe(true);
  });

  test('zIndex and elevateEdgesOnSelect order the edges', async () => {
    const edges: Edge[] = [
      { id: 'top', source: 'a', target: 'b', zIndex: 5 },
      { id: 'plain', source: 'a', target: 'c' },
      { id: 'chosen', source: 'b', target: 'c', selected: true },
    ];
    const { root } = mountFlow(
      { elevateEdgesOnSelect: true },
      initialNodes,
      edges
    );
    await ready(root);
    // later in the SVG is drawn on top
    expect(
      queryAll(root, '.react-flow__edge').map((element) => element.dataset.id)
    ).toStrictEqual(['plain', 'top', 'chosen']);
  });

  test('the keys for selecting can be changed', async () => {
    const { root, api } = mountFlow({
      multiSelectionKeyCode: 'Alt',
      selectionKeyCode: null,
    });
    await ready(root);
    pointer(node(root, 'a'), 'pointerdown');
    pointer(document, 'pointerup');
    await waitFor(() => {
      expect(api.nodes[0].selected).toBe(true);
    });
    pointer(node(root, 'b'), 'pointerdown', 0, 0, { shiftKey: true });
    pointer(document, 'pointerup');
    await waitFor(() => {
      expect(
        api.nodes
          .filter((item) => item.selected === true)
          .map((item) => item.id)
      ).toStrictEqual(['b']);
    });
    pointer(node(root, 'a'), 'pointerdown', 0, 0, { altKey: true });
    pointer(document, 'pointerup');
    await waitFor(() => {
      expect(
        api.nodes
          .filter((item) => item.selected === true)
          .map((item) => item.id)
      ).toStrictEqual(['a', 'b']);
    });
    // shift and drag pans now, it does not draw a box
    drag(query(root, '.react-flow__pane'), [400, 300], [450, 300], {
      shiftKey: true,
    });
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(50px,0px) scale(1)');
    });
    expect(root.querySelector('.react-flow__selection')).toBeNull();
  });
});
