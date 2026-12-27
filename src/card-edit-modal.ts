import { App, ButtonComponent, Modal, Notice, Setting, TextAreaComponent, TextComponent } from "obsidian";
import { CardLook, drawCard, hostOf } from "./card-view";
import { t } from "./i18n";
import type { LinkMetadata } from "./metadata-parser";
import { SINGLE_VIEWS, isCardView, type CardView } from "./settings";
import { normalizeUrl } from "./utils";

export interface CardDraft {
  url: string;
  title: string;
  description: string;
  image: string;
  favicon?: string;
}

export interface CardEditOptions {
  isNew: boolean;
  card: CardDraft;
  look: CardLook;
  /** Off for cards in a group, which share one view. */
  canChooseView: boolean;
  fetch(url: string): Promise<LinkMetadata | undefined>;
  /** Writes the card; false keeps the window open. */
  save(card: CardDraft, view: CardView): Promise<boolean>;
}

/** One window to create a card and to change an existing one. */
export class CardEditModal extends Modal {
  private card: CardDraft;
  private look: CardLook;
  private inputs = new Map<keyof CardDraft, TextComponent | TextAreaComponent>();
  private previewEl!: HTMLElement;
  private fetchButton!: ButtonComponent;
  private saveButton!: ButtonComponent;
  /** URL the current icon belongs to. */
  private faviconUrl: string;

  constructor(
    app: App,
    private options: CardEditOptions
  ) {
    super(app);
    this.card = { ...options.card };
    this.look = { ...options.look };
    this.faviconUrl = this.card.url;
  }

  onOpen(): void {
    const { contentEl, options } = this;
    contentEl.addClass("cards4links-modal");
    contentEl.createEl("h2", {
      text: t(options.isNew ? "editor.createTitle" : "editor.editTitle"),
    });
    this.previewEl = contentEl.createDiv({
      cls: "cards4links-preview",
      attr: { inert: "" },
    });

    const urlSetting = this.addField(contentEl, "url", t("editor.url"));
    urlSetting.addButton((btn) => {
      this.fetchButton = btn;
      btn.setButtonText(t("editor.fetch"));
      btn.setTooltip(t("editor.fetchDesc"));
      btn.onClick(() => {
        void this.fetchDetails(true);
      });
    });
    this.addField(contentEl, "title", t("editor.title"), t("editor.titleDesc"));
    this.addField(contentEl, "description", t("modal.description"));
    this.addField(contentEl, "image", t("modal.imageUrl"));

    if (options.canChooseView) {
      new Setting(contentEl).setName(t("editor.view")).addDropdown((dropdown) => {
        for (const view of SINGLE_VIEWS) {
          dropdown.addOption(view, t(`settings.view.${view}`));
        }
        dropdown.setValue(this.look.view);
        dropdown.onChange((view) => {
          if (!isCardView(view)) return;
          this.look.view = view;
          this.drawPreview();
        });
      });
    }

    new Setting(contentEl)
      .addButton((btn) => {
        this.saveButton = btn;
        btn.setButtonText(t(options.isNew ? "editor.create" : "ui.save"));
        btn.setCta();
        btn.onClick(() => {
          void this.submit();
        });
      })
      .addButton((btn) => {
        btn.setButtonText(t("ui.cancel"));
        btn.onClick(() => {
          this.close();
        });
      });

    this.drawPreview();
    if (options.isNew && this.card.url) void this.fetchDetails(true);
  }

  private addField(
    parent: HTMLElement,
    field: "url" | "title" | "description" | "image",
    name: string,
    desc?: string
  ): Setting {
    const setting = new Setting(parent).setName(name);
    if (desc) setting.setDesc(desc);
    const setup = (input: TextComponent | TextAreaComponent): void => {
      this.inputs.set(field, input);
      input.setValue(this.card[field]);
      input.onChange((value) => {
        this.card[field] = value.trim();
        this.drawPreview();
      });
    };
    if (field === "description") {
      setting.addTextArea((area) => {
        area.inputEl.rows = 3;
        setup(area);
      });
    } else {
      setting.addText(setup);
    }
    return setting;
  }

  private drawPreview(): void {
    const { title, url, description, image } = this.card;
    this.previewEl.empty();
    drawCard(
      this.previewEl,
      {
        url,
        title: title || t("editor.title"),
        description,
        image,
        favicon: this.currentFavicon(),
        host: hostOf(normalizeUrl(url)),
      },
      this.look
    );
  }

  private currentFavicon(): string | undefined {
    return this.card.url === this.faviconUrl ? this.card.favicon : undefined;
  }

  /** Normalized address, or null after telling what is wrong. */
  private readUrl(): string | null {
    const url = normalizeUrl(this.card.url);
    const isValid =
      this.card.url !== "" && !/\s/.test(url) && URL.canParse(url) && !/^javascript:/i.test(url);
    if (isValid) return url;
    new Notice(t("editor.invalidUrl"));
    return null;
  }

  /** Reads the page; without `overwrite` it only fills empty fields. */
  private async fetchDetails(overwrite: boolean): Promise<void> {
    const url = this.readUrl();
    if (!url) return;

    this.fetchButton.setDisabled(true).setButtonText(t("editor.fetching"));
    const details = await this.options.fetch(url);
    this.fetchButton.setDisabled(false).setButtonText(t("editor.fetch"));
    if (!details) {
      new Notice(t("notice.fetchFailed"));
      return;
    }

    for (const field of ["title", "description", "image"] as const) {
      const value = details[field];
      if (!value || (!overwrite && this.card[field])) continue;
      this.card[field] = value;
      this.inputs.get(field)?.setValue(value);
    }
    this.card.favicon = details.favicon;
    this.faviconUrl = this.card.url;
    this.drawPreview();
  }

  private async submit(): Promise<void> {
    const url = this.readUrl();
    if (!url) return;

    this.saveButton.setDisabled(true);
    try {
      if (!this.card.title) await this.fetchDetails(false);
      const saved = await this.options.save(
        {
          ...this.card,
          url,
          title: this.card.title || hostOf(url) || url,
          favicon: this.currentFavicon(),
        },
        this.look.view
      );
      if (saved) this.close();
    } catch (e) {
      console.error("Cards4Links: failed to save the card", e);
      new Notice(t("notice.errorUpdatingCard"));
    } finally {
      this.saveButton.setDisabled(false);
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
