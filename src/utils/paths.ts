import { Position } from '../types/index.js';

type PathParams = {
  sourceX: number;
  sourceY: number;
  sourcePosition?: Position;
  targetX: number;
  targetY: number;
  targetPosition?: Position;
};

/** `[path, labelX, labelY, offsetX, offsetY]`: the `d` of the path, its middle, and how far the middle is from the source. */
export type PathResult = [
  path: string,
  labelX: number,
  labelY: number,
  offsetX: number,
  offsetY: number,
];

/** The middle of the straight line between two points. */
export function getEdgeCenter({
  sourceX,
  sourceY,
  targetX,
  targetY,
}: Pick<PathParams, 'sourceX' | 'sourceY' | 'targetX' | 'targetY'>): [
  number,
  number,
  number,
  number,
] {
  const offsetX = Math.abs(targetX - sourceX) / 2;
  const offsetY = Math.abs(targetY - sourceY) / 2;
  return [
    targetX < sourceX ? targetX + offsetX : targetX - offsetX,
    targetY < sourceY ? targetY + offsetY : targetY - offsetY,
    offsetX,
    offsetY,
  ];
}

/** A straight line. */
export function getStraightPath({
  sourceX,
  sourceY,
  targetX,
  targetY,
}: Pick<
  PathParams,
  'sourceX' | 'sourceY' | 'targetX' | 'targetY'
>): PathResult {
  const [labelX, labelY, offsetX, offsetY] = getEdgeCenter({
    sourceX,
    sourceY,
    targetX,
    targetY,
  });
  return [
    `M ${sourceX},${sourceY}L ${targetX},${targetY}`,
    labelX,
    labelY,
    offsetX,
    offsetY,
  ];
}

/**
 * The middle of a cubic bezier, at t = 0.5, and how far it is from the source: `[x, y, offsetX, offsetY]`.
 * For the label of an edge whose path you draw yourself.
 */
export const getBezierEdgeCenter = (params: {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourceControlX: number;
  sourceControlY: number;
  targetControlX: number;
  targetControlY: number;
}): [number, number, number, number] =>
  bezierCenter(
    params.sourceX,
    params.sourceY,
    params.targetX,
    params.targetY,
    params.sourceControlX,
    params.sourceControlY,
    params.targetControlX,
    params.targetControlY
  );

function bezierCenter(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  sourceControlX: number,
  sourceControlY: number,
  targetControlX: number,
  targetControlY: number
): [number, number, number, number] {
  // the point of a cubic bezier at t = 0.5
  const centerX =
    sourceX * 0.125 +
    sourceControlX * 0.375 +
    targetControlX * 0.375 +
    targetX * 0.125;
  const centerY =
    sourceY * 0.125 +
    sourceControlY * 0.375 +
    targetControlY * 0.375 +
    targetY * 0.125;
  return [
    centerX,
    centerY,
    Math.abs(centerX - sourceX),
    Math.abs(centerY - sourceY),
  ];
}

// When the target is behind the handle, the curve still has to leave in the direction of the handle:
// the control point is pushed out, further the further back the target is.
const controlOffset = (distance: number, curvature: number) =>
  distance >= 0 ? 0.5 * distance : curvature * 25 * Math.sqrt(-distance);

function controlWithCurvature(
  position: Position,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  curvature: number
): [number, number] {
  switch (position) {
    case Position.Left:
      return [x1 - controlOffset(x1 - x2, curvature), y1];
    case Position.Right:
      return [x1 + controlOffset(x2 - x1, curvature), y1];
    case Position.Top:
      return [x1, y1 - controlOffset(y1 - y2, curvature)];
    case Position.Bottom:
      break;
  }
  return [x1, y1 + controlOffset(y2 - y1, curvature)];
}

/**
 * A curve that leaves the source and arrives at the target in the direction of their handles. The default edge.
 *
 * @example
 * const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition })
 */
export function getBezierPath({
  sourceX,
  sourceY,
  sourcePosition = Position.Bottom,
  targetX,
  targetY,
  targetPosition = Position.Top,
  curvature = 0.25,
}: PathParams & { curvature?: number }): PathResult {
  const [sourceControlX, sourceControlY] = controlWithCurvature(
    sourcePosition,
    sourceX,
    sourceY,
    targetX,
    targetY,
    curvature
  );
  const [targetControlX, targetControlY] = controlWithCurvature(
    targetPosition,
    targetX,
    targetY,
    sourceX,
    sourceY,
    curvature
  );
  const [labelX, labelY, offsetX, offsetY] = bezierCenter(
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourceControlX,
    sourceControlY,
    targetControlX,
    targetControlY
  );
  return [
    `M${sourceX},${sourceY} C${sourceControlX},${sourceControlY} ${targetControlX},${targetControlY} ${targetX},${targetY}`,
    labelX,
    labelY,
    offsetX,
    offsetY,
  ];
}

const simpleControl = (
  position: Position,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): [number, number] =>
  position === Position.Left || position === Position.Right
    ? [0.5 * (x1 + x2), y1]
    : [x1, 0.5 * (y1 + y2)];

/** A curve whose control points are halfway between the two ends. */
export function getSimpleBezierPath({
  sourceX,
  sourceY,
  sourcePosition = Position.Bottom,
  targetX,
  targetY,
  targetPosition = Position.Top,
}: PathParams): PathResult {
  const [sourceControlX, sourceControlY] = simpleControl(
    sourcePosition,
    sourceX,
    sourceY,
    targetX,
    targetY
  );
  const [targetControlX, targetControlY] = simpleControl(
    targetPosition,
    targetX,
    targetY,
    sourceX,
    sourceY
  );
  const [labelX, labelY, offsetX, offsetY] = bezierCenter(
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourceControlX,
    sourceControlY,
    targetControlX,
    targetControlY
  );
  return [
    `M${sourceX},${sourceY} C${sourceControlX},${sourceControlY} ${targetControlX},${targetControlY} ${targetX},${targetY}`,
    labelX,
    labelY,
    offsetX,
    offsetY,
  ];
}

type Point = { x: number; y: number };
type Axis = 'x' | 'y';

const handleDirections: Record<Position, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

const directionTo = (
  source: Point,
  sourcePosition: Position,
  target: Point
): Point =>
  sourcePosition === Position.Left || sourcePosition === Position.Right
    ? { x: source.x < target.x ? 1 : -1, y: 0 }
    : { x: 0, y: source.y < target.y ? 1 : -1 };

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

/**
 * The corners of a path of horizontal and vertical segments from the source to the target.
 * Both ends first move `offset` away from their handle, so the path never runs through the node.
 */
function stepPoints(
  source: Point,
  sourcePosition: Position,
  target: Point,
  targetPosition: Position,
  center: Partial<Point>,
  offset: number
): [
  points: Point[],
  centerX: number,
  centerY: number,
  offsetX: number,
  offsetY: number,
] {
  const sourceDir = handleDirections[sourcePosition];
  const targetDir = handleDirections[targetPosition];
  const sourceGapped = {
    x: source.x + sourceDir.x * offset,
    y: source.y + sourceDir.y * offset,
  };
  const targetGapped = {
    x: target.x + targetDir.x * offset,
    y: target.y + targetDir.y * offset,
  };
  const direction = directionTo(sourceGapped, sourcePosition, targetGapped);
  const axis: Axis = direction.x !== 0 ? 'x' : 'y';
  const currentDirection = direction[axis];

  let points: Point[];
  let centerX: number;
  let centerY: number;
  const sourceGapOffset = { x: 0, y: 0 };
  const targetGapOffset = { x: 0, y: 0 };
  const [defaultCenterX, defaultCenterY, defaultOffsetX, defaultOffsetY] =
    getEdgeCenter({
      sourceX: source.x,
      sourceY: source.y,
      targetX: target.x,
      targetY: target.y,
    });

  if (sourceDir[axis] * targetDir[axis] === -1) {
    // The handles face each other (or away from each other): one segment in the middle joins them.
    centerX = center.x ?? defaultCenterX;
    centerY = center.y ?? defaultCenterY;
    const verticalSplit = [
      { x: centerX, y: sourceGapped.y },
      { x: centerX, y: targetGapped.y },
    ];
    const horizontalSplit = [
      { x: sourceGapped.x, y: centerY },
      { x: targetGapped.x, y: centerY },
    ];
    if (sourceDir[axis] === currentDirection) {
      points = axis === 'x' ? verticalSplit : horizontalSplit;
    } else {
      points = axis === 'x' ? horizontalSplit : verticalSplit;
    }
  } else {
    // The handles are on the same side or at a right angle: one corner joins them.
    const sourceTarget = [{ x: sourceGapped.x, y: targetGapped.y }];
    const targetSource = [{ x: targetGapped.x, y: sourceGapped.y }];
    if (axis === 'x') {
      points = sourceDir.x === currentDirection ? targetSource : sourceTarget;
    } else {
      points = sourceDir.y === currentDirection ? sourceTarget : targetSource;
    }

    if (sourcePosition === targetPosition) {
      const difference = Math.abs(source[axis] - target[axis]);
      // The ends are closer than the gap: shorten it so the path does not double back.
      if (difference <= offset) {
        const gapOffset = Math.min(offset - 1, offset - difference);
        if (sourceDir[axis] === currentDirection) {
          sourceGapOffset[axis] =
            (sourceGapped[axis] > source[axis] ? -1 : 1) * gapOffset;
        } else {
          targetGapOffset[axis] =
            (targetGapped[axis] > target[axis] ? -1 : 1) * gapOffset;
        }
      }
    }

    if (sourcePosition !== targetPosition) {
      const oppositeAxis: Axis = axis === 'x' ? 'y' : 'x';
      const isSameDirection = sourceDir[axis] === targetDir[oppositeAxis];
      const sourceGreater =
        sourceGapped[oppositeAxis] > targetGapped[oppositeAxis];
      const sourceLess =
        sourceGapped[oppositeAxis] < targetGapped[oppositeAxis];
      const flip =
        (sourceDir[axis] === 1 &&
          ((!isSameDirection && sourceGreater) ||
            (isSameDirection && sourceLess))) ||
        (sourceDir[axis] !== 1 &&
          ((!isSameDirection && sourceLess) ||
            (isSameDirection && sourceGreater)));
      if (flip) {
        points = axis === 'x' ? sourceTarget : targetSource;
      }
    }

    const corner = points[0];
    const sourceGapPoint = {
      x: sourceGapped.x + sourceGapOffset.x,
      y: sourceGapped.y + sourceGapOffset.y,
    };
    const targetGapPoint = {
      x: targetGapped.x + targetGapOffset.x,
      y: targetGapped.y + targetGapOffset.y,
    };
    const maxXDistance = Math.max(
      Math.abs(sourceGapPoint.x - corner.x),
      Math.abs(targetGapPoint.x - corner.x)
    );
    const maxYDistance = Math.max(
      Math.abs(sourceGapPoint.y - corner.y),
      Math.abs(targetGapPoint.y - corner.y)
    );
    // The label goes on the longer segment.
    if (maxXDistance >= maxYDistance) {
      centerX = (sourceGapPoint.x + targetGapPoint.x) / 2;
      centerY = corner.y;
    } else {
      centerX = corner.x;
      centerY = (sourceGapPoint.y + targetGapPoint.y) / 2;
    }
  }

  return [
    [
      source,
      {
        x: sourceGapped.x + sourceGapOffset.x,
        y: sourceGapped.y + sourceGapOffset.y,
      },
      ...points,
      {
        x: targetGapped.x + targetGapOffset.x,
        y: targetGapped.y + targetGapOffset.y,
      },
      target,
    ],
    centerX,
    centerY,
    defaultOffsetX,
    defaultOffsetY,
  ];
}

/** The path through corner `b`, rounded by at most `size` and at most half of the segments it joins. */
function bend(a: Point, b: Point, c: Point, size: number): string {
  const bendSize = Math.min(distance(a, b) / 2, distance(b, c) / 2, size);
  const { x, y } = b;
  // no corner: the three points are on a line
  if ((a.x === x && x === c.x) || (a.y === y && y === c.y)) {
    return `L${x} ${y}`;
  }
  if (a.y === y) {
    const xDirection = a.x < c.x ? -1 : 1;
    const yDirection = a.y < c.y ? 1 : -1;
    return `L ${x + bendSize * xDirection},${y}Q ${x},${y} ${x},${y + bendSize * yDirection}`;
  }
  const xDirection = a.x < c.x ? 1 : -1;
  const yDirection = a.y < c.y ? -1 : 1;
  return `L ${x},${y + bendSize * yDirection}Q ${x},${y} ${x + bendSize * xDirection},${y}`;
}

/**
 * Horizontal and vertical segments with rounded corners. `borderRadius: 0` gives the step edge.
 *
 * @example
 * const [path] = getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 8 })
 */
export function getSmoothStepPath({
  sourceX,
  sourceY,
  sourcePosition = Position.Bottom,
  targetX,
  targetY,
  targetPosition = Position.Top,
  borderRadius = 5,
  centerX,
  centerY,
  offset = 20,
}: PathParams & {
  borderRadius?: number;
  centerX?: number;
  centerY?: number;
  offset?: number;
}): PathResult {
  const [points, labelX, labelY, offsetX, offsetY] = stepPoints(
    { x: sourceX, y: sourceY },
    sourcePosition,
    { x: targetX, y: targetY },
    targetPosition,
    {
      ...(centerX === undefined ? {} : { x: centerX }),
      ...(centerY === undefined ? {} : { y: centerY }),
    },
    offset
  );
  let path = '';
  for (const [index, point] of points.entries()) {
    path +=
      index > 0 && index < points.length - 1
        ? bend(points[index - 1], point, points[index + 1], borderRadius)
        : `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`;
  }
  return [path, labelX, labelY, offsetX, offsetY];
}
