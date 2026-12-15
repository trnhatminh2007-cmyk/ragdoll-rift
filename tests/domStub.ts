/**
 * Minimal DOM stub for the Week 9 overlay unit tests.
 *
 * `vitest` runs in the node environment (no jsdom dependency), so the three
 * DOM overlays are exercised against this tiny, purpose-built fake instead of
 * adding a browser stack. It implements only what HomeHub/Pause/Settings use:
 * createElement, style/cssText, classList, append/appendChild/replaceChildren,
 * textContent, attributes and event listeners.
 */

type Listener = (event: Record<string, unknown>) => void;

export interface FakeElement {
  tagName: string;
  children: FakeElement[];
  parent: FakeElement | null;
  style: Record<string, string>;
  className: string;
  textContent: string;
  attributes: Map<string, string>;
  classList: {
    add(...names: string[]): void;
    contains(name: string): boolean;
  };
  appendChild<T extends FakeElement>(child: T): T;
  append(...items: (FakeElement | string)[]): void;
  replaceChildren(...items: FakeElement[]): void;
  remove(): void;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
  addEventListener(type: string, listener: Listener): void;
  removeEventListener(type: string, listener: Listener): void;
  fire(type: string, event?: Record<string, unknown>): void;
  click(): void;
  /** Depth-first text of this element and its children. */
  text(): string;
}

function createElement(tagName: string): FakeElement {
  const listeners = new Map<string, Set<Listener>>();
  const classes = new Set<string>();
  const style: Record<string, string> = {};
  Object.defineProperty(style, 'cssText', {
    get: () => '',
    set: () => {},
    enumerable: false,
  });

  const el: FakeElement = {
    tagName: tagName.toUpperCase(),
    children: [],
    parent: null,
    style,
    className: '',
    textContent: '',
    attributes: new Map(),
    classList: {
      add(...names: string[]): void {
        for (const name of names) {
          if (name.length > 0) {
            classes.add(name);
          }
        }
        const existing = el.className
          .split(/\s+/)
          .filter((part) => part.length > 0);
        el.className = Array.from(new Set([...existing, ...classes])).join(' ');
      },
      contains(name: string): boolean {
        return (
          classes.has(name) ||
          el.className.split(/\s+/).filter((part) => part.length > 0).includes(name)
        );
      },
    },
    appendChild<T extends FakeElement>(child: T): T {
      child.parent = el;
      el.children.push(child);
      return child;
    },
    append(...items: (FakeElement | string)[]): void {
      let text = '';
      for (const item of items) {
        if (typeof item === 'string') {
          text += item;
          const TextNode = createElement('#text');
          TextNode.textContent = item;
          TextNode.parent = el;
          el.children.push(TextNode);
        } else {
          item.parent = el;
          el.children.push(item);
        }
      }
      if (text.length > 0) {
        el.textContent += text;
      }
    },
    replaceChildren(...items: FakeElement[]): void {
      el.children = [];
      el.textContent = '';
      for (const item of items) {
        el.appendChild(item);
      }
    },
    remove(): void {
      if (el.parent !== null) {
        const index = el.parent.children.indexOf(el);
        if (index >= 0) {
          el.parent.children.splice(index, 1);
        }
        el.parent = null;
      }
    },
    setAttribute(name: string, value: string): void {
      el.attributes.set(name, value);
    },
    getAttribute(name: string): string | null {
      return el.attributes.get(name) ?? null;
    },
    addEventListener(type: string, listener: Listener): void {
      let set = listeners.get(type);
      if (set === undefined) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type: string, listener: Listener): void {
      listeners.get(type)?.delete(listener);
    },
    fire(type: string, event: Record<string, unknown> = {}): void {
      const set = listeners.get(type);
      if (set === undefined) {
        return;
      }
      for (const listener of Array.from(set)) {
        listener({ type, preventDefault: () => {}, stopPropagation: () => {}, ...event });
      }
    },
    click(): void {
      el.fire('click', {});
    },
    text(): string {
      let out = el.textContent;
      for (const child of el.children) {
        out += child.text();
      }
      return out;
    },
  };
  return el;
}

export interface FakeWindow {
  addEventListener(type: string, listener: Listener): void;
  removeEventListener(type: string, listener: Listener): void;
  matchMedia(query: string): { matches: boolean };
  location: { search: string; pathname: string };
  navigator: { maxTouchPoints: number };
  dispatch(type: string, event?: Record<string, unknown>): void;
}

export interface FakeDom {
  document: Document;
  window: FakeWindow;
  container: FakeElement;
  restore(): void;
}

export function installFakeDom(): FakeDom {
  const previousDocument = (globalThis as { document?: Document }).document;
  const previousWindow = (globalThis as { window?: unknown }).window;

  const container = createElement('div');
  const windowListeners = new Map<string, Set<Listener>>();

  const doc = {
    createElement: (tag: string) => createElement(tag),
    createElementNS: (_ns: string, tag: string) => createElement(tag),
    getElementById: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as Document;

  const win = {
    addEventListener: (type: string, listener: Listener) => {
      let set = windowListeners.get(type);
      if (set === undefined) {
        set = new Set();
        windowListeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener: (type: string, listener: Listener) => {
      windowListeners.get(type)?.delete(listener);
    },
    matchMedia: () => ({ matches: false }),
    location: { search: '', pathname: '/' },
    navigator: { maxTouchPoints: 0 },
    dispatch: (type: string, event: Record<string, unknown> = {}) => {
      for (const listener of Array.from(windowListeners.get(type) ?? [])) {
        listener({ type, preventDefault: () => {}, stopPropagation: () => {}, ...event });
      }
    },
  } as unknown as FakeWindow;

  (globalThis as { document?: Document }).document = doc;
  (globalThis as { window?: unknown }).window = win;

  return {
    document: doc,
    window: win,
    container,
    restore(): void {
      (globalThis as { document?: Document }).document =
        previousDocument as Document;
      (globalThis as { window?: unknown }).window = previousWindow;
    },
  };
}

export function findAll(
  root: FakeElement,
  predicate: (el: FakeElement) => boolean,
): FakeElement[] {
  const out: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (predicate(el)) {
      out.push(el);
    }
    for (const child of el.children) {
      walk(child);
    }
  };
  walk(root);
  return out;
}

export function findByClass(
  root: FakeElement,
  className: string,
): FakeElement | null {
  return findAll(root, (el) => el.classList.contains(className))[0] ?? null;
}

export function findByText(
  root: FakeElement,
  text: string,
): FakeElement | null {
  return (
    findAll(
      root,
      (el) => el.tagName === 'BUTTON' && el.text().includes(text),
    )[0] ?? null
  );
}
