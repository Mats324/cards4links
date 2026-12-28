import type { App, Editor, EditorPosition } from "obsidian";
import Cards4Links from "../../src/main";
import { DEFAULT_SETTINGS, type Cards4LinksSettings } from "../../src/settings";
import { MarkdownRenderChild, Menu, TFile, TFolder } from "./obsidian";

/** In-memory editor. `|` in the initial text marks the selection or cursor. */
export class FakeEditor {
  text: string;
  private from: number;
  private to: number;

  constructor(marked: string) {
    const parts = marked.split("|");
    this.text = parts.join("");
    this.from = parts.length > 1 ? parts[0].length : 0;
    this.to = parts.length > 2 ? this.from + parts[1].length : this.from;
  }

  /** CodeMirror's side: offsets refer to the text before all changes. */
  cm = {
    dispatched: [] as Record<string, unknown>[],
    dispatch: (spec: { changes: { from: number; to: number; insert: string }[] }) => {
      this.cm.dispatched.push(spec);
      for (const { from, to, insert } of [...spec.changes].reverse()) {
        this.text = this.text.slice(0, from) + insert + this.text.slice(to);
      }
    },
  };

  asEditor(): Editor {
    return this as unknown as Editor;
  }
  posToOffset(pos: EditorPosition): number {
    const before = this.text.split("\n").slice(0, pos.line);
    return before.reduce((n, line) => n + line.length + 1, 0) + pos.ch;
  }
  offsetToPos(offset: number): EditorPosition {
    const lines = this.text.slice(0, offset).split("\n");
    return { line: lines.length - 1, ch: lines[lines.length - 1].length };
  }
  getValue(): string {
    return this.text;
  }
  getLine(n: number): string {
    return this.text.split("\n")[n];
  }
  getSelection(): string {
    return this.text.slice(this.from, this.to);
  }
  somethingSelected(): boolean {
    return this.from !== this.to;
  }
  getCursor(side?: "from" | "to"): EditorPosition {
    return this.offsetToPos(side === "from" ? this.from : this.to);
  }
  setCursor(pos: EditorPosition): void {
    this.setSelection(pos, pos);
  }
  setSelection(anchor: EditorPosition, head: EditorPosition): void {
    this.from = this.posToOffset(anchor);
    this.to = this.posToOffset(head);
  }
  replaceSelection(value: string): void {
    this.text = this.text.slice(0, this.from) + value + this.text.slice(this.to);
    this.from = this.to = this.from + value.length;
  }
  replaceRange(value: string, start: EditorPosition, end: EditorPosition): void {
    const a = this.posToOffset(start);
    const b = this.posToOffset(end);
    this.text = this.text.slice(0, a) + value + this.text.slice(b);
  }
}

/** In-memory vault plus the workspace bits the plugin reads. */
export class FakeApp {
  files = new Map<string, string>();
  folders = new Set<string>();
  trashed: string[] = [];
  activeFile: TFile | null = null;
  editor: FakeEditor | null = null;
  secrets: Record<string, string> = {};
  secretStorage = { getSecret: (id: string) => this.secrets[id] ?? null };

  asApp(): App {
    return this as unknown as App;
  }

  workspace = {
    getActiveFile: () => this.activeFile,
    getActiveViewOfType: () => (this.editor ? { editor: this.editor } : null),
  };

  vault = {
    getAbstractFileByPath: (path: string) => {
      if (this.files.has(path)) return new TFile(path);
      return this.folders.has(path) ? new TFolder(path) : null;
    },
    getFiles: () => [...this.files.keys()].map((path) => new TFile(path)),
    getMarkdownFiles: () =>
      [...this.files.keys()].filter((p) => p.endsWith(".md")).map((p) => new TFile(p)),
    read: async (file: TFile) => this.files.get(file.path) ?? "",
    cachedRead: async (file: TFile) => this.files.get(file.path) ?? "",
    create: async (path: string, content: string) => {
      if (this.files.has(path)) throw new Error("File already exists.");
      this.files.set(path, content);
    },
    createBinary: async (path: string) => void this.files.set(path, "binary"),
    modifyBinary: async (file: TFile) => void this.files.set(file.path, "refreshed"),
    process: async (file: TFile, fn: (data: string) => string) => {
      this.files.set(file.path, fn(this.files.get(file.path) ?? ""));
    },
    createFolder: async (path: string) => {
      if (this.folders.has(path)) throw new Error("Folder already exists.");
      this.folders.add(path);
    },
    getResourcePath: (file: TFile) => `app://${file.path}`,
  };

  fileManager = {
    trashFile: async (file: TFile) => {
      this.trashed.push(file.path);
      this.files.delete(file.path);
    },
  };

  addManifest(folder: string, filenames: string[], cachedAt = new Date().toISOString()): void {
    this.folders.add(folder);
    const files = filenames.map((filename) => ({ filename, originalUrl: "", cachedAt, size: 1 }));
    this.files.set(`${folder}/_manifest.json`, JSON.stringify({ version: 1, files }));
    for (const name of filenames) this.files.set(`${folder}/${name}`, "binary");
  }
}

export const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 10));

interface PluginInternals {
  settings: Record<string, unknown>;
  enhanceSelected(editor: Editor): Promise<void>;
  createCarousel(editor: Editor): Promise<void>;
  upgradeOldCards(editor: Editor): void;
  saveNoteToRaindrop(editor: Editor): Promise<void>;
  openRaindropSearch(editor: Editor): void;
  openCardCreator(editor: Editor): void;
  clearCache(): Promise<void>;
  refreshCards(): void;
}

/** Plugin instance with default settings, skipping Obsidian's lifecycle. */
export function makePlugin(app: FakeApp, settings: Partial<Cards4LinksSettings> = {}): PluginInternals {
  return Object.assign(Object.create(Cards4Links.prototype) as object, {
    app,
    settings: { ...DEFAULT_SETTINGS, milestonesShown: [], ...settings },
    openCards: new Set(),
    saveSettings: async () => {},
  }) as unknown as PluginInternals;
}

interface ProcessorContext {
  sourcePath: string;
  getSectionInfo(): null;
  addChild(child: MarkdownRenderChild): void;
}
type Processor = (source: string, el: HTMLElement, ctx: ProcessorContext) => void;

/** Renders a block through onload, so settings reach the processor as in Obsidian. */
export async function renderCard(
  app: FakeApp,
  source: string,
  settings: Partial<Cards4LinksSettings> = {}
): Promise<{ root: HTMLElement; plugin: PluginInternals; unload: () => void }> {
  let run: Processor = () => {};
  const plugin = Object.assign(makePlugin(app, { welcomeShown: true, ...settings }), {
    loadSettings: async () => {},
    registerCommands() {},
    registerEditorExtension() {},
    registerEvent() {},
    registerDomEvent() {},
    addSettingTab() {},
    registerMarkdownCodeBlockProcessor(_: string, processor: Processor) {
      run = processor;
    },
  });
  Object.assign(app.workspace, { on() {} });
  await (plugin as unknown as { onload(): Promise<void> }).onload();

  const root = document.createElement("div");
  let unload = () => {};
  run(source, root, {
    sourcePath: app.activeFile?.path ?? "Note.md",
    getSectionInfo: () => null,
    addChild: (child) => (unload = () => child.unload()),
  });
  await flush();
  return { root, plugin, unload };
}

/** Opens the "more actions" menu of a card. */
export function openMenu(root: HTMLElement, card = 0) {
  root.querySelectorAll<HTMLElement>(".cards4links-more")[card].click();
  const { items } = Menu.latest;
  return {
    titles: items.map((item) => item.title),
    checked: items.filter((item) => item.checked).map((item) => item.title),
    choose: (title: string) => items.find((item) => item.title === title)!.click(),
  };
}
