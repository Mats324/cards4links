// Minimal stand-in for the Obsidian API: only what the tested code calls.
import { parse } from "yaml";
import { vi } from "vitest";

export const Platform = { isMobile: false, isIosApp: false };
export class Plugin {}
export class PluginSettingTab {}

class Control<T extends HTMLElement> {
  constructor(public el: T) {}
  get inputEl(): T {
    return this.el;
  }
}
class ButtonComponent extends Control<HTMLButtonElement> {
  setButtonText(text: string): this {
    this.el.textContent = text;
    return this;
  }
  setDisabled(disabled: boolean): this {
    this.el.disabled = disabled;
    return this;
  }
  setDestructive(): this {
    return this;
  }
  setTooltip(): this {
    return this;
  }
  setCta(): this {
    return this;
  }
  onClick(handler: () => void): this {
    this.el.addEventListener("click", handler);
    return this;
  }
}
class ValueComponent<
  T extends HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
> extends Control<T> {
  getValue(): string {
    return this.el.value;
  }
  setValue(value: string): this {
    this.el.value = value;
    return this;
  }
  onChange(handler: (value: string) => void): this {
    this.el.addEventListener("input", () => handler(this.el.value));
    return this;
  }
}
class TextComponent extends ValueComponent<HTMLInputElement> {}
class TextAreaComponent extends ValueComponent<HTMLTextAreaElement> {}
class DropdownComponent extends ValueComponent<HTMLSelectElement> {
  addOption(value: string, text: string): this {
    this.el.add(new Option(text, value));
    return this;
  }
}

class MenuItem {
  title = "";
  checked = false;
  click: () => void = () => {};
  setTitle(title: string): this {
    this.title = title;
    return this;
  }
  setIcon(): this {
    return this;
  }
  setChecked(checked: boolean): this {
    this.checked = checked;
    return this;
  }
  onClick(handler: () => void): this {
    this.click = handler;
    return this;
  }
}
export class Menu {
  /** The menu opened last. */
  static latest: Menu;
  items: MenuItem[] = [];
  addItem(setup: (item: MenuItem) => void): this {
    const item = new MenuItem();
    setup(item);
    this.items.push(item);
    return this;
  }
  addSeparator(): this {
    return this;
  }
  showAtPosition(): this {
    Menu.latest = this;
    return this;
  }
}
export class Setting {
  constructor(private container: HTMLElement) {}
  setName(): this {
    return this;
  }
  setDesc(): this {
    return this;
  }
  addButton(setup: (button: ButtonComponent) => void): this {
    setup(new ButtonComponent(this.container.appendChild(document.createElement("button"))));
    return this;
  }
  addText(setup: (text: TextComponent) => void): this {
    setup(new TextComponent(this.container.appendChild(document.createElement("input"))));
    return this;
  }
  addDropdown(setup: (dropdown: DropdownComponent) => void): this {
    setup(new DropdownComponent(this.container.appendChild(document.createElement("select"))));
    return this;
  }
  addTextArea(setup: (text: TextAreaComponent) => void): this {
    setup(new TextAreaComponent(this.container.appendChild(document.createElement("textarea"))));
    return this;
  }
}
export class MarkdownView {}
export class MarkdownRenderChild {
  private cleanups: (() => void)[] = [];
  constructor(public containerEl: HTMLElement) {}
  register(cleanup: () => void): void {
    this.cleanups.push(cleanup);
  }
  unload(): void {
    for (const cleanup of this.cleanups) cleanup();
  }
}
export class SecretComponent {}
export class Modal {
  contentEl = document.createElement("div");
  titleEl = document.createElement("div");
  constructor(public app: unknown) {}
  open(): void {
    document.body.appendChild(this.contentEl);
    this.onOpen();
  }
  close(): void {
    this.contentEl.remove();
    this.onClose();
  }
  onOpen(): void {}
  onClose(): void {}
}

export class TFolder {
  constructor(public path: string) {}
}
export class TFile {
  stat = { size: 1 };
  constructor(public path: string) {}
  get parent(): TFolder {
    const slash = this.path.lastIndexOf("/");
    return new TFolder(slash < 0 ? "/" : this.path.slice(0, slash));
  }
}

export const notices: string[] = [];
export class Notice {
  constructor(message: string) {
    notices.push(message);
  }
}

export const requestUrl = vi.fn();
export const setIcon = vi.fn();
export const moment = { locale: () => "en" };
export const parseYaml = (text: string): unknown => parse(text);
export const normalizePath = (path: string): string =>
  path.replace(/[\\/]+/g, "/").replace(/^\/|\/$/g, "") || "/";
