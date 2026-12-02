import type { Child } from 'hono/jsx';
import { createRoot } from 'hono/jsx/dom/client';
import type { Root } from 'hono/jsx/dom/client';

let current: Root | undefined;

/**
 * Storybook's HTML renderer expects a DOM node, so render the hono/jsx tree
 * into a fresh element with hono/jsx/dom and hand that element back.
 * A flow fills its parent: the element takes the whole canvas.
 */
export const mount = (node: Child): HTMLElement => {
  // Only one story is on screen at a time: drop the previous tree
  current?.unmount();

  const el = document.createElement('div');
  el.style.width = '100%';
  el.style.height = '100vh';
  el.style.fontFamily = 'system-ui, sans-serif';
  current = createRoot(el);
  current.render(node);
  return el;
};
