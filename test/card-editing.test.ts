import { describe, expect, it } from "vitest";
import { CardProcessor } from "../src/card-processor";
import { FakeApp, FakeEditor, makePlugin } from "./mocks/fakes";
import { notices, parseYaml } from "./mocks/obsidian";

const card = "url: https://aaa.com\ntitle: A\nwatched: false\nview: card";
const fenced = (source: string, prefix = "") =>
  ["```cardlink", ...source.split("\n"), "```"].map((l) => prefix + l).join("\n");

interface Internals {
  source: string;
  sections: string[];
  updateCardBlock(index: number, field: string, value: boolean | string): unknown;
}

function edit(note: string, field: string, value: boolean | string, source = card): string {
  const app = new FakeApp();
  app.editor = new FakeEditor(note);
  const processor = new CardProcessor(app.asApp()) as unknown as Internals;
  processor.source = source;
  processor.sections = source.split("\n---\n");
  processor.updateCardBlock(processor.sections.length - 1, field, value);
  return app.editor.text;
}

const readBlock = (note: string) =>
  parseYaml(/```cardlink\n([\s\S]*?)\n```/.exec(note)![1]) as Record<string, unknown>;

describe("editing a card", () => {
  const watched = card.replace("false", "true");

  it.each(["", "> ", "> > "])("updates the block with prefix %j", (prefix) => {
    const note = `intro\n${fenced(card, prefix)}\nend`;
    expect(edit(note, "watched", true)).toBe(`intro\n${fenced(watched, prefix)}\nend`);
  });

  it("updates a block in a list item", () => {
    const note = `- ${fenced(card, "  ").trimStart()}\n- next`;
    expect(edit(note, "watched", true)).toBe(`- ${fenced(watched, "  ").trimStart()}\n- next`);
  });

  it("updates only the requested carousel slide", () => {
    const source = `${card}\n---\n${card}`;
    expect(edit(fenced(source), "watched", true, source)).toBe(
      fenced(`${card}\n---\n${watched}`)
    );
  });

  it("skips cardlink examples shown inside another code block", () => {
    const example = `\`\`\`\`md\n${fenced(card)}\n\`\`\`\``;
    expect(edit(`${example}\n${fenced(card)}`, "watched", true)).toBe(
      `${example}\n${fenced(watched)}`
    );
  });

  it.each(["Foo: bar # baz", 'say "hi" \\ $& $1', "line one\nline two"])(
    "writes the description %j as valid YAML",
    (description) => {
      expect(readBlock(edit(fenced(card), "description", description))).toMatchObject({
        description,
        view: "card",
      });
    }
  );

  it("drops the cached file of the previous image", () => {
    const source = `${card}\nimage: https://aaa.com/old.png\nimageLocal: "c/old.png"`;
    const block = readBlock(edit(fenced(source), "image", "https://aaa.com/new.png", source));
    expect(block.image).toBe("https://aaa.com/new.png");
    expect(block).not.toHaveProperty("imageLocal");
  });

  it("warns when the block is not in the active note", () => {
    expect(edit("other note", "watched", true)).toBe("other note");
    expect(notices).toHaveLength(1);
  });
});

describe("add view field to old cards", () => {
  const old = "url: https://aaa.com\ntitle: A";
  const upgrade = (note: string) => {
    const editor = new FakeEditor(note);
    makePlugin(new FakeApp()).upgradeOldCards(editor.asEditor());
    return editor.text;
  };

  it.each(["", "> "])("keeps the closing fence on its own line, prefix %j", (prefix) => {
    const note = `${fenced(old, prefix)}\nmiddle\n${fenced(old, prefix)}\nend`;
    const block = fenced(`${old}\nview: card`, prefix);
    const upgraded = `${block}\nmiddle\n${block}\nend`;
    expect(upgrade(note)).toBe(upgraded);
    expect(upgrade(upgraded)).toBe(upgraded);
  });

  it("marks every slide of an old carousel", () => {
    expect(upgrade(fenced(`${old}\n---\n${old}`))).toBe(
      fenced(`${old}\nview: carousel\n---\n${old}\nview: carousel`)
    );
  });

  it("keeps the indentation of multi-line values", () => {
    const folded = `${old}\ndescription: >\n  one\n  two`;
    expect(upgrade(fenced(folded, "> "))).toBe(fenced(`${folded}\nview: card`, "> "));
  });
});

describe("identical cards", () => {
  const watched = card.replace("false", "true");

  function clickSecond(note: string, section: { lineStart: number; lineEnd: number } | null) {
    const app = new FakeApp();
    app.editor = new FakeEditor(note);
    const root = document.createElement("div");
    new CardProcessor(app.asApp()).run(card, root, () => section && { text: note, ...section });
    root.querySelector<HTMLElement>(".cards4links-watch-toggle")!.click();
    return app.editor.text;
  }

  it("updates the one that was clicked", () => {
    const note = `${fenced(card)}\n\n${fenced(card)}`;
    expect(clickSecond(note, { lineStart: 7, lineEnd: 12 })).toBe(
      `${fenced(card)}\n\n${fenced(watched)}`
    );
  });

  it("finds it when Obsidian reports the whole callout", () => {
    const note = `${fenced(card)}\n\n> [!note]\n${fenced(card, "> ")}`;
    expect(clickSecond(note, { lineStart: 7, lineEnd: 13 })).toBe(
      `${fenced(card)}\n\n> [!note]\n${fenced(watched, "> ")}`
    );
  });

  it("still updates a card when Obsidian gives no position", () => {
    expect(clickSecond(fenced(card), null)).toBe(fenced(watched));
  });
});
