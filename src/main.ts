import {
  Plugin,
  Editor,
  MarkdownRenderChild,
  MarkdownView,
  Menu,
  Notice,
  TFile,
  normalizePath,
  parseYaml,
} from "obsidian";
import {
  Cards4LinksSettings,
  Cards4LinksSettingTab,
  DEFAULT_SETTINGS,
} from "./settings";
import { CardGenerator } from "./card-generator";
import { CardEditModal } from "./card-edit-modal";
import { CardProcessor, type CardServices } from "./card-processor";
import { ConfirmModal } from "./confirm-modal";
import { CopiedLink, readCopiedLink } from "./copied-link";
import { achievementNotice, newAchievements } from "./achievements";
import {
  deleteFiles,
  findCacheFolders,
  getCacheFolderPath,
  getManifest,
  hashUrl,
  storeImage,
} from "./image-cache";
import type { LinkMetadata } from "./metadata-parser";
import { hostOf } from "./card-view";
import { isUrl, isImage, findLinks, hasOnlyLinks, LinkMatch } from "./utils";
import {
  addMissingViews,
  canHoldCard,
  findCardBlocks,
  formatCardBlock,
  joinSections,
  setField,
  splitSections,
} from "./card-block";
import { parseTags, RaindropCard, RaindropClient, RaindropError } from "./raindrop";
import { RaindropSearchModal } from "./raindrop-search-modal";
import { EditorExtensions, TextChange } from "./editor-extensions";
import { cardPromptExtension } from "./hover-enhance";
import type { HoverConvertPayload } from "./hover-enhance";
import { quietUndoExtension } from "./quiet-undo";
import { LanguageSetting, resolveLang, setLanguage as applyLang, t } from "./i18n";

const WELCOME_DELAY_MS = 1500;
const ACHIEVEMENT_NOTICE_MS = 10000;

interface AppSettingManager {
  open(): void;
  openTabById(id: string): void;
}


/** Reads a card section; null when it is invalid or already in Raindrop. */
function readUnsavedCard(section: string): RaindropCard | null {
  try {
    const yaml = parseYaml(section) as (Partial<RaindropCard> & { raindrop?: number }) | null;
    if (!yaml?.url || !yaml.title || yaml.raindrop) return null;
    const { url, title, description, image } = yaml;
    return { url, title, description, image };
  } catch {
    return null;
  }
}

export default class Cards4Links extends Plugin {
  settings!: Cards4LinksSettings;
  /** Redraws the blocks on screen, one function each. */
  private openCards = new Set<() => void>();
  private copiedLink = new CopiedLink();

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
      cardPromptExtension({
        isHoverOn: () => this.settings.hoverEnhance,
        isSuggestOn: () => this.settings.suggestCards,
        hoverLifetimeMs: () => this.settings.hoverTooltipDurationMs,
        onConvert: (payload) => {
          void this.convertHoveredUrl(payload);
        },
        nextCopied: async () =>
          this.settings.suggestCopied ? await this.copiedLink.next() : null,
      })
    );
    this.watchClipboard();

    this.registerEditorExtension(quietUndoExtension());

    if (!this.settings.welcomeShown) {
      window.setTimeout(() => {
        new Notice(t("notice.welcome"));
        this.settings.welcomeShown = true;
        void this.saveSettings();
      }, WELCOME_DELAY_MS);
    }

    this.registerMarkdownCodeBlockProcessor("cardlink", (source, el, ctx) => {
      const makeServices = () => this.makeCardServices(ctx.sourcePath);
      const processor = new CardProcessor(this.app, this.settings, makeServices());
      processor.run(source, el, () => ctx.getSectionInfo(el));

      const redraw = () => processor.redraw(this.settings, makeServices());
      const child = new MarkdownRenderChild(el);
      child.register(() => {
        processor.destroy();
        this.openCards.delete(redraw);
      });
      this.openCards.add(redraw);
      ctx.addChild(child);
    });

    this.registerEvent(
      this.app.workspace.on("editor-paste", this.onPaste)
    );

    this.registerEvent(
      this.app.workspace.on("editor-menu", this.onEditorMenu)
    );

    this.addSettingTab(new Cards4LinksSettingTab(this.app, this));
  }

  /** Shows the current settings in the cards already on screen. */
  refreshCards(): void {
    for (const redraw of this.openCards) redraw();
  }

  private makeCardServices(sourcePath: string): CardServices {
    return {
      fetch: async (links) => {
        const editor = this.getEditor();
        if (!editor) return { sections: [], failed: links };
        return this.makeGenerator(editor).fetchCards(links, this.getFile(sourcePath));
      },
      fetchMetadata: async (url) => {
        const editor = this.getEditor();
        return editor && this.makeGenerator(editor).fetchMetadata(url);
      },
      onCreated: (count) => this.onCardsCreated(count),
      refreshImage: (card) => this.refreshImage(card, this.getFile(sourcePath)),
      saveToRaindrop: this.settings.raindropEnabled
        ? (card) => this.saveToRaindrop(card)
        : undefined,
    };
  }

  private getFile(path: string): TFile | null {
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? file : null;
  }

  private async refreshImage(card: LinkMetadata, note: TFile | null): Promise<string | null> {
    if (!card.image) return null;
    try {
      const { cacheFolder, cacheLocation } = this.settings;
      const path = card.imageLocal
        ? normalizePath(card.imageLocal)
        : `${getCacheFolderPath(note, cacheLocation, cacheFolder)}/${await hashUrl(card.image)}`;
      await storeImage(this.app, card.image, path, true);
      return card.imageLocal ?? path;
    } catch (e) {
      console.error("Cards4Links: failed to refresh image", e);
      new Notice(t("notice.refreshFailed"));
      return null;
    }
  }

  /** Asks, then moves every cached image to the trash. */
  private async clearCache(): Promise<void> {
    const { cacheFolder } = this.settings;
    const folders = new Set([
      ...findCacheFolders(this.app, "vault-absolute", cacheFolder),
      ...findCacheFolders(this.app, "note-relative", cacheFolder),
    ]);
    const cached: { folder: string; names: string[] }[] = [];
    for (const folder of folders) {
      const { files } = await getManifest(this.app, folder);
      if (files.length > 0) cached.push({ folder, names: files.map((f) => f.filename) });
    }
    const count = cached.reduce((sum, { names }) => sum + names.length, 0);
    if (count === 0) {
      new Notice(t("notice.cacheEmpty"));
      return;
    }

    new ConfirmModal(
      this.app,
      t("cache.clearConfirm", { count }),
      () => void this.deleteCached(cached, count),
      t("cache.clearButton")
    ).open();
  }

  private async deleteCached(
    cached: { folder: string; names: string[] }[],
    count: number
  ): Promise<void> {
    try {
      for (const { folder, names } of cached) await deleteFiles(this.app, folder, names);
      new Notice(t("notice.deletedFiles", { count }));
    } catch (e) {
      console.error("Cards4Links: failed to clear the cache", e);
      new Notice(t("notice.clearFailed"));
    }
    this.refreshCards();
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
      id: "create-card",
      name: t("command.createCard"),
      editorCallback: (editor: Editor) => {
        this.openCardCreator(editor);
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
      id: "save-note-to-raindrop",
      name: t("command.saveNoteToRaindrop"),
      editorCheckCallback: (checking: boolean, editor: Editor) => {
        if (!this.settings.raindropEnabled || !navigator.onLine) return false;
        if (!checking) void this.saveNoteToRaindrop(editor);
        return true;
      },
    });

    this.addCommand({
      id: "insert-from-raindrop",
      name: t("command.insertFromRaindrop"),
      editorCheckCallback: (checking: boolean, editor: Editor) => {
        if (!this.settings.raindropEnabled || !navigator.onLine) return false;
        if (!checking) this.openRaindropSearch(editor);
        return true;
      },
    });

    this.addCommand({
      id: "clear-image-cache",
      name: t("command.clearCache"),
      callback: () => {
        void this.clearCache();
      },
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

  /** Opens the card window; a link at the cursor is replaced by the card. */
  private openCardCreator(editor: Editor): void {
    if (this.refusesCard(editor)) return;
    const text = EditorExtensions.getSelectedText(editor);
    const links = findLinks(text);
    const link = links.length === 1 ? links[0] : null;
    if (link) this.isolateLinks(editor, text, links);
    else editor.setCursor(editor.getCursor("to"));

    const { defaultView, theme, thumbnailPosition } = this.settings;
    const sourceFile = this.app.workspace.getActiveFile();
    const generator = this.makeGenerator(editor);
    new CardEditModal(this.app, {
      isNew: true,
      card: { url: link?.url ?? "", title: "", description: "", image: "", thumbnail: "" },
      defaultThumbnail: thumbnailPosition,
      look: { view: defaultView, theme, thumbnail: thumbnailPosition },
      canChooseView: true,
      fetch: (url) => generator.fetchMetadata(url),
      save: async (card, view) => {
        const { thumbnail, ...rest } = card;
        await generator.insertCards(
          [{ ...rest, thumbnail: thumbnail || undefined, host: hostOf(card.url) }],
          view,
          sourceFile
        );
        return true;
      },
    }).open();
  }

  /** Tells the user when a card at the cursor would break the note. */
  private refusesCard(editor: Editor): boolean {
    if (this.canHoldCard(editor)) return false;
    new Notice(t("notice.noCardHere"));
    return true;
  }

  private canHoldCard(editor: Editor): boolean {
    return canHoldCard(editor.getValue(), editor.posToOffset(editor.getCursor("from")));
  }

  private async enhanceSelected(editor: Editor): Promise<void> {
    if (this.refusesCard(editor)) return;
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

  /** Notes when the clipboard may have changed, without reading it. */
  private watchClipboard(): void {
    const mark = () => this.copiedLink.markChanged();
    this.registerDomEvent(window, "focus", mark);
    this.registerDomEvent(document, "visibilitychange", mark);
    this.registerDomEvent(document, "copy", mark);
    this.registerDomEvent(document, "cut", mark);
  }

  private async convertHoveredUrl(payload: HoverConvertPayload): Promise<void> {
    if (!payload.url) {
      const url = await readCopiedLink();
      if (!url) {
        new Notice(t("notice.noLinks"));
        return;
      }
      payload = { ...payload, url };
    }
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
    if (this.refusesCard(editor)) return;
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

    if (!isUrl(clipboardText) || isImage(clipboardText) || !this.canHoldCard(editor)) {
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
    if (!this.canHoldCard(editor)) return;

    evt.stopPropagation();
    evt.preventDefault();

    const generator = this.makeGenerator(editor);
    await generator.convert(clipboardText);
  };

  private onEditorMenu = (menu: Menu): void => {
    if (!this.settings.showInMenuItem) return;

    menu.addItem((item) => {
      item
        .setTitle(t("command.createCard"))
        .setIcon("square-pen")
        .onClick(() => {
          const editor = this.getEditor();
          if (editor) this.openCardCreator(editor);
        });
    });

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
    const count = this.rewriteBlocks(editor, (source) =>
      addMissingViews(source, this.settings.defaultView)
    );
    if (count === 0) {
      new Notice(t("notice.noOldCards"));
      return;
    }
    new Notice(t("notice.updatedCards", { count }));
  }

  /** Rewrites the blocks for which `update` returns a new source. */
  private rewriteBlocks(
    editor: Editor,
    update: (source: string) => string | null
  ): number {
    const text = editor.getValue();
    const replacements: TextChange[] = [];

    for (const block of findCardBlocks(text)) {
      const source = update(block.source);
      if (source === null) continue;
      replacements.push({
        start: block.start,
        end: block.end,
        content: formatCardBlock(block, source),
      });
    }

    EditorExtensions.applyChanges(editor, text, replacements);
    return replacements.length;
  }

  /** Client for the token chosen in settings, or null when there is none. */
  getRaindrop(): RaindropClient | null {
    const { raindropSecret } = this.settings;
    const token = raindropSecret
      ? this.app.secretStorage.getSecret(raindropSecret)?.trim()
      : null;
    return token ? new RaindropClient(token) : null;
  }

  describeRaindropError(error: unknown): string {
    console.error("Cards4Links: Raindrop request failed", error);
    const kind = error instanceof RaindropError ? error.kind : "failed";
    return t(`raindrop.error.${kind}`);
  }

  private async saveToRaindrop(card: RaindropCard): Promise<number | null> {
    const client = this.getRaindrop();
    if (!client) {
      new Notice(t("raindrop.noToken"));
      return null;
    }
    try {
      return await this.saveCard(client, card);
    } catch (e) {
      new Notice(this.describeRaindropError(e));
      return null;
    }
  }

  private saveCard(client: RaindropClient, card: RaindropCard): Promise<number> {
    return client.save(
      card,
      this.settings.raindropCollection.id,
      parseTags(this.settings.raindropTags)
    );
  }

  /** Saves every card of the note that has no Raindrop id yet. */
  private async saveNoteToRaindrop(editor: Editor): Promise<void> {
    const cards = new Map<string, RaindropCard>();
    for (const block of findCardBlocks(editor.getValue())) {
      for (const section of splitSections(block.source)) {
        const card = readUnsavedCard(section);
        if (card) cards.set(card.url, card);
      }
    }
    if (cards.size === 0) {
      new Notice(t("raindrop.nothingToSave"));
      return;
    }

    const client = this.getRaindrop();
    if (!client) {
      new Notice(t("raindrop.noToken"));
      return;
    }

    new Notice(t("raindrop.saving", { count: cards.size }));
    const ids = new Map<string, number>();
    // One at a time, to stay within Raindrop's rate limit
    let refused = 0;
    for (const card of cards.values()) {
      try {
        ids.set(card.url, await this.saveCard(client, card));
      } catch (e) {
        const message = this.describeRaindropError(e);
        if (e instanceof RaindropError && e.kind === "failed") {
          // Only this card: go on with the others
          refused++;
          continue;
        }
        new Notice(message);
        break;
      }
    }
    if (refused > 0) new Notice(t("raindrop.refused", { count: refused }));
    if (ids.size === 0) return;

    // The note may have changed meanwhile: match its current cards by URL
    this.rewriteBlocks(editor, (source) => {
      const sections = splitSections(source);
      const updated = sections.map((section) => {
        const id = ids.get(readUnsavedCard(section)?.url ?? "");
        return id === undefined ? section : setField(section, "raindrop", id);
      });
      return updated.some((s, i) => s !== sections[i]) ? joinSections(updated) : null;
    });
    new Notice(t("raindrop.saved", { count: ids.size }));
  }

  private openRaindropSearch(editor: Editor): void {
    if (this.refusesCard(editor)) return;
    const client = this.getRaindrop();
    if (!client) {
      new Notice(t("raindrop.noToken"));
      return;
    }
    const sourceFile = this.app.workspace.getActiveFile();
    new RaindropSearchModal(this.app, {
      search: (query, page) => client.search(query, page),
      insert: (bookmarks) =>
        this.makeGenerator(editor).insertBookmarks(bookmarks, sourceFile),
      describeError: (e) => this.describeRaindropError(e),
    }).open();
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
    // Never add to the array in the defaults
    this.settings.milestonesShown = [...this.settings.milestonesShown];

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

    const { cardsCreated, milestonesShown, achievementNotices } = this.settings;
    const reached = newAchievements(cardsCreated, milestonesShown);
    if (reached.length > 0) {
      milestonesShown.push(...reached);
      // A carousel can pass several at once: one notice is enough
      if (achievementNotices) {
        new Notice(achievementNotice(reached[reached.length - 1]), ACHIEVEMENT_NOTICE_MS);
      }
    }

    void this.saveSettings();
  }
}
