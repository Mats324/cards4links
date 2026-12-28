import type { Extension } from "@codemirror/state";
import { EditorView, ViewPlugin, type PluginValue, type ViewUpdate } from "@codemirror/view";
import { findCardBlocks } from "./card-block";

/** True when an undo or redo only touched a card the cursor is not in. */
function isCardUndo(update: ViewUpdate): boolean {
  const isHistory = update.transactions.some(
    (tr) => tr.isUserEvent("undo") || tr.isUserEvent("redo")
  );
  if (!isHistory || !update.docChanged) return false;

  const blocks = findCardBlocks(update.state.doc.toString());
  const { head } = update.state.selection.main;
  let isInCards = true;
  update.changes.iterChangedRanges((_fromA, _toA, from, to) => {
    // Undoing a deletion also brings back the line breaks around the block
    const changed = update.state.sliceDoc(from, to);
    const start = from + (/^[\s>]*/.exec(changed)?.[0].length ?? 0);
    const end = Math.max(start, from + changed.replace(/[\s>]+$/, "").length);
    const block = blocks.find((b) => start >= b.start && end <= b.end);
    if (!block || (head >= block.start && head <= block.end)) isInCards = false;
  });
  return isInCards;
}

/**
 * Undo scrolls to the cursor, which for a change made with a card button can be
 * far from the card. Leaves the page where it is in that case.
 */
export function quietUndoExtension(): Extension {
  const plugin = ViewPlugin.fromClass(
    class implements PluginValue {
      keepScroll = false;

      update(update: ViewUpdate): void {
        if (update.transactions.length > 0) this.keepScroll = isCardUndo(update);
      }
    }
  );
  return [
    plugin,
    EditorView.scrollHandler.of((view) => view.plugin(plugin)?.keepScroll ?? false),
  ];
}
