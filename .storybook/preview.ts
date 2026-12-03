import type { Preview } from '@storybook/html-vite';

const preview: Preview = {
  // Every file of stories gets a Docs page: its stories with their comments.
  tags: ['autodocs'],
  parameters: {
    // a flow fills its parent: the stories give it the whole canvas
    layout: 'fullscreen',
    controls: {
      matchers: {
        color: /(background|color|primary|secondary)$/iu,
      },
    },
    docs: {
      // Each story of a Docs page runs in a frame of its own, as on its own page:
      // a flow fills the frame, and its keyboard shortcuts stay in it.
      story: { inline: false, height: '420px' },
      toc: true,
    },
    a11y: {
      // The checks run on every story; a violation shows in the Accessibility panel.
      test: 'todo',
    },
  },
};

export default preview;
