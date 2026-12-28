import { beforeEach, describe, expect, it } from "vitest";
import { findCardBlocks } from "../src/card-block";
import { FakeApp, FakeEditor, makePlugin } from "./mocks/fakes";
import { TFile, notices, requestUrl } from "./mocks/obsidian";

const A = "https://aaa.com";
const B = "https://bbb.com";
const C = "https://ccc.com";
const failing = new Set<string>();

beforeEach(() => {
  failing.clear();
  requestUrl.mockImplementation(async ({ url }: { url: string }) => {
    if (failing.has(url) || !URL.canParse(url)) throw new Error("fetch failed");
    return { status: 200, text: `<title>Title of ${url}</title>` };
  });
});

async function run(
  command: "enhanceSelected" | "createCarousel",
  marked: string,
  app = new FakeApp(),
  settings = {}
): Promise<string> {
  const editor = new FakeEditor(marked);
  await makePlugin(app, settings)[command](editor.asEditor());
  return editor.text;
}

describe("enhance selected URL", () => {
  it("converts the URL under the cursor", async () => {
    const text = await run("enhanceSelected", `before\nhttps://|aaa.com\nafter`);
    expect(text).toMatch(/^before\n\n```cardlink\nurl: https:\/\/aaa\.com\n[\s\S]*```\n\nafter$/);
  });

  it("keeps the text around a single URL", async () => {
    const text = await run("enhanceSelected", `x |keep ${A} this| y`);
    expect(text).toMatch(/^x keep \n```cardlink\n[\s\S]*\n```\n this y$/);
    expect(text).not.toContain("Fetching Data");
  });

  it("keeps the text around several URLs and adds the carousel after it", async () => {
    const text = await run("enhanceSelected", `|see ${A} and ${B} now|\nend`);
    expect(text).toMatch(new RegExp(`^see ${A} and ${B} now\n\`\`\`cardlink\n[\\s\\S]*\`\`\`\n\nend$`));
    expect(text.match(/view: carousel/g)).toHaveLength(2);
  });

  it("converts a markdown link whose label has several words", async () => {
    const text = await run("enhanceSelected", `[my nice| link](${A})`);
    expect(text).toContain(`url: ${A}`);
    expect(text).not.toContain("my nice link");
  });

  it("adds https:// to www URLs", async () => {
    const text = await run("enhanceSelected", "|www.aaa.com|");
    expect(text).toContain("url: https://www.aaa.com");
  });

  it("restores the original link when the fetch fails", async () => {
    failing.add(A);
    expect(await run("enhanceSelected", `|[my link](${A})|`)).toBe(`[my link](${A})`);
  });

  it("does nothing without a link, and ignores image embeds", async () => {
    expect(await run("enhanceSelected", "|just text|")).toBe("just text");
    expect(await run("enhanceSelected", `|![pic](${A}/i.png)|`)).toBe(`![pic](${A}/i.png)`);
    expect(requestUrl).not.toHaveBeenCalled();
  });
});

describe("carousel", () => {
  it.each([`${A}\n${B}`, `- ${A}\n- ${B}`, `1. ${A}\n2. ${B}`])(
    "replaces a plain list of links: %j",
    async (list) => {
      const text = await run("createCarousel", `|${list}|`);
      expect(text).toMatch(/^\n```cardlink\n[\s\S]*\n---\n[\s\S]*\n```\n$/);
    }
  );

  it("keeps links that could not be fetched, as written", async () => {
    failing.add(B);
    const text = await run("createCarousel", `|${A}\n[b link](${B})\n${C}|`);
    expect(text).toContain(`url: ${A}`);
    expect(text).toContain(`url: ${C}`);
    expect(text.endsWith(`\`\`\`\n[b link](${B})\n`)).toBe(true);
    expect(notices.at(-1)).toContain("couldn't fetch 1 link");
  });

  it("does not repeat a failed link that is still in the text", async () => {
    failing.add(B);
    const text = await run("createCarousel", `|see ${A} and ${B} now|`);
    expect(text.split(B)).toHaveLength(2);
  });

  it("restores the note when every fetch fails", async () => {
    for (const url of [A, B]) failing.add(url);
    const list = `x\n${A}\n${B}\ny`;
    expect(await run("createCarousel", `x\n|${A}\n${B}|\ny`)).toBe(list);
    expect(await run("createCarousel", `|see ${A} and ${B} now|`)).toBe(`see ${A} and ${B} now`);
  });

  it("leaves the note alone with fewer than two links", async () => {
    expect(await run("createCarousel", `|see ${A} now|`)).toBe(`see ${A} now`);
  });
});

it("caches per-note images beside the note that was active at the start", async () => {
  const app = new FakeApp();
  app.activeFile = new TFile("My Notes/a.md");
  requestUrl.mockImplementation(async () => {
    app.activeFile = new TFile("Other/b.md");
    return {
      status: 200,
      text: `<title>T</title><meta property="og:image" content="${A}/i.png">`,
      arrayBuffer: new ArrayBuffer(1),
    };
  });
  const text = await run("enhanceSelected", `|${A}|`, app, {
    cacheImages: true,
    cacheLocation: "note-relative",
  });
  expect(text).toMatch(/imageLocal: "My Notes\/cards4links-cache\/\w+\.png"/);
});

describe("punctuation around URLs", () => {
  it.each([
    [`(see ${A}/x).`, `${A}/x`, ")."],
    [`go to ${A}, now`, `${A}`, ", now"],
    [`**${A}/x**`, `${A}/x`, "**"],
    [`${A}/wiki/Foo_(bar)`, `${A}/wiki/Foo_(bar)`, ""],
  ])("stays in the note: %j", async (note, url, rest) => {
    const at = note.indexOf(A) + 3;
    const cursor = `${note.slice(0, at)}|${note.slice(at)}`;
    for (const marked of [cursor, `|${note}|`]) {
      const text = await run("enhanceSelected", marked);
      expect(text).toContain(`\nurl: ${url}\n`);
      expect(text.endsWith(`\`\`\`\n${rest}`)).toBe(true);
    }
  });

  it("separates markdown links with no space between them", async () => {
    const text = await run("createCarousel", `|[a](${A}),[b](${B}/x_(y))|`);
    expect(text).toContain(`url: ${A}\n`);
    expect(text).toContain(`url: ${B}/x_(y)\n`);
  });

  it("leaves link targets it cannot parse alone", async () => {
    const note = `[a](${A} "title")`;
    expect(await run("enhanceSelected", `|${note}|`)).toBe(note);
  });
});

it("keeps a card created in a callout inside it", async () => {
  const text = await run("enhanceSelected", `> [!note]\n> see |${A}| now\nend`);
  const lines = text.split("\n");
  expect(lines.at(-1)).toBe("end");
  expect(lines.slice(0, -1).every((line) => line.startsWith("> "))).toBe(true);
  expect(text).toContain("> ```cardlink\n> url: https://aaa.com");
  expect(text).toContain("> ```\n>  now\nend");
});

it.each([">|", "> |", "> > |"])("adds no empty line above the card on %j", async (line) => {
  const app = new FakeApp();
  const editor = new FakeEditor(`> [!note]\n${line}`);
  app.editor = editor;
  editor.replaceSelection(A);
  editor.setCursor(editor.offsetToPos(editor.text.length - 2));
  await makePlugin(app).enhanceSelected(editor.asEditor());
  const prefix = line.startsWith("> >") ? "> >" : ">";
  const lines = editor.text.split("\n");
  expect(lines[1]).toBe(`${prefix} \`\`\`cardlink`);
  expect(lines.slice(1).every((l) => l.startsWith(`${prefix} `))).toBe(true);
});

it("replaces links selected in a callout, or puts them back as they were", async () => {
  const note = `> [!note]\n> |${A}\n> ${B}|\nend`;
  const text = await run("createCarousel", note);
  expect(text).toMatch(/^> \[!note\]\n> ```cardlink\n/);
  expect(text.match(/view: carousel/g)).toHaveLength(2);
  expect(text.split("\n").slice(0, -1).every((l) => l.startsWith("> "))).toBe(true);
  for (const url of [A, B]) failing.add(url);
  expect(await run("createCarousel", note)).toBe(note.replaceAll("|", ""));
});

describe("cards in lists", () => {
  it.each([
    ["- one\n- |https://aaa.com|\n- two", "  "],
    ["1. one\n2. |https://aaa.com|\n3. two", "   "],
    ["- [ ] see |https://aaa.com|\n- [ ] two", "  "],
    ["- one\n\t- |https://aaa.com|\n- two", "\t  "],
    ["> - one\n> - |https://aaa.com|\n> - two", ">   "],
  ])("stay in their item: %j", async (note, indent) => {
    const text = await run("enhanceSelected", note);
    const lines = text.split("\n");
    const open = lines.findIndex((l) => l.endsWith("```cardlink"));
    const close = lines.findIndex((l, i) => i > open && l.endsWith("```"));
    expect(lines.slice(open, close + 1).every((l) => l.startsWith(indent))).toBe(true);
    expect(findCardBlocks(text)[0].source).toContain("url: https://aaa.com\ntitle:");
    expect(lines.at(-1)).toBe(note.split("\n").at(-1));
  });
});

describe("places where a card would break the note", () => {
  const places = [
    ["code", "```\n|https://aaa.com|\n```"],
    ["properties", "---\nsource: |https://aaa.com|\n---\ntext"],
    ["a table", "| a |\n| - |\n| https://aaa.com |"],
    ["inline code", "see `|https://aaa.com|` now"],
  ];

  it.each(places)("commands refuse %s", async (_, marked) => {
    const editor = new FakeEditor("");
    editor.text = marked.includes("| a |") ? marked : marked.replaceAll("|", "");
    editor.setCursor(editor.offsetToPos(editor.text.indexOf("https") + 2));
    const before = editor.text;
    await makePlugin(new FakeApp()).enhanceSelected(editor.asEditor());
    expect(editor.text).toBe(before);
    expect(notices.at(-1)).toContain("can't go inside");
    expect(requestUrl).not.toHaveBeenCalled();
  });

  it("allows text next to inline code", async () => {
    expect(await run("enhanceSelected", "`code` |https://aaa.com| `more`")).toContain("cardlink");
  });
});
