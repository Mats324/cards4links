import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Platform } from "./mocks/obsidian";
import { cardPromptExtension } from "../src/hover-enhance";

const URL_TEXT = "https://aaa.com";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(doc: string, suggest = false, copied: string | null = null) {
  vi.useFakeTimers();
  Object.assign(Node.prototype, {
    instanceOf(this: Node, type: new () => Node) {
      return this instanceof type;
    },
  });
  // jsdom has no layout, so nothing is ever under the pointer
  Object.assign(document, { elementFromPoint: () => null });
  const onConvert = vi.fn();
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      extensions: cardPromptExtension({
        isHoverOn: () => true,
        isSuggestOn: () => suggest,
        hoverLifetimeMs: () => 0,
        onConvert,
        nextCopied: async () => copied,
      }),
    }),
  });
  const coords = vi
    .spyOn(view, "coordsAtPos")
    .mockReturnValue({ left: 0, right: 0, top: 0, bottom: 0 });
  const hover = (index: number, pos: number) => {
    vi.spyOn(view, "posAtCoords").mockReturnValue(pos);
    view.dom
      .querySelectorAll(".cards4links-hover-url")
      [index].dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    vi.advanceTimersByTime(200);
  };
  return { view, coords, hover, onConvert };
}

// The document has a link on its first and on its last line
it.each([1, 3])("anchors the popover to the hovered link on line %i", (lineNumber) => {
  const { view, coords, hover, onConvert } = setup(`${URL_TEXT}\nplain\nsee ${URL_TEXT}`);
  const from = view.state.doc.line(lineNumber).to - URL_TEXT.length;
  hover(lineNumber === 1 ? 0 : 1, from + 3);

  expect(coords.mock.calls.map(([pos]) => pos)).toEqual([from, from + URL_TEXT.length]);
  view.dom.querySelector<HTMLElement>(".cards4links-hover-convert")!.click();
  expect(onConvert).toHaveBeenCalledWith(
    expect.objectContaining({ url: URL_TEXT, line: lineNumber - 1 })
  );
  view.destroy();
});

it.each([
  ["cardlink", `\`\`\`cardlink\nurl: ${URL_TEXT}\n\`\`\``],
  ["callout", `> \`\`\`cardlink\n> url: ${URL_TEXT}\n> \`\`\``],
  ["other code", `~~~sh\ncurl ${URL_TEXT}\n~~~`],
])("offers no conversion inside a block: %s", (_, block) => {
  const { view, hover } = setup(`${block}\n${URL_TEXT}`);
  hover(0, view.state.doc.line(2).to - 3);
  expect(view.dom.querySelector(".cards4links-hover-convert")).toBeNull();
  hover(1, view.state.doc.line(4).from + 3);
  expect(view.dom.querySelector(".cards4links-hover-convert")).not.toBeNull();
  view.destroy();
});

describe("suggestion at the cursor", () => {
  afterEach(() => {
    Platform.isMobile = false;
  });

  function open(marked: string, mobile = false) {
    Platform.isMobile = mobile;
    const doc = marked.replace("|", "");
    const { view, onConvert } = setup(doc, true);
    vi.spyOn(view, "hasFocus", "get").mockReturnValue(true);
    const moveTo = (pos: number, wait = 700) => {
      view.dispatch({ selection: { anchor: pos } });
      vi.advanceTimersByTime(wait);
    };
    const button = (cls = "convert") =>
      view.dom.querySelector<HTMLElement>(`.cards4links-hover-${cls}`);
    moveTo(marked.indexOf("|"));
    return { view, onConvert, moveTo, button };
  }

  it("asks when the cursor is on a link, and converts it", () => {
    const { button, onConvert, view } = open(`see ${URL_TEXT}|\nend`);
    expect(button()?.textContent).toBe("Create a card?");
    button()!.click();
    expect(onConvert).toHaveBeenCalledWith(
      expect.objectContaining({ url: URL_TEXT, line: 0, fromCh: 4 })
    );
    expect(button()).toBeNull();
    view.destroy();
  });

  it("waits for a pause, goes away when typing and by itself", () => {
    const { button, view, moveTo } = open(`${URL_TEXT}|\nend`);
    expect(button()).not.toBeNull();
    view.dispatch({ changes: { from: URL_TEXT.length, insert: "/a" } });
    expect(button()).toBeNull();
    vi.advanceTimersByTime(300);
    expect(button()).toBeNull();
    vi.advanceTimersByTime(400);
    expect(button()).not.toBeNull();
    vi.advanceTimersByTime(8000);
    expect(button()).toBeNull();
    // Same link: not again until the cursor has been elsewhere
    moveTo(3);
    expect(button()).toBeNull();
    moveTo(view.state.doc.length);
    moveTo(3);
    expect(button()).not.toBeNull();
    view.destroy();
  });

  it("does not insist on a refused link", () => {
    const { button, view, moveTo } = open(`${URL_TEXT}|\nend`);
    button("dismiss")!.click();
    moveTo(view.state.doc.length);
    moveTo(3);
    expect(button()).toBeNull();
    view.destroy();
  });

  it("is not closed by moving the pointer", () => {
    const { button, view } = open(`${URL_TEXT}|\nend`);
    view.contentDOM.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    vi.advanceTimersByTime(1000);
    expect(button()).not.toBeNull();
    view.destroy();
  });

  it.each([
    ["code", `\`\`\`\n${URL_TEXT}|\n\`\`\``],
    ["note properties", `---\nsource: ${URL_TEXT}|\n---\ntext`],
    ["a table", `| a | b |\n| - | - |\n| ${URL_TEXT}| | x |`],
    ["an image link", `${URL_TEXT}/a.png|`],
    ["a card being fetched", `[Fetching Data#ab12](${URL_TEXT})|`],
    ["plain text", `text| ${URL_TEXT}`],
  ])("stays away from %s", (_, marked) => {
    const { button, view } = open(marked);
    expect(button()).toBeNull();
    view.destroy();
  });

  it("on phones takes the closest link of the line", () => {
    const line = `https://bbb.com some| text ${URL_TEXT}`;
    const { button, onConvert, view } = open(line, true);
    button()!.click();
    expect(onConvert).toHaveBeenCalledWith(expect.objectContaining({ url: "https://bbb.com" }));
    view.destroy();
  });
});

describe("suggestion for a copied link", () => {
  async function open(marked: string, copied: string | null) {
    const { view, onConvert } = setup(marked.replace("|", ""), true, copied);
    vi.spyOn(view, "hasFocus", "get").mockReturnValue(true);
    view.dispatch({ selection: { anchor: marked.indexOf("|") } });
    await vi.advanceTimersByTimeAsync(700);
    const button = view.dom.querySelector<HTMLElement>(".cards4links-hover-convert");
    return { view, onConvert, button };
  }

  it.each(["text\n|\nend", "> [!note]\n> |\n\nend"])(
    "is offered on an empty line: %j",
    async (marked) => {
      const { button, onConvert, view } = await open(marked, URL_TEXT);
      expect(button?.textContent).toBe("Card from aaa.com?");
      button!.click();
      const ch = marked.includes(">") ? 2 : 0;
      expect(onConvert).toHaveBeenCalledWith({ url: URL_TEXT, line: 1, fromCh: ch, toCh: ch });
      view.destroy();
    }
  );

  it.each([
    ["text in the line", "text|", URL_TEXT],
    ["a code block", "```\n|\n```", URL_TEXT],
    ["nothing copied", "|", null],
  ])("is not offered with %s", async (_, marked, copied) => {
    const { button, view } = await open(marked, copied);
    expect(button).toBeNull();
    view.destroy();
  });

  it("does not name the site when it cannot be known", async () => {
    const { button, view } = await open("|", "");
    expect(button?.textContent).toBe("Card from the copied link?");
    view.destroy();
  });
});

it("a pointer timer already running does not close a suggestion", () => {
  const { view } = setup(`${URL_TEXT}\nend`, true);
  vi.spyOn(view, "hasFocus", "get").mockReturnValue(true);
  view.dispatch({ selection: { anchor: 3 } });
  vi.advanceTimersByTime(550);
  view.contentDOM.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
  vi.advanceTimersByTime(1000);
  expect(view.dom.querySelector(".cards4links-hover-convert")).not.toBeNull();
  view.destroy();
});
