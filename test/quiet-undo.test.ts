import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { expect, it } from "vitest";
import { quietUndoExtension } from "../src/quiet-undo";

const doc = "first\n\n```cardlink\nurl: https://a.com\nwatched: true\n```\nlast";

/** Changes `from` as undo does, and tells whether the page is kept still. */
function isKept(from: string, cursorAt: string, userEvent = "undo"): boolean {
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: { anchor: doc.indexOf(cursorAt) },
      extensions: quietUndoExtension(),
    }),
  });
  const start = doc.indexOf(from);
  view.dispatch({
    changes: { from: start, to: start + from.length, insert: "x" },
    userEvent,
  });
  const range = view.state.selection.main;
  const options = { x: "nearest", y: "nearest", xMargin: 5, yMargin: 5 } as const;
  const kept = view.state
    .facet(EditorView.scrollHandler)
    .some((handler) => handler(view, range, options));
  view.destroy();
  return kept;
}

it("stays still when undoing or redoing a change in a card", () => {
  expect(isKept("true", "first")).toBe(true);
  expect(isKept("true", "last", "redo")).toBe(true);
});

it("leaves every other scroll to Obsidian", () => {
  expect(isKept("last", "first")).toBe(false);
  expect(isKept("true", "watched")).toBe(false);
  expect(isKept("true", "first", "input.type")).toBe(false);
});

it("stays still when undoing the deletion of a card", () => {
  const block = "```cardlink\nurl: https://a.com\n```\n";
  const view = new EditorView({
    state: EditorState.create({ doc: "first\n\nlast", extensions: quietUndoExtension() }),
  });
  view.dispatch({ changes: { from: 7, insert: `${block}\n` }, userEvent: "undo" });
  const options = { x: "nearest", y: "nearest", xMargin: 5, yMargin: 5 } as const;
  const [handler] = view.state.facet(EditorView.scrollHandler);
  expect(handler(view, view.state.selection.main, options)).toBe(true);
  view.destroy();
});
