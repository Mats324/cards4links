import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { blockToDelete, findCardBlocks, splitSections } from "../src/card-block";
import type { Cards4LinksSettings } from "../src/settings";
import { FakeApp, FakeEditor, flush, openMenu, renderCard } from "./mocks/fakes";
import { notices, parseYaml, requestUrl } from "./mocks/obsidian";

const card = (name: string, view: string) =>
  `url: https://${name}.com\ntitle: ${name}\nwatched: true\nview: ${view}`;
const failing = new Set<string>();

beforeEach(() => {
  failing.clear();
  requestUrl.mockImplementation(async ({ url }: { url: string }) => {
    if (failing.has(url)) throw new Error("fetch failed");
    return { status: 200, text: "<title>New</title>" };
  });
});
afterEach(() => document.body.replaceChildren());

async function setup(sections: string[], prefix = "", settings: Partial<Cards4LinksSettings> = {}) {
  const source = sections.join("\n---\n");
  const block = ["```cardlink", ...source.split("\n"), "```"].map((l) => prefix + l).join("\n");
  const app = new FakeApp();
  const editor = (app.editor = new FakeEditor(`before\n${block}\nafter`));
  const { root, plugin } = await renderCard(app, source, settings);

  const choose = (title: string, index = 0) => openMenu(root, index).choose(title);
  const cards = () => {
    expect(editor.text).toMatch(/^before\n[\s\S]*\nafter$/);
    const [found] = findCardBlocks(editor.text);
    return splitSections(found.source).map((s) => {
      const { url, view, watched } = parseYaml(s) as Record<string, unknown>;
      return `${String(url).replace("https://", "")} ${view} ${watched}`;
    });
  };
  const textarea = () => document.querySelector("textarea");
  const add = async (text: string) => {
    if (!textarea()) {
      choose(sections.length > 1 ? "Add links" : "Add links and turn into a carousel");
    }
    textarea()!.value = text;
    document.querySelector("button")!.click();
    await flush();
  };
  return { app, editor, plugin, root, choose, cards, add, textarea };
}

describe("adding links", () => {
  it.each(["", "> "])("turns a single card into a carousel, prefix %j", async (prefix) => {
    const { add, cards, textarea, plugin } = await setup([card("aaa", "compact")], prefix);
    await add("https://bbb.com\n[c link](https://ccc.com)");
    expect(cards()).toEqual([
      "aaa.com carousel true",
      "bbb.com carousel false",
      "ccc.com carousel false",
    ]);
    expect(textarea()).toBeNull();
    expect(plugin.settings.cardsCreated).toBe(2);
  });

  it("appends to an existing carousel", async () => {
    const { add, cards } = await setup([card("aaa", "carousel"), card("bbb", "carousel")]);
    await add("www.ccc.com");
    expect(cards()).toEqual([
      "aaa.com carousel true",
      "bbb.com carousel true",
      "www.ccc.com carousel false",
    ]);
  });

  it("keeps failed links in the window for another try", async () => {
    failing.add("https://ccc.com");
    const { add, cards, textarea } = await setup([card("aaa", "card")]);
    await add("https://bbb.com https://ccc.com");
    expect(cards()).toHaveLength(2);
    expect(textarea()?.value).toBe("https://ccc.com");
    expect(document.querySelector("button")?.disabled).toBe(false);

    failing.clear();
    await add("https://ccc.com");
    expect(cards()).toHaveLength(3);
    expect(textarea()).toBeNull();
  });

  it("leaves the note alone when nothing can be added", async () => {
    failing.add("https://bbb.com");
    const { add, editor, textarea, plugin } = await setup([card("aaa", "card")]);
    const note = editor.text;
    await add("no links here");
    expect(requestUrl).not.toHaveBeenCalled();
    await add("https://bbb.com");
    expect(editor.text).toBe(note);
    expect(textarea()).not.toBeNull();
    expect(notices).toHaveLength(2);
    expect(plugin.settings.cardsCreated).toBe(0);
  });

  it("keeps the links when the block is no longer in the note", async () => {
    const { add, editor, textarea, plugin } = await setup([card("aaa", "card")]);
    editor.text = "changed";
    await add("https://bbb.com");
    expect(editor.text).toBe("changed");
    expect(textarea()?.value).toBe("https://bbb.com");
    expect(plugin.settings.cardsCreated).toBe(0);
  });
});

describe("removing a card", () => {
  const three = ["aaa", "bbb", "ccc"].map((n) => card(n, "carousel"));

  it("removes only the chosen card", async () => {
    const { choose, cards } = await setup(three, "> ");
    choose("Remove this card", 1);
    expect(cards()).toEqual(["aaa.com carousel true", "ccc.com carousel true"]);
  });

  it("goes back to a single card in the default view", async () => {
    const { choose, cards } = await setup(three.slice(0, 2), "", { defaultView: "compact" });
    choose("Remove this card", 0);
    expect(cards()).toEqual(["bbb.com compact true"]);
  });

  it("is not offered on a single card", async () => {
    const { root } = await setup([card("aaa", "card")]);
    expect(openMenu(root).titles).not.toContain("Remove this card");
  });
});

describe("grid", () => {
  const two = ["aaa", "bbb"].map((n) => card(n, "grid"));

  it("draws a grid when the first card says so, a carousel otherwise", async () => {
    const grid = await setup(two);
    expect(grid.root.querySelectorAll(".cards4links-grid > [data-view=grid]")).toHaveLength(2);
    expect(grid.root.querySelector(".cards4links-carousel")).toBeNull();
    const carousel = await setup([card("aaa", "carousel"), card("bbb", "grid")]);
    expect(carousel.root.querySelector(".cards4links-carousel")).not.toBeNull();
  });

  it("switches the whole group from the menu", async () => {
    const { root, choose, cards } = await setup(["aaa", "bbb"].map((n) => card(n, "carousel")));
    expect(openMenu(root).checked).toEqual(["Carousel"]);
    choose("Grid", 1);
    expect(cards()).toEqual(["aaa.com grid true", "bbb.com grid true"]);
  });

  it("stays a grid when links are added", async () => {
    const { add, cards } = await setup(two);
    await add("https://ccc.com");
    expect(cards().map((c) => c.split(" ")[1])).toEqual(["grid", "grid", "grid"]);
  });
});

describe("deleting", () => {
  const one = card("aaa", "card");

  it.each(["", "> "])("a single card, with no gap left, prefix %j", async (prefix) => {
    const { app, choose } = await setup([one], prefix);
    choose("Delete card");
    expect(app.editor!.text).toBe("before\nafter");
    expect(notices.at(-1)).toContain("Undo");
  });

  it("a whole group", async () => {
    const { app, choose } = await setup(["aaa", "bbb"].map((n) => card(n, "grid")));
    choose("Delete the whole group", 1);
    expect(app.editor!.text).toBe("before\nafter");
  });

  it.each([
    ["x\n\n#\n\ny", "x\n\ny"],
    ["#\n\ny", "y"],
    ["x\n\n#", "x\n\n"],
    ["#", ""],
    ["- a\n- #\n- b", "- a\n- \n- b"],
    ["> [!note]\n> #\n>\n> y", "> [!note]\n>\n> y"],
  ])("leaves %j tidy", (note, expected) => {
    const text = note.replace("#", "```cardlink\nurl: u\n```");
    const { start, end } = blockToDelete(text, findCardBlocks(text)[0]);
    expect(text.slice(0, start) + text.slice(end)).toBe(expected);
  });
});

it("adds nothing when the window is closed while loading", async () => {
  const { app, choose, plugin } = await setup([card("aaa", "card")]);
  const before = app.editor!.text;
  let answer = (_: unknown) => {};
  requestUrl.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  choose("Add links and turn into a carousel");
  document.querySelector("textarea")!.value = "https://bbb.com";
  const [submit, cancel] = document.querySelectorAll("button");
  submit.click();
  cancel.click();
  answer({ status: 200, text: "<title>Late</title>" });
  await flush();
  expect(app.editor!.text).toBe(before);
  expect(plugin.settings.cardsCreated).toBe(0);
});
