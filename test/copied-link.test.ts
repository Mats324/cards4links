import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CopiedLink } from "../src/copied-link";
import { Platform } from "./mocks/obsidian";

const readText = vi.fn<() => Promise<string>>();

beforeEach(() => {
  readText.mockReset();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText } });
});
afterEach(() => {
  Platform.isIosApp = false;
});

it("offers a copied link once, until another one is copied", async () => {
  const copied = new CopiedLink();
  readText.mockResolvedValue(" https://aaa.com/x\n");
  expect(await copied.next()).toBe("https://aaa.com/x");
  copied.markChanged();
  expect(await copied.next()).toBeNull();
  copied.markChanged();
  readText.mockResolvedValue("https://bbb.com");
  expect(await copied.next()).toBe("https://bbb.com");
});

it("does not read the clipboard again when nothing can have changed it", async () => {
  const copied = new CopiedLink();
  readText.mockResolvedValue("secret");
  await copied.next();
  await copied.next();
  expect(readText).toHaveBeenCalledTimes(1);
});

it.each(["my password", "", "https://aaa.com and more", "https://aaa.com/a.png"])(
  "ignores %j",
  async (text) => {
    readText.mockResolvedValue(text);
    expect(await new CopiedLink().next()).toBeNull();
  }
);

it("ignores a refused permission", async () => {
  readText.mockRejectedValue(new Error("denied"));
  expect(await new CopiedLink().next()).toBeNull();
});

it("never reads by itself on iPhone, where it would ask for permission", async () => {
  Platform.isIosApp = true;
  expect(await new CopiedLink().next()).toBe("");
  expect(readText).not.toHaveBeenCalled();
});
