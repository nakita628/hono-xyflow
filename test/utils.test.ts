import { describe, expect, test } from 'vite-plus/test';
import {
  MarkerType,
  Position,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  getBezierPath,
  getConnectedEdges,
  getIncomers,
  getNodesBounds,
  getOutgoers,
  getSimpleBezierPath,
  getSmoothStepPath,
  getStraightPath,
  getViewportForBounds,
  isEdge,
  isNode,
  snapPosition,
} from '../src/index.js';
import type { Edge, Node } from '../src/index.js';

const nodes: Node[] = [
  { id: 'a', position: { x: 0, y: 0 }, data: {} },
  { id: 'b', position: { x: 100, y: 100 }, data: {} },
  { id: 'c', position: { x: 200, y: 0 }, data: {} },
];
const edges: Edge[] = [
  { id: 'a-b', source: 'a', target: 'b' },
  { id: 'b-c', source: 'b', target: 'c' },
];

describe('applyNodeChanges', () => {
  test('moves, selects and measures, and keeps untouched nodes as they are', () => {
    const next = applyNodeChanges(
      [
        { id: 'a', type: 'position', position: { x: 5, y: 6 }, dragging: true },
        { id: 'b', type: 'select', selected: true },
        { id: 'b', type: 'dimensions', dimensions: { width: 150, height: 40 } },
      ],
      nodes
    );
    expect(next[0]).toMatchObject({ position: { x: 5, y: 6 }, dragging: true });
    expect(next[1]).toMatchObject({
      selected: true,
      measured: { width: 150, height: 40 },
    });
    expect(next[2]).toBe(nodes[2]);
    expect(nodes[0].position).toStrictEqual({ x: 0, y: 0 });
  });

  test('removes, adds at an index, and replaces', () => {
    const next = applyNodeChanges(
      [
        { id: 'a', type: 'remove' },
        {
          type: 'add',
          item: { id: 'd', position: { x: 1, y: 1 }, data: {} },
          index: 0,
        },
        {
          id: 'c',
          type: 'replace',
          item: { id: 'c', position: { x: 9, y: 9 }, data: { new: true } },
        },
      ],
      nodes
    );
    expect(next.map((node) => node.id)).toStrictEqual(['d', 'b', 'c']);
    expect(next[2].data).toStrictEqual({ new: true });
  });

  test('no changes returns the same array', () => {
    expect(applyNodeChanges([], nodes)).toBe(nodes);
  });
});

describe('edges', () => {
  test('applyEdgeChanges selects and removes', () => {
    const next = applyEdgeChanges(
      [
        { id: 'a-b', type: 'select', selected: true },
        { id: 'b-c', type: 'remove' },
      ],
      edges
    );
    expect(next).toStrictEqual([
      { id: 'a-b', source: 'a', target: 'b', selected: true },
    ]);
  });

  test('addEdge makes an id for a connection, and does not connect the same handles twice', () => {
    const once = addEdge(
      { source: 'a', target: 'c', sourceHandle: null, targetHandle: 'in' },
      edges
    );
    expect(once).toHaveLength(3);
    expect(once[2]).toStrictEqual({
      id: 'xy-edge__a-cin',
      source: 'a',
      target: 'c',
      targetHandle: 'in',
    });
    expect(
      addEdge(
        { source: 'a', target: 'c', sourceHandle: null, targetHandle: 'in' },
        once
      )
    ).toBe(once);
    expect(
      addEdge(
        { source: 'a', target: 'c', sourceHandle: null, targetHandle: 'other' },
        once
      )
    ).toHaveLength(4);
    expect(
      addEdge(
        { id: 'mine', source: 'c', target: 'a', animated: true },
        edges
      )[2]
    ).toMatchObject({
      id: 'mine',
      animated: true,
    });
  });

  test('getIncomers, getOutgoers and getConnectedEdges', () => {
    expect(
      getIncomers(nodes[1], nodes, edges).map((node) => node.id)
    ).toStrictEqual(['a']);
    expect(
      getOutgoers(nodes[1], nodes, edges).map((node) => node.id)
    ).toStrictEqual(['c']);
    expect(
      getConnectedEdges([nodes[0]], edges).map((edge) => edge.id)
    ).toStrictEqual(['a-b']);
    expect(isNode(nodes[0])).toBe(true);
    expect(isEdge(nodes[0])).toBe(false);
    expect(isEdge(edges[0])).toBe(true);
  });
});

describe('paths', () => {
  test('a straight path and its middle', () => {
    expect(
      getStraightPath({ sourceX: 0, sourceY: 0, targetX: 100, targetY: 50 })
    ).toStrictEqual(['M 0,0L 100,50', 50, 25, 50, 25]);
  });

  test('a bezier leaves and arrives in the direction of the handles', () => {
    const [path, labelX, labelY] = getBezierPath({
      sourceX: 0,
      sourceY: 0,
      sourcePosition: Position.Right,
      targetX: 100,
      targetY: 50,
      targetPosition: Position.Left,
    });
    expect(path).toBe('M0,0 C50,0 50,50 100,50');
    expect([labelX, labelY]).toStrictEqual([50, 25]);
    // top to bottom by default
    expect(
      getBezierPath({ sourceX: 0, sourceY: 0, targetX: 0, targetY: 100 })[0]
    ).toBe('M0,0 C0,50 0,50 0,100');
  });

  test('a bezier to a target behind the handle still leaves forward', () => {
    const [path] = getBezierPath({
      sourceX: 100,
      sourceY: 0,
      sourcePosition: Position.Right,
      targetX: 0,
      targetY: 0,
      targetPosition: Position.Left,
    });
    // 0.25 * 25 * sqrt(100) = 62.5 past each end
    expect(path).toBe('M100,0 C162.5,0 -62.5,0 0,0');
  });

  test('a simple bezier puts its control points halfway', () => {
    expect(
      getSimpleBezierPath({
        sourceX: 0,
        sourceY: 0,
        sourcePosition: Position.Right,
        targetX: 100,
        targetY: 50,
        targetPosition: Position.Left,
      })[0]
    ).toBe('M0,0 C50,0 50,50 100,50');
  });

  test('a step path is made of horizontal and vertical segments', () => {
    const [path, labelX, labelY] = getSmoothStepPath({
      sourceX: 0,
      sourceY: 0,
      sourcePosition: Position.Right,
      targetX: 200,
      targetY: 100,
      targetPosition: Position.Left,
      borderRadius: 0,
    });
    expect(path).toBe(
      'M0 0L20 0L 100,0Q 100,0 100,0L 100,100Q 100,100 100,100L180 100L200 100'
    );
    expect([labelX, labelY]).toStrictEqual([100, 50]);
  });

  test('a smooth step path rounds its corners, by no more than half a segment', () => {
    const params = {
      sourceX: 0,
      sourceY: 0,
      sourcePosition: Position.Right,
      targetX: 200,
      targetY: 100,
      targetPosition: Position.Left,
    };
    expect(getSmoothStepPath(params)[0]).toContain('L 95,0Q 100,0 100,5');
    expect(getSmoothStepPath({ ...params, borderRadius: 1000 })[0]).toContain(
      'L 60,0Q 100,0 100,40'
    );
    // aligned ends need no corner
    expect(getSmoothStepPath({ ...params, targetY: 0 })[0]).not.toContain(
      'Q 100,0 100,5'
    );
  });

  test('a step path between handles on the same side goes around', () => {
    const [path] = getSmoothStepPath({
      sourceX: 0,
      sourceY: 0,
      sourcePosition: Position.Right,
      targetX: 100,
      targetY: 100,
      targetPosition: Position.Right,
      borderRadius: 0,
    });
    // out to the right of both, down, and back
    expect(path.startsWith('M0 0L20 0')).toBe(true);
    expect(path).toContain('120,0');
    expect(path.endsWith('120,100L100 100')).toBe(true);
  });
});

describe('geometry', () => {
  test('getNodesBounds uses the measured or the set size', () => {
    expect(
      getNodesBounds([
        {
          id: 'a',
          position: { x: 0, y: 0 },
          data: {},
          measured: { width: 100, height: 40 },
        },
        {
          id: 'b',
          position: { x: 200, y: 100 },
          data: {},
          width: 50,
          height: 50,
        },
      ])
    ).toStrictEqual({ x: 0, y: 0, width: 250, height: 150 });
    expect(getNodesBounds([])).toStrictEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });

  test('getViewportForBounds centers the bounds and respects the zoom limits', () => {
    expect(
      getViewportForBounds(
        { x: 0, y: 0, width: 400, height: 200 },
        800,
        600,
        0.5,
        2,
        0
      )
    ).toStrictEqual({
      x: 0,
      y: 100,
      zoom: 2,
    });
    const padded = getViewportForBounds(
      { x: 100, y: 100, width: 1000, height: 1000 },
      500,
      500,
      0.1,
      2,
      // a number is pixels; a part of the view is a percentage
      '10%'
    );
    expect(padded.zoom).toBeCloseTo(0.4);
    expect(padded.x).toBeCloseTo(250 - 600 * 0.4);
    // one side only: the bounds are as large as the other sides allow, against them
    expect(
      getViewportForBounds(
        { x: 0, y: 0, width: 100, height: 100 },
        500,
        500,
        0.1,
        10,
        { left: 100 }
      )
    ).toStrictEqual({ x: 100, y: 50, zoom: 4 });
    expect(
      getViewportForBounds(
        { x: 0, y: 0, width: 10_000, height: 10_000 },
        500,
        500,
        0.5,
        2
      ).zoom
    ).toBe(0.5);
  });

  test('snapPosition and the constants', () => {
    expect(snapPosition({ x: 22, y: 38 }, [15, 15])).toStrictEqual({
      x: 15,
      y: 45,
    });
    expect(Position.Left).toBe('left');
    expect(MarkerType.ArrowClosed).toBe('arrowclosed');
  });
});
