import { App, MarkdownSectionInformation, MarkdownView, Menu, Notice, normalizePath, parseYaml, setIcon } from "obsidian";
import { LinkMetadata, ContentType } from "./metadata-parser";
import { GROUP_VIEWS, SINGLE_VIEWS, isThumbnailPosition } from "./settings";
import { Carousel, drawCarousel } from "./carousel";
import type { ThumbnailPosition, CardView, CardTheme } from "./settings";
import { CardDraft, CardEditModal } from "./card-edit-modal";
import { CardLook, drawCard, hostOf } from "./card-view";
import { EditorExtensions, TextChange } from "./editor-extensions";
import { AddLinksModal } from "./add-links-modal";
import type { FetchedCards } from "./card-generator";
import type { RaindropCard } from "./raindrop";
import type { LinkMatch } from "./utils";
import {
  appendSections,
  blockToDelete,
  CardBlock,
  findRenderedBlock,
  CardField,
  dedent,
  formatCardBlock,
  groupView,
  isSameSource,
  joinSections,
  removeSection,
  setField,
  splitSections,
} from "./card-block";
import { t } from "./i18n";
import { refreshExpired, resolveResourceUrl } from "./image-cache";

function detectContentType(host: string | undefined): ContentType {
  if (!host) return "article";
  const videoHosts = [
    "youtube.com", "youtu.be", "vimeo.com", "twitch.tv",
    "dailymotion.com", "kick.com", "facebook.com",
  ];
  return videoHosts.some((h) => host.includes(h)) ? "video" : "article";
}

/** Long enough to cover an undo as well as the redraw after an edit. */
const REDRAW_WINDOW_MS = 60000;

/** Carousel position at the latest edit, for the block drawn in its place. */
let lastEdit: { sources: string[]; slide: number; time: number } | null = null;

const VIEW_ICONS: Record<CardView, string> = {
  card: "layout-list",
  cover: "image",
  compact: "rows-3",
  minimal: "minus",
  carousel: "gallery-horizontal-end",
  grid: "layout-grid",
};

class YamlParseError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "YamlParseError";
  }
}

class NoRequiredParamsError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "NoRequiredParamsError";
  }
}

export interface CardServices {
  fetch(links: LinkMatch[]): Promise<FetchedCards>;
  fetchMetadata(url: string): Promise<LinkMetadata | undefined>;
  onCreated(count: number): void;
  /** Downloads the image to the cache; null after reporting a failure. */
  refreshImage(card: LinkMetadata): Promise<string | null>;
  /** Present when Raindrop is enabled. Returns null after reporting a failure. */
  saveToRaindrop?(card: RaindropCard): Promise<number | null>;
}

export interface CardOptions {
  thumbnailPosition: ThumbnailPosition;
  defaultView: CardView;
  theme: CardTheme;
  cacheImages: boolean;
  cacheTTL: number;
  enableWatched: boolean;
}

const DEFAULT_OPTIONS: CardOptions = {
  thumbnailPosition: "right",
  defaultView: "card",
  theme: "default",
  cacheImages: false,
  cacheTTL: 30,
  enableWatched: true,
};

function isSingleView(view: unknown): view is (typeof SINGLE_VIEWS)[number] {
  return (SINGLE_VIEWS as readonly unknown[]).includes(view);
}

export class CardProcessor {
  private source: string = "";
  private sections: string[] = [];
  private el: HTMLElement | null = null;
  private carousel: Carousel | null = null;
  private getSection: () => MarkdownSectionInformation | null = () => null;
  private options: CardOptions;

  constructor(
    private app: App,
    options: Partial<CardOptions> = {},
    private services?: CardServices
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  run(
    source: string,
    el: HTMLElement,
    getSection?: () => MarkdownSectionInformation | null
  ): void {
    if (getSection) this.getSection = getSection;
    // Live Preview passes the block of a list item with its indent
    this.source = dedent(source);
    this.sections = splitSections(this.source);
    this.el = el;
    this.draw(el);
  }

  private draw(el: HTMLElement): void {
    if (this.sections.length <= 1) {
      this.renderSection(el, 0, null);
    } else if (groupView(this.sections) === "grid") {
      const grid = el.createDiv({ cls: "cards4links-grid" });
      this.sections.forEach((_, i) => this.renderSection(grid, i, "grid"));
    } else {
      this.renderCarousel(el);
    }
  }

  private renderSection(
    parent: HTMLElement,
    index: number,
    group: "carousel" | "grid" | null
  ): void {
    try {
      this.renderCard(parent, this.parseYaml(this.sections[index]), index, group);
    } catch (error) {
      parent.appendChild(this.renderError(error as Error));
    }
  }

  private renderCarousel(el: HTMLElement): void {
    const isRedrawn =
      lastEdit !== null &&
      Date.now() - lastEdit.time < REDRAW_WINDOW_MS &&
      lastEdit.sources.some((source) => isSameSource(source, this.source));
    this.carousel = drawCarousel(
      el,
      this.sections.length,
      this.options.theme,
      isRedrawn && lastEdit ? lastEdit.slide : 0,
      (slide, i) => this.renderSection(slide, i, "carousel")
    );
  }

  /** Draws the block again, with new options when given. */
  redraw(options?: Partial<CardOptions>, services?: CardServices): void {
    if (!this.el) return;
    if (options) this.options = { ...DEFAULT_OPTIONS, ...options };
    if (services) this.services = services;
    this.rememberSlide(this.source);
    this.destroy();
    this.el.empty();
    this.draw(this.el);
  }

  /** To call when the block leaves the page. */
  destroy(): void {
    this.carousel?.destroy();
    this.carousel = null;
  }

  private rememberSlide(newSource: string, slide = this.carousel?.current()): void {
    if (slide !== undefined) {
      lastEdit = { sources: [this.source, newSource], slide, time: Date.now() };
    }
  }

  private parseYaml(source: string): LinkMetadata {
    let yaml: Partial<LinkMetadata>;
    let indent = 0;

    const normalized = source
      .split(/\r?\n|\r|\n/g)
      .map((line) =>
        line.replace(/^\t+/g, (tabs) => {
          if (indent === 0) indent = tabs.length;
          return " ".repeat(tabs.length);
        })
      )
      .join("\n");

    try {
      yaml = parseYaml(normalized) as Partial<LinkMetadata>;
    } catch (error) {
      console.error("Cards4Links YAML parse error:", error);
      throw new YamlParseError(t("error.yamlParse"));
    }

    if (!yaml || !yaml.url || !yaml.title) {
      throw new NoRequiredParamsError(t("error.requiredParams"));
    }

    return {
      url: yaml.url,
      title: yaml.title,
      description: yaml.description,
      host: yaml.host,
      favicon: yaml.favicon,
      image: yaml.image,
      imageLocal: yaml.imageLocal,
      watched: yaml.watched === true,
      view: yaml.view ?? "card",
      contentType: detectContentType(yaml.host),
      raindrop: yaml.raindrop,
      thumbnail:
        yaml.thumbnail && isThumbnailPosition(yaml.thumbnail) ? yaml.thumbnail : undefined,
    };
  }

  private renderCard(
    parent: HTMLElement,
    data: LinkMetadata,
    index: number,
    group: "carousel" | "grid" | null
  ): void {
    const { cacheImages, enableWatched, theme, thumbnailPosition } = this.options;
    const localImage =
      data.imageLocal && cacheImages
        ? resolveResourceUrl(this.app, data.imageLocal)
        : null;
    const look: CardLook = {
      view: group ?? (isSingleView(data.view) ? data.view : "card"),
      thumbnail: (!group && data.thumbnail) || thumbnailPosition,
      theme,
    };
    const { container, footer } = drawCard(parent, data, look, localImage);
    if (localImage && data.imageLocal && data.image) {
      refreshExpired(
        this.app,
        data.image,
        normalizePath(data.imageLocal),
        this.options.cacheTTL
      ).catch((e) => console.error("Cards4Links: TTL refresh failed", e));
    }

    const actions = footer.createDiv({ cls: "cards4links-actions" });
    // Keep the focus, and on phones the keyboard, as they are
    actions.addEventListener("mousedown", (e) => e.preventDefault());

    if (enableWatched) this.addWatchToggle(actions, container, data, index);
    if (this.services) {
      this.addAction(actions, "cards4links-edit", "pencil", t("aria.editCard"), () =>
        this.openEditor(data, index, look, group !== null)
      );
    }
    const more = this.addAction(actions, "cards4links-more", "more-horizontal", t("aria.moreActions"), () =>
      this.openMenu(more, data, index, look)
    );
    more.setAttribute("aria-haspopup", "menu");
  }

  private addAction(
    parent: HTMLElement,
    cls: string,
    icon: string,
    label: string,
    onClick: () => void
  ): HTMLElement {
    const button = parent.createEl("button", {
      cls: `${cls} clickable-icon`,
      attr: { "aria-label": label },
    });
    setIcon(button, icon);
    button.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    return button;
  }

  private addWatchToggle(
    actions: HTMLElement,
    container: HTMLElement,
    data: LinkMetadata,
    index: number
  ): void {
    const label = data.contentType === "video" ? t("label.watched") : t("label.read");
    const button = this.addAction(actions, "cards4links-watch-toggle", "circle", "", () => {
      const watched = container.dataset.watched !== "true";
      if (!this.updateCardBlock(index, "watched", watched)) return;
      container.dataset.watched = String(watched);
      show(watched);
    });
    const show = (watched: boolean): void => {
      setIcon(button, watched ? "circle-check" : "circle");
      button.setAttribute(
        "aria-label",
        watched ? t("aria.markUnread") : t("aria.markAs", { label })
      );
    };
    show(data.watched === true);
  }

  private openMenu(
    button: HTMLElement,
    data: LinkMetadata,
    index: number,
    look: CardLook
  ): void {
    const { services } = this;
    const isGroup = this.sections.length > 1;
    const menu = new Menu();
    const add = (title: string, icon: string, onClick: () => void): void => {
      menu.addItem((item) => item.setTitle(title).setIcon(icon).onClick(onClick));
    };

    for (const view of isGroup ? GROUP_VIEWS : SINGLE_VIEWS) {
      menu.addItem((item) =>
        item
          .setTitle(t(`settings.view.${view}`))
          .setIcon(VIEW_ICONS[view])
          .setChecked(view === look.view)
          .onClick(() => {
            this.writeSections(this.sections.map((s) => setField(s, "view", view)));
          })
      );
    }
    menu.addSeparator();

    add(t("menu.copyUrl"), "copy", () => {
      void navigator.clipboard.writeText(data.url);
      new Notice(t("notice.urlCopied"));
    });
    if (services && this.options.cacheImages && data.image) {
      add(t("menu.refreshImage"), "refresh-cw", () =>
        void this.refreshImage(services, data, index)
      );
    }
    if (services?.saveToRaindrop) {
      const saved = Boolean(data.raindrop);
      add(
        t(saved ? "aria.savedToRaindrop" : "aria.saveToRaindrop"),
        saved ? "bookmark-check" : "bookmark-plus",
        () => void this.saveToRaindrop(services, data, index)
      );
    }
    if (services) {
      add(t(isGroup ? "menu.addLinks" : "aria.turnIntoCarousel"), "plus", () => {
        new AddLinksModal(this.app, (links, isCancelled) =>
          this.addLinks(services, links, isCancelled)
        ).open();
      });
    }
    if (isGroup) {
      add(t("menu.removeCard"), "circle-minus", () => {
        const { defaultView } = this.options;
        const single = isSingleView(defaultView) ? defaultView : "card";
        this.writeSections(removeSection(this.sections, index, single));
      });
    }
    add(t(isGroup ? "menu.deleteGroup" : "menu.deleteCard"), "trash-2", () => this.deleteBlock());

    const rect = button.getBoundingClientRect();
    menu.showAtPosition(
      { x: rect.right, y: rect.bottom, left: true },
      button.ownerDocument
    );
  }

  /** Downloads the image again and shows it. */
  private async refreshImage(
    services: CardServices,
    data: LinkMetadata,
    index: number
  ): Promise<void> {
    const path = await services.refreshImage(data);
    if (path === null) return;
    // Same path, new content: there is nothing to write, only to draw again
    if (path === data.imageLocal) this.redraw();
    else this.updateCardBlock(index, "imageLocal", path);
  }

  private async saveToRaindrop(
    services: CardServices,
    data: LinkMetadata,
    index: number
  ): Promise<void> {
    if (data.raindrop) {
      new Notice(t("raindrop.alreadySaved"));
      return;
    }
    const id = await services.saveToRaindrop?.(data);
    if (id && this.updateCardBlock(index, "raindrop", id)) {
      new Notice(t("raindrop.saved", { count: 1 }));
    }
  }

  private openEditor(
    data: LinkMetadata,
    index: number,
    look: CardLook,
    isGroup: boolean
  ): void {
    const { services } = this;
    if (!services) return;
    const card: CardDraft = {
      url: String(data.url),
      title: String(data.title),
      description: String(data.description ?? ""),
      image: String(data.image ?? ""),
      favicon: data.favicon,
      thumbnail: data.thumbnail ?? "",
    };
    new CardEditModal(this.app, {
      isNew: false,
      card,
      look,
      defaultThumbnail: this.options.thumbnailPosition,
      canChooseView: !isGroup,
      fetch: (url) => services.fetchMetadata(url),
      save: async (draft, view) => {
        let section = this.sections[index];
        // Only what changed: the rest stays as the user wrote it
        for (const field of ["url", "title", "description", "image", "favicon", "thumbnail"] as const) {
          if ((draft[field] ?? "") !== (card[field] ?? "")) {
            section = setField(section, field, draft[field] ?? "");
          }
        }
        if (draft.url !== card.url) {
          section = setField(section, "host", hostOf(draft.url));
          section = setField(section, "raindrop", "");
        }
        if (!isGroup && view !== look.view) section = setField(section, "view", view);
        if (section === this.sections[index]) return true;
        return this.writeSection(index, section);
      },
    }).open();
  }

  /** Returns the links still to be added: the ones that failed. */
  private async addLinks(
    services: CardServices,
    links: LinkMatch[],
    isCancelled: () => boolean
  ): Promise<LinkMatch[]> {
    const { sections, failed } = await services.fetch(links);
    if (isCancelled()) return links;
    if (sections.length > 0) {
      if (!this.writeSections(appendSections(this.sections, sections), this.sections.length)) return links;
      services.onCreated(sections.length);
    }
    if (failed.length > 0) {
      new Notice(t("notice.linksNotAdded", { count: failed.length }));
    }
    return failed;
  }

  private updateCardBlock(
    index: number,
    field: CardField,
    value: boolean | string | number
  ): boolean {
    return this.writeSection(index, setField(this.sections[index], field, value));
  }

  private writeSection(index: number, section: string): boolean {
    return this.writeSections(this.sections.map((s, i) => (i === index ? section : s)));
  }

  /** `slide` is the one to show afterwards, by default the current one. */
  private writeSections(newSections: string[], slide?: number): boolean {
    const newSource = joinSections(newSections);

    // Writing redraws the block: tell the new carousel which slide to show
    this.rememberSlide(newSource, slide);
    if (!this.replaceBlock(this.source, newSource)) return false;

    this.sections = newSections;
    this.source = newSource;
    return true;
  }

  private replaceBlock(oldSource: string, newSource: string): boolean {
    return this.changeBlock(oldSource, (_, block) => ({
      start: block.start,
      end: block.end,
      content: formatCardBlock(block, newSource),
    }));
  }

  /** Deletes the whole block, single card or group. */
  private deleteBlock(): void {
    const isDeleted = this.changeBlock(this.source, (text, block) => ({
      ...blockToDelete(text, block),
      content: "",
    }));
    if (isDeleted) new Notice(t("notice.deleted"));
  }

  /** Finds this block in the note and applies a change; false when it can't. */
  private changeBlock(
    source: string,
    getChange: (text: string, block: CardBlock) => TextChange
  ): boolean {
    const markdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!markdownView) {
      new Notice(t("notice.cannotEditReading"));
      return false;
    }
    const editor = markdownView.editor;
    if (!editor) return false;

    const text = editor.getValue();
    const block = findRenderedBlock(text, source, this.getSection());
    if (!block) {
      new Notice(t("notice.errorUpdatingCard"));
      return false;
    }

    try {
      EditorExtensions.applyChanges(editor, text, [getChange(text, block)]);
    } catch (e) {
      console.error("Cards4Links: failed to update code block", e);
      new Notice(t("notice.errorUpdatingCard"));
      return false;
    }
    return true;
  }

  private renderError(error: Error): HTMLElement {
    const container = createDiv({ cls: "cards4links-error" });
    container.setText(t("error.cardlink", { message: error.message }));
    return container;
  }
}
