import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findCardBlocks, splitSections } from "../src/card-block";
import { parseTags, RaindropClient } from "../src/raindrop";
import type { Cards4LinksSettings } from "../src/settings";
import { FakeApp, FakeEditor, flush, makePlugin, openMenu, renderCard } from "./mocks/fakes";
import { notices, parseYaml, requestUrl } from "./mocks/obsidian";

interface Request {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}
interface Item {
  _id: number;
  link: string;
  title?: string;
  excerpt?: string;
  cover?: string;
}

const TOKEN = "token-for-tests";
const enabled: Partial<Cards4LinksSettings> = {
  raindropEnabled: true,
  raindropSecret: "my-secret",
  raindropTags: "obsidian, #read",
};
let library: Item[];
let status: number;
let failAfter: number;

const calls = () => requestUrl.mock.calls.map(([r]) => r as Request);
const created = () =>
  calls()
    .filter((r) => r.url.endsWith("/raindrop"))
    .map((r) => JSON.parse(r.body!) as Record<string, unknown>);

// A tiny Raindrop: saved links, latest first
beforeEach(() => {
  library = [];
  status = 200;
  failAfter = Infinity;
  requestUrl.mockImplementation(async ({ url, body }: Request) => {
    if (created().length > failAfter) return { status: 429 };
    const { pathname, searchParams } = new URL(url);
    const data = body ? JSON.parse(body) : {};
    let json: unknown;
    if (pathname.endsWith("/exists")) {
      const ids = library.filter((i) => data.urls.includes(i.link)).map((i) => i._id);
      json = { result: ids.length > 0, ids };
    } else if (pathname.endsWith("/raindrop")) {
      const item = { ...data, _id: 100 + library.length };
      library.push(item);
      json = { result: true, item };
    } else if (pathname.endsWith("/raindrops/0")) {
      const found = library.filter((i) => i.title?.includes(searchParams.get("search") ?? ""));
      const start = Number(searchParams.get("page")) * 25;
      json = { result: true, items: found.slice(start, start + 25) };
    } else if (pathname.endsWith("/childrens")) {
      json = { items: [{ _id: 2, title: "Child", parent: { $id: 1 } }] };
    } else {
      json = { items: [{ _id: 1, title: "Parent" }] };
    }
    return { status, json };
  });
});
afterEach(() => document.body.replaceChildren());

const card = (name: string, extra = "") =>
  `url: https://${name}.com\ntitle: ${name}\nview: card${extra}`;
const fenced = (source: string, prefix = "") =>
  ["```cardlink", ...source.split("\n"), "```"].map((l) => prefix + l).join("\n");
const readCards = (text: string) =>
  findCardBlocks(text).flatMap((b) =>
    splitSections(b.source).map((s) => parseYaml(s) as Record<string, unknown>)
  );

function appWith(note: string): FakeApp {
  const app = new FakeApp();
  app.secrets["my-secret"] = TOKEN;
  app.editor = new FakeEditor(note);
  return app;
}

describe("saving one card", () => {
  async function setup(source: string, settings = enabled, prefix = "") {
    const app = appWith(fenced(source, prefix));
    const { root } = await renderCard(app, source, settings);
    const raindropItem = (index = 0) =>
      openMenu(root, index).titles.find((title) => title.includes("Raindrop"));
    const save = async (index = 0) => {
      openMenu(root, index).choose(raindropItem(index)!);
      await flush();
    };
    return { app, raindropItem, save };
  }

  it("sends the card and stores its id in the note", async () => {
    const source = card("aaa", "\ndescription: D\nimage: https://aaa.com/i.png");
    const { app, save } = await setup(source, enabled, "> ");
    await save();
    expect(created()).toEqual([
      {
        link: "https://aaa.com",
        title: "aaa",
        excerpt: "D",
        cover: "https://aaa.com/i.png",
        collection: { $id: -1 },
        tags: ["obsidian", "read"],
      },
    ]);
    expect(calls().every((r) => r.headers.Authorization === `Bearer ${TOKEN}`)).toBe(true);
    expect(calls().every((r) => r.url.startsWith("https://api.raindrop.io/rest/v1/"))).toBe(true);
    expect(app.editor!.text).toBe(fenced(`${source}\nraindrop: 100`, "> "));
  });

  it("reuses a link that is already in Raindrop", async () => {
    library.push({ _id: 7, link: "https://aaa.com" });
    const { app, save } = await setup(card("aaa"));
    await save();
    expect(created()).toHaveLength(0);
    expect(readCards(app.editor!.text)[0].raindrop).toBe(7);
  });

  it("saves only the chosen slide", async () => {
    const { app, save } = await setup(`${card("aaa")}\n---\n${card("bbb")}`);
    await save(1);
    expect(readCards(app.editor!.text).map((c) => c.raindrop)).toEqual([undefined, 100]);
  });

  it("does not send a card marked as saved", async () => {
    const { save, raindropItem } = await setup(card("aaa", "\nraindrop: 5"));
    expect(raindropItem()).toBe("Saved to Raindrop");
    await save();
    expect(requestUrl).not.toHaveBeenCalled();
  });

  it.each([
    [401, "token"],
    [429, "Too many"],
    [500, "refused the request"],
  ])("reports status %i and leaves the note alone", async (code, message) => {
    status = code;
    const { app, save } = await setup(card("aaa"));
    await save();
    expect(notices.at(-1)).toContain(message);
    expect(app.editor!.text).toBe(fenced(card("aaa")));
  });

  it("asks for the token when it is missing", async () => {
    const { save } = await setup(card("aaa"), { ...enabled, raindropSecret: "" });
    await save();
    expect(requestUrl).not.toHaveBeenCalled();
    expect(notices.at(-1)).toContain("token");
  });

  it("offers nothing when Raindrop is off, as by default", async () => {
    const { raindropItem } = await setup(card("aaa"), {});
    expect(raindropItem()).toBeUndefined();
  });
});

describe("saving the whole note", () => {
  const note = [
    "intro",
    fenced(card("aaa")),
    fenced(`${card("bbb")}\n---\n${card("ccc", "\nraindrop: 5")}`, "> "),
    fenced(card("aaa")),
    "end",
  ].join("\n");

  async function save(text: string) {
    const app = appWith(text);
    await makePlugin(app, enabled).saveNoteToRaindrop(app.editor!.asEditor());
    return app.editor!.text;
  }

  it("saves each unsaved link once and marks every card", async () => {
    const text = await save(note);
    expect(created().map((c) => c.link)).toEqual(["https://aaa.com", "https://bbb.com"]);
    expect(readCards(text).map((c) => c.raindrop)).toEqual([100, 101, 5, 100]);
    expect(text.replace(/\n(> )?raindrop: 10\d/g, "")).toBe(note);
  });

  it("keeps what was saved when Raindrop stops answering", async () => {
    failAfter = 1;
    const text = await save(note);
    expect(readCards(text).map((c) => c.raindrop)).toEqual([100, undefined, 5, 100]);
  });

  it("does nothing when every card is saved", async () => {
    const text = fenced(card("aaa", "\nraindrop: 5"));
    expect(await save(text)).toBe(text);
    expect(requestUrl).not.toHaveBeenCalled();
  });
});

describe("inserting bookmarks", () => {
  function open(settings: Partial<Cards4LinksSettings> = {}) {
    const app = appWith("before |selected| after");
    const plugin = makePlugin(app, { ...enabled, ...settings });
    plugin.openRaindropSearch(app.editor!.asEditor());
    const rows = () => [...document.querySelectorAll<HTMLElement>(".cards4links-raindrop-row")];
    const button = (index: number) => document.querySelectorAll("button")[index];
    const search = async (query: string) => {
      const input = document.querySelector<HTMLInputElement>(".cards4links-raindrop-search")!;
      input.value = query;
      input.dispatchEvent(new Event("input"));
      await new Promise((resolve) => setTimeout(resolve, 400));
    };
    return { app, plugin, rows, search, more: () => button(0), insert: () => button(1) };
  }

  it("inserts one bookmark as a card, keeping the selected text", async () => {
    const title = 'A "quoted": title\nwith # signs';
    library = [{ _id: 9, link: "https://aaa.com/x", title, excerpt: "", cover: "" }];
    const { app, plugin, rows, insert } = open({ defaultView: "compact" });
    await flush();
    expect(insert().disabled).toBe(true);
    rows()[0].querySelector("input")!.click();
    insert().click();
    await flush();
    expect(app.editor!.text).toMatch(/^before selected\n```cardlink\n[\s\S]*\n```\n after$/);
    expect(readCards(app.editor!.text)).toEqual([
      {
        url: "https://aaa.com/x",
        title: 'A "quoted": title with # signs',
        host: "aaa.com",
        watched: false,
        view: "compact",
        raindrop: 9,
      },
    ]);
    expect(plugin.settings.cardsCreated).toBe(1);
    expect(document.querySelector("input")).toBeNull();
  });

  it("builds a carousel from choices made across searches", async () => {
    library = ["one", "two"].map((title, i) => ({ _id: i, link: `https://${title}.com`, title }));
    const { app, rows, search, insert } = open();
    await search("two");
    expect(rows()).toHaveLength(1);
    rows()[0].querySelector("input")!.click();
    await search("one");
    rows()[0].querySelector("input")!.click();
    expect(insert().textContent).toBe("Insert carousel (2)");
    insert().click();
    await flush();
    expect(readCards(app.editor!.text).map((c) => `${c.title} ${c.view}`)).toEqual([
      "two carousel",
      "one carousel",
    ]);
  });

  it("loads further pages", async () => {
    library = Array.from({ length: 30 }, (_, i) => ({ _id: i, link: `https://a.com/${i}`, title: "t" }));
    const { rows, more } = open();
    await flush();
    expect(rows()).toHaveLength(25);
    more().click();
    await flush();
    expect(rows()).toHaveLength(30);
    expect(more().disabled).toBe(true);
  });

  it("ignores a slow answer to an older search", async () => {
    library = ["old", "new"].map((title, i) => ({ _id: i, link: `https://${title}.com`, title }));
    const answer = requestUrl.getMockImplementation()!;
    requestUrl.mockImplementation(async (r: Request) => {
      if (!r.url.includes("search=")) await new Promise((resolve) => setTimeout(resolve, 500));
      return answer(r);
    });
    const { rows, search } = open();
    await search("new");
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(rows().map((r) => r.textContent)).toEqual(["newnew.com"]);
  });

  it("shows errors and skips bookmarks that are not web links", async () => {
    library = [{ _id: 1, link: "javascript:alert(1)", title: "x" }];
    const { rows, search } = open();
    await flush();
    expect(rows()).toHaveLength(0);
    status = 401;
    await search("x");
    expect(document.querySelector('[role="status"]')?.textContent).toContain("rejected the token");
  });
});

it("lists nested collections with their parent", async () => {
  expect(await new RaindropClient(TOKEN).collections()).toEqual([
    { id: 1, title: "Parent" },
    { id: 2, title: "Parent / Child" },
  ]);
});

it("reads the tag list", () => {
  expect(parseTags(" a, #b ,, a b,a")).toEqual(["a", "b", "a b"]);
});

it("goes on with the note when Raindrop refuses one card", async () => {
  const answer = requestUrl.getMockImplementation()!;
  requestUrl.mockImplementation(async (r: Request) =>
    r.body?.includes("bbb.com") ? { status: 400 } : answer(r)
  );
  const app = appWith(["aaa", "bbb", "ccc"].map((n) => fenced(card(n))).join("\n"));
  await makePlugin(app, enabled).saveNoteToRaindrop(app.editor!.asEditor());
  expect(readCards(app.editor!.text).map((c) => c.raindrop)).toEqual([100, undefined, 101]);
  expect(notices.join()).toContain("refused 1 card");
});
