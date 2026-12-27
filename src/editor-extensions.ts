import { Editor, EditorPosition } from "obsidian";
import { findBareUrls, linkLineRegex } from "./utils";

interface WordBoundaries {
  start: { line: number; ch: number };
  end: { line: number; ch: number };
}

export interface TextChange {
  start: number;
  end: number;
  content: string;
}

interface EditorWithView extends Editor {
  /** CodeMirror view behind the editor; not part of Obsidian's public API. */
  cm?: { dispatch(spec: { changes: { from: number; to: number; insert: string }[] }): void };
}

export class EditorExtensions {
  /**
   * Writes to the note without moving the page. Obsidian's own `replaceRange`
   * and `transaction` always scroll to the cursor, wherever it was left.
   */
  static applyChanges(editor: Editor, text: string, changes: TextChange[]): void {
    const minimal = changes.map((change) => this.shrink(text, change));
    const view = (editor as EditorWithView).cm;
    if (view) {
      view.dispatch({
        changes: minimal.map((c) => ({ from: c.start, to: c.end, insert: c.content })),
      });
      return;
    }
    for (const c of [...minimal].reverse()) {
      editor.replaceRange(
        c.content,
        this.posFromIndex(text, c.start),
        this.posFromIndex(text, c.end)
      );
    }
  }

  /** Drops the unchanged ends, so a cursor inside them stays in place. */
  private static shrink(text: string, { start, end, content }: TextChange): TextChange {
    const old = text.slice(start, end);
    const max = Math.min(old.length, content.length);
    let head = 0;
    while (head < max && old[head] === content[head]) head++;
    let tail = 0;
    while (
      tail < max - head &&
      old[old.length - 1 - tail] === content[content.length - 1 - tail]
    ) {
      tail++;
    }
    return {
      start: start + head,
      end: end - tail,
      content: content.slice(head, content.length - tail),
    };
  }

  static getSelectedText(editor: Editor): string {
    if (!editor.somethingSelected()) {
      const bounds = this.getWordBoundaries(editor);
      editor.setSelection(bounds.start, bounds.end);
    }
    return editor.getSelection();
  }

  static posFromIndex(content: string, index: number): EditorPosition {
    const substr = content.substring(0, index);
    let line = 0;
    let offset = -1;
    let r = -1;
    for (; (r = substr.indexOf("\n", r + 1)) !== -1; line++, offset = r);
    offset += 1;
    const ch = index - offset;
    return { line, ch };
  }

  private static isCursorInRange(
    cursor: EditorPosition,
    start: number,
    end: number
  ): boolean {
    return start <= cursor.ch && cursor.ch <= end;
  }

  private static getWordBoundaries(editor: Editor): WordBoundaries {
    const cursor = editor.getCursor();
    const lineText = editor.getLine(cursor.line);

    for (const match of lineText.matchAll(linkLineRegex)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (this.isCursorInRange(cursor, start, end)) {
        return {
          start: { line: cursor.line, ch: start },
          end: { line: cursor.line, ch: end },
        };
      }
    }

    for (const { start, end } of findBareUrls(lineText)) {
      if (this.isCursorInRange(cursor, start, end)) {
        return {
          start: { line: cursor.line, ch: start },
          end: { line: cursor.line, ch: end },
        };
      }
    }

    return { start: cursor, end: cursor };
  }
}
