import { App, ButtonComponent, Modal, Setting } from "obsidian";
import { t } from "./i18n";
import type { Bookmark, BookmarkPage } from "./raindrop";

const SEARCH_DELAY_MS = 350;

export interface RaindropSearchActions {
  search(query: string, page: number): Promise<BookmarkPage>;
  insert(bookmarks: Bookmark[]): Promise<void>;
  /** Text to show for a failed request. */
  describeError(error: unknown): string;
}

export class RaindropSearchModal extends Modal {
  private query = "";
  private page = 0;
  /** Latest request; answers to older ones are dropped. */
  private requestId = 0;
  private timer = 0;
  /** Selection survives a new search. */
  private selected = new Map<number, Bookmark>();
  private listEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private moreButton!: ButtonComponent;
  private insertButton!: ButtonComponent;

  constructor(
    app: App,
    private actions: RaindropSearchActions
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.addClass("cards4links-modal");
    contentEl.createEl("h2", { text: t("raindrop.searchTitle") });

    const input = contentEl.createEl("input", {
      cls: "cards4links-raindrop-search",
      attr: {
        type: "search",
        placeholder: t("raindrop.searchPlaceholder"),
        "aria-label": t("raindrop.searchPlaceholder"),
      },
    });
    input.addEventListener("input", () => {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        this.query = input.value.trim();
        void this.load(0);
      }, SEARCH_DELAY_MS);
    });
    input.focus();

    this.listEl = contentEl.createDiv({ cls: "cards4links-raindrop-list" });
    this.statusEl = contentEl.createDiv({
      cls: "cards4links-raindrop-status",
      attr: { role: "status" },
    });

    new Setting(contentEl)
      .addButton((btn) => {
        this.moreButton = btn;
        btn.setButtonText(t("raindrop.loadMore")).setDisabled(true);
        btn.onClick(() => {
          void this.load(this.page + 1);
        });
      })
      .addButton((btn) => {
        this.insertButton = btn;
        btn.setCta();
        btn.onClick(() => {
          void this.insert();
        });
      });
    this.updateInsertButton();

    void this.load(0);
  }

  private async load(page: number): Promise<void> {
    const id = ++this.requestId;
    this.statusEl.setText(t("raindrop.searching"));
    this.moreButton.setDisabled(true);
    if (page === 0) this.listEl.empty();

    try {
      const result = await this.actions.search(this.query, page);
      if (id !== this.requestId) return;
      this.page = page;
      for (const bookmark of result.bookmarks) this.renderRow(bookmark);
      this.moreButton.setDisabled(!result.hasMore);
      const isEmpty = this.listEl.childElementCount === 0;
      this.statusEl.setText(isEmpty ? t("raindrop.noResults") : "");
    } catch (e) {
      if (id !== this.requestId) return;
      this.statusEl.setText(this.actions.describeError(e));
      this.moreButton.setDisabled(page === 0);
    }
  }

  private renderRow(bookmark: Bookmark): void {
    const row = this.listEl.createEl("label", { cls: "cards4links-raindrop-row" });
    const checkbox = row.createEl("input", { attr: { type: "checkbox" } });
    checkbox.checked = this.selected.has(bookmark.id);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) this.selected.set(bookmark.id, bookmark);
      else this.selected.delete(bookmark.id);
      this.updateInsertButton();
    });
    const text = row.createDiv({ cls: "cards4links-raindrop-text" });
    text.createDiv({ cls: "cards4links-raindrop-title", text: bookmark.title });
    text.createDiv({ cls: "cards4links-raindrop-host", text: bookmark.host });
  }

  private updateInsertButton(): void {
    const count = this.selected.size;
    this.insertButton
      .setButtonText(t(count > 1 ? "raindrop.insertCarousel" : "raindrop.insertCard", { count }))
      .setDisabled(count === 0);
  }

  private async insert(): Promise<void> {
    this.insertButton.setDisabled(true);
    try {
      await this.actions.insert([...this.selected.values()]);
      this.close();
    } catch (e) {
      console.error("Cards4Links: failed to insert bookmarks", e);
      this.statusEl.setText(this.actions.describeError(e));
      this.updateInsertButton();
    }
  }

  onClose(): void {
    this.requestId++;
    window.clearTimeout(this.timer);
    this.contentEl.empty();
  }
}
