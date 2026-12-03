import type { Meta, StoryObj } from '@storybook/html-vite';
import { useState } from 'hono/jsx';
import { expect, waitFor } from 'storybook/test';
import {
  Background,
  BackgroundVariant,
  ControlButton,
  Controls,
  EdgeText,
  Flow,
  MiniMap,
  MiniMapNode,
  Panel,
  SmoothStepEdge,
  ViewportPortal,
  getStraightPath,
  useFlow,
} from '../src';
import type { Edge, EdgeProps, MiniMapNodeProps, Node } from '../src';
import { mount } from './mount';
import { sampleEdges, sampleNodes } from './sample';

const meta = { title: 'Components' } satisfies Meta;

export default meta;
type Story = StoryObj;

const panelStyle = {
  padding: '6px 10px',
  background: '#fff',
  border: '1px solid #ddd',
  borderRadius: '4px',
  fontSize: '12px',
};

const MoreControls = ({
  miniMap,
  onToggleMiniMap,
}: {
  miniMap: boolean;
  onToggleMiniMap: () => void;
}) => {
  const { addNodes, getNodes } = useFlow();
  return (
    <Controls>
      <ControlButton
        title="Add a node"
        aria-label="Add a node"
        onClick={() => {
          const id = `added-${getNodes().length}`;
          addNodes({
            id,
            position: { x: -240, y: 40 * getNodes().length - 120 },
            data: { label: id },
          });
        }}
      >
        +
      </ControlButton>
      <ControlButton
        title="Show or hide the mini map"
        aria-label="Show or hide the mini map"
        aria-pressed={miniMap ? 'true' : 'false'}
        onClick={onToggleMiniMap}
      >
        M
      </ControlButton>
    </Controls>
  );
};

const CustomControlsFlow = () => {
  const [miniMap, setMiniMap] = useState(true);
  return (
    <Flow defaultNodes={sampleNodes} defaultEdges={sampleEdges} fitView>
      <Background />
      <MoreControls
        miniMap={miniMap}
        onToggleMiniMap={() => {
          setMiniMap((shown) => !shown);
        }}
      />
      {miniMap ? <MiniMap /> : null}
    </Flow>
  );
};

/**
 * `ControlButton`s inside `Controls` sit under the built-in buttons and look
 * like them. These two add a node and show or hide the mini map.
 */
export const CustomControls: Story = {
  render: () => mount(<CustomControlsFlow />),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('Add a node'));
    await expect(await canvas.findByText('added-4')).toBeInTheDocument();
    await userEvent.click(canvas.getByLabelText('Show or hide the mini map'));
    await waitFor(() =>
      expect(
        canvas.getByLabelText('Show or hide the mini map')
      ).toHaveAttribute('aria-pressed', 'false')
    );
  },
};

const typeColors: Record<string, string> = {
  input: '#0ea5e9',
  output: '#f97316',
  default: '#a3a3a3',
};

// A node of the map drawn as a circle: the props give its box in the map.
const CircleNode = ({
  x,
  y,
  width,
  height,
  color,
  selected,
}: MiniMapNodeProps) => (
  <circle
    cx={x + width / 2}
    cy={y + height / 2}
    r={Math.min(width, height) / 2}
    fill={color}
    stroke={selected ? '#111' : 'none'}
    stroke-width={8}
  />
);

const mapNodes: Node[] = Array.from({ length: 12 }, (_, index) => {
  const types = ['input', 'default', 'output'];
  return {
    id: `${index}`,
    type: types[index % 3],
    position: { x: (index % 4) * 200, y: Math.floor(index / 4) * 120 },
    data: { label: `Node ${index}` },
  };
});

/**
 * `nodeColor` colors the nodes of the mini map by their type, and
 * `nodeComponent` draws each as a circle instead of the default
 * `MiniMapNode` rectangle (the second map). Select a node to see it marked.
 */
export const MiniMapNodes: Story = {
  render: () =>
    mount(
      <Flow defaultNodes={mapNodes} defaultEdges={[]} fitView>
        <Background />
        <MiniMap
          position="bottom-left"
          pannable
          zoomable
          nodeColor={(node) => typeColors[node.type ?? 'default'] ?? '#a3a3a3'}
          nodeComponent={MiniMapNode}
          ariaLabel="Mini map with rectangles"
        />
        <MiniMap
          pannable
          zoomable
          nodeColor={(node) => typeColors[node.type ?? 'default'] ?? '#a3a3a3'}
          nodeComponent={CircleNode}
          maskColor="rgba(15, 23, 42, 0.15)"
          ariaLabel="Mini map with circles"
        />
      </Flow>
    ),
};

const zones = [
  {
    label: 'Ingest',
    x: -180,
    y: -40,
    width: 500,
    height: 90,
    color: '#e0f2fe',
  },
  { label: 'Work', x: -180, y: 80, width: 500, height: 100, color: '#fef3c7' },
  {
    label: 'Publish',
    x: -180,
    y: 200,
    width: 500,
    height: 90,
    color: '#dcfce7',
  },
];

/**
 * What `ViewportPortal` renders sits in the viewport, in the coordinates of
 * the flow: these zones pan and zoom with the nodes, behind them.
 */
export const ViewportAnnotations: Story = {
  render: () =>
    mount(
      <Flow defaultNodes={sampleNodes} defaultEdges={sampleEdges} fitView>
        <Background variant={BackgroundVariant.Cross} />
        <ViewportPortal>
          {zones.map((zone) => (
            <div
              key={zone.label}
              style={{
                position: 'absolute',
                transform: `translate(${zone.x}px, ${zone.y}px)`,
                width: `${zone.width}px`,
                height: `${zone.height}px`,
                background: zone.color,
                borderRadius: '8px',
                padding: '4px 8px',
                boxSizing: 'border-box',
                fontSize: '11px',
                color: '#444',
                // behind the nodes, and the clicks go through to the pane
                zIndex: '-1',
                pointerEvents: 'none',
              }}
            >
              {zone.label}
            </div>
          ))}
        </ViewportPortal>
        <Controls />
      </Flow>
    ),
};

type WeightEdge = Edge<{ weight: number }, 'weight'>;

// A straight line with its label drawn in SVG by `EdgeText`, not as HTML.
const WeightEdgeView = ({
  data,
  markerEnd,
  style,
  ...props
}: EdgeProps<WeightEdge>) => {
  const [path, labelX, labelY] = getStraightPath(props);
  const weight = data?.weight ?? 0;
  return (
    <>
      <path
        d={path}
        fill="none"
        stroke="#64748b"
        stroke-width={1 + weight}
        marker-end={markerEnd}
        style={style}
      />
      <EdgeText
        x={labelX}
        y={labelY}
        label={`${weight}`}
        labelStyle={{ fontWeight: '600' }}
        labelBgStyle={{ fill: '#fef9c3' }}
        labelBgPadding={[4, 2]}
        labelBgBorderRadius={4}
      />
    </>
  );
};

// A built-in edge component, given other props: a dashed, rounded smoothstep.
const DashedEdge = (props: EdgeProps) => (
  <SmoothStepEdge
    {...props}
    pathOptions={{ borderRadius: 24 }}
    style={{ strokeDasharray: '6 4', stroke: '#8b5cf6' }}
  />
);

const edgeTypes = { weight: WeightEdgeView, dashed: DashedEdge };

const pieceNodes: Node[] = [
  { id: 'a', type: 'input', position: { x: 0, y: 0 }, data: { label: 'A' } },
  { id: 'b', position: { x: -160, y: 160 }, data: { label: 'B' } },
  { id: 'c', position: { x: 160, y: 160 }, data: { label: 'C' } },
  { id: 'd', type: 'output', position: { x: 0, y: 320 }, data: { label: 'D' } },
];
const pieceEdges: Edge[] = [
  { id: 'a-b', source: 'a', target: 'b', type: 'weight', data: { weight: 1 } },
  { id: 'a-c', source: 'a', target: 'c', type: 'weight', data: { weight: 4 } },
  { id: 'b-d', source: 'b', target: 'd', type: 'dashed', label: 'dashed' },
  { id: 'c-d', source: 'c', target: 'd', type: 'dashed' },
];

/**
 * Custom edges built from the pieces the library exports: `EdgeText` for an
 * SVG label on a path of your own, and a built-in edge such as
 * `SmoothStepEdge` rendered with other options.
 */
export const EdgePieces: Story = {
  render: () =>
    mount(
      <Flow
        defaultNodes={pieceNodes}
        defaultEdges={pieceEdges}
        edgeTypes={edgeTypes}
        fitView
      >
        <Background />
        <Panel position="top-left" style={panelStyle}>
          Line width and label: the weight in the edge&apos;s data.
        </Panel>
      </Flow>
    ),
};
