import { App, Modal, setIcon } from "obsidian";
import { t } from "./i18n";

/** Numbers of created cards that unlock an achievement. */
export const ACHIEVEMENTS = [1, 3, 5, 10, 50, 100, 1000] as const;
export type Achievement = (typeof ACHIEVEMENTS)[number];

/** Achievements reached with `count` cards and not yet in `shown`. */
export function newAchievements(count: number, shown: number[]): Achievement[] {
  return ACHIEVEMENTS.filter((goal) => count >= goal && !shown.includes(goal));
}

export function achievementNotice(goal: Achievement): string {
  const name = t(`achievement.${goal}`);
  return `🏆 ${t("achievements.unlocked", { name })}\n${t(`milestone.${goal}`)}`;
}

/** Lists every achievement: name and tip when reached, progress for the next. */
export class AchievementsModal extends Modal {
  constructor(
    app: App,
    private count: number
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t("achievements.title"));
    const next = ACHIEVEMENTS.find((goal) => this.count < goal);
    const list = this.contentEl.createEl("ul", { cls: "cards4links-achievements" });

    for (const goal of ACHIEVEMENTS) {
      const isReached = this.count >= goal;
      const row = list.createEl("li", { cls: "cards4links-achievement" });
      row.classList.toggle("cards4links-achievement-reached", isReached);
      setIcon(
        row.createSpan({ cls: "cards4links-achievement-icon" }),
        isReached ? "trophy" : "lock"
      );

      const body = row.createDiv({ cls: "cards4links-achievement-body" });
      body.createDiv({ cls: "cards4links-achievement-name", text: t(`achievement.${goal}`) });
      if (isReached) {
        body.createDiv({ cls: "cards4links-achievement-text", text: t(`milestone.${goal}`) });
      } else if (goal === next) {
        body.createEl("progress", {
          attr: {
            max: String(goal),
            value: String(this.count),
            "aria-label": t("achievements.progress", { count: this.count, goal }),
          },
        });
      }
      row.createDiv({
        cls: "cards4links-achievement-goal",
        text: isReached ? String(goal) : `${this.count} / ${goal}`,
      });
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
