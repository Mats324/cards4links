import { Plugin, Editor, MarkdownView, Menu, Notice } from "obsidian";
import {
  Cards4LinksSettings,
  Cards4LinksSettingTab,
  DEFAULT_SETTINGS,
} from "./settings";
import { CardGenerator } from "./card-generator";
import { CardProcessor } from "./card-processor";
import { isUrl, isImage, findLinks, hasOnlyLinks, LinkMatch } from "./utils";
import { addMissingViews, findCardBlocks, formatCardBlock } from "./card-block";
import { EditorExtensions } from "./editor-extensions";
import { hoverEnhanceExtension } from "./hover-enhance";
import type { HoverConvertPayload } from "./hover-enhance";
import { LanguageSetting, TKey, resolveLang, setLanguage as applyLang, t } from "./i18n";

const WELCOME_DELAY_MS = 1500;

interface AppSettingManager {
  open(): void;
  openTabById(id: string): void;
}

const CARD_MILESTONES: { threshold: number; key: TKey }[] = [
  { threshold: 1, key: "milestone.1" },
  { threshold: 3, key: "milestone.3" },
  { threshold: 5, key: "milestone.5" },
  { threshold: 10, key: "milestone.10" },
  { threshold: 25, key: "milestone.25" },
  { threshold: 50, key: "milestone.50" },
  { threshold: 100, key: "milestone.100" },
];

export default class Cards4Links extends Plugin {
  settings!: Cards4LinksSettings;

  setLanguage(lang: LanguageSetting): void {
    this.settings.language = lang;
    applyLang(resolveLang(lang));
    this.registerCommands();
  }

  async onload() {
    await this.loadSettings();
    applyLang(resolveLang(this.settings.language));

    this.registerCommands();

    this.registerEditorExtension(
      hoverEnhanceExtension(
        () => this.settings.hoverEnhance,
        () => this.settings.hoverTooltipDurationMs,
        (payload) => {
          void this.convertHoveredUrl(payload);
        }
      )
    );

    if (!this.settings.welcomeShown) {
      window.setTimeout(() => {
        new Notice(t("notice.welcome"));
        this.settings.welcomeShown = true;
        void this.saveSettings();
      }, WELCOME_DELAY_MS);
    }

    this.registerMarkdownCodeBlockProcessor("cardlink", (source, el, ctx) => {
      const processor = new CardProcessor(
        this.app,
        this.settings.thumbnailPosition,
        this.settings.defaultView,
        this.settings.theme,
        this.settings.cacheImages,
        this.settings.cacheTTL,
        this.settings.enableWatched,
        {
          fetch: async (links) => {
            const editor = this.getEditor();
            if (!editor) return { sections: [], failed: links };
            return this.makeGenerator(editor).fetchCards(
              links,
              this.app.workspace.getActiveFile()
            );
          },
          onCreated: (count) => this.onCardsCreated(count),
        }
      );
      processor.run(source, el, () => ctx.getSectionInfo(el));
    });

    this.registerEvent(
      this.app.workspace.on("editor-paste", this.onPaste)
    );

    this.registerEvent(
      this.app.workspace.on("editor-menu", this.onEditorMenu)
    );

    this.addSettingTab(new Cards4LinksSettingTab(this.app, this));
  }

  private registerCommands(): void {
    this.addCommand({
      id: "paste-and-enhance",
      name: t("command.pasteAndEnhance"),
      editorCallback: async (editor: Editor) => {
        await this.manualPasteAndEnhance(editor);
      },
    });

    this.addCommand({
      id: "upgrade-old-cards",
      name: t("command.upgradeOldCards"),
      editorCallback: (editor: Editor) => {
        this.upgradeOldCards(editor);
      },
    });

    this.addCommand({
      id: "enhance-selected-url",
      name: t("command.enhanceSelected"),
      editorCheckCallback: (checking: boolean, editor: Editor) => {
        if (!navigator.onLine) return false;
        if (checking) return true;
        void this.enhanceSelected(editor);
        return;
      },
      hotkeys: [{ modifiers: ["Mod", "Shift"], key: "e" }],
    });

    this.addCommand({
      id: "create-carousel",
      name: t("command.createCarousel"),
      editorCheckCallback: (checking: boolean, editor: Editor) => {
        if (!navigator.onLine) return false;
        if (checking) return true;
        void this.createCarousel(editor);
        return;
      },
      hotkeys: [{ modifiers: ["Mod", "Shift"], key: "c" }],
    });

    this.addCommand({
      id: "open-settings",
      name: t("command.openSettings"),
      hotkeys: [{ modifiers: ["Mod", "Shift"], key: "," }],
      callback: () => {
        const setting = (
          this.app as unknown as { setting: AppSettingManager }
        ).setting;
        setting.open();
        setting.openTabById("cards-for-links");
      },
    });
  }

  private async enhanceSelected(editor: Editor): Promise<void> {
    const text = EditorExtensions.getSelectedText(editor);
    const links = findLinks(text);
    if (links.length === 0) return;

    this.isolateLinks(editor, text, links);
    const generator = this.makeGenerator(editor);
    if (links.length === 1) {
      await generator.convert(links[0].url);
    } else {
      await generator.convertGroup(links);
    }
  }

  /**
   * Keeps the text around the links out of the replacement: a single link is
   * selected on its own, a carousel goes after the selected text.
   */
  private isolateLinks(editor: Editor, text: string, links: LinkMatch[]): void {
    if (hasOnlyLinks(text, links)) return;

    if (links.length > 1) {
      editor.setCursor(editor.getCursor("to"));
      return;
    }
    const base = editor.posToOffset(editor.getCursor("from"));
    editor.setSelection(
      editor.offsetToPos(base + links[0].start),
      editor.offsetToPos(base + links[0].end)
    );
  }

  private async convertHoveredUrl(payload: HoverConvertPayload): Promise<void> {
    if (isImage(payload.url)) return;
    if (!navigator.onLine) return;

    const editor = this.getEditor();
    if (!editor) return;

    editor.setSelection(
      { line: payload.line, ch: payload.fromCh },
      { line: payload.line, ch: payload.toCh }
    );

    const generator = this.makeGenerator(editor);
    await generator.convert(payload.url);
  }

  private async createCarousel(editor: Editor): Promise<void> {
    const text = EditorExtensions.getSelectedText(editor);
    const links = findLinks(text);

    if (links.length < 2) {
      new Notice(t("notice.selectTwoUrls"));
      return;
    }

    this.isolateLinks(editor, text, links);
    await this.makeGenerator(editor).convertGroup(links);
  }

  private async manualPasteAndEnhance(editor: Editor): Promise<void> {
    const clipboardText = await navigator.clipboard.readText();
    if (!clipboardText) return;

    if (!navigator.onLine) {
      editor.replaceSelection(clipboardText);
      return;
    }

    if (!isUrl(clipboardText) || isImage(clipboardText)) {
      editor.replaceSelection(clipboardText);
      return;
    }

    const generator = this.makeGenerator(editor);
    await generator.convert(clipboardText);
  }

  private onPaste = async (
    evt: ClipboardEvent,
    editor: Editor
  ): Promise<void> => {
    if (!this.settings.enhanceDefaultPaste) return;
    if (!navigator.onLine) return;
    if (!evt.clipboardData) return;
    if (evt.clipboardData.files.length > 0) return;

    const clipboardText = evt.clipboardData.getData("text/plain");
    if (!clipboardText) return;
    if (!isUrl(clipboardText) || isImage(clipboardText)) return;

    evt.stopPropagation();
    evt.preventDefault();

    const generator = this.makeGenerator(editor);
    await generator.convert(clipboardText);
  };

  private onEditorMenu = (menu: Menu): void => {
    if (!this.settings.showInMenuItem) return;

    menu.addItem((item) => {
      item
        .setTitle(t("command.pasteAndEnhance"))
        .setIcon("paste")
        .onClick(async () => {
          const editor = this.getEditor();
          if (!editor) return;
          await this.manualPasteAndEnhance(editor);
        });
    });

    if (!navigator.onLine) return;

    menu.addItem((item) => {
      item
        .setTitle(t("command.enhanceSelected"))
        .setIcon("link")
        .onClick(() => {
          const editor = this.getEditor();
          if (!editor) return;
          void this.enhanceSelected(editor);
        });
    });

    menu.addItem((item) => {
      item
        .setTitle(t("command.createCarousel"))
        .setIcon("gallery-horizontal-end")
        .onClick(() => {
          const editor = this.getEditor();
          if (!editor) return;
          void this.createCarousel(editor);
        });
    });
  };

  private upgradeOldCards(editor: Editor): void {
    const text = editor.getValue();
    const replacements: { start: number; end: number; content: string }[] = [];

    for (const block of findCardBlocks(text)) {
      const source = addMissingViews(block.source, this.settings.defaultView);
      if (source === null) continue;
      replacements.push({
        start: block.start,
        end: block.end,
        content: formatCardBlock(block, source),
      });
    }

    if (replacements.length === 0) {
      new Notice(t("notice.noOldCards"));
      return;
    }

    replacements.reverse();
    for (const r of replacements) {
      editor.replaceRange(
        r.content,
        EditorExtensions.posFromIndex(text, r.start),
        EditorExtensions.posFromIndex(text, r.end)
      );
    }

    new Notice(t("notice.updatedCards", { count: replacements.length }));
  }

  private getEditor(): Editor | undefined {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    return view?.editor;
  }

  private makeGenerator(editor: Editor): CardGenerator {
    return new CardGenerator(
      editor,
      this.settings.defaultView,
      this.settings.cacheImages,
      this.settings.cacheFolder,
      this.settings.cacheLocation,
      this.app,
      (count: number) => this.onCardsCreated(count)
    );
  }

  private async loadSettings() {
    const data = await this.loadData() as Partial<Cards4LinksSettings>;
    this.settings = Object.assign(
      {},
      DEFAULT_SETTINGS,
      data
    );

    if (!this.settings.enableWatchedMigrated) {
      this.settings.enableWatched = true;
      this.settings.enableWatchedMigrated = true;
      await this.saveSettings();
    }
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  private onCardsCreated(count: number): void {
    this.settings.cardsCreated += count;
    this.settings.globalCardsCreated += count;

    const newTotal = this.settings.cardsCreated;
    for (const milestone of CARD_MILESTONES) {
      if (
        newTotal >= milestone.threshold &&
        !this.settings.milestonesShown.includes(milestone.threshold)
      ) {
        this.settings.milestonesShown.push(milestone.threshold);
        new Notice(t(milestone.key));
      }
    }

    void this.saveSettings();
  }
}
