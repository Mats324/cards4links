import { expect, it } from "vitest";
import {
  ACHIEVEMENTS,
  achievementNotice,
  AchievementsModal,
  newAchievements,
} from "../src/achievements";
import { setLanguage } from "../src/i18n";
import type { Cards4LinksSettings } from "../src/settings";
import { FakeApp, makePlugin } from "./mocks/fakes";
import { notices } from "./mocks/obsidian";

function create(counts: number[], settings: Partial<Cards4LinksSettings> = {}) {
  const plugin = makePlugin(new FakeApp(), settings) as ReturnType<typeof makePlugin> & {
    onCardsCreated(count: number): void;
  };
  for (const count of counts) plugin.onCardsCreated(count);
  return plugin.settings;
}

it("gives one notice at 1, 3, 5, 10, 50, 100 and 1000 cards", () => {
  const settings = create(Array.from({ length: 1100 }, () => 1));
  expect(notices).toEqual([1, 3, 5, 10, 50, 100, 1000].map((n) => achievementNotice(n as 1)));
  expect(settings.milestonesShown).toEqual([...ACHIEVEMENTS]);
});

it("shows only the highest when a carousel passes several", () => {
  const settings = create([6]);
  expect(notices).toEqual([achievementNotice(5)]);
  expect(settings.milestonesShown).toEqual([1, 3, 5]);
});

it("stays silent when notices are off, without giving them later", () => {
  const settings = create([10], { achievementNotices: false });
  expect(notices).toEqual([]);
  expect(newAchievements(10, settings.milestonesShown as number[])).toEqual([]);
});

it("does not repeat what an earlier version already announced", () => {
  create([1], { cardsCreated: 100, milestonesShown: [1, 3, 5, 10, 25, 50, 100] });
  expect(notices).toEqual([]);
});

it("shows tips for those reached and progress for the next one only", () => {
  const modal = new AchievementsModal(new FakeApp().asApp(), 12);
  modal.open();
  const rows = [...modal.contentEl.querySelectorAll("li")];
  const reached = rows.filter((r) => r.classList.contains("cards4links-achievement-reached"));
  expect([rows.length, reached.length]).toEqual([7, 4]);
  expect(modal.contentEl.querySelectorAll(".cards4links-achievement-text")).toHaveLength(4);
  const bars = modal.contentEl.querySelectorAll("progress");
  expect(bars).toHaveLength(1);
  expect([bars[0].value, bars[0].max]).toEqual([12, 50]);
  modal.close();
});

it("has a name and a tip for every achievement in both languages", () => {
  for (const lang of ["en", "it"] as const) {
    setLanguage(lang);
    for (const goal of ACHIEVEMENTS) expect(achievementNotice(goal)).not.toContain("undefined");
  }
  setLanguage("en");
});
