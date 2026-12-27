import { App, MarkdownSectionInformation, MarkdownView, Menu, Notice, TFile, normalizePath, parseYaml, setIcon } from "obsidian";
import { LinkMetadata, ContentType } from "./metadata-parser";
import { GROUP_VIEWS, SINGLE_VIEWS } from "./settings";
import type { ThumbnailPosition, CardView, CardTheme } from "./settings";
import { CardDraft, CardEditModal } from "./card-edit-modal";
import { CardLook, drawCard, hostOf } from "./card-view";
import { EditorExtensions } from "./editor-extensions";
import { AddLinksModal } from "./add-links-modal";
import type { FetchedCards } from "./card-generator";
import type { RaindropCard } from "./raindrop";
import type { LinkMatch } from "./utils";
import {
  appendSections,
  findRenderedBlock,
  CardField,
  formatCardBlock,
  groupView,
  isSameSource,
  joinSections,
  removeSection,
  setField,
  splitSections,
} from "./card-block";
import { t } from "./i18n";
import {
  resolveResourceUrl,
  getManifest,
  isExpired,
  ensureFolder,
  downloadImage,
  addToManifest,
} from "./image-cache";

function detectContentType(host: string | undefined): ContentType {
  if (!host) return "article";
  const videoHosts = [
    "youtube.com", "youtu.be", "vimeo.com", "twitch.tv",
    "dailymotion.com", "kick.com", "facebook.com",
  ];
  return videoHosts.some((h) => host.includes(h)) ? "video" : "article";
}

const REDRAW_WINDOW_MS = 2000;

/** Carousel position at the latest edit, for the block drawn in its place. */
let lastEdit: { source: string; slide: number; time: number } | null = null;

/** Distance between the starts of two slides. */
function slideStep(viewport: HTMLElement): number {
  const [first, second] = Array.from(
    viewport.querySelectorAll<HTMLElement>(".cards4links-carousel-slide")
  );
  return second ? second.offsetLeft - first.offsetLeft : 0;
}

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
  private viewport: HTMLElement | null = null;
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
    this.source = source;
    this.sections = splitSections(source);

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
    const total = this.sections.length;
    const carousel = el.createDiv({
      cls: "cards4links-carousel",
      attr: {
        role: "region",
        "aria-label": t("aria.carousel"),
        "aria-roledescription": t("aria.carouselRoledescription"),
        "data-theme": this.options.theme,
      },
    });
    const viewport = carousel.createDiv({
      cls: "cards4links-carousel-viewport",
      attr: { "aria-live": "off", tabindex: "0" },
    });
    this.viewport = viewport;

    const track = viewport.createDiv({ cls: "cards4links-carousel-track" });
    for (let i = 0; i < total; i++) {
      const slide = track.createDiv({
        cls: "cards4links-carousel-slide",
        attr: {
          role: "group",
          "aria-roledescription": t("aria.slideRoledescription"),
          "aria-label": t("aria.slideOf", { current: i + 1, total }),
        },
      });
      this.renderSection(slide, i, "carousel");
    }

    const dots = carousel.createDiv({
      cls: "cards4links-carousel-dots",
      attr: { role: "tablist", "aria-label": t("aria.slideNavigation") },
    });
    for (let i = 0; i < total; i++) {
      const dot = dots.createEl("button", {
        cls: "cards4links-carousel-dot",
        attr: {
          role: "tab",
          "aria-selected": i === 0 ? "true" : "false",
          "aria-label": t("aria.goToSlide", { index: i + 1 }),
          "data-index": String(i),
        },
      });
      dot.classList.toggle("cards4links-carousel-dot-active", i === 0);
    }

    const prevBtn = carousel.createEl("button", {
      cls: "cards4links-carousel-prev",
      attr: { "aria-label": t("aria.previousSlide"), disabled: "" },
    });
    setIcon(prevBtn, "chevron-left");
    const nextBtn = carousel.createEl("button", {
      cls: "cards4links-carousel-next",
      attr: { "aria-label": t("aria.nextSlide") },
    });
    setIcon(nextBtn, "chevron-right");

    this.setupCarouselNav(viewport, dots, prevBtn, nextBtn);
    this.restoreSlide(viewport, track);
  }

  private restoreSlide(viewport: HTMLElement, track: HTMLElement): void {
    if (
      !lastEdit ||
      Date.now() - lastEdit.time > REDRAW_WINDOW_MS ||
      !isSameSource(lastEdit.source, this.source)
    ) {
      return;
    }
    const index = Math.min(lastEdit.slide, track.children.length - 1);
    window.requestAnimationFrame(() => {
      const slide = track.children[index] as HTMLElement;
      viewport.scrollTo({ left: slide.offsetLeft, behavior: "instant" });
    });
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
      thumbnail: thumbnailPosition,
      theme,
    };
    const { container, footer } = drawCard(parent, data, look, localImage);
    if (localImage) void this.checkTtl(data);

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
        new AddLinksModal(this.app, (links) => this.addLinks(services, links)).open();
      });
    }
    if (isGroup) {
      add(t("menu.removeCard"), "trash-2", () => {
        const { defaultView } = this.options;
        const single = isSingleView(defaultView) ? defaultView : "card";
        this.writeSections(removeSection(this.sections, index, single));
      });
    }

    const rect = button.getBoundingClientRect();
    menu.showAtPosition(
      { x: rect.right, y: rect.bottom, left: true },
      button.ownerDocument
    );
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
    };
    new CardEditModal(this.app, {
      isNew: false,
      card,
      look,
      canChooseView: !isGroup,
      fetch: (url) => services.fetchMetadata(url),
      save: async (draft, view) => {
        let section = this.sections[index];
        // Only what changed: the rest stays as the user wrote it
        for (const field of ["url", "title", "description", "image", "favicon"] as const) {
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
    links: LinkMatch[]
  ): Promise<LinkMatch[]> {
    const { sections, failed } = await services.fetch(links);
    if (sections.length > 0) {
      if (!this.writeSections(appendSections(this.sections, sections))) return links;
      services.onCreated(sections.length);
    }
    if (failed.length > 0) {
      new Notice(t("notice.linksNotAdded", { count: failed.length }));
    }
    return failed;
  }

  private async checkTtl(data: LinkMetadata): Promise<void> {
    if (!data.imageLocal || this.options.cacheTTL <= 0 || !data.image) return;
    // The manifest sits next to the image, whichever note is active
    const imagePath = normalizePath(data.imageLocal);
    const slash = imagePath.lastIndexOf("/");
    const folder = imagePath.slice(0, Math.max(slash, 0));
    const filename = imagePath.slice(slash + 1);
    const manifest = await getManifest(this.app, folder);
    const entry = manifest.files.find((f) => f.filename === filename);
    if (!entry) return;
    if (!isExpired(entry, this.options.cacheTTL)) return;

    try {
      const buffer = await downloadImage(data.image);
      const file = this.app.vault.getAbstractFileByPath(imagePath);
      if (file instanceof TFile) {
        await this.app.vault.modifyBinary(file, buffer);
      } else {
        await ensureFolder(this.app, folder);
        await this.app.vault.createBinary(imagePath, buffer);
      }
      const tf = this.app.vault.getAbstractFileByPath(imagePath);
      await addToManifest(this.app, folder, {
        filename,
        originalUrl: data.image,
        cachedAt: new Date().toISOString(),
        size: tf instanceof TFile ? tf.stat.size : 0,
      });
    } catch (e) {
      console.error("Cards4Links: TTL refresh failed", e);
    }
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

  private writeSections(newSections: string[]): boolean {
    const newSource = joinSections(newSections);

    // Writing redraws the block: tell the new carousel which slide to show
    const viewport = this.viewport;
    if (viewport) {
      const slide = Math.round(viewport.scrollLeft / (slideStep(viewport) || 1));
      lastEdit = { source: newSource, slide, time: Date.now() };
    }
    if (!this.replaceBlock(this.source, newSource)) return false;

    this.sections = newSections;
    this.source = newSource;
    return true;
  }

  private replaceBlock(oldSource: string, newSource: string): boolean {
    const markdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!markdownView) {
      new Notice(t("notice.cannotEditReading"));
      return false;
    }
    const editor = markdownView.editor;
    if (!editor) return false;

    const text = editor.getValue();
    const block = findRenderedBlock(text, oldSource, this.getSection());
    if (!block) {
      new Notice(t("notice.errorUpdatingCard"));
      return false;
    }

    try {
      EditorExtensions.applyChanges(editor, text, [
        {
          start: block.start,
          end: block.end,
          content: formatCardBlock(block, newSource),
        },
      ]);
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

  private setupCarouselNav(
    viewport: HTMLElement,
    dotsContainer: HTMLElement,
    prevBtn: HTMLElement,
    nextBtn: HTMLElement
  ): void {
    const slides = Array.from(viewport.querySelectorAll<HTMLElement>(".cards4links-carousel-slide"));
    const dots = Array.from(dotsContainer.querySelectorAll<HTMLElement>(".cards4links-carousel-dot"));
    if (slides.length === 0) return;

    const updateNav = (): void => {
      const scrollLeft = viewport.scrollLeft;
      const maxScroll = viewport.scrollWidth - viewport.clientWidth;
      const atStart = scrollLeft <= 1;
      const atEnd = scrollLeft >= maxScroll - 1;

      prevBtn.toggleAttribute("disabled", atStart);
      nextBtn.toggleAttribute("disabled", atEnd);

      let closestIdx = 0;
      let closestDist = Infinity;
      slides.forEach((slide, i) => {
        const dist = Math.abs(slide.offsetLeft - scrollLeft);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = i;
        }
      });

      dots.forEach((dot, i) => {
        const isActive = i === closestIdx;
        dot.classList.toggle("cards4links-carousel-dot-active", isActive);
        dot.setAttribute("aria-selected", isActive ? "true" : "false");
      });
    };

    let scrollTimer = 0;
    viewport.addEventListener("scroll", () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(updateNav, 60);
    });

    prevBtn.addEventListener("click", () => {
      void viewport.scrollBy({ left: -slideStep(viewport), behavior: "smooth" });
    });

    nextBtn.addEventListener("click", () => {
      void viewport.scrollBy({ left: slideStep(viewport), behavior: "smooth" });
    });

    dotsContainer.addEventListener("click", (e) => {
      const dot = (e.target as HTMLElement).closest<HTMLElement>(".cards4links-carousel-dot");
      if (!dot) return;
      const idx = parseInt(dot.dataset.index ?? "0", 10);
      const target = slides[idx];
      if (target) {
        viewport.scrollTo({ left: target.offsetLeft, behavior: "smooth" });
      }
    });

    viewport.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        void viewport.scrollBy({ left: -slideStep(viewport), behavior: "smooth" });
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        void viewport.scrollBy({ left: slideStep(viewport), behavior: "smooth" });
      }
    });

    window.requestAnimationFrame(() => updateNav());
  }
}
