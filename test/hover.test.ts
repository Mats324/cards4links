import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { afterEach, expect, it, vi } from "vitest";
import { hoverEnhanceExtension } from "../src/hover-enhance";

const URL_TEXT = "https://aaa.com";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(doc: string) {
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
      extensions: hoverEnhanceExtension(() => true, () => 0, onConvert),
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
