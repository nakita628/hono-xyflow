import { createContext, useContext, useState } from 'hono/jsx';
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
  EdgeToolbar,
  Flow,
  Handle,
  MarkerType,
  MiniMap,
  NodeChangeset,
  NodeResizer,
  NodeToolbar,
  Panel,
  Position,
  FlowProvider,
  addEdge,
  getBezierPath,
  experimental_useOnNodesChangeMiddleware,
  reconnectEdge,
  getStraightPath,
  useEdge,
  useEdgesState,
  useInternalNodes,
  useKeyPress,
  useNode,
  useNodesState,
  useNodesStore,
  useOnSelectionChange,
  useOnViewportChange,
  useFlow,
  useFlowStoreApi,
  useShallow,
  useStore,
  useViewport,
  useViewportStore,
} from '../src/index.js';
import * as exported from '../src/index.js';
import type {
  Connection,
  ConnectionLineComponentProps,
  Edge,
  EdgeProps,
  FlowProps,
  MiniMapNodeProps,
  Node,
  NodeChange,
  NodeProps,
  FlowInstance,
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
    // a pointer of a browser is the primary one; a click is a mouse event
    new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      isPrimary: true,
      ...init,
    })
  );

/** Presses or releases a key, with nothing focused. */
const key = (type: 'keydown' | 'keyup', name: string) =>
  document.body.dispatchEvent(
    new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true })
  );
/** The key that adds to the selection: Cmd on a Mac, Ctrl elsewhere. */
const multiKey = navigator.userAgent.includes('Mac') ? 'Meta' : 'Control';
const selectedIds = (items: { id: string; selected?: boolean }[]) =>
  items.filter((item) => item.selected === true).map((item) => item.id);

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
  let initialized: FlowInstance | undefined;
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
    // each edge is in an SVG of its own, and what is in it is SVG too
    expect(query(root, '.react-flow__edge-path').namespaceURI).toBe(
      'http://www.w3.org/2000/svg'
    );
    expect(
      must(query(root, '.react-flow__edge').parentElement, 'the SVG').tagName
    ).toBe('svg');
    expect(root.querySelectorAll('.react-flow__handle')).toHaveLength(6);
  });

  test('renders on the server, with the stylesheet', async () => {
    const html = await renderHtml(
      <Flow defaultNodes={initialNodes} defaultEdges={initialEdges} id="ssr">
        <Background />
      </Flow>
    );
    expect(html).toContain('<style>@layer components{.react-flow{');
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
    expect(edge.getAttribute('class')).toContain('react-flow__edge-straight');
    expect(edge.getAttribute('class')).toContain('animated');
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
    // a click still selects it
    expect(api.nodes[0].selected).toBeUndefined();
    pointer(node(root, 'a'), 'click');
    await waitFor(() => {
      expect(api.nodes[0].selected).toBe(true);
    });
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
  test('a click selects one node, with the key for it adds or takes out, and the pane deselects', async () => {
    const onSelectionChange =
      vi.fn<NonNullable<FlowProps['onSelectionChange']>>();
    const { root, api } = mountFlow({ onSelectionChange });
    await ready(root);
    // a press alone selects nothing: the click does, or the start of a drag
    pointer(node(root, 'a'), 'pointerdown');
    pointer(document, 'pointerup');
    await sleep(20);
    expect(selectedIds(api.nodes)).toStrictEqual([]);
    pointer(node(root, 'a'), 'click');
    await waitFor(() => {
      expect(node(root, 'a').className).toContain('selected');
    });
    // shift is the key of the selection box, not the one that adds
    pointer(node(root, 'b'), 'click', 0, 0, { shiftKey: true });
    await waitFor(() => {
      expect(selectedIds(api.nodes)).toStrictEqual(['b']);
    });
    key('keydown', multiKey);
    pointer(node(root, 'a'), 'click');
    await waitFor(() => {
      expect(selectedIds(api.nodes)).toStrictEqual(['a', 'b']);
    });
    expect(
      must(onSelectionChange.mock.lastCall, 'a selection')[0].nodes.map(
        (item) => item.id
      )
    ).toStrictEqual(['a', 'b']);
    // with the key, a click on a selected node takes it out
    pointer(node(root, 'a'), 'click');
    await waitFor(() => {
      expect(selectedIds(api.nodes)).toStrictEqual(['b']);
    });
    key('keyup', multiKey);
    pointer(node(root, 'c'), 'click');
    await waitFor(() => {
      expect(selectedIds(api.nodes)).toStrictEqual(['c']);
    });
    pointer(query(root, '.react-flow__pane'), 'click');
    await waitFor(() => {
      expect(api.nodes.some((item) => item.selected === true)).toBe(false);
    });
  });

  test('a drag selects the node when it starts, unless selectNodesOnDrag is off', async () => {
    const { root, api } = mountFlow();
    await ready(root);
    // away from the border of the view, where a drag would pan it
    pointer(node(root, 'a'), 'pointerdown', 300, 300);
    pointer(document, 'pointermove', 330, 300);
    await waitFor(() => {
      expect(selectedIds(api.nodes)).toStrictEqual(['a']);
    });
    pointer(document, 'pointerup', 330, 300);
    // b is not selected: it is dragged alone, and takes the selection
    drag(node(root, 'b'), [300, 300], [320, 300]);
    await waitFor(() => {
      expect(selectedIds(api.nodes)).toStrictEqual(['b']);
    });
    expect(api.nodes[0].position).toStrictEqual({ x: 30, y: 0 });
    expect(api.nodes[1].position).toStrictEqual({ x: 220, y: 100 });

    const off = mountFlow({ selectNodesOnDrag: false });
    await ready(off.root);
    drag(node(off.root, 'a'), [300, 300], [330, 300]);
    await waitFor(() => {
      expect(off.api.nodes[0].position).toStrictEqual({ x: 30, y: 0 });
    });
    expect(selectedIds(off.api.nodes)).toStrictEqual([]);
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
    const onSelectionStart =
      vi.fn<NonNullable<FlowProps['onSelectionStart']>>();
    const onSelectionEnd = vi.fn<NonNullable<FlowProps['onSelectionEnd']>>();
    const { root, api } = mountFlow({
      selectionMode: 'partial',
      onSelectionStart,
      onSelectionEnd,
    });
    await ready(root);
    const pane = query(root, '.react-flow__pane');
    key('keydown', 'Shift');
    await waitFor(() => {
      expect(pane.className).toContain('selection');
    });
    pointer(pane, 'pointerdown', 150, 50, { shiftKey: true });
    pointer(document, 'pointermove', 400, 300, { shiftKey: true });
    await waitFor(() => {
      expect(root.querySelector('.react-flow__selection')).not.toBeNull();
    });
    expect(selectedIds(api.nodes)).toStrictEqual(['b']);
    // the edges of a selected node are selected with it
    expect(selectedIds(api.edges)).toStrictEqual(['a-b']);
    expect(onSelectionStart).toHaveBeenCalledTimes(1);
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
    key('keyup', 'Shift');
    expect(onSelectionEnd).toHaveBeenCalledTimes(1);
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

  test('Enter selects the focused node, the arrow keys move it, and Escape takes it out of the selection', async () => {
    const { root, api } = mountFlow();
    await ready(root);
    const press = (name: string) =>
      node(root, 'a').dispatchEvent(
        new KeyboardEvent('keydown', { key: name, bubbles: true })
      );
    // a node that is not selected does not move
    press('ArrowRight');
    await sleep(20);
    expect(api.nodes[0].position).toStrictEqual({ x: 0, y: 0 });
    press('Enter');
    await waitFor(() => {
      expect(selectedIds(api.nodes)).toStrictEqual(['a']);
    });
    press('ArrowRight');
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
    press('Escape');
    await waitFor(() => {
      expect(selectedIds(api.nodes)).toStrictEqual([]);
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
    // a connection starts when the pointer moves
    pointer(document, 'pointermove', 253, 143);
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
    // a connection starts when the pointer moves
    pointer(document, 'pointermove', 53, 203);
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
    // a connection starts when the pointer moves
    pointer(document, 'pointermove', 53, 43);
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
    // a connection starts when the pointer moves
    pointer(document, 'pointermove', 53, 43);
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
    // a connection starts when the pointer moves
    pointer(document, 'pointermove', 53, 43);
    pointer(handle(root, 'c', 'target'), 'pointerup', 50, 200);
    pointer(handle(root, 'a', 'source'), 'pointerdown', 50, 40);
    // a connection starts when the pointer moves
    pointer(document, 'pointermove', 53, 43);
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
    // a connection starts when the pointer moves
    pointer(document, 'pointermove', 53, 43);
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
    // the page does not scroll under the flow either, unless preventScrolling is off
    expect(event.defaultPrevented).toBe(true);

    const scrolling = mountFlow({ preventScrolling: false });
    await ready(scrolling.root);
    const wheel = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      deltaY: -500,
    });
    query(scrolling.root, '.react-flow__pane').dispatchEvent(wheel);
    await sleep(10);
    expect(viewport(scrolling.root)).toBe('translate(0px,0px) scale(1)');
    expect(wheel.defaultPrevented).toBe(false);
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
    void api.instance.fitView({ padding: 0, nodes: [{ id: 'b' }], maxZoom: 1 });
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(150px,180px) scale(1)');
    });
  });

  test('useFlow moves the view and converts coordinates', async () => {
    const { root, api } = mountFlow();
    await ready(root);
    const flow = api.instance;
    void flow.setViewport({ x: 100, y: 50, zoom: 2 });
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
    void flow.setCenter(0, 0, { zoom: 1 });
    expect(flow.getViewport()).toStrictEqual({ x: 400, y: 300, zoom: 1 });
    void flow.zoomTo(100);
    expect(flow.getZoom()).toBe(2);
  });
});

describe('the names of React Flow', () => {
  test('are the same functions as the names of this package', () => {
    expect(exported.ReactFlow).toBe(exported.Flow);
    expect(exported.ReactFlowProvider).toBe(exported.FlowProvider);
    expect(exported.useReactFlow).toBe(exported.useFlow);
    expect(exported.useReactFlowStoreApi).toBe(exported.useFlowStoreApi);
  });
});

describe('useFlow', () => {
  test('changes nodes and edges from a component next to the flow', async () => {
    let flow!: FlowInstance;
    let count = 0;
    function Sidebar() {
      flow = useFlow();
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
        <FlowProvider>
          <Sidebar />
          <Flow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
          />
        </FlowProvider>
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
    void flow.zoomTo(2);
    await waitFor(() => {
      expect(query(root, 'aside').textContent).toBe('3 nodes at 2');
    });
  });

  test('outside a flow the hooks say what is missing', () => {
    const useZoom = () => useFlow().getZoom();
    expect(useZoom).toThrow(/inside <Flow> or <FlowProvider>/u);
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
    void api.instance.setViewport({ x: 13, y: 0, zoom: 2 });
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

  test('without a color mode the colors follow the system; width and height fix the size', async () => {
    const root = mount(
      <>
        <Flow defaultNodes={[]} width={300} height={200} />
        <Flow defaultNodes={[]} forceColorMode="light" />
      </>
    );
    const [first, second] = await waitFor(() => {
      const flows = queryAll(root, '.react-flow');
      expect(flows).toHaveLength(2);
      return flows;
    });
    expect(first.className).toBe('react-flow');
    expect(first.style.width).toBe('300px');
    expect(first.style.height).toBe('200px');
    expect(second.className).toBe('react-flow light');
    // one stylesheet for both schemes, and a default behind every variable
    const sheet = query(first, 'style').textContent;
    expect(sheet).toContain('color-scheme:light dark');
    expect(sheet).toContain(
      '--xy-edge-stroke-default:light-dark(#b1b1b7,#3e3e3e)'
    );
    expect(sheet).toContain(
      'stroke:var(--xy-edge-stroke,var(--xy-edge-stroke-default))'
    );
  });
});

describe('with state of your own', () => {
  test('a component around the flow renders again when its state changes', async () => {
    function App() {
      const [count, setCount] = useState(0);
      return (
        <div>
          <span class="count">{count}</span>
          <Flow nodes={initialNodes} edges={initialEdges}>
            <Panel>
              <button
                type="button"
                onClick={() => {
                  setCount((current) => current + 1);
                }}
              >
                more
              </button>
            </Panel>
          </Flow>
        </div>
      );
    }
    const root = mount(<App />);
    await ready(root);
    query(root, 'button').click();
    await waitFor(() => {
      expect(query(root, '.count').textContent).toBe('1');
    });
    query(root, 'button').click();
    await waitFor(() => {
      expect(query(root, '.count').textContent).toBe('2');
    });
  });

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
    pointer(node(root, 'a'), 'click');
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
    void api.instance.setViewport({ x: 10, y: 20, zoom: 2 });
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
    // a connection starts when the pointer moves
    pointer(document, 'pointermove', 253, 103);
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
    // a connection starts when the pointer moves
    pointer(document, 'pointermove', 53, 43);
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
    // a viewport the app sets goes where it is told
    void api.instance.setViewport({ x: -5000, y: -5000, zoom: 1 });
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(-5000px,-5000px) scale(1)');
    });
    // the next gesture brings it back in: the right of the view cannot go right of 1000
    drag(query(root, '.react-flow__pane'), [400, 300], [399, 299]);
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
    void api.instance.setViewport({ x: -4900, y: -4900, zoom: 1 });
    await waitFor(() => {
      expect(ids('.react-flow__node')).toStrictEqual(['far', 'further']);
    });
    expect(ids('.react-flow__edge')).toStrictEqual(['far-further', 'a-far']);
    // the edge to the node that left is still drawn, to where that node is
    expect(edgePath(root, 'a-far')?.startsWith('M50,40 C')).toBe(true);
  });

  test('each edge is stacked among the nodes: by its zIndex, raised when selected, and with its nodes', async () => {
    const edges: Edge[] = [
      { id: 'top', source: 'a', target: 'b', zIndex: 5 },
      { id: 'plain', source: 'a', target: 'c' },
      { id: 'chosen', source: 'b', target: 'c', selected: true },
      { id: 'inside', source: 'a', target: 'child' },
    ];
    const nodes: Node[] = [
      ...initialNodes,
      { ...initialNodes[0], id: 'child', parentId: 'c' },
    ];
    const levels = (root: Element) =>
      new Map(
        queryAll(root, '.react-flow__edge').map((element) => [
          element.dataset.id,
          must(element.parentElement, 'the SVG of the edge').style.zIndex,
        ])
      );
    const { root } = mountFlow({}, nodes, edges);
    await ready(root);
    // a node is at 0: an edge above that is drawn over the nodes
    expect([...levels(root)]).toStrictEqual([
      ['top', '5'],
      ['plain', '0'],
      ['chosen', '1000'],
      // an edge of a node inside a parent is at the level of that node, above the parent
      ['inside', '1'],
    ]);
    expect(node(root, 'child').style.zIndex).toBe('1');

    const flat = mountFlow({ elevateEdgesOnSelect: false }, nodes, edges);
    await ready(flat.root);
    expect(levels(flat.root).get('chosen')).toBe('0');
    const manual = mountFlow({ zIndexMode: 'manual' }, nodes, edges);
    await ready(manual.root);
    expect([...levels(manual.root).values()]).toStrictEqual([
      '5',
      '0',
      '0',
      '0',
    ]);
  });

  test('the keys for selecting can be changed', async () => {
    const { root, api } = mountFlow({
      multiSelectionKeyCode: 'Alt',
      selectionKeyCode: null,
    });
    await ready(root);
    pointer(node(root, 'a'), 'click');
    await waitFor(() => {
      expect(api.nodes[0].selected).toBe(true);
    });
    key('keydown', multiKey);
    pointer(node(root, 'b'), 'click');
    key('keyup', multiKey);
    await waitFor(() => {
      expect(selectedIds(api.nodes)).toStrictEqual(['b']);
    });
    key('keydown', 'Alt');
    pointer(node(root, 'a'), 'click');
    key('keyup', 'Alt');
    await waitFor(() => {
      expect(selectedIds(api.nodes)).toStrictEqual(['a', 'b']);
    });
    // shift and drag pans now, it does not draw a box
    key('keydown', 'Shift');
    drag(query(root, '.react-flow__pane'), [400, 300], [450, 300], {
      shiftKey: true,
    });
    key('keyup', 'Shift');
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(50px,0px) scale(1)');
    });
    expect(root.querySelector('.react-flow__selection')).toBeNull();
  });

  test('a key code can be a combination, and the delete key can be changed', async () => {
    const { root, api } = mountFlow(
      { deleteKeyCode: ['Delete', 'Control+d'] },
      [
        { ...initialNodes[0], selected: true },
        { ...initialNodes[1], selected: true },
        initialNodes[2],
      ]
    );
    await ready(root);
    key('keydown', 'Backspace');
    key('keyup', 'Backspace');
    key('keydown', 'd');
    key('keyup', 'd');
    await sleep(20);
    expect(api.nodes).toHaveLength(3);
    key('keydown', 'Control');
    key('keydown', 'd');
    await waitFor(() => {
      expect(api.nodes.map((item) => item.id)).toStrictEqual(['c']);
    });
    key('keyup', 'd');
    key('keyup', 'Control');
  });
});

describe('as React Flow does it', () => {
  const viewport = (root: Element) =>
    transform(query(root, '.react-flow__viewport'));
  const wheel = (target: Element, init: WheelEventInit) => {
    const event = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      ...init,
    });
    // happy-dom does not take the pointer position of a wheel event from its init
    Object.defineProperties(event, {
      clientX: { value: 0 },
      clientY: { value: 0 },
    });
    target.dispatchEvent(event);
    return event;
  };

  test('panOnDrag takes mouse buttons: the others do not pan, and the right one still opens the menu', async () => {
    const onPaneContextMenu =
      vi.fn<NonNullable<FlowProps['onPaneContextMenu']>>();
    const { root } = mountFlow({ panOnDrag: [1, 2], onPaneContextMenu });
    await ready(root);
    const pane = query(root, '.react-flow__pane');
    expect(pane.className).not.toContain('draggable');
    drag(pane, [400, 300], [450, 300]);
    await sleep(10);
    expect(viewport(root)).toBe('translate(0px,0px) scale(1)');
    drag(pane, [400, 300], [450, 300], { button: 2 });
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(50px,0px) scale(1)');
    });
    // the middle button pans over a node too
    drag(node(root, 'a'), [400, 300], [400, 320], { button: 1 });
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(50px,20px) scale(1)');
    });
    // the menu of the browser is kept away, and the handler is called for a press without a drag
    const menu = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    pane.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    expect(onPaneContextMenu).not.toHaveBeenCalled();
    pointer(pane, 'pointerdown', 400, 300, { button: 2 });
    pointer(document, 'pointerup', 400, 300, { button: 2 });
    expect(onPaneContextMenu).toHaveBeenCalledTimes(1);
  });

  test('a press on a node that cannot be dragged pans the view; the nopan class and the ctrl key do not', async () => {
    const { root, api } = mountFlow({}, [
      { ...initialNodes[0], draggable: false },
      { ...initialNodes[1], draggable: false, className: 'nopan' },
      initialNodes[2],
    ]);
    await ready(root);
    expect(node(root, 'c').className).toContain('nopan');
    drag(node(root, 'b'), [400, 300], [450, 300]);
    drag(query(root, '.react-flow__pane'), [400, 300], [450, 300], {
      ctrlKey: true,
    });
    await sleep(10);
    expect(viewport(root)).toBe('translate(0px,0px) scale(1)');
    drag(node(root, 'a'), [400, 300], [450, 300]);
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(50px,0px) scale(1)');
    });
    expect(api.nodes[0].position).toStrictEqual({ x: 0, y: 0 });
  });

  test('panOnScroll pans by half the wheel, in the directions of panOnScrollMode, and reports the move', async () => {
    const onMoveStart = vi.fn<NonNullable<FlowProps['onMoveStart']>>();
    const onMoveEnd = vi.fn<NonNullable<FlowProps['onMoveEnd']>>();
    const { root } = mountFlow({ panOnScroll: true, onMoveStart, onMoveEnd });
    await ready(root);
    const pane = query(root, '.react-flow__pane');
    const event = wheel(pane, { deltaX: 40, deltaY: 100 });
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(-20px,-50px) scale(1)');
    });
    wheel(pane, { deltaY: 100 });
    expect(onMoveStart).toHaveBeenCalledTimes(1);
    expect(onMoveEnd).not.toHaveBeenCalled();
    // the move ends when the wheel stops
    await waitFor(() => {
      expect(onMoveEnd).toHaveBeenCalledTimes(1);
    });
    expect(viewport(root)).toBe('translate(-20px,-100px) scale(1)');

    const vertical = mountFlow({
      panOnScroll: true,
      panOnScrollMode: 'vertical',
      panOnScrollSpeed: 1,
    });
    await ready(vertical.root);
    wheel(query(vertical.root, '.react-flow__pane'), {
      deltaX: 40,
      deltaY: 100,
    });
    await waitFor(() => {
      expect(viewport(vertical.root)).toBe('translate(0px,-100px) scale(1)');
    });
  });

  test('the key that turns panning on, and the one that turns zooming on', async () => {
    const { root } = mountFlow({ panOnDrag: false, zoomOnScroll: false });
    await ready(root);
    const pane = query(root, '.react-flow__pane');
    const space = (type: 'keydown' | 'keyup') =>
      document.body.dispatchEvent(
        new KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true })
      );
    space('keydown');
    await waitFor(() => {
      expect(pane.className).toContain('draggable');
    });
    drag(pane, [400, 300], [450, 300]);
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(50px,0px) scale(1)');
    });
    // while it is held the wheel pans too
    wheel(pane, { deltaY: 100 });
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(50px,-50px) scale(1)');
    });
    space('keyup');
    key('keydown', multiKey);
    // around the corner of the view: what is under it stays, so the offset of the flow doubles
    wheel(pane, { deltaY: -500 });
    key('keyup', multiKey);
    await waitFor(() => {
      expect(viewport(root)).toBe('translate(100px,-100px) scale(2)');
    });
  });

  test('a double click zooms in, and out with shift, wherever the view can be dragged from', async () => {
    const { root, api } = mountFlow();
    await ready(root);
    // a node that can be dragged is not such a place
    pointer(node(root, 'a'), 'dblclick', 0, 0);
    await sleep(30);
    expect(api.instance.getZoom()).toBe(1);
    pointer(query(root, '.react-flow__pane'), 'dblclick', 0, 0);
    await waitFor(() => {
      expect(api.instance.getZoom()).toBe(2);
    });
    pointer(query(root, '.react-flow__pane'), 'dblclick', 0, 0, {
      shiftKey: true,
    });
    await waitFor(() => {
      expect(api.instance.getZoom()).toBe(1);
    });
  });

  test('noDragClassName, noPanClassName and noWheelClassName name the classes', async () => {
    function Quiet() {
      return (
        <>
          <span class="nodrag">old</span>
          <span class="still">new</span>
        </>
      );
    }
    const { root, api } = mountFlow(
      {
        nodeTypes: { quiet: Quiet },
        noDragClassName: 'still',
        noPanClassName: 'fixed',
        noWheelClassName: 'quiet',
      },
      [{ ...initialNodes[0], type: 'quiet', className: 'quiet' }]
    );
    await ready(root);
    expect(node(root, 'a').className).toContain('fixed');
    drag(query(node(root, 'a'), '.still'), [300, 300], [330, 300]);
    const event = wheel(node(root, 'a'), { deltaY: -500 });
    await sleep(20);
    expect(api.nodes[0].position).toStrictEqual({ x: 0, y: 0 });
    expect(viewport(root)).toBe('translate(0px,0px) scale(1)');
    expect(event.defaultPrevented).toBe(false);
    drag(query(node(root, 'a'), '.nodrag'), [300, 300], [330, 300]);
    await waitFor(() => {
      expect(api.nodes[0].position).toStrictEqual({ x: 30, y: 0 });
    });
  });

  test('expandParent: the parent grows with the child, and moves when the child leaves by the top or the left', async () => {
    const { root, api } = mountFlow(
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
          expandParent: true,
          position: { x: 20, y: 30 },
          data: {},
          width: 100,
          height: 40,
        },
        {
          id: 'sibling',
          parentId: 'group',
          position: { x: 150, y: 150 },
          data: {},
          width: 100,
          height: 40,
        },
      ],
      []
    );
    await ready(root);
    const byId = (id: string) =>
      must(
        api.nodes.find((item) => item.id === id),
        `the node ${id}`
      );
    // to the right: 20 + 250 + 100 is 70 past the 300 of the parent
    drag(node(root, 'child'), [300, 300], [550, 300]);
    await waitFor(() => {
      expect(byId('group').width).toBe(370);
    });
    expect(byId('group').height).toBe(200);
    expect(byId('group').position).toStrictEqual({ x: 100, y: 100 });
    expect(byId('child').position).toStrictEqual({ x: 270, y: 30 });
    // up and left, 50 past the corner: the parent moves there, and the sibling stays where it was in the flow
    drag(node(root, 'child'), [300, 300], [-20, 220]);
    await waitFor(() => {
      expect(byId('group').position).toStrictEqual({ x: 50, y: 50 });
    });
    expect(byId('child').position).toStrictEqual({ x: 0, y: 0 });
    expect(byId('sibling').position).toStrictEqual({ x: 200, y: 200 });
    expect(byId('group').width).toBe(420);
    expect(byId('group').height).toBe(250);
  });

  test('EdgeToolbar shows at the selected edge and keeps its size when the view zooms', async () => {
    function ToolEdge(props: EdgeProps) {
      const [path, labelX, labelY] = getStraightPath(props);
      return (
        <>
          <BaseEdge path={path} />
          <EdgeToolbar edgeId={props.id} x={labelX} y={labelY} alignY="bottom">
            <button type="button">Delete</button>
          </EdgeToolbar>
        </>
      );
    }
    const { root, api } = mountFlow(
      {
        edgeTypes: { tool: ToolEdge },
        defaultViewport: { x: 0, y: 0, zoom: 2 },
      },
      initialNodes,
      [{ id: 'a-b', source: 'a', target: 'b', type: 'tool' }]
    );
    await ready(root);
    expect(root.querySelector('.react-flow__edge-toolbar')).toBeNull();
    pointer(query(root, '.react-flow__edge-interaction'), 'click');
    const toolbar = await waitFor(() =>
      query(root, '.react-flow__edge-toolbar')
    );
    expect(selectedIds(api.edges)).toStrictEqual(['a-b']);
    expect(toolbar.closest('.react-flow__edgelabel-renderer')).not.toBeNull();
    expect(toolbar.dataset.id).toBe('a-b');
    expect(toolbar.textContent).toBe('Delete');
    expect(toolbar.style.transform).toBe(
      'translate(150px, 70px) scale(0.5) translate(-50%, -100%)'
    );
    // at the level of its edge, which is raised while selected
    expect(toolbar.style.zIndex).toBe('1000');
  });

  test('useKeyPress tells whether a key is held', async () => {
    function Watcher() {
      const held = useKeyPress(['x', 'Shift+y']);
      return <output>{held ? 'held' : 'free'}</output>;
    }
    const root = mount(<Watcher />);
    const output = await waitFor(() => query(root, 'output'));
    expect(output.textContent).toBe('free');
    key('keydown', 'x');
    await waitFor(() => {
      expect(output.textContent).toBe('held');
    });
    key('keyup', 'x');
    await waitFor(() => {
      expect(output.textContent).toBe('free');
    });
    // one key of a combination is not enough
    key('keydown', 'y');
    await sleep(20);
    expect(output.textContent).toBe('free');
    key('keyup', 'y');
    key('keydown', 'Shift');
    key('keydown', 'y');
    await waitFor(() => {
      expect(output.textContent).toBe('held');
    });
    key('keyup', 'y');
    key('keyup', 'Shift');
  });

  test('the nodes of a selection box get a rectangle that drags them together', async () => {
    const onSelectionDragStart =
      vi.fn<NonNullable<FlowProps['onSelectionDragStart']>>();
    const onSelectionDragStop =
      vi.fn<NonNullable<FlowProps['onSelectionDragStop']>>();
    const onSelectionContextMenu =
      vi.fn<NonNullable<FlowProps['onSelectionContextMenu']>>();
    const onNodeDrag = vi.fn<NonNullable<FlowProps['onNodeDrag']>>();
    const { root, api } = mountFlow({
      onSelectionDragStart,
      onSelectionDragStop,
      onSelectionContextMenu,
      onNodeDrag,
    });
    await ready(root);
    const pane = query(root, '.react-flow__pane');
    key('keydown', 'Shift');
    // around a and b, not c
    drag(pane, [-10, -10], [350, 160], { shiftKey: true });
    key('keyup', 'Shift');
    const rect = await waitFor(() =>
      query(root, '.react-flow__nodesselection-rect')
    );
    expect(selectedIds(api.nodes)).toStrictEqual(['a', 'b']);
    // from the corner of a to the far corner of b
    expect(rect.style.width).toBe('300px');
    expect(rect.style.height).toBe('140px');
    expect(must(rect.parentElement, 'its container').style.transform).toBe(
      'translate(0px,0px) scale(1) translate(0px,0px)'
    );
    rect.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    );
    expect(
      onSelectionContextMenu.mock.calls[0][1].map((item) => item.id)
    ).toStrictEqual(['a', 'b']);
    drag(rect, [300, 300], [330, 320]);
    await waitFor(() => {
      expect(api.nodes[0].position).toStrictEqual({ x: 30, y: 20 });
    });
    expect(api.nodes[1].position).toStrictEqual({ x: 230, y: 120 });
    expect(api.nodes[2].position).toStrictEqual({ x: 0, y: 200 });
    expect(
      onSelectionDragStart.mock.calls[0][1].map((item) => item.id)
    ).toStrictEqual(['a', 'b']);
    expect(onSelectionDragStop).toHaveBeenCalledTimes(1);
    // the handlers of a node drag are told too, about the first node
    expect(onNodeDrag.mock.calls[0][1].id).toBe('a');
    // the arrow keys move what it holds
    rect.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
    );
    await waitFor(() => {
      expect(api.nodes[0].position).toStrictEqual({ x: 25, y: 20 });
    });
    // a click on the pane takes the rectangle away, with the selection
    pointer(pane, 'click');
    await waitFor(() => {
      expect(root.querySelector('.react-flow__nodesselection')).toBeNull();
    });
    expect(selectedIds(api.nodes)).toStrictEqual([]);
  });

  test('nodeOrigin says which point of a node its position places', async () => {
    const { root, api } = mountFlow({ nodeOrigin: [0.5, 0.5] }, [
      initialNodes[1],
      { ...initialNodes[2], origin: [0, 0] },
    ]);
    await ready(root);
    // b is 100 by 40 at (200, 100): its corner is half its size before
    expect(transform(node(root, 'b'))).toBe('translate(150px,80px)');
    expect(transform(node(root, 'c'))).toBe('translate(0px,200px)');
    drag(node(root, 'b'), [300, 300], [330, 320]);
    await waitFor(() => {
      expect(api.nodes[0].position).toStrictEqual({ x: 230, y: 120 });
    });
    expect(transform(node(root, 'b'))).toBe('translate(180px,100px)');
  });

  test('nodeExtent and the extent of a node hold a node where it is drawn, not only where it is dragged', async () => {
    const { root } = mountFlow(
      {
        nodeExtent: [
          [0, 0],
          [500, 500],
        ],
      },
      [
        { ...initialNodes[0], position: { x: -50, y: 480 } },
        {
          ...initialNodes[1],
          position: { x: 300, y: 300 },
          extent: [
            [0, 0],
            [250, 250],
          ],
        },
      ],
      []
    );
    await ready(root);
    expect(transform(node(root, 'a'))).toBe('translate(0px,460px)');
    expect(transform(node(root, 'b'))).toBe('translate(150px,210px)');
  });

  test('a connection starts when the pointer moves: a click on a handle is a click, with handlers of its own', async () => {
    const onConnectStart = vi.fn<NonNullable<FlowProps['onConnectStart']>>();
    const onClickConnectStart =
      vi.fn<NonNullable<FlowProps['onClickConnectStart']>>();
    const onClickConnectEnd =
      vi.fn<NonNullable<FlowProps['onClickConnectEnd']>>();
    const { root, api } = mountFlow({
      onConnectStart,
      onClickConnectStart,
      onClickConnectEnd,
      connectionDragThreshold: 10,
    });
    await ready(root);
    const handle = (id: string, type: string) =>
      query(node(root, id), `.react-flow__handle.${type}`);
    const click = (element: Element, x: number, y: number) => {
      pointer(element, 'pointerdown', x, y);
      // less than the threshold
      pointer(document, 'pointermove', x + 5, y);
      pointer(element, 'pointerup', x + 5, y);
      pointer(element, 'click', x + 5, y);
    };
    click(handle('b', 'source'), 250, 140);
    await sleep(20);
    expect(onConnectStart).not.toHaveBeenCalled();
    expect(root.querySelector('.react-flow__connection-path')).toBeNull();
    expect(onClickConnectStart.mock.calls[0][1]).toStrictEqual({
      nodeId: 'b',
      handleId: null,
      handleType: 'source',
    });
    click(handle('c', 'target'), 50, 200);
    await waitFor(() => {
      expect(api.edges).toHaveLength(2);
    });
    expect(onClickConnectEnd.mock.calls[0][1]).toMatchObject({
      fromNodeId: 'b',
      toHandle: { nodeId: 'c', type: 'target' },
      isValid: true,
    });
    // a click on a handle is a click on its node too
    expect(selectedIds(api.nodes)).toStrictEqual(['c']);
    // past the threshold the line is drawn
    pointer(handle('a', 'source'), 'pointerdown', 50, 40);
    pointer(document, 'pointermove', 50, 60);
    await waitFor(() => {
      expect(root.querySelector('.react-flow__connection-path')).not.toBeNull();
    });
    expect(onConnectStart).toHaveBeenCalledTimes(1);
    pointer(document, 'pointerup', 400, 400);
  });

  test('connectionLineComponent draws the line, and defaultMarkerColor colors the markers', async () => {
    function Line({
      fromX,
      fromY,
      toX,
      toY,
      fromNode,
      connectionStatus,
    }: ConnectionLineComponentProps) {
      return (
        <line
          class="mine"
          data-from={fromNode.node.id}
          data-status={String(connectionStatus)}
          x1={fromX}
          y1={fromY}
          x2={toX}
          y2={toY}
        />
      );
    }
    const { root } = mountFlow(
      {
        connectionLineComponent: Line,
        connectionLineContainerStyle: { opacity: 0.5 },
        defaultMarkerColor: 'teal',
      },
      initialNodes,
      [{ id: 'a-b', source: 'a', target: 'b', markerEnd: { type: 'arrow' } }]
    );
    await ready(root);
    expect(query(root, 'marker polyline').style.stroke).toBe('teal');
    pointer(
      query(node(root, 'b'), '.react-flow__handle.source'),
      'pointerdown',
      250,
      140
    );
    pointer(document, 'pointermove', 300, 200);
    const line = await waitFor(() => query(root, 'line.mine'));
    expect(line.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(line.dataset.from).toBe('b');
    expect(line.dataset.status).toBe('null');
    expect(line.getAttribute('x2')).toBe('300');
    expect(root.querySelector('.react-flow__connection-path')).toBeNull();
    expect(query(root, '.react-flow__connectionline').style.opacity).toBe(
      '0.5'
    );
    pointer(document, 'pointerup', 300, 200);
  });

  test('the pointer over the pane, a node and an edge is reported, and the wheel over the pane', async () => {
    const calls: string[] = [];
    const note = (name: string) => () => {
      calls.push(name);
    };
    const { root } = mountFlow({
      onPaneMouseEnter: note('pane enter'),
      onPaneMouseMove: note('pane move'),
      onPaneMouseLeave: note('pane leave'),
      onNodeMouseMove: (_event, item) => {
        calls.push(`node ${item.id}`);
      },
      onEdgeMouseMove: (_event, item) => {
        calls.push(`edge ${item.id}`);
      },
      onPaneScroll: note('pane scroll'),
    });
    await ready(root);
    const pane = query(root, '.react-flow__pane');
    pointer(pane, 'pointerover');
    pointer(pane, 'pointermove');
    pointer(node(root, 'a'), 'pointermove');
    pointer(query(root, '.react-flow__edge-interaction'), 'pointermove');
    wheel(pane, { deltaY: 1 });
    wheel(node(root, 'a'), { deltaY: 1 });
    pointer(pane, 'pointerout');
    expect(calls).toStrictEqual([
      'pane enter',
      'pane move',
      // what is on the pane is the pane too
      'node a',
      'pane move',
      'edge a-b',
      'pane move',
      'pane scroll',
      'pane leave',
    ]);
  });

  test('screen readers are told what the keys do, and where a node was moved to', async () => {
    const { root } = mountFlow({
      id: 'told',
      ariaLabelConfig: { 'controls.zoomIn.ariaLabel': 'Closer' },
      children: <Controls />,
    });
    await ready(root);
    const description = query(root, '#react-flow__node-desc-told');
    expect(description.textContent).toContain('arrow keys');
    expect(description.style.display).toBe('none');
    expect(node(root, 'a').getAttribute('aria-describedby')).toBe(
      description.id
    );
    expect(
      query(root, '.react-flow__edge').getAttribute('aria-describedby')
    ).toBe('react-flow__edge-desc-told');
    expect(
      query(root, '.react-flow__controls-zoomin').getAttribute('aria-label')
    ).toBe('Closer');
    expect(
      query(root, '.react-flow__controls-zoomout').getAttribute('aria-label')
    ).toBe('Zoom Out');
    const press = (name: string) =>
      node(root, 'b').dispatchEvent(
        new KeyboardEvent('keydown', { key: name, bubbles: true })
      );
    press('Enter');
    await waitFor(() => {
      expect(node(root, 'b').className).toContain('selected');
    });
    press('ArrowDown');
    await waitFor(() => {
      expect(query(root, '#react-flow__aria-live-told').textContent).toBe(
        'Moved selected node down. New position, x: 200, y: 105'
      );
    });
  });

  test('disableKeyboardA11y turns the keys of nodes off, with what describes them', async () => {
    const { root, api } = mountFlow({ id: 'quiet', disableKeyboardA11y: true });
    await ready(root);
    node(root, 'a').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    );
    await sleep(20);
    expect(selectedIds(api.nodes)).toStrictEqual([]);
    expect(node(root, 'a').getAttribute('aria-describedby')).toBeNull();
    expect(root.querySelector('#react-flow__aria-live-quiet')).toBeNull();
  });

  test('a type that is not registered falls back to the default one, and is reported', async () => {
    const onError = vi.fn<NonNullable<FlowProps['onError']>>();
    const { root } = mountFlow(
      { onError },
      [{ ...initialNodes[0], type: 'missing' }, initialNodes[1]],
      [{ id: 'a-b', source: 'a', target: 'b', type: 'lost' }]
    );
    await ready(root);
    expect(node(root, 'a').className).toContain('react-flow__node-default');
    expect(onError).toHaveBeenCalledWith(
      '003',
      'Node type "missing" not found. Using fallback type "default".'
    );
    expect(onError).toHaveBeenCalledWith(
      '011',
      'Edge type "lost" not found. Using fallback type "default".'
    );
  });

  test('useOnViewportChange, useOnSelectionChange, useNode, useEdge and useInternalNodes', async () => {
    const moves: string[] = [];
    const selections: string[][] = [];
    const onChange = ({ nodes }: { nodes: Node[] }) => {
      selections.push(nodes.map((item) => item.id));
    };
    const onStart = () => {
      moves.push('start');
    };
    const onEnd = () => {
      moves.push('end');
    };
    function Watcher() {
      useOnViewportChange({ onStart, onEnd });
      useOnSelectionChange({ onChange });
      const one = useNode('b');
      const edge = useEdge('a-b');
      const internals = useInternalNodes();
      return (
        <output>
          {`${one?.position.x} ${edge?.target} ${internals.map((item) => item.width).join(',')}`}
        </output>
      );
    }
    const { root } = mountFlow({ children: <Watcher /> });
    await ready(root);
    expect(query(root, 'output').textContent).toBe('200 b 100,100,100');
    drag(query(root, '.react-flow__pane'), [400, 300], [450, 300]);
    // the end is told once the handlers of the release are done
    expect(moves).toStrictEqual(['start']);
    await sleep(5);
    expect(moves).toStrictEqual(['start', 'end']);
    pointer(node(root, 'c'), 'click');
    await waitFor(() => {
      expect(selections.at(-1)).toStrictEqual(['c']);
    });
    drag(node(root, 'b'), [300, 300], [330, 300]);
    await waitFor(() => {
      expect(query(root, 'output').textContent).toBe('230 b 100,100,100');
    });
  });

  test('a middleware sees the changes of the nodes before they are applied', async () => {
    const keep = (changes: NodeChange[]) =>
      changes.filter((change) => change.type !== 'select');
    function Guard() {
      experimental_useOnNodesChangeMiddleware(keep);
      return null;
    }
    const { root, api } = mountFlow({ children: <Guard /> });
    await ready(root);
    pointer(node(root, 'a'), 'click');
    drag(node(root, 'b'), [300, 300], [330, 300]);
    await waitFor(() => {
      expect(api.nodes[1].position).toStrictEqual({ x: 230, y: 100 });
    });
    expect(selectedIds(api.nodes)).toStrictEqual([]);
  });

  test('what an edge or a node renders elsewhere keeps the contexts of where it is written', async () => {
    const Tone = createContext('none');
    const Told = () => <b class="told">{useContext(Tone)}</b>;
    function LabelEdge(props: EdgeProps) {
      const [path, labelX, labelY] = getBezierPath(props);
      return (
        <Tone.Provider value="edge">
          <BaseEdge path={path} />
          <EdgeLabelRenderer>
            <div class="label" data-at={`${labelX},${labelY}`}>
              <Told />
              <svg class="icon">
                <circle r="2" />
              </svg>
            </div>
          </EdgeLabelRenderer>
        </Tone.Provider>
      );
    }
    function ToolNode() {
      return (
        <Tone.Provider value="node">
          <NodeToolbar isVisible>
            <Told />
          </NodeToolbar>
        </Tone.Provider>
      );
    }
    const { root, api } = mountFlow(
      { edgeTypes: { label: LabelEdge }, nodeTypes: { tool: ToolNode } },
      [{ ...initialNodes[0], type: 'tool' }, initialNodes[1]],
      [{ id: 'a-b', source: 'a', target: 'b', type: 'label' }]
    );
    await ready(root);
    const label = await waitFor(() =>
      query(root, '.react-flow__edgelabel-renderer .label .told')
    );
    expect(label.textContent).toBe('edge');
    // written inside the <svg> of an edge, the label is HTML all the same, and an <svg> in it is one
    expect(label.namespaceURI).toBe('http://www.w3.org/1999/xhtml');
    expect(query(root, '.label circle').namespaceURI).toBe(
      'http://www.w3.org/2000/svg'
    );
    expect(query(root, '.react-flow__node-toolbar .told').textContent).toBe(
      'node'
    );
    // it goes with what wrote it
    api.instance.setEdges([]);
    await waitFor(() => {
      expect(root.querySelector('.label')).toBeNull();
    });
    expect(root.querySelector('.react-flow__node-toolbar')).not.toBeNull();
  });

  test('the changes are a set: an array that can be asked and applied', async () => {
    const seen: NodeChangeset[] = [];
    function App() {
      const [nodes, setNodes] = useState(initialNodes);
      return (
        <Flow
          nodes={nodes}
          onNodesChange={(changes) => {
            seen.push(changes);
            setNodes((current) => changes.applyTo(current));
          }}
        />
      );
    }
    const root = mount(<App />);
    await ready(root);
    seen.length = 0;
    drag(node(root, 'b'), [300, 300], [330, 300]);
    await waitFor(() => {
      expect(transform(node(root, 'b'))).toBe('translate(230px,100px)');
    });
    const moves = must(seen.at(-1), 'a report');
    expect(moves).toBeInstanceOf(NodeChangeset);
    expect(Array.isArray(moves)).toBe(true);
    expect(moves.getByType('position').map((change) => change.id)).toContain(
      'b'
    );
    expect(moves.getForNode('a')).toStrictEqual([]);
    // what an array method returns is a plain array
    expect(moves.filter(() => true)).not.toBeInstanceOf(NodeChangeset);
    // either order of the arguments
    const changes = new NodeChangeset<Node>([
      { id: 'a', type: 'select', selected: true },
      { type: 'add', item: { id: 'z', position: { x: 1, y: 1 }, data: {} } },
    ]);
    expect(
      applyNodeChanges(initialNodes, changes).map((item) => item.id)
    ).toStrictEqual(['a', 'b', 'c', 'z']);
    expect(applyNodeChanges(changes, initialNodes)[0].selected).toBe(true);
    expect(changes.getNewNodes().map((item) => item.id)).toStrictEqual(['z']);
    changes.removeForNode('a');
    expect(changes.toArray()).toHaveLength(1);
  });

  test('the attribution is in a corner, unless it is hidden', async () => {
    const root = mount(
      <>
        <Flow defaultNodes={[]} attributionPosition="top-left" />
        <Flow defaultNodes={[]} proOptions={{ hideAttribution: true }} />
      </>
    );
    const flows = await waitFor(() => {
      const found = queryAll(root, '.react-flow');
      expect(found).toHaveLength(2);
      return found;
    });
    const attribution = query(flows[0], '.react-flow__attribution');
    expect(attribution.className).toContain('top left');
    expect(query(attribution, 'a').getAttribute('href')).toBe(
      'https://reactflow.dev'
    );
    expect(flows[1].querySelector('.react-flow__attribution')).toBeNull();
  });

  test('the stores: a part of the state each, and a selector kept while its values are the same', async () => {
    let renders = 0;
    let read: (() => number) | undefined;
    function Watcher() {
      renders += 1;
      const { ids } = useNodesStore(
        useShallow((state) => ({ ids: state.nodes.length }))
      );
      const zoom = useViewportStore((state) => state.transform[2]);
      const { viewportStore } = useFlowStoreApi();
      read = () => viewportStore.getState().transform[0];
      return <output>{`${ids} ${zoom}`}</output>;
    }
    const { root, api } = mountFlow({ children: <Watcher /> });
    await ready(root);
    expect(query(root, 'output').textContent).toBe('3 1');
    const before = renders;
    // a pan changes neither the count of the nodes nor the zoom
    void api.instance.setViewport({ x: 40, y: 0, zoom: 1 });
    await sleep(20);
    expect(renders).toBe(before);
    expect(read?.()).toBe(40);
    void api.instance.zoomTo(2);
    await waitFor(() => {
      expect(query(root, 'output').textContent).toBe('3 2');
    });
  });

  test('an animated move follows the smooth path, and tells when it is over', async () => {
    const onMove = vi.fn<NonNullable<FlowProps['onMove']>>();
    const onMoveStart = vi.fn();
    const onMoveEnd = vi.fn<NonNullable<FlowProps['onMoveEnd']>>();
    const { root, api } = mountFlow({ onMove, onMoveStart, onMoveEnd });
    await ready(root);
    onMove.mockClear();
    onMoveEnd.mockClear();
    const done = api.instance.setViewport(
      { x: -2000, y: 0, zoom: 1 },
      { duration: 60 }
    );
    await expect(done).resolves.toBe(true);
    expect(api.instance.getViewport()).toStrictEqual({
      x: -2000,
      y: 0,
      zoom: 1,
    });
    // on the way the view zooms out, to see where it goes
    const zooms = onMove.mock.calls.map(([, moved]) => moved.zoom);
    expect(Math.min(...zooms)).toBeLessThan(0.9);
    // a move the app asks for does not start as a gesture does, but it ends
    expect(onMoveStart).not.toHaveBeenCalled();
    await sleep(5);
    expect(onMoveEnd).toHaveBeenCalledTimes(1);
    expect(onMoveEnd.mock.calls[0][0]).toBeNull();
    // straight, the zoom stays what it is
    onMove.mockClear();
    await api.instance.setViewport(
      { x: 0, y: 0, zoom: 1 },
      { duration: 40, interpolate: 'linear', ease: (t) => t }
    );
    expect(
      onMove.mock.calls.every(([, moved]) => Math.abs(moved.zoom - 1) < 1e-9)
    ).toBe(true);
    // a move that takes the place of another ends it
    const first = api.instance.setViewport(
      { x: 500, y: 0, zoom: 1 },
      { duration: 500 }
    );
    const second = api.instance.setViewport({ x: 10, y: 0, zoom: 1 });
    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(true);
    expect(api.instance.getViewport().x).toBe(10);
  });

  test('the mini map: nodes of your own, their clicks, and the margin', async () => {
    const onNodeClick = vi.fn<(event: MouseEvent, item: Node) => void>();
    function Dot({ x, y, selected, onClick, id }: MiniMapNodeProps) {
      return (
        <circle
          class={selected ? 'dot selected' : 'dot'}
          cx={x}
          cy={y}
          r="5"
          onClick={(event: MouseEvent) => onClick?.(event, id)}
        />
      );
    }
    const { root } = mountFlow({
      children: (
        <MiniMap
          nodeComponent={Dot}
          onNodeClick={onNodeClick}
          maskStrokeColor="red"
          maskStrokeWidth={2}
          bgColor="white"
        />
      ),
    });
    await ready(root);
    const dots = await waitFor(() => {
      const found = queryAll(root, '.react-flow__minimap circle.dot');
      expect(found).toHaveLength(3);
      return found;
    });
    pointer(dots[1], 'click');
    expect(onNodeClick.mock.calls[0][1].id).toBe('b');
    const map = query(root, '.react-flow__minimap');
    expect(
      map.style.getPropertyValue('--xy-minimap-mask-stroke-color-props')
    ).toBe('red');
    expect(
      map.style.getPropertyValue('--xy-minimap-background-color-props')
    ).toBe('white');
  });

  test('a handle shows where a connection can start, and where the one being made can end', async () => {
    const { root } = mountFlow();
    await ready(root);
    const handle = (id: string, type: string) =>
      query(node(root, id), `.react-flow__handle.${type}`);
    expect(handle('a', 'source').className).toContain('connectionindicator');
    pointer(handle('a', 'source'), 'pointerdown', 50, 40);
    pointer(document, 'pointermove', 80, 80);
    await waitFor(() => {
      expect(root.querySelector('.react-flow__connection-path')).not.toBeNull();
    });
    // from a source, only targets
    expect(handle('b', 'target').className).toContain('connectionindicator');
    expect(handle('b', 'source').className).not.toContain(
      'connectionindicator'
    );
    pointer(document, 'pointerup', 80, 80);
  });

  test('the background: its pattern, moved and named', async () => {
    const { root } = mountFlow({
      children: (
        <Background
          gap={20}
          size={2}
          offset={5}
          color="teal"
          patternClassName="mine"
        />
      ),
    });
    await ready(root);
    const background = query(root, '.react-flow__background');
    expect(background.className).toContain('react-flow__container');
    expect(
      background.style.getPropertyValue('--xy-background-pattern-color-props')
    ).toBe('teal');
    const dot = query(background, 'circle');
    expect(dot.getAttribute('r')).toBe('1');
    expect(dot.getAttribute('class')).toBe(
      'react-flow__background-pattern dots mine'
    );
    // the offset, and half a gap
    expect(query(background, 'pattern').getAttribute('patternTransform')).toBe(
      'translate(-15,-15)'
    );
  });

  test('the instance: a node in another parent, the data of an edge, what a node is connected to', async () => {
    const { root, api } = mountFlow({}, initialNodes, [
      { id: 'a-b', source: 'a', target: 'b', data: { weight: 1, kind: 'x' } },
    ]);
    await ready(root);
    const flow = api.instance;
    // c is at (0, 200) and b at (200, 100): inside b it is at (-200, 100), and where it was on the page
    flow.changeParent('c', 'b');
    await waitFor(() => {
      expect(api.nodes[2].parentId).toBe('b');
    });
    expect(api.nodes[2].position).toStrictEqual({ x: -200, y: 100 });
    expect(flow.getInternalNode('c')?.positionAbsolute).toStrictEqual({
      x: 0,
      y: 200,
    });
    flow.changeParent('c', null);
    await waitFor(() => {
      expect(api.nodes[2].parentId).toBeUndefined();
    });
    expect(api.nodes[2].position).toStrictEqual({ x: 0, y: 200 });

    flow.updateEdgeData('a-b', { weight: 2 });
    await waitFor(() => {
      expect(api.edges[0].data).toStrictEqual({ weight: 2, kind: 'x' });
    });
    flow.updateEdgeData('a-b', { weight: 3 }, { replace: true });
    await waitFor(() => {
      expect(api.edges[0].data).toStrictEqual({ weight: 3 });
    });

    expect(flow.getNodeConnections({ nodeId: 'b' })).toStrictEqual([
      {
        edgeId: 'a-b',
        source: 'a',
        target: 'b',
        sourceHandle: null,
        targetHandle: null,
      },
    ]);
    expect(
      flow.getNodeConnections({ nodeId: 'b', type: 'source' })
    ).toHaveLength(0);
    // a is 100 by 40 at the origin
    const area = { x: 50, y: 0, width: 500, height: 500 };
    expect(flow.isNodeIntersecting({ id: 'a' }, area)).toBe(true);
    expect(flow.isNodeIntersecting({ id: 'a' }, area, false)).toBe(false);
  });
});
