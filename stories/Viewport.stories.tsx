import type { Meta, StoryObj } from '@storybook/html-vite';
import { useCallback, useState } from 'hono/jsx';
import {
  Background,
  Controls,
  Flow,
  FlowProvider,
  MiniMap,
  Panel,
  useFlow,
  useOnViewportChange,
  useViewport,
} from '../src';
import type { Node, Viewport } from '../src';
import { mount } from './mount';
import { sampleEdges, sampleNodes } from './sample';

type Args = { duration: number };

const meta = {
  title: 'Viewport',
  argTypes: {
    duration: { control: { type: 'range', min: 0, max: 2000, step: 100 } },
  },
  args: { duration: 600 },
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<Args>;

const ViewportReadout = () => {
  const { x, y, zoom } = useViewport();
  return (
    <Panel position="top-right">
      <code>
        x {Math.round(x)} · y {Math.round(y)} · zoom {zoom.toFixed(2)}
      </code>
    </Panel>
  );
};

const NavigationButtons = ({ duration }: Args) => {
  const flow = useFlow();
  const [moves, setMoves] = useState(0);
  useOnViewportChange({
    onEnd: useCallback(() => {
      setMoves((n) => n + 1);
    }, []),
  });
  const focus = (id: string) => {
    void flow.fitView({ nodes: [{ id }], duration, maxZoom: 2 });
  };
  return (
    <Panel position="top-left">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
        {sampleNodes.map((node) => (
          <button
            key={node.id}
            type="button"
            onClick={() => {
              focus(node.id);
            }}
          >
            {node.id}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            void flow.fitView({ duration });
          }}
        >
          Fit all
        </button>
        <button
          type="button"
          onClick={() => {
            void flow.setCenter(0, 0, { zoom: 1, duration });
          }}
        >
          Center on 0, 0
        </button>
        <button
          type="button"
          onClick={() => {
            void flow.setViewport(
              { x: 40, y: 40, zoom: 0.5 },
              { duration, interpolate: 'linear' }
            );
          }}
        >
          Linear to 50%
        </button>
      </div>
      <div style={{ marginTop: '4px' }}>Moves finished: {moves}</div>
    </Panel>
  );
};

/**
 * `fitView`, `setCenter` and `setViewport` with a `duration` animate the
 * move; `useViewport` reads where the view is, `useOnViewportChange` tells
 * when it stops.
 */
export const Navigation: Story = {
  render: (args) =>
    mount(
      <Flow defaultNodes={sampleNodes} defaultEdges={sampleEdges} fitView>
        <Background />
        <Controls />
        <MiniMap pannable zoomable />
        <NavigationButtons {...args} />
        <ViewportReadout />
      </Flow>
    ),
};

const boundsNodes: Node[] = [
  {
    id: 'area',
    type: 'group',
    position: { x: 0, y: 0 },
    data: {},
    width: 600,
    height: 400,
    draggable: false,
    selectable: false,
    style: { borderStyle: 'dashed' },
  },
  { id: 'a', position: { x: 40, y: 40 }, data: { label: 'Kept inside' } },
  {
    id: 'b',
    position: { x: 400, y: 300 },
    data: { label: 'Me too' },
  },
];

/**
 * `nodeExtent` keeps the nodes inside the dashed area, `translateExtent`
 * keeps the view from leaving it, and `minZoom` / `maxZoom` bound the zoom.
 */
export const Bounds: Story = {
  render: () =>
    mount(
      <Flow
        defaultNodes={boundsNodes}
        nodeExtent={[
          [0, 0],
          [600, 400],
        ]}
        translateExtent={[
          [-100, -100],
          [700, 500],
        ]}
        minZoom={0.75}
        maxZoom={2}
        fitView
      >
        <Background />
        <Controls />
      </Flow>
    ),
};

const ControlledFlow = () => {
  const [viewport, setViewport] = useState<Viewport>({ x: 80, y: 80, zoom: 1 });
  return (
    <Flow
      defaultNodes={sampleNodes}
      defaultEdges={sampleEdges}
      viewport={viewport}
      onViewportChange={setViewport}
    >
      <Background />
      <Panel position="top-left">
        <label>
          Zoom{' '}
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.05}
            value={viewport.zoom}
            onInput={(event) => {
              if (event.target instanceof HTMLInputElement) {
                setViewport({ ...viewport, zoom: Number(event.target.value) });
              }
            }}
          />
        </label>{' '}
        <button
          type="button"
          onClick={() => {
            setViewport({ x: 80, y: 80, zoom: 1 });
          }}
        >
          Reset
        </button>
      </Panel>
    </Flow>
  );
};

/** The viewport kept in your own state, with `viewport` and `onViewportChange`. */
export const Controlled: Story = {
  render: () => mount(<ControlledFlow />),
};

const SaveRestoreButtons = () => {
  const flow = useFlow();
  const [saved, setSaved] = useState<ReturnType<typeof flow.toObject>>();
  return (
    <Panel position="top-left">
      <div style={{ display: 'flex', gap: '4px' }}>
        <button
          type="button"
          onClick={() => {
            setSaved(flow.toObject());
          }}
        >
          Save
        </button>
        <button
          type="button"
          disabled={saved === undefined}
          onClick={() => {
            if (saved) {
              flow.setNodes(saved.nodes);
              flow.setEdges(saved.edges);
              void flow.setViewport(saved.viewport, { duration: 400 });
            }
          }}
        >
          Restore
        </button>
      </div>
      <div style={{ marginTop: '4px', fontSize: '12px' }}>
        {saved
          ? `Saved ${saved.nodes.length} nodes at zoom ${saved.viewport.zoom.toFixed(2)}`
          : 'Move things around, save, move again, restore.'}
      </div>
    </Panel>
  );
};

/** `toObject()` is what to save: the nodes, the edges and the viewport. */
export const SaveAndRestore: Story = {
  render: () =>
    mount(
      <FlowProvider>
        <Flow defaultNodes={sampleNodes} defaultEdges={sampleEdges} fitView>
          <Background />
          <SaveRestoreButtons />
        </Flow>
      </FlowProvider>
    ),
};
