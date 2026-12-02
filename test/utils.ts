import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Child } from 'hono/jsx';
import { createRoot } from 'hono/jsx/dom/client';

export const sleep = (ms = 0) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Calls `assertion` until it stops throwing, and returns what it returned.
 * `hono/jsx/dom` applies state changes a moment after they are made, so what
 * follows an event is waited for, not expected at once.
 */
export const waitFor = async <Result>(
  assertion: () => Result | Promise<Result>,
  timeout = 1000
): Promise<Result> => {
  const start = Date.now();
  for (;;) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- one try after the other is the point
      return await assertion();
    } catch (error) {
      if (Date.now() - start >= timeout) {
        throw error;
      }
      // oxlint-disable-next-line no-await-in-loop -- see above
      await sleep(5);
    }
  }
};

/** Renders into a new element of the page and returns that element. */
export const mount = (node: Child): HTMLElement => {
  const container = document.createElement('div');
  document.body.append(container);
  createRoot(container).render(node);
  return container;
};

/** Renders the way a Hono app does, on the server. */
export const renderHtml = async (node: Parameters<Context['html']>[0]) => {
  const app = new Hono().get('/', (c) => c.html(node));
  const response = await app.request('/');
  return response.text();
};

/** The value, or a failed test naming what was missing. */
export const must = <T>(value: T | null | undefined, what: string): T => {
  if (value === null || value === undefined) {
    throw new Error(`Expected ${what}`);
  }
  return value;
};

/** The element a selector finds. An SVG element is typed as HTML too: what the tests read, both have. */
export const query = (root: ParentNode, selector: string) =>
  must(root.querySelector<HTMLElement>(selector), `an element for ${selector}`);

export const queryAll = (root: ParentNode, selector: string) => [
  ...root.querySelectorAll<HTMLElement>(selector),
];
