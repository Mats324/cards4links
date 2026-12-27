import { Editor, EditorPosition } from "obsidian";
import { findBareUrls, linkLineRegex } from "./utils";

interface WordBoundaries {
  start: { line: number; ch: number };
  end: { line: number; ch: number };
}

export class EditorExtensions {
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
