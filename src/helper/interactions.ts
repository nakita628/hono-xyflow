import {
  ConnectionMode,
  PanOnScrollMode,
  SelectionMode,
} from '../types/index.js';
import {
  clampPosition,
  getOverlappingArea,
  pointToFlow,
  snapPosition,
} from '../utils/index.js';
import { isInputDOMNode, isMacOs, watchKeyPress } from './keys.js';
import { getHandleEndpoint } from './store.js';
import type { KeyCode } from './keys.js';
import type { FlowStore } from './store.js';
import type {
  Connection,
  ConnectionState,
  Edge,
  HandleType,
  Node,
  NodeChange,
  NodePositionChange,
  Rect,
  XYPosition,
  Position,
} from '../types/index.js';

const opposite: Record<Position, Position> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
};

/** A key prop: left out, it is the default; `null` turns it off. */
const keyProp = (value: KeyCode | null | undefined, fallback: KeyCode) =>
  value === undefined ? fallback : value;
const platformKey = () => (isMacOs() ? 'Meta' : 'Control');

/** Whether dragging with the left button pans the view. */
export const isLeftClickPan = (panOnDrag: boolean | number[]) =>
  panOnDrag === true || (Array.isArray(panOnDrag) && panOnDrag.includes(0));

/** How much a wheel event zooms, as a power of two. */
const wheelDelta = (event: WheelEvent) =>
  // pixels, lines, pages
  -event.deltaY *
  ([0.002, 0.05, 1][event.deltaMode] ?? 1) *
  (event.ctrlKey && isMacOs() ? 10 : 1);

const blur = (element: Element) => {
  if (element instanceof HTMLElement || element instanceof SVGElement) {
    element.blur();
  }
};

/** The keys that select, or with Escape unselect, the node or edge that has the focus. */
const elementSelectionKeys = new Set(['Enter', ' ', 'Escape']);

/** How close to the border of the flow a drag starts to pan the view, in pixels. */
const autoPanDistance = 40;

type HandleRef = { nodeId: string; id: string | null; type: HandleType };

/** A `data-` attribute of an element of the flow: a node is HTML, an edge is SVG. */
const dataOf = (element: Element | null, key: string) =>
  element instanceof HTMLElement || element instanceof SVGElement
    ? element.dataset[key]
    : undefined;

const noop = () => undefined;

/** How fast to pan along one axis, from -1 to 1, for a pointer at `position` in a view of `size`. */
const autoPanSpeedAlong = (position: number, size: number) => {
  if (position < autoPanDistance) {
    return (
      Math.min(autoPanDistance, Math.max(1, autoPanDistance - position)) /
      autoPanDistance
    );
  }
  if (position > size - autoPanDistance) {
    return (
      -Math.min(
        autoPanDistance,
        Math.max(1, position - (size - autoPanDistance))
      ) / autoPanDistance
    );
  }
  return 0;
};

/** Listens to the pointer until it is released. */
const track = (
  move: (event: PointerEvent) => void,
  end: (event: PointerEvent) => void
) => {
  const stop = (event: PointerEvent) => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', stop);
    document.removeEventListener('pointercancel', stop);
    end(event);
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', stop);
  document.addEventListener('pointercancel', stop);
};

const handleRef = (element: Element): HandleRef | undefined => {
  const nodeId = dataOf(element, 'nodeid');
  return nodeId === undefined
    ? undefined
    : {
        nodeId,
        id: dataOf(element, 'handleid') ?? null,
        type: element.classList.contains('target') ? 'target' : 'source',
      };
};
const sameHandle = (a: HandleRef, b: HandleRef) =>
  a.nodeId === b.nodeId && a.id === b.id && a.type === b.type;

const arrows = new Map<string, XYPosition>([
  ['ArrowUp', { x: 0, y: -1 }],
  ['ArrowDown', { x: 0, y: 1 }],
  ['ArrowLeft', { x: -1, y: 0 }],
  ['ArrowRight', { x: 1, y: 0 }],
]);

// Focusing a node that is partly outside the view makes the browser scroll the flow to show it,
// although it hides its overflow. The view is moved by the viewport only: undo the scroll.
const onScroll = (event: Event) => {
  const { target } = event;
  if (
    target instanceof HTMLElement &&
    target.matches('.react-flow, .react-flow__renderer, .react-flow__pane')
  ) {
    target.scrollTop = 0;
    target.scrollLeft = 0;
  }
};

/**
 * Everything the pointer and the keyboard do in a flow: panning and zooming the view, dragging and selecting nodes,
 * connecting handles, and deleting. One set of listeners on the element of the flow finds what was pressed
 * from the event target, so nodes and edges carry no handlers of their own.
 */
export function attachInteractions(
  store: FlowStore,
  root: HTMLElement
): () => void {
  /** The keys held down that are not part of the state: nothing is drawn differently for them. */
  const keys = { multiSelection: false, zoomActivation: false };
  const win = typeof document === 'undefined' ? null : globalThis;
  const deleteSelection = (pressed: boolean) => {
    if (!pressed) {
      return;
    }
    const nodes = store.state.nodes.filter((node) => node.selected === true);
    const edges = store.state.edges.filter((edge) => edge.selected === true);
    if (nodes.length > 0 || edges.length > 0) {
      void store.deleteElements({ nodes, edges });
    }
    if (store.state.nodesSelectionActive) {
      store.set({ nodesSelectionActive: false });
    }
  };
  const stopKeys = [
    watchKeyPress(
      () => keyProp(store.props.selectionKeyCode, 'Shift'),
      { target: win },
      (pressed) => {
        store.set({ selectionKeyPressed: pressed });
      }
    ),
    watchKeyPress(
      () => keyProp(store.props.panActivationKeyCode, 'Space'),
      { target: win },
      (pressed) => {
        store.set({ panActivationKeyPressed: pressed });
      }
    ),
    watchKeyPress(
      () => keyProp(store.props.zoomActivationKeyCode, platformKey()),
      { target: win },
      (pressed) => {
        keys.zoomActivation = pressed;
      }
    ),
    watchKeyPress(
      () => keyProp(store.props.multiSelectionKeyCode, platformKey()),
      { target: win },
      (pressed) => {
        keys.multiSelection = pressed;
      }
    ),
    watchKeyPress(
      () => keyProp(store.props.deleteKeyCode, 'Backspace'),
      { actInsideInputWithModifier: false },
      deleteSelection
    ),
  ];

  /**
   * While something is dragged near the border of the flow, pans the view every frame, the faster the nearer.
   * `onPan` is told how far the view moved, to keep what is dragged under the pointer.
   */
  const autoPan = (
    isEnabled: () => boolean,
    lastEvent: () => PointerEvent | undefined,
    onPan: (x: number, y: number) => void
  ) => {
    if (typeof requestAnimationFrame === 'undefined') {
      return noop;
    }
    const along = autoPanSpeedAlong;
    let frame = 0;
    const step = () => {
      const event = lastEvent();
      const rect = root.getBoundingClientRect();
      if (event && isEnabled() && rect.width > 0 && rect.height > 0) {
        const speed = store.props.autoPanSpeed ?? 15;
        const before = store.state.viewport;
        const x = along(event.clientX - rect.left, rect.width) * speed;
        const y = along(event.clientY - rect.top, rect.height) * speed;
        if (x !== 0 || y !== 0) {
          void store.setViewport(
            { ...before, x: before.x + x, y: before.y + y },
            undefined,
            event
          );
          // the view may not have moved as far as asked: at the translate extent, for example
          const after = store.state.viewport;
          if (after.x !== before.x || after.y !== before.y) {
            onPan(after.x - before.x, after.y - before.y);
          }
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
    };
  };

  /** Set after a drag, so the click that follows the release is not taken for a click on the pane or a node. */
  let suppressClick = false;
  const suppressNextClick = () => {
    suppressClick = true;
    setTimeout(() => {
      suppressClick = false;
    }, 0);
  };

  const nodeOf = (element: Element | null) => {
    const id = dataOf(element, 'id');
    return id === undefined ? undefined : store.state.nodeLookup.get(id);
  };
  const edgeOf = (element: Element | null) => {
    const id = dataOf(element, 'id');
    return id === undefined
      ? undefined
      : store.state.edges.find((edge) => edge.id === id);
  };
  /** The part of the flow under the target; nothing for a target in a flow nested in a node of this one. */
  /**
   * The part of the flow under the target; nothing for a target in a flow nested in a node of this one.
   * `content` is what an `EdgeLabelRenderer` or a `ViewportPortal` rendered; `panel` is what lies over the pane.
   */
  const hit = (target: EventTarget | null) => {
    if (
      !(target instanceof Element) ||
      target.closest('.react-flow') !== root
    ) {
      return undefined;
    }
    if (target.closest('.react-flow__panel, .react-flow__node-toolbar')) {
      return { kind: 'panel' as const, target };
    }
    const selection = target.closest('.react-flow__nodesselection-rect');
    if (selection) {
      return { kind: 'selection' as const, target, element: selection };
    }
    const handle = target.closest('.react-flow__handle');
    if (handle) {
      return { kind: 'handle' as const, target, element: handle };
    }
    const node = target.closest('.react-flow__node');
    if (node) {
      return { kind: 'node' as const, target, element: node };
    }
    const edge = target.closest('.react-flow__edge');
    if (edge) {
      return {
        kind: 'edge' as const,
        target,
        element: edge,
        updater: target.closest('.react-flow__edgeupdater'),
      };
    }
    if (
      target.closest(
        '.react-flow__edgelabel-renderer > *, .react-flow__viewport-portal > *'
      )
    ) {
      return { kind: 'content' as const, target };
    }
    // what the flow was given as children, outside a `Panel`, lies over the pane too
    if (target !== root && !target.closest('.react-flow__renderer')) {
      return { kind: 'panel' as const, target };
    }
    return { kind: 'pane' as const, target };
  };

  const selectionEnabled = () =>
    !store.state.locked && (store.props.elementsSelectable ?? true);
  /** Selects the nodes: on their own, or added to the selection while the key for that is held. */
  const addSelectedNodes = (ids: string[]) => {
    if (keys.multiSelection) {
      store.triggerNodeChanges(
        ids.map((id) => ({ id, type: 'select', selected: true }))
      );
      return;
    }
    store.setSelection(new Set(ids), new Set());
  };
  const addSelectedEdges = (ids: string[]) => {
    if (keys.multiSelection) {
      store.triggerEdgeChanges(
        ids.map((id) => ({ id, type: 'select', selected: true }))
      );
      return;
    }
    store.setSelection(new Set(), new Set(ids));
  };
  const unselect = (nodes: Node[], edges: Edge[]) => {
    store.triggerNodeChanges(
      nodes
        .filter((node) => node.selected === true)
        .map((node) => ({ id: node.id, type: 'select', selected: false }))
    );
    store.triggerEdgeChanges(
      edges
        .filter((edge) => edge.selected === true)
        .map((edge) => ({ id: edge.id, type: 'select', selected: false }))
    );
  };
  const resetSelection = () => {
    if (selectionEnabled()) {
      store.setSelection(new Set(), new Set());
    }
  };
  /** A click on a node, or the start of a drag of it: selects it, or with the key for that takes it out of the selection. */
  const selectNode = (id: string, element: Element, deselect = false) => {
    const node = store.state.nodeLookup.get(id)?.node;
    if (!node) {
      return;
    }
    if (store.state.nodesSelectionActive) {
      store.set({ nodesSelectionActive: false });
    }
    if (node.selected !== true) {
      addSelectedNodes([id]);
    } else if (deselect || keys.multiSelection) {
      unselect([node], []);
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(() => {
          blur(element);
        });
      }
    }
  };

  // -------------------------------------------------------------------------
  // Nodes

  /**
   * Where a node goes when its top left corner is asked to be at `corner`, in the flow: held inside its extent,
   * and as the `position` to give it, which is relative to its parent and places its origin.
   */
  const place = (node: Node, corner: XYPosition) => {
    const { props } = store;
    const internal = store.state.nodeLookup.get(node.id);
    const size = { width: internal?.width ?? 0, height: internal?.height ?? 0 };
    const parent =
      node.parentId === undefined
        ? undefined
        : store.state.nodeLookup.get(node.parentId);
    const offset = parent?.positionAbsolute ?? { x: 0, y: 0 };
    let extent = node.extent ?? props.nodeExtent;
    if (node.extent === 'parent') {
      // a node that expands its parent is not held back by it
      extent =
        node.expandParent !== true &&
        parent &&
        parent.width > 0 &&
        parent.height > 0
          ? [
              [offset.x, offset.y],
              [offset.x + parent.width, offset.y + parent.height],
            ]
          : props.nodeExtent;
    } else if (parent && node.extent) {
      // an extent of its own is relative to the parent
      extent = [
        [node.extent[0][0] + offset.x, node.extent[0][1] + offset.y],
        [node.extent[1][0] + offset.x, node.extent[1][1] + offset.y],
      ];
    }
    const absolute =
      extent === undefined || extent === 'parent'
        ? corner
        : clampPosition(corner, extent, size);
    const origin = node.origin ?? props.nodeOrigin ?? [0, 0];
    return {
      absolute,
      position: {
        x: absolute.x - offset.x + size.width * origin[0],
        y: absolute.y - offset.y + size.height * origin[1],
      },
    };
  };

  /** The nodes that move together: the selection, with `node` when one is dragged, without the ones whose parent moves too. */
  const nodesToMove = (node?: Node): Node[] => {
    const candidates = store.state.nodes.filter(
      (other) =>
        other.id === node?.id ||
        (other.selected === true && store.isDraggable(other))
    );
    const ids = new Set(candidates.map((candidate) => candidate.id));
    const hasMovingAncestor = (candidate: Node): boolean => {
      for (let parentId = candidate.parentId; parentId !== undefined;) {
        if (ids.has(parentId)) {
          return true;
        }
        parentId = store.state.nodeLookup.get(parentId)?.node.parentId;
      }
      return false;
    };
    return candidates.filter((candidate) => !hasMovingAncestor(candidate));
  };

  /** A node being moved, and where it was in the flow when the move started. */
  type Moving = { node: Node; start: XYPosition };
  const startOf = (nodes: Node[]): Moving[] =>
    nodes.map((node) => ({
      node,
      start: {
        ...(store.state.nodeLookup.get(node.id)?.positionAbsolute ??
          node.position),
      },
    }));

  /** Where the last move put each node, in the flow: the nodes of the flow follow only once the app has taken the change. */
  const placedAt = new Map<string, XYPosition>();
  const moveNodes = (
    moving: Moving[],
    delta: XYPosition,
    dragging: boolean
  ): Node[] => {
    const { props } = store;
    const expanding: { id: string; parentId: string; rect: Rect }[] = [];
    const moved = moving.map(({ node, start }) => {
      // The grid is the grid of the flow, so it is the place in the flow that snaps. The parent may have moved
      // since the start, when the node expands it: the position is taken from where the parent is now.
      const target = { x: start.x + delta.x, y: start.y + delta.y };
      const absolute =
        props.snapToGrid === true
          ? snapPosition(target, props.snapGrid ?? [15, 15])
          : target;
      const placed = place(node, absolute);
      placedAt.set(node.id, placed.absolute);
      let { position } = placed;
      if (node.expandParent === true && node.parentId !== undefined) {
        const internal = store.state.nodeLookup.get(node.id);
        const parent = store.state.nodeLookup.get(node.parentId);
        if (parent) {
          expanding.push({
            id: node.id,
            parentId: node.parentId,
            rect: {
              ...placed.absolute,
              width: internal?.width ?? 0,
              height: internal?.height ?? 0,
            },
          });
          // it stays inside: the parent moves to take it in
          const origin = node.origin ?? props.nodeOrigin ?? [0, 0];
          position = {
            x: Math.max((internal?.width ?? 0) * origin[0], position.x),
            y: Math.max((internal?.height ?? 0) * origin[1], position.y),
          };
        }
      }
      return { ...node, position, dragging };
    });
    const changes: NodeChange[] = moved.map((node): NodePositionChange => ({
      id: node.id,
      type: 'position',
      position: node.position,
      dragging,
    }));
    changes.push(...store.expandParentChanges(expanding));
    store.triggerNodeChanges(changes);
    return moved;
  };

  /** Follows a press on a node. Returns whether the node takes it: when not, the press may pan the view. */
  const startNodeDrag = (
    event: PointerEvent,
    element: Element,
    target: Element,
    /** The rectangle around a selection is dragged, not a node: the selected nodes move, and nothing is selected. */
    selection = false
  ): boolean => {
    const pressed = selection ? undefined : nodeOf(element)?.node;
    const within = (selector: string) => {
      const match = target.closest(selector);
      return match !== null && element.contains(match);
    };
    if (
      !selection &&
      (!pressed ||
        !store.isDraggable(pressed) ||
        within(`.${store.props.noDragClassName ?? 'nodrag'}`) ||
        (pressed.dragHandle !== undefined &&
          pressed.dragHandle !== '' &&
          !within(pressed.dragHandle)))
    ) {
      return false;
    }
    const id = pressed?.id;
    const selectable = pressed !== undefined && store.isSelectable(pressed);

    const start = { x: event.clientX, y: event.clientY };
    const threshold = store.props.nodeDragThreshold ?? 1;
    let started = false;
    let changed = false;
    let moving: Moving[] = [];
    let moved: Node[] = [];
    let last: PointerEvent | undefined;
    /** How far the view was panned during the drag: the nodes move that much less to stay under the pointer. */
    const panned = { x: 0, y: 0 };
    /** The node the handlers are told about: the one dragged, or the first of a selection. */
    const current = () =>
      id === undefined
        ? moved[0]
        : (moved.find((item) => item.id === id) ??
          store.state.nodeLookup.get(id)?.node ??
          pressed);
    const report = (
      dragEvent: PointerEvent,
      onNode: typeof store.props.onNodeDrag,
      onSelection: typeof store.props.onSelectionDrag
    ) => {
      const node = current();
      if (node) {
        onNode?.(dragEvent, node, moved);
      }
      if (id === undefined) {
        onSelection?.(dragEvent, moved);
      }
    };
    const begin = (startEvent: PointerEvent) => {
      started = true;
      if (id === undefined || !pressed) {
        moving = startOf(nodesToMove());
      } else {
        const before = store.state.nodeLookup.get(id)?.node ?? pressed;
        const selectOnDrag = store.props.selectNodesOnDrag ?? true;
        // a node that is not selected is dragged alone, and takes the selection
        const alone = !keys.multiSelection && before.selected !== true;
        if ((!selectOnDrag || !selectable) && alone) {
          unselect(store.state.nodes, store.state.edges);
        }
        if (selectable && selectOnDrag) {
          selectNode(id, element);
        }
        const node = store.state.nodeLookup.get(id)?.node ?? before;
        moving = startOf(alone ? [node] : nodesToMove(node));
      }
      moved = moving.map((item) => item.node);
      report(
        startEvent,
        store.props.onNodeDragStart,
        store.props.onSelectionDragStart
      );
    };
    const update = (moveEvent: PointerEvent) => {
      const zoom = store.state.viewport.zoom;
      const next = moveNodes(
        moving,
        {
          x: (moveEvent.clientX - start.x - panned.x) / zoom,
          y: (moveEvent.clientY - start.y - panned.y) / zoom,
        },
        true
      );
      changed =
        changed ||
        next.some(
          (node, index) =>
            node.position.x !== moving[index]?.node.position.x ||
            node.position.y !== moving[index]?.node.position.y
        );
      moved = next;
      report(moveEvent, store.props.onNodeDrag, store.props.onSelectionDrag);
    };
    if (threshold === 0) {
      begin(event);
    }
    const stopAutoPan = autoPan(
      () => started && (store.props.autoPanOnNodeDrag ?? true),
      () => last,
      (x, y) => {
        panned.x += x;
        panned.y += y;
        if (last) {
          update(last);
        }
      }
    );
    track(
      (moveEvent) => {
        if (!started) {
          const distance = Math.hypot(
            moveEvent.clientX - start.x,
            moveEvent.clientY - start.y
          );
          if (distance <= threshold) {
            return;
          }
          begin(moveEvent);
        }
        last = moveEvent;
        update(moveEvent);
      },
      (endEvent) => {
        stopAutoPan();
        // a click follows a release on the node; it must not select again what the drag just moved
        if (
          changed ||
          !(endEvent.target instanceof globalThis.Node) ||
          !element.contains(endEvent.target)
        ) {
          suppressNextClick();
        }
        if (!started) {
          return;
        }
        if (last) {
          moved = moved.map((item) => ({ ...item, dragging: false }));
          store.triggerNodeChanges(
            moved.map((item): NodePositionChange => ({
              id: item.id,
              type: 'position',
              position: item.position,
              dragging: false,
            }))
          );
        }
        report(
          endEvent,
          store.props.onNodeDragStop,
          store.props.onSelectionDragStop
        );
      }
    );
    return true;
  };

  // -------------------------------------------------------------------------
  // Connections

  const handleElement = (handle: HandleRef) =>
    [...root.querySelectorAll('.react-flow__handle')].find((element) => {
      const ref =
        element.closest('.react-flow') === root
          ? handleRef(element)
          : undefined;
      return ref !== undefined && sameHandle(ref, handle);
    });

  /** The handle the pointer is on, or the nearest one within `connectionRadius`. */
  const handleNear = (
    event: PointerEvent,
    point: XYPosition,
    from: HandleRef
  ): HandleRef | undefined => {
    // A touch pointer keeps the element it went down on as its target: ask the document what is under it.
    const under =
      (typeof document.elementFromPoint === 'function'
        ? document.elementFromPoint(event.clientX, event.clientY)
        : null) ?? (event.target instanceof Element ? event.target : null);
    const underHandle = under?.closest('.react-flow__handle');
    if (underHandle?.closest('.react-flow') === root) {
      const ref = handleRef(underHandle);
      if (ref && !sameHandle(ref, from)) {
        return ref;
      }
    }
    const radius = store.props.connectionRadius ?? 20;
    let nearest: HandleRef | undefined;
    let nearestDistance = radius;
    for (const internal of store.state.nodeLookup.values()) {
      for (const type of ['source', 'target'] as const) {
        for (const handle of internal.handleBounds?.[type] ?? []) {
          const ref = { nodeId: internal.node.id, id: handle.id, type };
          if (
            sameHandle(ref, from) ||
            (handle.width === 0 && handle.height === 0)
          ) {
            continue;
          }
          const centerX =
            internal.positionAbsolute.x + handle.x + handle.width / 2;
          const centerY =
            internal.positionAbsolute.y + handle.y + handle.height / 2;
          const distance = Math.hypot(centerX - point.x, centerY - point.y);
          if (distance <= nearestDistance) {
            nearest = ref;
            nearestDistance = distance;
          }
        }
      }
    }
    return nearest;
  };

  const isStrict = () =>
    (store.props.connectionMode ?? ConnectionMode.Strict) ===
    ConnectionMode.Strict;

  /** The connection between two handles, and whether it may be made. An edge goes from a source to a target, whichever handle came first. */
  const connectionBetween = (
    from: HandleRef,
    to: HandleRef
  ): { connection: Connection; isValid: boolean } => {
    const reversed = from.type === 'target' && to.type === 'source';
    const [source, target] = reversed ? [to, from] : [from, to];
    const connection = {
      source: source.nodeId,
      sourceHandle: source.id,
      target: target.nodeId,
      targetHandle: target.id,
    };
    return {
      connection,
      isValid:
        (!isStrict() || from.type !== to.type) &&
        (handleElement(to)?.classList.contains('connectableend') ?? true) &&
        (store.props.isValidConnection?.(connection) ?? true),
    };
  };

  /** The state of a connection from one handle to another, or to nowhere yet. */
  const connectionState = (
    from: HandleRef,
    to: HandleRef | undefined,
    pointer: XYPosition,
    isValid: boolean | null
  ): ConnectionState | null => {
    const fromInternal = store.state.nodeLookup.get(from.nodeId);
    if (!fromInternal) {
      return null;
    }
    const fromPoint = getHandleEndpoint(fromInternal, from.type, from.id);
    const toInternal = to && store.state.nodeLookup.get(to.nodeId);
    const toPoint =
      to && toInternal
        ? getHandleEndpoint(toInternal, to.type, to.id)
        : undefined;
    // the line snaps to a handle it can connect to
    const snapped = toPoint && isValid === true ? toPoint : undefined;
    return {
      fromNodeId: from.nodeId,
      fromHandleId: from.id,
      fromType: from.type,
      fromPosition: fromPoint.position,
      from: { x: fromPoint.x, y: fromPoint.y },
      to: snapped ? { x: snapped.x, y: snapped.y } : pointer,
      toPosition: snapped ? snapped.position : opposite[fromPoint.position],
      toHandle: to ?? null,
      isValid,
      pointer,
    };
  };

  /** A click on a handle: the first one is remembered, the second one connects to it. */
  const clickConnect = (event: MouseEvent, element: Element) => {
    const handle = handleRef(element);
    const start = store.state.clickConnectStart;
    if (
      !handle ||
      (!start && !element.classList.contains('connectablestart'))
    ) {
      return;
    }
    if (!start) {
      store.props.onClickConnectStart?.(event, {
        nodeId: handle.nodeId,
        handleId: handle.id,
        handleType: handle.type,
      });
      store.set({ clickConnectStart: handle });
      return;
    }
    store.set({ clickConnectStart: null });
    const pointer = store.screenToFlowPosition(
      { x: event.clientX, y: event.clientY },
      { snapToGrid: false }
    );
    if (sameHandle(start, handle)) {
      store.props.onClickConnectEnd?.(
        event,
        connectionState(start, undefined, pointer, null)
      );
      return;
    }
    const { connection, isValid } = connectionBetween(start, handle);
    if (isValid) {
      store.props.onConnect?.(connection);
    }
    store.props.onClickConnectEnd?.(
      event,
      connectionState(start, handle, pointer, isValid)
    );
  };

  /**
   * Drags a connection from a handle. With `reconnect`, the handle is the end of an existing edge that stays
   * where it is, and the other end is what is dragged to a new handle.
   */
  const startConnection = (
    event: PointerEvent,
    from: HandleRef,
    reconnect?: { edge: Edge; handleType: HandleType }
  ) => {
    const fromInternal = store.state.nodeLookup.get(from.nodeId);
    if (!fromInternal) {
      return;
    }
    // Keep the browser from selecting text or dragging an image while the line is drawn.
    event.preventDefault();
    const resolve = (
      pointerEvent: PointerEvent
    ): { state: ConnectionState; connection: Connection | null } => {
      const pointer = store.screenToFlowPosition(
        { x: pointerEvent.clientX, y: pointerEvent.clientY },
        { snapToGrid: false }
      );
      const to = handleNear(pointerEvent, pointer, from);
      const found =
        to && store.state.nodeLookup.has(to.nodeId)
          ? connectionBetween(from, to)
          : undefined;
      const state = connectionState(
        from,
        found ? to : undefined,
        pointer,
        found ? found.isValid : null
      );
      if (!state) {
        throw new Error('[hono-xyflow] The node of the handle is gone.');
      }
      return {
        connection: found?.isValid === true ? found.connection : null,
        state: reconnect
          ? { ...state, reconnecting: reconnect.edge.id }
          : state,
      };
    };

    const start = { x: event.clientX, y: event.clientY };
    const threshold = store.props.connectionDragThreshold ?? 1;
    let started = false;
    let last: PointerEvent | undefined;
    const begin = (startEvent: PointerEvent) => {
      started = true;
      store.set({
        connection: resolve(startEvent).state,
        clickConnectStart: reconnect ? null : store.state.clickConnectStart,
      });
      if (reconnect) {
        store.props.onReconnectStart?.(
          startEvent,
          reconnect.edge,
          reconnect.handleType
        );
      } else {
        store.props.onConnectStart?.(startEvent, {
          nodeId: from.nodeId,
          handleId: from.id,
          handleType: from.type,
        });
      }
    };
    if (threshold === 0) {
      begin(event);
    }
    const stopAutoPan = autoPan(
      () => started && (store.props.autoPanOnConnect ?? true),
      () => last,
      () => {
        if (last) {
          store.set({ connection: resolve(last).state });
        }
      }
    );
    track(
      (moveEvent) => {
        if (!started) {
          // a press that does not move is a click on the handle: it connects in two clicks, and draws no line
          if (
            Math.hypot(
              moveEvent.clientX - start.x,
              moveEvent.clientY - start.y
            ) <= threshold
          ) {
            return;
          }
          begin(moveEvent);
        }
        last = moveEvent;
        store.set({ connection: resolve(moveEvent).state });
      },
      (endEvent) => {
        stopAutoPan();
        if (!started) {
          return;
        }
        const { state, connection } = resolve(endEvent);
        store.set({ connection: null });
        const cancelled = endEvent.type === 'pointercancel';
        // the click that follows the release is not a click on the pane, or on a node
        suppressNextClick();
        if (reconnect) {
          if (connection && !cancelled) {
            store.props.onReconnect?.(reconnect.edge, connection);
          }
          store.props.onReconnectEnd?.(
            endEvent,
            reconnect.edge,
            reconnect.handleType,
            state
          );
          return;
        }
        store.set({ clickConnectStart: null });
        if (connection && !cancelled) {
          store.props.onConnect?.(connection);
        }
        store.props.onConnectEnd?.(endEvent, state);
      }
    );
  };

  /** Drags one end of an edge: the connection starts from the handle at the other end. */
  const startReconnect = (
    event: PointerEvent,
    element: Element,
    updater: Element
  ) => {
    const edge = edgeOf(element);
    if (!edge) {
      return;
    }
    const handleType: HandleType = updater.classList.contains(
      'react-flow__edgeupdater-source'
    )
      ? 'source'
      : 'target';
    const from: HandleRef =
      handleType === 'target'
        ? { nodeId: edge.source, id: edge.sourceHandle ?? null, type: 'source' }
        : {
            nodeId: edge.target,
            id: edge.targetHandle ?? null,
            type: 'target',
          };
    startConnection(event, from, { edge, handleType });
  };

  // -------------------------------------------------------------------------
  // The pane: panning, pinching, and the selection box

  const viewPoint = (event: MouseEvent): XYPosition => {
    const rect = root.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  /** `panOnDrag`, as it is while the key that turns panning on is held. */
  const panOnDragNow = (): boolean | number[] =>
    store.state.panActivationKeyPressed || (store.props.panOnDrag ?? true);
  /** Dragging on the pane draws a selection box when the left button does not pan. */
  const selectionOnDragNow = () =>
    store.props.selectionOnDrag === true && !isLeftClickPan(panOnDragNow());

  /** Whether a selection box is being drawn, or would be by a drag. */
  const selecting = () =>
    selectionEnabled() &&
    (store.state.selectionKeyPressed ||
      store.state.selectionRect !== null ||
      selectionOnDragNow());

  /** Whether a press starts a selection box: with the key for that anywhere on the pane, the nodes included. */
  const startsSelectionBox = (event: PointerEvent, target: Element) => {
    const { selectionKeyPressed } = store.state;
    // a finger pans, unless panning is off or the key is held
    if (
      event.pointerType === 'touch' &&
      panOnDragNow() !== false &&
      !selectionKeyPressed
    ) {
      return false;
    }
    const onPane = target.matches('.react-flow__pane');
    if (!onPane && target.closest('.nokey')) {
      return false;
    }
    return (
      ((selectionOnDragNow() && onPane) || selectionKeyPressed) &&
      event.button === 0 &&
      event.isPrimary
    );
  };

  const startSelectionBox = (event: PointerEvent) => {
    // kept in the flow, so that the corner stays where it was pressed while the view pans
    const origin = pointToFlow(viewPoint(event), store.state.viewport);
    let inProgress = false;
    let selected = 0;
    let last: PointerEvent | undefined;
    const commit = (moveEvent: PointerEvent) => {
      const point = viewPoint(moveEvent);
      const { viewport } = store.state;
      const start = {
        x: origin.x * viewport.zoom + viewport.x,
        y: origin.y * viewport.zoom + viewport.y,
      };
      const rect = {
        x: Math.min(start.x, point.x),
        y: Math.min(start.y, point.y),
        width: Math.abs(point.x - start.x),
        height: Math.abs(point.y - start.y),
      };
      const flowRect = {
        ...pointToFlow(rect, viewport),
        width: rect.width / viewport.zoom,
        height: rect.height / viewport.zoom,
      };
      const partial =
        (store.props.selectionMode ?? SelectionMode.Full) ===
        SelectionMode.Partial;
      const nodeIds = new Set<string>();
      for (const internal of store.state.nodeLookup.values()) {
        if (
          internal.node.hidden === true ||
          !store.isSelectable(internal.node)
        ) {
          continue;
        }
        const area = getOverlappingArea(
          {
            ...internal.positionAbsolute,
            width: internal.width,
            height: internal.height,
          },
          flowRect
        );
        if (
          partial
            ? area > 0
            : area > 0 && area >= internal.width * internal.height
        ) {
          nodeIds.add(internal.node.id);
        }
      }
      // the edges of a selected node are selected with it
      const edgesSelectable =
        store.props.defaultEdgeOptions?.selectable ?? true;
      const edgeIds = new Set(
        store.state.edges
          .filter(
            (edge) =>
              (nodeIds.has(edge.source) || nodeIds.has(edge.target)) &&
              (edge.selectable ?? edgesSelectable)
          )
          .map((edge) => edge.id)
      );
      selected = nodeIds.size;
      store.set({ selectionRect: rect, nodesSelectionActive: false });
      store.setSelection(nodeIds, edgeIds);
    };
    const stopAutoPan = autoPan(
      () => inProgress && (store.props.autoPanOnSelection ?? true),
      () => last,
      () => {
        if (last) {
          commit(last);
        }
      }
    );
    const first = viewPoint(event);
    track(
      (moveEvent) => {
        if (!inProgress) {
          const point = viewPoint(moveEvent);
          const required = store.state.selectionKeyPressed
            ? 0
            : (store.props.paneDragThreshold ?? 1);
          if (Math.hypot(point.x - first.x, point.y - first.y) <= required) {
            return;
          }
          inProgress = true;
          resetSelection();
          store.props.onSelectionStart?.(moveEvent);
        }
        last = moveEvent;
        commit(moveEvent);
      },
      (endEvent) => {
        stopAutoPan();
        // the nodes it selected get a rectangle around them, which drags them together
        store.set({
          selectionRect: null,
          nodesSelectionActive: inProgress && selected > 0,
        });
        if (inProgress) {
          // the click that follows the release must not empty the selection again
          suppressNextClick();
          store.props.onSelectionEnd?.(endEvent);
        }
      }
    );
  };

  // The pointers on the pane: one pans, two pinch.
  const pointers = new Map<number, XYPosition>();
  let gestureMoved = false;
  let pinch: { distance: number; zoom: number } | undefined;
  /** Where a pan with one pointer started. */
  let panStart:
    | { point: XYPosition; viewport: { x: number; y: number } }
    | undefined;
  /** The mouse button a pan started with. */
  let panButton = 0;
  const pinchState = () => {
    const values = pointers.values();
    const a = values.next().value;
    const b = values.next().value;
    return a && b
      ? {
          distance: Math.hypot(b.x - a.x, b.y - a.y),
          middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        }
      : undefined;
  };
  const onPaneMove = (event: PointerEvent) => {
    const id = event.pointerId;
    const previous = pointers.get(id);
    if (!previous) {
      return;
    }
    const point = viewPoint(event);
    const { viewport } = store.state;
    if (pointers.size === 1) {
      if (panStart) {
        if (
          !gestureMoved &&
          Math.hypot(point.x - panStart.point.x, point.y - panStart.point.y) <=
            (store.props.paneDragThreshold ?? 1)
        ) {
          return;
        }
        if (!gestureMoved) {
          gestureMoved = true;
          store.set({ paneDragging: true });
          store.moveStart(event);
        }
        // From where the drag started, not from the last event: with a viewport kept by the app, the state
        // here may not have caught up with the last request yet.
        void store.setViewport(
          {
            zoom: viewport.zoom,
            x: panStart.viewport.x + point.x - panStart.point.x,
            y: panStart.viewport.y + point.y - panStart.point.y,
          },
          undefined,
          event
        );
      }
      pointers.set(id, point);
      return;
    }
    const before = pinchState();
    pointers.set(id, point);
    const after = pinchState();
    if (!before || !after || !pinch || !(store.props.zoomOnPinch ?? true)) {
      return;
    }
    gestureMoved = true;
    // follow the middle of the two fingers, then zoom around it
    const moved = {
      ...viewport,
      x: viewport.x + after.middle.x - before.middle.x,
      y: viewport.y + after.middle.y - before.middle.y,
    };
    store.set({ viewport: moved });
    void store.zoomAt(
      after.middle,
      pinch.zoom * (after.distance / (pinch.distance || 1)),
      undefined,
      event
    );
  };
  const onPaneEnd = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    pinch = undefined;
    if (pointers.size > 0) {
      // one finger of a pinch is left: it pans from where it is now
      const remaining = pointers.values().next().value;
      panStart = remaining && {
        point: remaining,
        viewport: { ...store.state.viewport },
      };
      return;
    }
    panStart = undefined;
    document.removeEventListener('pointermove', onPaneMove);
    document.removeEventListener('pointerup', onPaneEnd);
    document.removeEventListener('pointercancel', onPaneEnd);
    if (gestureMoved) {
      suppressNextClick();
      store.set({ paneDragging: false });
      store.moveEnd(event);
      return;
    }
    // the right button pans when asked to: released without a drag, it asks for the menu of the pane
    const { panOnDrag } = store.props;
    if (panButton === 2 && Array.isArray(panOnDrag) && panOnDrag.includes(2)) {
      store.props.onPaneContextMenu?.(event);
    }
  };
  const startPane = (event: PointerEvent) => {
    if (pointers.size === 0) {
      gestureMoved = false;
      panButton = event.button;
      document.addEventListener('pointermove', onPaneMove);
      document.addEventListener('pointerup', onPaneEnd);
      document.addEventListener('pointercancel', onPaneEnd);
    }
    const point = viewPoint(event);
    pointers.set(event.pointerId, point);
    panStart =
      pointers.size === 1
        ? { point, viewport: { ...store.state.viewport } }
        : undefined;
    const state = pinchState();
    pinch = state && {
      distance: state.distance,
      zoom: store.state.viewport.zoom,
    };
  };

  // -------------------------------------------------------------------------
  // -------------------------------------------------------------------------
  // Listeners

  /** Whether a press pans the view. A node that can be dragged, an edge and a handle have the class that says no. */
  const pans = (event: PointerEvent, target: Element) => {
    const { props, state } = store;
    const panOnDrag = !state.selectionKeyPressed && panOnDragNow();
    const isMouse =
      event.pointerType !== 'touch' && event.pointerType !== 'pen';
    const middlePan =
      panOnDrag === true || (Array.isArray(panOnDrag) && panOnDrag.includes(1));
    // the middle button pans over nodes and edges as well
    if (
      middlePan &&
      isMouse &&
      event.button === 1 &&
      target.closest('.react-flow__node, .react-flow__edge')
    ) {
      return true;
    }
    if (
      state.selectionRect ||
      state.connection ||
      target.closest(`.${props.noPanClassName ?? 'nopan'}`) ||
      panOnDrag === false
    ) {
      return false;
    }
    if (
      Array.isArray(panOnDrag) &&
      isMouse &&
      !panOnDrag.includes(event.button)
    ) {
      return false;
    }
    const buttonAllowed =
      (Array.isArray(panOnDrag) && panOnDrag.includes(event.button)) ||
      event.button <= 1;
    return (!event.ctrlKey || state.panActivationKeyPressed) && buttonAllowed;
  };

  const onPointerDown = (event: PointerEvent) => {
    const found = hit(event.target);
    if (!found || found.kind === 'panel') {
      return;
    }
    if (selectionEnabled() && startsSelectionBox(event, found.target)) {
      if (found.kind !== 'pane') {
        // the box is drawn instead of what the press would do to the node or the edge under it
        event.preventDefault();
      }
      startSelectionBox(event);
      return;
    }
    // the primary button; a touch or a pen reports 0 as well
    if (event.button === 0) {
      if (found.kind === 'handle') {
        const from = handleRef(found.element);
        if (from && found.element.classList.contains('connectablestart')) {
          startConnection(event, from);
          return;
        }
      } else if (found.kind === 'edge' && found.updater) {
        startReconnect(event, found.element, found.updater);
        return;
      } else if (
        found.kind === 'node' &&
        startNodeDrag(event, found.element, found.target)
      ) {
        return;
      } else if (found.kind === 'selection') {
        startNodeDrag(event, found.element, found.target, true);
        return;
      }
    }
    if (pans(event, found.target)) {
      startPane(event);
    }
  };

  // A wheel reports no start and no end: the move starts with the first event and ends when no other follows.
  let wheeling = false;
  let wheelTimeout: ReturnType<typeof setTimeout> | undefined;
  const wheelMove = (event: WheelEvent, move: () => void) => {
    if (!wheeling) {
      wheeling = true;
      store.moveStart(event);
    }
    move();
    clearTimeout(wheelTimeout);
    wheelTimeout = setTimeout(() => {
      wheeling = false;
      store.moveEnd(event);
    }, 150);
  };

  const onWheel = (event: WheelEvent) => {
    const found = hit(event.target);
    if (!found || found.kind === 'panel') {
      return;
    }
    const { props, state } = store;
    const { viewport } = state;
    if (found.target.matches('.react-flow__pane')) {
      props.onPaneScroll?.(event);
    }
    const noWheel =
      found.target.closest(`.${props.noWheelClassName ?? 'nowheel'}`) !== null;
    if (noWheel) {
      // a pinch on a trackpad is a wheel with the ctrl key: the page must not zoom
      if (event.ctrlKey) {
        event.preventDefault();
      }
      return;
    }
    const panOnScroll =
      state.panActivationKeyPressed || props.panOnScroll === true;
    const zoomOnPinch = props.zoomOnPinch ?? true;
    const zoom = () => {
      wheelMove(event, () => {
        void store.zoomAt(
          viewPoint(event),
          viewport.zoom * 2 ** wheelDelta(event),
          undefined,
          event
        );
      });
    };
    if (panOnScroll && !keys.zoomActivation && !state.selectionRect) {
      event.preventDefault();
      if (event.ctrlKey && zoomOnPinch) {
        zoom();
        return;
      }
      const mode = props.panOnScrollMode ?? PanOnScrollMode.Free;
      // lines are about 20 pixels
      const unit = event.deltaMode === 1 ? 20 : 1;
      let deltaX = mode === PanOnScrollMode.Vertical ? 0 : event.deltaX * unit;
      let deltaY =
        mode === PanOnScrollMode.Horizontal ? 0 : event.deltaY * unit;
      // with shift, a wheel that only scrolls down scrolls sideways; macOS does that itself
      if (!isMacOs() && event.shiftKey && mode !== PanOnScrollMode.Vertical) {
        deltaX = event.deltaY * unit;
        deltaY = 0;
      }
      const speed = props.panOnScrollSpeed ?? 0.5;
      wheelMove(event, () => {
        void store.setViewport(
          {
            ...viewport,
            x: viewport.x - deltaX * speed,
            y: viewport.y - deltaY * speed,
          },
          undefined,
          event
        );
      });
      return;
    }
    if (props.preventScrolling === false && !event.ctrlKey) {
      return;
    }
    // the page does not scroll under the flow, whether the wheel zooms it or not
    event.preventDefault();
    const zoomOnScroll = keys.zoomActivation || (props.zoomOnScroll ?? true);
    if (
      state.selectionRect ||
      (event.ctrlKey ? !zoomOnPinch : !zoomOnScroll && !panOnScroll)
    ) {
      return;
    }
    zoom();
  };

  const onClick = (event: MouseEvent) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const found = hit(event.target);
    if (!found) {
      return;
    }
    const { props } = store;
    if (found.kind === 'handle' && (props.connectOnClick ?? true)) {
      clickConnect(event, found.element);
    }
    if (found.kind === 'node' || found.kind === 'handle') {
      const element = found.target.closest('.react-flow__node');
      const node = nodeOf(element)?.node;
      if (!node || !element) {
        return;
      }
      // a drag that starts selects the node; a click does when no drag could have
      if (
        store.isSelectable(node) &&
        (!(props.selectNodesOnDrag ?? true) ||
          !store.isDraggable(node) ||
          (props.nodeDragThreshold ?? 1) > 0)
      ) {
        selectNode(node.id, element);
      }
      props.onNodeClick?.(event, node);
    } else if (found.kind === 'edge') {
      const edge = edgeOf(found.element);
      if (!edge) {
        return;
      }
      if (store.isSelectable(edge)) {
        if (store.state.nodesSelectionActive) {
          store.set({ nodesSelectionActive: false });
        }
        if (edge.selected === true && keys.multiSelection) {
          unselect([], [edge]);
          blur(found.element);
        } else {
          addSelectedEdges([edge.id]);
        }
      }
      props.onEdgeClick?.(event, edge);
    } else if (found.kind === 'pane') {
      const { clickConnectStart } = store.state;
      if (clickConnectStart) {
        props.onClickConnectEnd?.(
          event,
          connectionState(
            clickConnectStart,
            undefined,
            store.screenToFlowPosition(
              { x: event.clientX, y: event.clientY },
              { snapToGrid: false }
            ),
            null
          )
        );
        store.set({ clickConnectStart: null });
      }
      props.onPaneClick?.(event);
      resetSelection();
      if (store.state.nodesSelectionActive) {
        store.set({ nodesSelectionActive: false });
      }
    }
  };

  const onDoubleClick = (event: MouseEvent) => {
    const found = hit(event.target);
    if (!found || found.kind === 'panel') {
      return;
    }
    if (found.kind === 'node') {
      const node = nodeOf(found.element)?.node;
      if (node) {
        store.props.onNodeDoubleClick?.(event, node);
      }
    } else if (found.kind === 'edge') {
      const edge = edgeOf(found.element);
      if (edge) {
        store.props.onEdgeDoubleClick?.(event, edge);
      }
    }
    // anywhere the view can be dragged from: not on a node that can be dragged itself, nor on an edge
    if (
      (store.props.zoomOnDoubleClick ?? true) &&
      !store.state.selectionRect &&
      !event.ctrlKey &&
      !found.target.closest(`.${store.props.noPanClassName ?? 'nopan'}`)
    ) {
      void store.zoomAt(
        viewPoint(event),
        store.state.viewport.zoom * (event.shiftKey ? 0.5 : 2),
        { duration: 250 },
        event
      );
    }
  };

  const onContextMenu = (event: MouseEvent) => {
    const found = hit(event.target);
    if (found?.kind === 'node') {
      const node = nodeOf(found.element)?.node;
      if (node) {
        store.props.onNodeContextMenu?.(event, node);
      }
    } else if (found?.kind === 'edge') {
      const edge = edgeOf(found.element);
      if (edge) {
        store.props.onEdgeContextMenu?.(event, edge);
      }
    } else if (found?.kind === 'selection') {
      store.props.onSelectionContextMenu?.(
        event,
        store.state.nodes.filter((node) => node.selected === true)
      );
    } else if (found?.kind === 'pane') {
      const { panOnDrag } = store.props;
      // the right button pans: its menu is asked for when the button is released without a drag
      if (Array.isArray(panOnDrag) && panOnDrag.includes(2)) {
        event.preventDefault();
        return;
      }
      store.props.onPaneContextMenu?.(event);
    }
  };

  // pointerover and pointerout bubble; entering and leaving a node is told from where the pointer came from or goes to
  const hover = (event: PointerEvent, kind: 'enter' | 'leave') => {
    const { props } = store;
    const found = hit(event.target);
    // the pane, with all that is on it
    const pane = found?.target.closest('.react-flow__pane');
    if (
      pane &&
      !(
        event.relatedTarget instanceof Element &&
        pane.contains(event.relatedTarget)
      )
    ) {
      if (kind === 'leave') {
        props.onPaneMouseLeave?.(event);
      } else if (!selecting()) {
        props.onPaneMouseEnter?.(event);
      }
    }
    const element = found?.target.closest(
      '.react-flow__node, .react-flow__edge'
    );
    if (
      !element ||
      (event.relatedTarget instanceof Element &&
        element.contains(event.relatedTarget))
    ) {
      return;
    }
    if (element.classList.contains('react-flow__node')) {
      const node = nodeOf(element)?.node;
      if (node) {
        (kind === 'enter' ? props.onNodeMouseEnter : props.onNodeMouseLeave)?.(
          event,
          node
        );
      }
    } else {
      const edge = edgeOf(element);
      if (edge) {
        (kind === 'enter' ? props.onEdgeMouseEnter : props.onEdgeMouseLeave)?.(
          event,
          edge
        );
      }
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    const { props } = store;
    if (
      !props.onNodeMouseMove &&
      !props.onEdgeMouseMove &&
      !props.onPaneMouseMove
    ) {
      return;
    }
    const found = hit(event.target);
    if (!found) {
      return;
    }
    if (found.kind === 'node' || found.kind === 'handle') {
      const node = nodeOf(found.target.closest('.react-flow__node'))?.node;
      if (node) {
        props.onNodeMouseMove?.(event, node);
      }
    } else if (found.kind === 'edge') {
      const edge = edgeOf(found.element);
      if (edge) {
        props.onEdgeMouseMove?.(event, edge);
      }
    }
    if (found.target.closest('.react-flow__pane') && !selecting()) {
      props.onPaneMouseMove?.(event);
    }
  };

  // A node that the keyboard gives the focus to is brought into view when it is outside.
  const onFocusIn = (event: FocusEvent) => {
    const { target } = event;
    const { props, state } = store;
    if (
      !(target instanceof HTMLElement) ||
      !target.matches('.react-flow__node') ||
      target.closest('.react-flow') !== root ||
      props.disableKeyboardA11y === true ||
      props.autoPanOnNodeFocus === false ||
      !target.matches(':focus-visible')
    ) {
      return;
    }
    const internal = nodeOf(target);
    if (!internal) {
      return;
    }
    const view = {
      ...pointToFlow({ x: 0, y: 0 }, state.viewport),
      width: state.width / state.viewport.zoom,
      height: state.height / state.viewport.zoom,
    };
    const rect = {
      ...internal.positionAbsolute,
      width: internal.width,
      height: internal.height,
    };
    if (getOverlappingArea(rect, view) <= 0) {
      void store.setCenter(rect.x + rect.width / 2, rect.y + rect.height / 2, {
        zoom: state.viewport.zoom,
      });
    }
  };

  const onPointerOver = (event: PointerEvent) => {
    hover(event, 'enter');
  };
  const onPointerOut = (event: PointerEvent) => {
    hover(event, 'leave');
  };

  // the keys of the node or the edge that has the focus, or that what has the focus is in
  const onKeyDown = (event: KeyboardEvent) => {
    const { target } = event;
    if (store.props.disableKeyboardA11y === true) {
      return;
    }
    const step = (direction: XYPosition, node?: Node) => {
      // the arrow keys move the selection, and must not scroll the page
      event.preventDefault();
      const { props } = store;
      const [gridX, gridY] =
        props.snapToGrid === true ? (props.snapGrid ?? [15, 15]) : [5, 5];
      const factor = event.shiftKey ? 4 : 1;
      moveNodes(
        startOf(nodesToMove(node)),
        { x: direction.x * gridX * factor, y: direction.y * gridY * factor },
        false
      );
    };
    // the rectangle around a selection takes the focus when it shows
    if (
      target instanceof Element &&
      target.matches('.react-flow__nodesselection-rect') &&
      target.closest('.react-flow') === root
    ) {
      const direction = arrows.get(event.key);
      if (direction) {
        step(direction);
      }
      return;
    }
    const element =
      target instanceof Element
        ? target.closest('.react-flow__node, .react-flow__edge')
        : null;
    if (
      !element ||
      element.closest('.react-flow') !== root ||
      !element.hasAttribute('tabindex')
    ) {
      return;
    }
    if (element.classList.contains('react-flow__edge')) {
      const edge = edgeOf(element);
      if (
        edge &&
        elementSelectionKeys.has(event.key) &&
        store.isSelectable(edge)
      ) {
        if (event.key === 'Escape') {
          blur(element);
          unselect([], [edge]);
        } else {
          addSelectedEdges([edge.id]);
        }
      }
      return;
    }
    const node = nodeOf(element)?.node;
    if (!node || isInputDOMNode(event)) {
      return;
    }
    if (elementSelectionKeys.has(event.key) && store.isSelectable(node)) {
      selectNode(node.id, element, event.key === 'Escape');
      return;
    }
    const direction = arrows.get(event.key);
    if (direction && node.selected === true && store.isDraggable(node)) {
      step(direction, node);
      // tell a screen reader where the node is now
      const moved = placedAt.get(node.id);
      if (moved) {
        store.set({
          ariaLiveMessage: store.ariaLabels[
            'node.a11yDescription.ariaLiveMessage'
          ]({
            direction: event.key.replace('Arrow', '').toLowerCase(),
            x: Math.trunc(moved.x),
            y: Math.trunc(moved.y),
          }),
        });
      }
    }
  };

  root.addEventListener('pointerdown', onPointerDown);
  // scroll events do not bubble: listen on the way down
  root.addEventListener('scroll', onScroll, true);
  // not passive: the wheel must not scroll the page while it zooms the flow
  root.addEventListener('wheel', onWheel, { passive: false });
  root.addEventListener('click', onClick);
  root.addEventListener('dblclick', onDoubleClick);
  root.addEventListener('contextmenu', onContextMenu);
  root.addEventListener('pointerover', onPointerOver);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('pointerout', onPointerOut);
  document.addEventListener('keydown', onKeyDown);
  return () => {
    for (const stop of stopKeys) {
      stop();
    }
    clearTimeout(wheelTimeout);
    root.removeEventListener('pointerdown', onPointerDown);
    root.removeEventListener('scroll', onScroll, true);
    root.removeEventListener('wheel', onWheel);
    root.removeEventListener('click', onClick);
    root.removeEventListener('dblclick', onDoubleClick);
    root.removeEventListener('contextmenu', onContextMenu);
    root.removeEventListener('pointerover', onPointerOver);
    root.removeEventListener('pointermove', onPointerMove);
    root.removeEventListener('focusin', onFocusIn);
    root.removeEventListener('pointerout', onPointerOut);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('pointermove', onPaneMove);
    document.removeEventListener('pointerup', onPaneEnd);
    document.removeEventListener('pointercancel', onPaneEnd);
  };
}
