import { App, ButtonComponent, Modal, Notice, Setting, TextAreaComponent } from "obsidian";
import { t } from "./i18n";
import { findLinks, LinkMatch } from "./utils";

export class AddLinksModal extends Modal {
  private input!: TextAreaComponent;
  private addButton!: ButtonComponent;
  private isClosed = false;

  constructor(
    app: App,
    /** Adds the links and returns those that could not be added. */
    private addLinks: (
      links: LinkMatch[],
      isCancelled: () => boolean
    ) => Promise<LinkMatch[]>
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.addClass("cards4links-modal");
    contentEl.createEl("h2", { text: t("modal.addLinksTitle") });

    new Setting(contentEl)
      .setName(t("modal.links"))
      .setDesc(t("modal.linksDesc"))
      .addTextArea((text) => {
        this.input = text;
        text.inputEl.rows = 4;
        text.inputEl.focus();
      });

    new Setting(contentEl)
      .addButton((btn) => {
        this.addButton = btn;
        btn.setButtonText(t("ui.add"));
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
  }

  private async submit(): Promise<void> {
    const links = findLinks(this.input.getValue());
    if (links.length === 0) {
      new Notice(t("notice.noLinks"));
      return;
    }

    this.addButton.setDisabled(true).setButtonText(t("ui.adding"));
    let remaining = links;
    try {
      remaining = await this.addLinks(links, () => this.isClosed);
    } catch (e) {
      console.error("Cards4Links: failed to add links", e);
      new Notice(t("notice.errorUpdatingCard"));
    }

    if (this.isClosed) return;
    if (remaining.length === 0) {
      this.close();
      return;
    }
    // Keep what is left, so it can be fixed and tried again
    this.input.setValue(remaining.map((link) => link.raw).join("\n"));
    this.addButton.setDisabled(false).setButtonText(t("ui.add"));
  }

  onClose(): void {
    this.isClosed = true;
    this.contentEl.empty();
  }
}
