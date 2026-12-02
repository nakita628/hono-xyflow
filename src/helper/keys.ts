/**
 * A key, or keys, to watch: `'Shift'`, `['Backspace', 'Delete']`, and with `+` a combination, `'Control+a'`.
 * A name is compared with `event.key`, and with `event.code` when it is one (`'Space'`, `'KeyA'`).
 */
export type KeyCode = string | string[];

export const isMacOs = () =>
  typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac');

const inputTags = new Set(['INPUT', 'SELECT', 'TEXTAREA']);

/** Whether the event comes from a field: typing in it must not delete or move anything. */
export function isInputDOMNode(event: Event): boolean {
  const target = event.composedPath()[0] ?? event.target;
  if (!(target instanceof Element)) {
    return false;
  }
  return (
    inputTags.has(target.nodeName) ||
    target.hasAttribute('contenteditable') ||
    target.closest('.nokey') !== null
  );
}

export type KeyPressOptions = {
  /** Where the keys are listened to. @default document */
  target?: EventTarget | null;
  /** Whether a key pressed with a modifier counts while a field has the focus. @default true */
  actInsideInputWithModifier?: boolean;
  /** @default true */
  preventDefault?: boolean;
};

/** The combinations to watch, each a list of keys, and all their keys. */
const parse = (keyCode: KeyCode | null): [string[][], string[]] => {
  if (keyCode === null) {
    return [[], []];
  }
  const combinations = (Array.isArray(keyCode) ? keyCode : [keyCode])
    .filter((code) => typeof code === 'string')
    // 'a+b' is the two keys; 'a++' is `a` and `+`
    .map((code) =>
      code.replaceAll('+', '\n').replace('\n\n', '\n+').split('\n')
    );
  return [combinations, combinations.flat()];
};

/** A key is watched by its code when the code is what was asked for, by its name otherwise. */
const nameOf = (event: KeyboardEvent, watched: string[]) =>
  watched.includes(event.code) ? event.code : event.key;

/**
 * Tells when the keys are pressed and released. The key code is read on every event, so it can change.
 * Returns what stops listening.
 */
export function watchKeyPress(
  getKeyCode: () => KeyCode | null,
  options: KeyPressOptions,
  onChange: (pressed: boolean) => void
): () => void {
  if (typeof document === 'undefined') {
    return () => undefined;
  }
  const target = options.target ?? document;
  const actInsideInputWithModifier = options.actInsideInputWithModifier ?? true;
  const pressedKeys = new Set<string>();
  let pressed = false;
  const change = (next: boolean) => {
    if (next !== pressed) {
      pressed = next;
      onChange(next);
    }
  };
  const matches = (combinations: string[][], isUp: boolean) =>
    combinations
      // on the way up the released key is still in the set, with whatever else is held
      .filter((keys) => isUp || keys.length === pressedKeys.size)
      .some((keys) => keys.every((key) => pressedKeys.has(key)));

  const onDown = (event: Event) => {
    if (!(event instanceof KeyboardEvent)) {
      return;
    }
    const [combinations, watched] = parse(getKeyCode());
    if (combinations.length === 0) {
      return;
    }
    const modifier =
      event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
    if ((!modifier || !actInsideInputWithModifier) && isInputDOMNode(event)) {
      return;
    }
    pressedKeys.add(nameOf(event, watched));
    if (matches(combinations, false)) {
      const element = event.composedPath()[0] ?? event.target;
      const interactive =
        element instanceof Element &&
        (element.nodeName === 'BUTTON' || element.nodeName === 'A');
      if (options.preventDefault !== false && (modifier || !interactive)) {
        event.preventDefault();
      }
      change(true);
    }
  };
  const onUp = (event: Event) => {
    if (!(event instanceof KeyboardEvent)) {
      return;
    }
    const [combinations, watched] = parse(getKeyCode());
    if (matches(combinations, true)) {
      change(false);
      pressedKeys.clear();
    } else {
      pressedKeys.delete(nameOf(event, watched));
    }
    // while Cmd is held, macOS reports no keyup for the other keys
    if (event.key === 'Meta') {
      pressedKeys.clear();
    }
  };
  const reset = () => {
    pressedKeys.clear();
    change(false);
  };

  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  globalThis.addEventListener('blur', reset);
  globalThis.addEventListener('contextmenu', reset);
  return () => {
    target.removeEventListener('keydown', onDown);
    target.removeEventListener('keyup', onUp);
    globalThis.removeEventListener('blur', reset);
    globalThis.removeEventListener('contextmenu', reset);
  };
}
