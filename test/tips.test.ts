import { expect, it } from "vitest";
import { setLanguage, t } from "../src/i18n";
import { CARD_MILESTONES, TipsModal } from "../src/tips-modal";
import { FakeApp } from "./mocks/fakes";

it("lists the welcome and the tips already received, in order", () => {
  const modal = new TipsModal(new FakeApp().asApp(), [10, 1]);
  modal.open();
  const texts = [...modal.contentEl.querySelectorAll("li")].map((li) => li.textContent);
  expect(texts).toEqual([t("notice.welcome"), t("milestone.1"), t("milestone.10")]);
  modal.close();
});

it("has a text for every tip in both languages", () => {
  for (const lang of ["en", "it"] as const) {
    setLanguage(lang);
    for (const { key } of CARD_MILESTONES) expect(t(key)).toBeTruthy();
  }
  setLanguage("en");
});
