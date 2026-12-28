import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setField } from "../src/card-block";
import { normalizeUrl } from "../src/utils";
import { FakeApp, FakeEditor, flush, makePlugin, openMenu, renderCard } from "./mocks/fakes";
import { notices, parseYaml, requestUrl } from "./mocks/obsidian";

const PAGE = `<title>Page "title"</title>
  <meta property="og:description" content="About: this # page">
  <meta property="og:image" content="/i.png"><link rel="icon" href="/f.png">`;
const fenced = (source: string) => `\`\`\`cardlink\n${source}\n\`\`\``;
const readCard = (text: string) =>
  parseYaml(/```cardlink\n([\s\S]*?)\n```/.exec(text)![1]) as Record<string, unknown>;

beforeEach(() => {
  requestUrl.mockResolvedValue({ status: 200, text: PAGE });
});
afterEach(() => document.body.replaceChildren());

/** The open window; fields are in the order link, title, description, image. */
function modal() {
  const root = document.querySelector<HTMLElement>(".cards4links-modal")!;
  const fields = () =>
    [...root.querySelectorAll<HTMLInputElement>("input, textarea")];
  const change = (el: HTMLInputElement | HTMLSelectElement, value: string) => {
    el.value = value;
    el.dispatchEvent(new Event("input"));
  };
  return {
    root,
    values: () => fields().map((f) => f.value),
    type: (index: number, value: string) => change(fields()[index], value),
    chooseView: (view: string) => change(root.querySelector("select")!, view),
    press: async (text: string) => {
      [...root.querySelectorAll("button")].find((b) => b.textContent === text)!.click();
      await flush();
    },
    preview: () => root.querySelector<HTMLElement>(".cards4links-preview .cards4links-container")!,
  };
}
const isOpen = () => document.querySelector(".cards4links-modal") !== null;

describe("creating a card", () => {
  function open(marked: string) {
    const app = new FakeApp();
    app.editor = new FakeEditor(marked);
    const plugin = makePlugin(app);
    plugin.openCardCreator(app.editor.asEditor());
    return { editor: app.editor, plugin };
  }

  it("reads the page, lets the user change it and writes the card", async () => {
    const { editor, plugin } = open("before\n|\nafter");
    const m = modal();
    m.type(0, "example.com/a");
    await m.press("Fetch details");
    expect(m.values()).toEqual([
      "example.com/a",
      'Page "title"',
      "About: this # page",
      "https://example.com/i.png",
    ]);
    m.type(1, "My title: mine");
    m.chooseView("cover");
    expect(m.preview().dataset.view).toBe("cover");
    expect(m.preview().textContent).toContain("My title: mine");
    await m.press("Create");

    expect(isOpen()).toBe(false);
    expect(editor.text).toMatch(/^before\n\n```cardlink\n[\s\S]*\n```\n\nafter$/);
    expect(readCard(editor.text)).toEqual({
      url: "https://example.com/a",
      title: "My title: mine",
      description: "About: this # page",
      host: "example.com",
      favicon: "https://example.com/f.png",
      image: "https://example.com/i.png",
      watched: false,
      view: "cover",
    });
    expect(plugin.settings.cardsCreated).toBe(1);
  });

  it("starts from the link at the cursor and replaces it", async () => {
    const { editor } = open("see [my |link](https://example.com/a) now");
    await flush();
    expect(modal().values()[1]).toBe('Page "title"');
    await modal().press("Create");
    expect(editor.text).toMatch(/^see \n```cardlink\n[\s\S]*\n```\n now$/);
  });

  it("needs only a link, even when the page cannot be read", async () => {
    requestUrl.mockImplementation(async () => {
      throw new Error("offline");
    });
    const { editor } = open("|");
    modal().type(0, "https://example.com/a");
    await modal().press("Create");
    expect(readCard(editor.text)).toMatchObject({ title: "example.com", view: "card" });
  });

  it.each(["", "not a link", "javascript:alert(1)"])("refuses the link %j", async (url) => {
    const { editor } = open("|");
    modal().type(0, url);
    await modal().press("Create");
    expect(isOpen()).toBe(true);
    expect(notices.at(-1)).toContain("valid link");
    expect(editor.text).toBe("");
  });
});

describe("editing a card", () => {
  const source = [
    "# my own note",
    "url: https://example.com/a",
    "title: Old",
    "description: >",
    "  two",
    "  lines",
    "favicon: https://example.com/f.png",
    "image: https://example.com/i.png",
    'imageLocal: "c/i.png"',
    "view: card",
    "raindrop: 5",
    "custom: kept",
  ].join("\n");

  async function open(block = source) {
    const app = new FakeApp();
    app.editor = new FakeEditor(fenced(block));
    const { root } = await renderCard(app, block);
    root.querySelector<HTMLElement>(".cards4links-edit")!.click();
    return { editor: app.editor, m: modal() };
  }

  it("changes only the edited fields", async () => {
    const { editor, m } = await open();
    m.type(1, "New");
    await m.press("Save");
    expect(isOpen()).toBe(false);
    expect(editor.text).toBe(fenced(source.replace("title: Old", 'title: "New"')));
  });

  it("writes nothing when nothing changed", async () => {
    const { editor, m } = await open();
    await m.press("Save");
    expect(isOpen()).toBe(false);
    expect(editor.text).toBe(fenced(source));
  });

  it("replaces and removes values that span several lines", async () => {
    const first = await open();
    first.m.type(2, "One: line");
    await first.m.press("Save");
    expect(readCard(first.editor.text)).toMatchObject({ description: "One: line", custom: "kept" });

    const second = await open();
    second.m.type(2, "");
    await second.m.press("Save");
    expect(readCard(second.editor.text)).not.toHaveProperty("description");
    expect(readCard(second.editor.text).custom).toBe("kept");
  });

  it("drops what belonged to the old link", async () => {
    const { editor, m } = await open();
    m.type(0, "https://other.org/b");
    await m.press("Save");
    const card = readCard(editor.text);
    expect(card).toMatchObject({ url: "https://other.org/b", host: "other.org", title: "Old" });
    expect(card).not.toHaveProperty("raindrop");
    expect(card).not.toHaveProperty("favicon");
  });

  it("does not offer a view for one card of a group", async () => {
    const { m } = await open("url: https://a.com\ntitle: A\n---\nurl: https://b.com\ntitle: B");
    expect(m.root.querySelector("select")).toBeNull();
  });
});

describe("views", () => {
  it.each(["card", "cover", "compact", "minimal"])("keeps cards written as %s", async (view) => {
    const { root } = await renderCard(new FakeApp(), `url: https://a.com\ntitle: A\nview: ${view}`);
    expect(root.querySelector(".cards4links-container")?.getAttribute("data-view")).toBe(view);
  });

  it("falls back to the card view for missing or unknown values", async () => {
    for (const extra of ["", "\nview: carousel", "\nview: nope"]) {
      const { root } = await renderCard(new FakeApp(), `url: https://a.com\ntitle: A${extra}`);
      expect(root.querySelector("[data-view=card]")).not.toBeNull();
    }
  });

  it("changes view from the menu", async () => {
    const source = "url: https://a.com\ntitle: A\nview: card";
    const app = new FakeApp();
    app.editor = new FakeEditor(fenced(source));
    const { root } = await renderCard(app, source);
    expect(openMenu(root).checked).toEqual(["Card"]);
    openMenu(root).choose("Minimal");
    expect(app.editor.text).toBe(fenced(source.replace("view: card", "view: minimal")));
  });

  it("links the title and leaves the buttons outside the link", async () => {
    const { root } = await renderCard(new FakeApp(), "url: https://a.com\ntitle: A");
    expect(root.querySelector("a")?.getAttribute("href")).toBe("https://a.com");
    expect(root.querySelector("a button")).toBeNull();
  });
});

describe("image position of one card", () => {
  const source = "url: https://a.com\ntitle: A\nimage: https://a.com/i.png";
  const shown = (root: HTMLElement) =>
    root.querySelector(".cards4links-container")?.getAttribute("data-thumbnail");

  it("wins over the settings, when valid", async () => {
    const settings = { thumbnailPosition: "right" as const };
    const draw = async (extra: string) =>
      shown((await renderCard(new FakeApp(), source + extra, settings)).root);
    expect(await draw("\nthumbnail: left")).toBe("left");
    expect(await draw("\nthumbnail: nope")).toBe("right");
    expect(await draw("")).toBe("right");
  });

  it("is set and removed from the window", async () => {
    const run = async (block: string, value: string) => {
      const app = new FakeApp();
      app.editor = new FakeEditor(fenced(block));
      const { root } = await renderCard(app, block);
      root.querySelector<HTMLElement>(".cards4links-edit")!.click();
      const select = modal().root.querySelectorAll("select")[1];
      select.value = value;
      select.dispatchEvent(new Event("input"));
      await modal().press("Save");
      return app.editor.text;
    };
    expect(await run(source, "left")).toBe(fenced(`${source}\nthumbnail: left`));
    expect(await run(`${source}\nthumbnail: left`, "")).toBe(fenced(source));
  });
});

describe("cards on screen", () => {
  const source = "url: https://a.com\ntitle: A";

  it("follow the settings, until they leave the page", async () => {
    const { root, plugin, unload } = await renderCard(new FakeApp(), source);
    const theme = () => root.querySelector("[data-theme]")?.getAttribute("data-theme");
    plugin.settings.theme = "dark";
    plugin.refreshCards();
    expect(theme()).toBe("dark");
    expect(root.children).toHaveLength(1);
    unload();
    plugin.settings.theme = "light";
    plugin.refreshCards();
    expect(theme()).toBe("dark");
  });
});

it("reads the page when Enter is pressed in the link field", async () => {
  const app = new FakeApp();
  app.editor = new FakeEditor("|");
  makePlugin(app).openCardCreator(app.editor.asEditor());
  modal().type(0, "example.com/a");
  modal()
    .root.querySelector("input")!
    .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
  await flush();
  expect(modal().values()[1]).toBe('Page "title"');
});

describe("links that run code", () => {
  const href = async (url: string) => {
    const { root } = await renderCard(new FakeApp(), `url: ${JSON.stringify(url)}\ntitle: A`);
    return root.querySelector(".cards4links-title-text")!.getAttribute("href");
  };

  it.each([
    "javascript:alert(1)",
    " JavaScript:alert(1)",
    "java\nscript:alert(1)",
    "\u0001javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
  ])("are not clickable: %j", async (url) => {
    expect(await href(url)).toBeNull();
  });

  it.each(["https://a.com", "obsidian://open?vault=x", "mailto:a@b.c", "file:///c:/a.pdf"])(
    "leave %s alone",
    async (url) => {
      expect(await href(url)).toBe(url);
    }
  );
});

it("puts the cursor in the link field of a new card", () => {
  const app = new FakeApp();
  app.editor = new FakeEditor("|");
  makePlugin(app).openCardCreator(app.editor.asEditor());
  expect(document.activeElement).toBe(modal().root.querySelector("input"));
});

describe("a page that answers late", () => {
  async function open(marked: string) {
    let answer = (_: unknown) => {};
    requestUrl.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const app = new FakeApp();
    app.editor = new FakeEditor(marked);
    makePlugin(app).openCardCreator(app.editor.asEditor());
    await flush();
    const reply = async () => {
      answer({ status: 200, text: PAGE });
      await flush();
    };
    return { editor: app.editor, reply, m: modal() };
  }

  it("does not replace what was typed meanwhile", async () => {
    const { m, reply } = await open("https://example.com/|a");
    m.type(1, "Mine");
    await reply();
    expect(m.values().slice(1, 3)).toEqual(["Mine", "About: this # page"]);
  });

  it("is ignored once the link has changed", async () => {
    const { m, reply } = await open("https://example.com/|a");
    m.type(0, "https://other.org");
    await reply();
    expect(m.values()).toEqual(["https://other.org", "", "", ""]);
  });

  it("creates nothing after Cancel", async () => {
    const { m, reply, editor } = await open("|");
    m.type(0, "https://example.com/a");
    await m.press("Create");
    await m.press("Cancel");
    await reply();
    expect(editor.text).toBe("");
  });
});

it("removes all the paragraphs of a value it replaces", () => {
  const section = "url: u\ndescription: |\n  one\n\n  two\n\nview: card";
  expect(setField(section, "description", "new")).toBe(
    'url: u\ndescription: "new"\n\nview: card'
  );
});

it.each([
  ["www.site.com:8080/a", "https://www.site.com:8080/a"],
  ["localhost:3000", "https://localhost:3000"],
  ["site.com/a:80", "https://site.com/a:80"],
  ["tel:12345", "tel:12345"],
  ["obsidian://open", "obsidian://open"],
  ["HTTP://site.com:80", "HTTP://site.com:80"],
])("completes the address %s", (written, url) => {
  expect(normalizeUrl(written)).toBe(url);
});
