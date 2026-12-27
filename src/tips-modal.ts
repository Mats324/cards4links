import { App, Modal } from "obsidian";
import { TKey, t } from "./i18n";

/** Tips shown once each, as the number of created cards grows. */
export const CARD_MILESTONES: { threshold: number; key: TKey }[] = [
  { threshold: 1, key: "milestone.1" },
  { threshold: 3, key: "milestone.3" },
  { threshold: 5, key: "milestone.5" },
  { threshold: 10, key: "milestone.10" },
  { threshold: 25, key: "milestone.25" },
  { threshold: 50, key: "milestone.50" },
  { threshold: 100, key: "milestone.100" },
];

/** Lists the tips already shown, for those who missed the notice. */
export class TipsModal extends Modal {
  constructor(
    app: App,
    private milestonesShown: number[]
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t("settings.tips"));
    const list = this.contentEl.createEl("ul");
    list.createEl("li", { text: t("notice.welcome") });
    for (const { threshold, key } of CARD_MILESTONES) {
      if (this.milestonesShown.includes(threshold)) list.createEl("li", { text: t(key) });
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
