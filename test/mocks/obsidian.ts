// Minimal stand-in for the Obsidian API: only what the tested code calls.
import { parse } from "yaml";
import { vi } from "vitest";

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
  setCta(): this {
    return this;
  }
  onClick(handler: () => void): this {
    this.el.addEventListener("click", handler);
    return this;
  }
}
class TextAreaComponent extends Control<HTMLTextAreaElement> {
  getValue(): string {
    return this.el.value;
  }
  setValue(value: string): this {
    this.el.value = value;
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
  addTextArea(setup: (text: TextAreaComponent) => void): this {
    setup(new TextAreaComponent(this.container.appendChild(document.createElement("textarea"))));
    return this;
  }
}
export class MarkdownView {}
export class SecretComponent {}
export class Modal {
  contentEl = document.createElement("div");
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
