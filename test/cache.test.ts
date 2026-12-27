import type { TFile as ObsidianFile } from "obsidian";
import { describe, expect, it } from "vitest";
import { CacheCleanupModal } from "../src/cache-cleanup-modal";
import { CardProcessor } from "../src/card-processor";
import { getCacheFolderPath } from "../src/image-cache";
import type Cards4Links from "../src/main";
import { FakeApp, FakeEditor, flush, makePlugin, openMenu, renderCard } from "./mocks/fakes";
import { TFile, notices, requestUrl } from "./mocks/obsidian";

const REMOTE = "https://aaa.com/i.png";
const OLD = "2020-01-01T00:00:00.000Z";

async function show(app: FakeApp, imageLocal: string): Promise<HTMLElement> {
  const { root } = await renderCard(
    app,
    `url: https://aaa.com\ntitle: A\nimage: ${REMOTE}\nimageLocal: ${imageLocal}`,
    { cacheImages: true, cacheLocation: "note-relative" }
  );
  return root;
}
const thumbnail = (root: HTMLElement) =>
  root.querySelector<HTMLImageElement>(".cards4links-thumbnail");

describe("cached card image", () => {
  it("is shown instead of the remote one", async () => {
    const app = new FakeApp();
    app.addManifest("My Notes/cache", ["i.png"]);
    const root = await show(app, "My Notes/cache/i.png");
    expect(thumbnail(root)?.getAttribute("src")).toBe("app://My Notes/cache/i.png");
    expect(requestUrl).not.toHaveBeenCalled();
  });

  it("falls back to the remote image when the file is missing", async () => {
    const root = await show(new FakeApp(), "cache/i.png");
    expect(thumbnail(root)?.getAttribute("src")).toBe(REMOTE);
  });

  it("shows only the text when local and remote both fail", async () => {
    const app = new FakeApp();
    app.addManifest("cache", ["i.png"]);
    const root = await show(app, "cache/i.png");
    thumbnail(root)!.dispatchEvent(new Event("error"));
    expect(thumbnail(root)?.getAttribute("src")).toBe(REMOTE);
    thumbnail(root)!.dispatchEvent(new Event("error"));
    expect(thumbnail(root)).toBeNull();
    expect(root.querySelector(".cards4links-container")?.getAttribute("data-image")).toBe("none");
  });

  it("refreshes expired files in the card's folder, not the active note's", async () => {
    const app = new FakeApp();
    app.activeFile = new TFile("Other/b.md");
    app.addManifest("Notes/cards4links-cache", ["i.png", "j.png"], OLD);
    requestUrl.mockResolvedValue({ arrayBuffer: new ArrayBuffer(1) });
    await Promise.all([
      show(app, "Notes/cards4links-cache/i.png"),
      show(app, "Notes/cards4links-cache/j.png"),
    ]);
    await flush();
    expect(app.files.get("Notes/cards4links-cache/i.png")).toBe("refreshed");
    expect(app.files.get("Notes/cards4links-cache/_manifest.json")).not.toContain(OLD);
    expect([...app.files.keys()].some((p) => p.startsWith("Other/"))).toBe(false);
  });
});

it("resolves per-note cache folders, vault root included", () => {
  const folder = (path: string) =>
    getCacheFolderPath(new TFile(path) as unknown as ObsidianFile, "note-relative", "cache");
  expect(folder("a.md")).toBe("cache");
  expect(folder("My Notes/a.md")).toBe("My Notes/cache");
});

describe("cache cleanup", () => {
  async function open(app: FakeApp, cacheLocation: "note-relative" | "vault-absolute") {
    const plugin = makePlugin(app, { cacheLocation, cacheFolder: "cache" });
    const modal = new CacheCleanupModal(app.asApp(), plugin as unknown as Cards4Links);
    await modal.onOpen();
    const button = (text: string) =>
      [...modal.contentEl.querySelectorAll("button")].find((b) => b.textContent === text);
    return { modal, button };
  }

  it("does not flag files in use when their path has spaces", async () => {
    const app = new FakeApp();
    app.addManifest("My Notes/cache", ["plain.png", "quoted.png", "unused.png"]);
    app.files.set(
      "My Notes/a.md",
      'imageLocal: My Notes/cache/plain.png\nimageLocal: "My Notes/cache/quoted.png"\n'
    );
    app.activeFile = new TFile("My Notes/a.md");
    const { button } = await open(app, "note-relative");
    button("Select orphans")!.click();
    button("Delete selected")!.click();
    await flush();
    expect(app.trashed).toEqual(["My Notes/cache/unused.png"]);
  });

  it("covers every note's cache whichever note is active", async () => {
    const app = new FakeApp();
    app.activeFile = new TFile("Elsewhere/c.md");
    app.addManifest("One/cache", ["same.png"]);
    app.addManifest("Two/cache", ["same.png"]);
    app.addManifest("Two/not-a-cache", ["other.png"]);
    app.files.set("One/a.md", "imageLocal: One/cache/same.png");
    const { modal, button } = await open(app, "note-relative");
    expect(modal.contentEl.querySelectorAll(".cards4links-cache-row")).toHaveLength(2);
    button("Select orphans")!.click();
    button("Delete selected")!.click();
    await flush();
    expect(app.trashed).toEqual(["Two/cache/same.png"]);
    expect(app.files.get("One/cache/_manifest.json")).toContain("same.png");
  });

  it("only touches the configured folder in vault mode", async () => {
    const app = new FakeApp();
    app.addManifest("cache", ["a.png"]);
    app.addManifest("One/cache", ["b.png"]);
    const { modal } = await open(app, "vault-absolute");
    expect(modal.contentEl.querySelectorAll(".cards4links-cache-row")).toHaveLength(1);
  });
});

it("forces the theme on buttons and carousel controls too", () => {
  const draw = (source: string) => {
    const root = document.createElement("div");
    new CardProcessor(new FakeApp().asApp(), { theme: "dark" }).run(source, root);
    return root;
  };
  const one = "url: https://aaa.com\ntitle: A";
  expect(draw(one).querySelector("[data-theme=dark] .cards4links-actions")).not.toBeNull();
  expect(
    draw(`${one}\n---\n${one}`).querySelector("[data-theme=dark] .cards4links-carousel-next")
  ).not.toBeNull();
});

describe("refreshing and clearing", () => {
  const block = (extra = "") => `url: https://aaa.com\ntitle: A\nimage: ${REMOTE}${extra}`;
  const fenced = (source: string) => `\`\`\`cardlink\n${source}\n\`\`\``;
  const image = (type = "image/png", size = 1) =>
    requestUrl.mockResolvedValue({
      headers: { "Content-Type": type },
      arrayBuffer: new ArrayBuffer(size),
    });

  async function refresh(source: string, app = new FakeApp()) {
    app.activeFile = new TFile("My Notes/a.md");
    app.files.set("My Notes/a.md", "");
    app.editor = new FakeEditor(fenced(source));
    const { root } = await renderCard(app, source, {
      cacheImages: true,
      cacheLocation: "note-relative",
    });
    openMenu(root).choose("Refresh image");
    await flush();
    return { app, root, text: app.editor.text };
  }

  it("downloads the image again without touching the note", async () => {
    const app = new FakeApp();
    app.addManifest("c", ["i.png"], OLD);
    image();
    const source = block('\nimageLocal: "c/i.png"');
    const { root, text } = await refresh(source, app);
    expect(app.files.get("c/i.png")).toBe("refreshed");
    expect(app.files.get("c/_manifest.json")).not.toContain(OLD);
    expect(text).toBe(fenced(source));
    expect(thumbnail(root)?.getAttribute("src")).toBe("app://c/i.png");
  });

  it("starts caching an image that was not", async () => {
    image();
    const { text, app } = await refresh(block());
    const [, path] = /imageLocal: "(.+)"/.exec(text)!;
    expect(path).toMatch(/^My Notes\/cards4links-cache\/\w+\.png$/);
    expect(app.files.has(path)).toBe(true);
  });

  it.each([
    ["text/html", 1],
    ["image/png", 26 * 1024 * 1024],
  ])("refuses to store %s of %i bytes", async (type, size) => {
    image(type, size);
    const { text, app } = await refresh(block());
    expect(text).toBe(fenced(block()));
    expect([...app.files.keys()]).toEqual(["My Notes/a.md"]);
    expect(notices.at(-1)).toContain("couldn't download");
  });

  it("is not offered when images are not cached", async () => {
    const { root } = await renderCard(new FakeApp(), block());
    expect(openMenu(root).titles).not.toContain("Refresh image");
  });

  it("clears every cache after asking, and nothing else", async () => {
    const app = new FakeApp();
    app.addManifest("cards4links-cache", ["a.png"]);
    app.addManifest("One/cards4links-cache", ["b.png"]);
    app.files.set("cards4links-cache/mine.txt", "keep");
    await makePlugin(app).clearCache();
    expect(app.trashed).toEqual([]);
    const button = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "Clear cache"
    );
    button!.click();
    await flush();
    expect(app.trashed.sort()).toEqual(["One/cards4links-cache/b.png", "cards4links-cache/a.png"]);
    expect(app.files.has("cards4links-cache/mine.txt")).toBe(true);
  });
});
