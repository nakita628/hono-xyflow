import { MarkerType } from '../src';
import type { Edge, Node } from '../src';

/** A small flow most stories start from: one start, two steps, one end. */
export const sampleNodes: Node[] = [
  {
    id: 'start',
    type: 'input',
    position: { x: 0, y: 0 },
    data: { label: 'Start' },
  },
  { id: 'fetch', position: { x: -120, y: 110 }, data: { label: 'Fetch' } },
  { id: 'parse', position: { x: 120, y: 110 }, data: { label: 'Parse' } },
  {
    id: 'end',
    type: 'output',
    position: { x: 0, y: 230 },
    data: { label: 'End' },
  },
];

export const sampleEdges: Edge[] = [
  { id: 'start-fetch', source: 'start', target: 'fetch', animated: true },
  { id: 'start-parse', source: 'start', target: 'parse' },
  {
    id: 'fetch-end',
    source: 'fetch',
    target: 'end',
    markerEnd: { type: MarkerType.ArrowClosed },
  },
  { id: 'parse-end', source: 'parse', target: 'end', label: 'done' },
];
