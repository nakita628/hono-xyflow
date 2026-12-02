import { ConnectionMode, SelectionMode } from '../types/index.js';
import {
  clampPosition,
  getOverlappingArea,
  pointToFlow,
  snapPosition,
} from '../utils/index.js';
import { getHandleEndpoint } from './store.js';
import type { FlowStore } from './store.js';
import type { ModifierKey } from '../types/flow.js';
import type {
  Connection,
  ConnectionState,
  Edge,
  HandleType,
  Node,
  NodePositionChange,
  XYPosition,
  Position,
} from '../types/index.js';

const opposite: Record<Position, Position> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
};

const modifiers: Record<
  ModifierKey,
  'shiftKey' | 'metaKey' | 'ctrlKey' | 'altKey'
> = {
  Shift: 'shiftKey',
  Meta: 'metaKey',
  Control: 'ctrlKey',
  Alt: 'altKey',
};

/** Whether one of the keys is held; `null` means none can be, and `undefined` the default ones. */
const isPressed = (
  event: MouseEvent | KeyboardEvent,
  keys: ModifierKey | ModifierKey[] | null | undefined,
  defaults: ModifierKey[]
) => {
  if (keys === null) {
    return false;
  }
  const list = keys ?? defaults;
  return (Array.isArray(list) ? list : [list]).some(
    (key) => event[modifiers[key]]
  );
};

/** How close to the border of the flow a drag starts to pan the view, in pixels. */
const autoPanDistance = 40;

/** Typing in a field inside a node must not delete or move it. */
const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest(
    'input, textarea, select, [contenteditable]:not([contenteditable="false"]), .nokey'
  ) !== null;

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
  const isMultiSelect = (event: MouseEvent | KeyboardEvent) =>
    isPressed(event, store.props.multiSelectionKeyCode, [
      'Meta',
      'Control',
      'Shift',
    ]);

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
          store.setViewport(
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
        '.react-flow__edgelabel-renderer > *, .react-flow__viewport-portal > *, .react-flow__node-toolbar'
      )
    ) {
      return { kind: 'panel' as const, target };
    }
    return { kind: 'pane' as const, target };
  };

  const selectOnly = (nodeIds: string[], edgeIds: string[]) => {
    store.setSelection(new Set(nodeIds), new Set(edgeIds));
  };
  const toggleSelection = (element: Node | Edge, kind: 'node' | 'edge') => {
    const nodeIds = new Set(
      store.state.nodes
        .filter((node) => node.selected === true)
        .map((node) => node.id)
    );
    const edgeIds = new Set(
      store.state.edges
        .filter((edge) => edge.selected === true)
        .map((edge) => edge.id)
    );
    const ids = kind === 'node' ? nodeIds : edgeIds;
    if (ids.has(element.id)) {
      ids.delete(element.id);
    } else {
      ids.add(element.id);
    }
    store.setSelection(nodeIds, edgeIds);
  };

  // -------------------------------------------------------------------------
  // Nodes

  /** The position of a node kept on the grid and inside its extent. */
  const constrain = (node: Node, position: XYPosition): XYPosition => {
    const { props } = store;
    let next =
      props.snapToGrid === true
        ? snapPosition(position, props.snapGrid ?? [15, 15])
        : position;
    const internal = store.state.nodeLookup.get(node.id);
    const size = { width: internal?.width ?? 0, height: internal?.height ?? 0 };
    const parent =
      node.parentId !== undefined
        ? store.state.nodeLookup.get(node.parentId)
        : undefined;
    if (node.extent === 'parent') {
      if (parent && parent.width > 0 && parent.height > 0) {
        next = clampPosition(
          next,
          [
            [0, 0],
            [parent.width, parent.height],
          ],
          size
        );
      }
    } else if (node.extent) {
      next = clampPosition(next, node.extent, size);
    } else if (props.nodeExtent) {
      // the extent of the flow is in flow coordinates; the position of a child is relative to its parent
      const offset = parent?.positionAbsolute ?? { x: 0, y: 0 };
      const absolute = clampPosition(
        { x: next.x + offset.x, y: next.y + offset.y },
        props.nodeExtent,
        size
      );
      next = { x: absolute.x - offset.x, y: absolute.y - offset.y };
    }
    return next;
  };

  /** The nodes that move with `node`: the selection when it is part of it, without the ones whose parent moves too. */
  const nodesToMove = (node: Node): Node[] => {
    const candidates =
      node.selected === true
        ? store.state.nodes.filter(
            (other) =>
              other.selected === true &&
              (other.id === node.id || store.isDraggable(other))
          )
        : [node];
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

  const moveNodes = (
    moving: Node[],
    delta: XYPosition,
    dragging: boolean
  ): Node[] => {
    const moved = moving.map((node) => ({
      ...node,
      position: constrain(node, {
        x: node.position.x + delta.x,
        y: node.position.y + delta.y,
      }),
      dragging,
    }));
    store.triggerNodeChanges(
      moved.map((node): NodePositionChange => ({
        id: node.id,
        type: 'position',
        position: node.position,
        dragging,
      }))
    );
    return moved;
  };

  const startNodeDrag = (
    event: PointerEvent,
    element: Element,
    target: Element
  ) => {
    const node = nodeOf(element)?.node;
    if (!node) {
      return;
    }
    const moving = nodesToMove(node);
    if (store.isSelectable(node)) {
      if (isMultiSelect(event)) {
        toggleSelection(node, 'node');
      } else if (node.selected !== true) {
        selectOnly([node.id], []);
      }
    }
    if (
      !store.isDraggable(node) ||
      target.closest(
        '.nodrag, input, textarea, select, button, a[href], [contenteditable]:not([contenteditable="false"])'
      ) ||
      (node.dragHandle !== undefined &&
        node.dragHandle !== '' &&
        !target.closest(node.dragHandle))
    ) {
      return;
    }

    const start = { x: event.clientX, y: event.clientY };
    const threshold = store.props.nodeDragThreshold ?? 1;
    let started = false;
    let moved: Node[] = moving;
    let last: PointerEvent | undefined;
    /** How far the view was panned during the drag: the nodes move that much less to stay under the pointer. */
    const panned = { x: 0, y: 0 };
    const current = () => moved.find((item) => item.id === node.id) ?? node;
    const update = (moveEvent: PointerEvent) => {
      const zoom = store.state.viewport.zoom;
      moved = moveNodes(
        moving,
        {
          x: (moveEvent.clientX - start.x - panned.x) / zoom,
          y: (moveEvent.clientY - start.y - panned.y) / zoom,
        },
        true
      );
      store.props.onNodeDrag?.(moveEvent, current(), moved);
    };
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
        const distance = Math.hypot(
          moveEvent.clientX - start.x,
          moveEvent.clientY - start.y
        );
        if (!started) {
          if (distance < threshold) {
            return;
          }
          started = true;
          store.props.onNodeDragStart?.(moveEvent, node, moving);
        }
        last = moveEvent;
        update(moveEvent);
      },
      (endEvent) => {
        stopAutoPan();
        if (!started) {
          return;
        }
        suppressNextClick();
        moved = moved.map((item) => ({ ...item, dragging: false }));
        store.triggerNodeChanges(
          moved.map((item): NodePositionChange => ({
            id: item.id,
            type: 'position',
            position: item.position,
            dragging: false,
          }))
        );
        store.props.onNodeDragStop?.(endEvent, current(), moved);
      }
    );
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

  /** A click on a handle: the first one is remembered, the second one connects to it. */
  const clickConnect = (handle: HandleRef) => {
    const start = store.state.clickConnectStart;
    if (!start) {
      store.set({ clickConnectStart: handle });
      return;
    }
    store.set({ clickConnectStart: null });
    if (sameHandle(start, handle)) {
      return;
    }
    const { connection, isValid } = connectionBetween(start, handle);
    if (isValid) {
      store.props.onConnect?.(connection);
    }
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
    const fromPoint = getHandleEndpoint(fromInternal, from.type, from.id);

    const resolve = (
      pointerEvent: PointerEvent
    ): { state: ConnectionState; connection: Connection | null } => {
      const pointer = store.screenToFlowPosition(
        { x: pointerEvent.clientX, y: pointerEvent.clientY },
        { snapToGrid: false }
      );
      const to = handleNear(pointerEvent, pointer, from);
      const toInternal = to && store.state.nodeLookup.get(to.nodeId);
      let connection: Connection | null = null;
      let isValid: boolean | null = null;
      let toPoint: (XYPosition & { position: Position }) | undefined;
      if (to && toInternal) {
        toPoint = getHandleEndpoint(toInternal, to.type, to.id);
        ({ connection, isValid } = connectionBetween(from, to));
      }
      return {
        connection: isValid === true ? connection : null,
        state: {
          fromNodeId: from.nodeId,
          fromHandleId: from.id,
          fromType: from.type,
          fromPosition: fromPoint.position,
          from: { x: fromPoint.x, y: fromPoint.y },
          // the line snaps to a handle it can connect to
          to:
            toPoint && isValid === true
              ? { x: toPoint.x, y: toPoint.y }
              : pointer,
          toPosition:
            toPoint && isValid === true
              ? toPoint.position
              : opposite[fromPoint.position],
          toHandle: to ?? null,
          isValid,
          ...(reconnect ? { reconnecting: reconnect.edge.id } : {}),
        },
      };
    };

    const start = { x: event.clientX, y: event.clientY };
    let last: PointerEvent | undefined;
    store.set({
      connection: resolve(event).state,
      clickConnectStart: reconnect ? null : store.state.clickConnectStart,
    });
    if (reconnect) {
      store.props.onReconnectStart?.(
        event,
        reconnect.edge,
        reconnect.handleType
      );
    } else {
      store.props.onConnectStart?.(event, {
        nodeId: from.nodeId,
        handleId: from.id,
        handleType: from.type,
      });
    }
    const stopAutoPan = autoPan(
      () => store.props.autoPanOnConnect ?? true,
      () => last,
      () => {
        if (last) {
          store.set({ connection: resolve(last).state });
        }
      }
    );
    track(
      (moveEvent) => {
        last = moveEvent;
        store.set({ connection: resolve(moveEvent).state });
      },
      (endEvent) => {
        stopAutoPan();
        const { state, connection } = resolve(endEvent);
        store.set({ connection: null });
        suppressNextClick();
        const cancelled = endEvent.type === 'pointercancel';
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
        // released where it was pressed: a click on the handle, which connects in two clicks
        const wasClick =
          Math.hypot(endEvent.clientX - start.x, endEvent.clientY - start.y) <
            3 && !state.toHandle;
        if (wasClick && !cancelled && (store.props.connectOnClick ?? true)) {
          clickConnect(from);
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

  const startSelectionBox = (event: PointerEvent) => {
    const start = viewPoint(event);
    const partial =
      (store.props.selectionMode ?? SelectionMode.Full) ===
      SelectionMode.Partial;
    let moved = false;
    track(
      (moveEvent) => {
        const point = viewPoint(moveEvent);
        moved = true;
        const rect = {
          x: Math.min(start.x, point.x),
          y: Math.min(start.y, point.y),
          width: Math.abs(point.x - start.x),
          height: Math.abs(point.y - start.y),
        };
        const { viewport } = store.state;
        const topLeft = pointToFlow(rect, viewport);
        const flowRect = {
          ...topLeft,
          width: rect.width / viewport.zoom,
          height: rect.height / viewport.zoom,
        };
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
        // an edge between two selected nodes is selected with them
        const edgeIds = new Set(
          store.state.edges
            .filter(
              (edge) =>
                nodeIds.has(edge.source) &&
                nodeIds.has(edge.target) &&
                store.isSelectable(edge)
            )
            .map((edge) => edge.id)
        );
        store.set({ selectionRect: rect });
        store.setSelection(nodeIds, edgeIds);
      },
      () => {
        store.set({ selectionRect: null });
        if (moved) {
          suppressNextClick();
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
      if ((store.props.panOnDrag ?? true) && panStart) {
        if (
          !gestureMoved &&
          Math.hypot(point.x - panStart.point.x, point.y - panStart.point.y) < 1
        ) {
          return;
        }
        if (!gestureMoved) {
          gestureMoved = true;
          store.set({ paneDragging: true });
          store.props.onMoveStart?.(event, viewport);
        }
        // From where the drag started, not from the last event: with a viewport kept by the app, the state
        // here may not have caught up with the last request yet.
        store.setViewport(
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
    store.zoomAt(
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
      store.props.onMoveEnd?.(event, store.state.viewport);
    }
  };
  const startPane = (event: PointerEvent, target: Element) => {
    if (target.closest('.nopan')) {
      return;
    }
    const selectable =
      !store.state.locked && (store.props.elementsSelectable ?? true);
    if (
      selectable &&
      pointers.size === 0 &&
      (store.props.selectionOnDrag === true ||
        isPressed(event, store.props.selectionKeyCode, ['Shift']))
    ) {
      startSelectionBox(event);
      return;
    }
    if (pointers.size === 0) {
      gestureMoved = false;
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
  // Listeners

  const onPointerDown = (event: PointerEvent) => {
    // the primary button only; a touch or a pen reports 0 as well
    if (event.button) {
      return;
    }
    const found = hit(event.target);
    if (!found) {
      return;
    }
    switch (found.kind) {
      case 'handle': {
        const from = handleRef(found.element);
        if (from && found.element.classList.contains('connectablestart')) {
          startConnection(event, from);
        }
        return;
      }
      case 'edge':
        if (found.updater) {
          startReconnect(event, found.element, found.updater);
        }
        return;
      case 'node':
        startNodeDrag(event, found.element, found.target);
        return;
      case 'pane':
        startPane(event, found.target);
        break;
      case 'panel':
        break;
    }
  };

  const onWheel = (event: WheelEvent) => {
    const found = hit(event.target);
    if (!found || found.target.closest('.nowheel')) {
      return;
    }
    const { props } = store;
    // browsers report a pinch on a trackpad as a wheel with the ctrl key
    const isPinch = event.ctrlKey;
    if (!isPinch && props.preventScrolling === false) {
      return;
    }
    const { viewport } = store.state;
    if (props.panOnScroll === true && !isPinch) {
      event.preventDefault();
      store.setViewport(
        {
          ...viewport,
          x: viewport.x - event.deltaX,
          y: viewport.y - event.deltaY,
        },
        undefined,
        event
      );
      return;
    }
    if (isPinch ? props.zoomOnPinch === false : props.zoomOnScroll === false) {
      return;
    }
    event.preventDefault();
    // lines, pages, pixels
    const unit = [0.002, 0.05, 1][event.deltaMode] ?? 1;
    store.zoomAt(
      viewPoint(event),
      viewport.zoom * 2 ** (-event.deltaY * unit * (isPinch ? 10 : 1)),
      undefined,
      event
    );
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
    if (found.kind === 'node' || found.kind === 'handle') {
      const node = nodeOf(found.target.closest('.react-flow__node'))?.node;
      if (node && found.kind === 'node') {
        store.props.onNodeClick?.(event, node);
      }
    } else if (found.kind === 'edge') {
      const edge = edgeOf(found.element);
      if (!edge) {
        return;
      }
      if (store.isSelectable(edge)) {
        if (isMultiSelect(event)) {
          toggleSelection(edge, 'edge');
        } else if (edge.selected !== true) {
          selectOnly([], [edge.id]);
        }
      }
      store.props.onEdgeClick?.(event, edge);
    } else if (found.kind === 'pane') {
      if (store.state.clickConnectStart) {
        store.set({ clickConnectStart: null });
      }
      if (!store.state.locked && (store.props.elementsSelectable ?? true)) {
        selectOnly([], []);
      }
      store.props.onPaneClick?.(event);
    }
  };

  const onDoubleClick = (event: MouseEvent) => {
    const found = hit(event.target);
    if (found?.kind === 'node') {
      const node = nodeOf(found.element)?.node;
      if (node) {
        store.props.onNodeDoubleClick?.(event, node);
      }
    } else if (found?.kind === 'edge') {
      const edge = edgeOf(found.element);
      if (edge) {
        store.props.onEdgeDoubleClick?.(event, edge);
      }
    } else if (
      found?.kind === 'pane' &&
      (store.props.zoomOnDoubleClick ?? true)
    ) {
      store.zoomAt(
        viewPoint(event),
        store.state.viewport.zoom * (event.shiftKey ? 0.5 : 2),
        { duration: 200 },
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
    } else if (found?.kind === 'pane') {
      store.props.onPaneContextMenu?.(event);
    }
  };

  // pointerover and pointerout bubble; entering and leaving a node is told from where the pointer came from or goes to
  const hover = (event: PointerEvent, kind: 'enter' | 'leave') => {
    const { props } = store;
    if (
      !props.onNodeMouseEnter &&
      !props.onNodeMouseLeave &&
      !props.onEdgeMouseEnter &&
      !props.onEdgeMouseLeave
    ) {
      return;
    }
    const found = hit(event.target);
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

  const onPointerOver = (event: PointerEvent) => {
    hover(event, 'enter');
  };
  const onPointerOut = (event: PointerEvent) => {
    hover(event, 'leave');
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (isTyping(event.target)) {
      return;
    }
    const { props } = store;
    // `null` turns deleting off; left out, it is the two usual keys
    const { deleteKeyCode = ['Backspace', 'Delete'] } = props;
    const deleteKeys =
      typeof deleteKeyCode === 'string'
        ? [deleteKeyCode]
        : (deleteKeyCode ?? []);
    if (deleteKeys.includes(event.key)) {
      const nodes = store.state.nodes.filter((node) => node.selected === true);
      const edges = store.state.edges.filter((edge) => edge.selected === true);
      if (nodes.length > 0 || edges.length > 0) {
        void store.deleteElements({ nodes, edges });
      }
      return;
    }
    const found = hit(event.target);
    if (!found) {
      return;
    }
    if (event.key === 'Escape') {
      selectOnly([], []);
      return;
    }
    // the rest is for the node or the edge that has the focus
    const focused = found.target.matches('.react-flow__node, .react-flow__edge')
      ? found.target
      : undefined;
    if (!focused) {
      return;
    }
    const node = focused.classList.contains('react-flow__node')
      ? nodeOf(focused)?.node
      : undefined;
    const edge = node ? undefined : edgeOf(focused);
    const element = node ?? edge;
    if (!element) {
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (store.isSelectable(element)) {
        event.preventDefault();
        if (isMultiSelect(event)) {
          toggleSelection(element, node ? 'node' : 'edge');
        } else {
          selectOnly(node ? [node.id] : [], edge ? [edge.id] : []);
        }
      }
      return;
    }
    const direction = arrows.get(event.key);
    if (direction && node && store.isDraggable(node)) {
      event.preventDefault();
      const [gridX, gridY] =
        props.snapToGrid === true ? (props.snapGrid ?? [15, 15]) : [5, 5];
      const factor = event.shiftKey ? 4 : 1;
      moveNodes(
        nodesToMove(node),
        { x: direction.x * gridX * factor, y: direction.y * gridY * factor },
        false
      );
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
  root.addEventListener('pointerout', onPointerOut);
  document.addEventListener('keydown', onKeyDown);
  return () => {
    root.removeEventListener('pointerdown', onPointerDown);
    root.removeEventListener('scroll', onScroll, true);
    root.removeEventListener('wheel', onWheel);
    root.removeEventListener('click', onClick);
    root.removeEventListener('dblclick', onDoubleClick);
    root.removeEventListener('contextmenu', onContextMenu);
    root.removeEventListener('pointerover', onPointerOver);
    root.removeEventListener('pointerout', onPointerOut);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('pointermove', onPaneMove);
    document.removeEventListener('pointerup', onPaneEnd);
    document.removeEventListener('pointercancel', onPaneEnd);
  };
}
