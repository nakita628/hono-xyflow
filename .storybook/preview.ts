import type { Preview } from '@storybook/html-vite';

const preview: Preview = {
  parameters: {
    // a flow fills its parent: the stories give it the whole canvas
    layout: 'fullscreen',
    controls: {
      matchers: {
        color: /(background|color|primary|secondary)$/iu,
      },
    },
  },
};

export default preview;
