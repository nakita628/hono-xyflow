import type { Meta, StoryObj } from '@storybook/html-vite';
import { Background, BackgroundVariant, Controls, Flow, MiniMap } from '../src';
import type { ColorMode } from '../src';
import { mount } from './mount';
import { sampleEdges, sampleNodes } from './sample';

const meta = { title: 'Styling' } satisfies Meta;

export default meta;

type Theme = {
  colorMode: ColorMode;
  nodeBackground: string;
  nodeColor: string;
  nodeBorderRadius: number;
  edgeStroke: string;
  edgeStrokeWidth: number;
  backgroundColor: string;
  patternColor: string;
  variant: BackgroundVariant;
};

/**
 * The look is in `--xy-*` CSS variables: set them on the flow or on anything
 * above it. The controls change a few of them.
 */
export const Variables: StoryObj<Theme> = {
  argTypes: {
    colorMode: {
      control: 'inline-radio',
      options: ['light', 'dark', 'system'],
    },
    nodeBackground: { control: 'color' },
    nodeColor: { control: 'color' },
    edgeStroke: { control: 'color' },
    backgroundColor: { control: 'color' },
    patternColor: { control: 'color' },
    nodeBorderRadius: { control: { type: 'range', min: 0, max: 24 } },
    edgeStrokeWidth: { control: { type: 'range', min: 1, max: 6 } },
    variant: {
      control: 'inline-radio',
      options: Object.values(BackgroundVariant),
    },
  },
  args: {
    colorMode: 'light',
    nodeBackground: '#fef3c7',
    nodeColor: '#78350f',
    nodeBorderRadius: 12,
    edgeStroke: '#d97706',
    edgeStrokeWidth: 2,
    backgroundColor: '#fffbeb',
    patternColor: '#fcd34d',
    variant: BackgroundVariant.Dots,
  },
  render: (args) =>
    mount(
      <Flow
        defaultNodes={sampleNodes}
        defaultEdges={sampleEdges}
        colorMode={args.colorMode}
        defaultMarkerColor={args.edgeStroke}
        style={{
          '--xy-node-background-color': args.nodeBackground,
          '--xy-node-color': args.nodeColor,
          '--xy-node-border-radius': `${args.nodeBorderRadius}px`,
          '--xy-edge-stroke': args.edgeStroke,
          '--xy-edge-stroke-width': `${args.edgeStrokeWidth}`,
          '--xy-background-color': args.backgroundColor,
          '--xy-background-pattern-color': args.patternColor,
        }}
        fitView
      >
        <Background variant={args.variant} />
        <Controls />
        <MiniMap />
      </Flow>
    ),
};

const half = { flex: '1', position: 'relative' as const };

/** `colorMode` sets the color scheme of one flow: here two flows side by side. */
export const ColorModes: StoryObj = {
  render: () =>
    mount(
      <div style={{ display: 'flex', width: '100%', height: '100%' }}>
        <div style={half}>
          <Flow
            id="light"
            defaultNodes={sampleNodes}
            defaultEdges={sampleEdges}
            colorMode="light"
            fitView
          >
            <Background />
            <Controls />
            <MiniMap />
          </Flow>
        </div>
        <div style={half}>
          <Flow
            id="dark"
            defaultNodes={sampleNodes}
            defaultEdges={sampleEdges}
            colorMode="dark"
            fitView
          >
            <Background />
            <Controls />
            <MiniMap />
          </Flow>
        </div>
      </div>
    ),
};

const classNodes = sampleNodes.map((node, index) => ({
  ...node,
  className: index % 2 === 0 ? 'pill' : 'card',
}));
const classEdges = sampleEdges.map((edge) => ({ ...edge, className: 'thick' }));
const classStyles = `
  .pill { border-radius: 999px; background: #e0f2fe; border-color: #0284c7; }
  .card { border-radius: 2px; background: #f5f5f4; box-shadow: 4px 4px 0 #57534e; }
  .thick .react-flow__edge-path { stroke-width: 3; stroke: #0284c7; }
`;

/**
 * `className` on a node or an edge, and plain CSS. The styles of the package
 * are in the cascade layer `components`, so CSS outside a layer wins.
 */
export const ClassNames: StoryObj = {
  render: () =>
    mount(
      <div style={{ width: '100%', height: '100%' }}>
        <style>{classStyles}</style>
        <Flow defaultNodes={classNodes} defaultEdges={classEdges} fitView>
          <Background variant={BackgroundVariant.Lines} />
        </Flow>
      </div>
    ),
};

/**
 * `ariaLabelConfig` replaces the texts that screen readers say, those of
 * `Controls` and `MiniMap` included. Tab to a node, then use the arrow keys.
 */
export const Accessibility: StoryObj = {
  render: () =>
    mount(
      <Flow
        defaultNodes={sampleNodes}
        defaultEdges={sampleEdges}
        ariaLabelConfig={{
          'controls.zoomIn.ariaLabel': 'Closer',
          'controls.zoomOut.ariaLabel': 'Further',
          'controls.fitView.ariaLabel': 'Show everything',
          'minimap.ariaLabel': 'Overview',
        }}
        fitView
      >
        <Background />
        <Controls />
        <MiniMap />
      </Flow>
    ),
};
