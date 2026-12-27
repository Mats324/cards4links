import { beforeEach, vi } from "vitest";
import { notices, requestUrl } from "./obsidian";

interface ElOptions {
  cls?: string;
  text?: string;
  attr?: Record<string, string>;
}

function make(tag: string, options: ElOptions = {}): HTMLElement {
  const el = document.createElement(tag);
  if (options.cls) el.className = options.cls;
  if (options.text) el.textContent = options.text;
  for (const [key, value] of Object.entries(options.attr ?? {})) {
    el.setAttribute(key, value);
  }
  return el;
}

/** jsdom has no layout: tests set the sizes, then call `resize()`. */
const observers = new Set<() => void>();
export const resize = (): void => observers.forEach((run) => run());
globalThis.ResizeObserver = class {
  constructor(private run: () => void) {}
  observe(): void {
    observers.add(this.run);
  }
  unobserve(): void {}
  disconnect(): void {
    observers.delete(this.run);
  }
} as unknown as typeof ResizeObserver;
export const observerCount = (): number => observers.size;

// DOM helpers that Obsidian adds globally
Object.assign(globalThis, { createDiv: (o?: ElOptions) => make("div", o) });
Object.assign(Element.prototype, {
  getAttr(this: Element, name: string) {
    return this.getAttribute(name);
  },
  setAttr(this: Element, name: string, value: string) {
    this.setAttribute(name, value);
  },
});
Object.assign(HTMLElement.prototype, {
  createEl(this: HTMLElement, tag: string, options?: ElOptions) {
    return this.appendChild(make(tag, options));
  },
  createDiv(this: HTMLElement, options?: ElOptions) {
    return this.appendChild(make("div", options));
  },
  createSpan(this: HTMLElement, options?: ElOptions) {
    return this.appendChild(make("span", options));
  },
  addClass(this: HTMLElement, cls: string) {
    this.classList.add(cls);
  },
  setText(this: HTMLElement, text: string) {
    this.textContent = text;
  },
  empty(this: HTMLElement) {
    this.replaceChildren();
  },
});

beforeEach(() => {
  notices.length = 0;
  requestUrl.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
