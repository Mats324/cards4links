import { describe, expect, it } from "vitest";
import { CardProcessor } from "../src/card-processor";
import { EditorExtensions } from "../src/editor-extensions";
import { FakeApp, FakeEditor, makePlugin, renderCard } from "./mocks/fakes";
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

describe("writing without moving the page", () => {
  const watched = card.replace("false", "true");

  it("never uses Obsidian's scrolling writes and touches only what changed", async () => {
    const app = new FakeApp();
    const editor = (app.editor = new FakeEditor(`intro\n${fenced(card)}\nend`));
    editor.replaceRange = () => {
      throw new Error("scrolls to the cursor");
    };
    const { root } = await renderCard(app, card);
    root.querySelector<HTMLElement>(".cards4links-watch-toggle")!.click();
    expect(editor.text).toBe(`intro\n${fenced(watched)}\nend`);

    const [spec] = editor.cm.dispatched;
    expect(Object.keys(spec)).toEqual(["changes"]);
    const [{ from, to }] = spec.changes as { from: number; to: number }[];
    expect(to - from).toBeLessThanOrEqual("false".length);
  });

  it("falls back to the public API when CodeMirror is not reachable", () => {
    const editor = new FakeEditor(fenced(card));
    Object.assign(editor, { cm: undefined });
    const text = editor.text;
    const at = (word: string) => text.indexOf(word);
    EditorExtensions.applyChanges(editor.asEditor(), text, [
      { start: at("A\n"), end: at("A\n") + 1, content: "longer" },
      { start: at("false"), end: at("false") + 5, content: "true" },
    ]);
    expect(editor.text).toBe(fenced(watched.replace("title: A", "title: longer")));
  });

  it("keeps the focus where it is when a button is pressed", async () => {
    const { root } = await renderCard(new FakeApp(), card);
    const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    root.querySelector(".cards4links-watch-toggle")!.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
  });
});

describe("cards whose source comes with the indent of a list", () => {
  const indent = (source: string, by: string) =>
    source.split("\n").map((l) => by + l).join("\n");

  it.each(["  ", "\t", "   "])("stay valid when edited, indent %j", async (by) => {
    const group = `${card}\n---\n${card}`;
    for (const source of [card, group]) {
      const app = new FakeApp();
      const editor = (app.editor = new FakeEditor(
        `- one\n- see\n${fenced(source, by)}\n- two`
      ));
      const { root } = await renderCard(app, indent(source, by));
      root.querySelector<HTMLElement>(".cards4links-watch-toggle")!.click();
      const edited = source.replace("false", "true");
      expect(editor.text).toBe(`- one\n- see\n${fenced(edited, by)}\n- two`);
      expect(root.querySelectorAll(".cards4links-container")).toHaveLength(
        source === card ? 1 : 2
      );
    }
  });
});
