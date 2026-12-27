export interface CardBlock {
  /** Offset of the opening fence, after any callout or list prefix. */
  start: number;
  /** Offset right after the closing fence. */
  end: number;
  /** What every line after the first must start with, e.g. "> " in a callout. */
  prefix: string;
  fence: string;
  /** Block content without the prefix. */
  source: string;
}

const openingFenceRegex = /^((?:[ \t>]|[-*+][ \t]|\d+[.)][ \t])*)(`{3,}|~{3,})([^`]*)$/;
const closingFenceRegex = /^[ \t>]*(`{3,}|~{3,})[ \t]*$/;
const sectionSeparatorRegex = /\n-{3,}\n/;

function stripPrefix(line: string, prefix: string): string {
  const depth = prefix.split(">").length - 1;
  let rest = line;
  for (let i = 0; i < depth; i++) {
    rest = rest.replace(/^[ \t]*> ?/, "");
  }
  // What is left of the prefix is list indentation: keep any extra indent
  let indent = depth > 0 ? prefix.slice(prefix.lastIndexOf(">") + 2).length : prefix.length;
  while (indent-- > 0 && /^[ \t]/.test(rest)) rest = rest.slice(1);
  return rest;
}

interface Fence {
  start: number;
  end: number;
  prefix: string;
  fence: string;
  info: string;
  lines: string[];
  closed: boolean;
}

/** Finds every fenced code block; an unclosed one runs to the end. */
function scanFences(text: string): Fence[] {
  const fences: Fence[] = [];
  let offset = 0;
  let open: Fence | null = null;

  for (const rawLine of text.split("\n")) {
    const line = rawLine.replace(/\r$/, "");

    if (!open) {
      const match = openingFenceRegex.exec(line);
      if (match) {
        open = {
          start: offset + match[1].length,
          end: text.length,
          prefix: match[1].replace(/[^>\s]/g, " "),
          fence: match[2],
          info: match[3].trim(),
          lines: [],
          closed: false,
        };
        fences.push(open);
      }
    } else {
      const closing = closingFenceRegex.exec(line);
      if (closing && closing[1].startsWith(open.fence)) {
        open.end = offset + line.length;
        open.closed = true;
        open = null;
      } else {
        open.lines.push(stripPrefix(line, open.prefix));
      }
    }

    offset += rawLine.length + 1;
  }

  return fences;
}

/** Ranges of all fenced code blocks, cardlink or not. */
export function findCodeRanges(text: string): { start: number; end: number }[] {
  return scanFences(text).map(({ start, end }) => ({ start, end }));
}

/** Finds every cardlink block, including those inside callouts and lists. */
export function findCardBlocks(text: string): CardBlock[] {
  return scanFences(text)
    .filter((f) => f.closed && f.info === "cardlink")
    .map(({ start, end, prefix, fence, lines }) => ({
      start,
      end,
      prefix,
      fence,
      source: lines.join("\n"),
    }));
}

/**
 * Finds the block a rendered card comes from. Identical cards are told apart by
 * the lines Obsidian reports for the card, when it does.
 */
export function findRenderedBlock(
  text: string,
  source: string,
  section: { lineStart: number; lineEnd: number } | null
): CardBlock | undefined {
  const blocks = findCardBlocks(text).filter((b) => isSameSource(b.source, source));
  if (!section || blocks.length < 2) return blocks[0];

  const distance = (block: CardBlock): number => {
    const line = text.slice(0, block.start).split("\n").length - 1;
    if (line < section.lineStart) return section.lineStart - line;
    return Math.max(0, line - section.lineEnd);
  };
  return blocks.reduce((best, b) => (distance(b) < distance(best) ? b : best));
}

/** Builds the text that replaces a block between its `start` and `end`. */
export function formatCardBlock(block: CardBlock, source: string): string {
  const body = source
    .trimEnd()
    .split("\n")
    .map((line) => block.prefix + line);
  return [`${block.fence}cardlink`, ...body, block.prefix + block.fence].join("\n");
}

export function isSameSource(a: string, b: string): boolean {
  const normalize = (s: string) =>
    s.split(/\r?\n/).map((line) => line.trim()).join("\n").trim();
  return normalize(a) === normalize(b);
}

export function splitSections(source: string): string[] {
  const sections = source.split(sectionSeparatorRegex).map((s) => s.trim());
  return sections.length > 1 ? sections : [source];
}

export function joinSections(sections: string[]): string {
  return sections.join("\n---\n");
}

export type CardField =
  | "url"
  | "title"
  | "description"
  | "host"
  | "favicon"
  | "image"
  | "watched"
  | "view"
  | "thumbnail"
  | "imageLocal"
  | "raindrop";

const QUOTED_FIELDS: CardField[] = ["title", "description", "favicon", "image", "imageLocal"];

/**
 * Sets a field in a card section, quoting text so it stays valid YAML. An empty
 * text removes the field. Other fields are left as they are written.
 */
export function setField(
  section: string,
  field: CardField,
  value: boolean | string | number
): string {
  const quoted = QUOTED_FIELDS.includes(field) ? JSON.stringify(value) : value;
  const newLines = value === "" ? [] : [`${field}: ${quoted}`];
  const lines = section.trimEnd().split("\n");

  const start = lines.findIndex((line) => line.startsWith(`${field}:`));
  if (start < 0) {
    lines.push(...newLines);
  } else {
    // A value can go on over the following, indented lines
    let end = start + 1;
    while (end < lines.length && /^[ \t]+\S/.test(lines[end])) end++;
    lines.splice(start, end - start, ...newLines);
  }

  // The cached file belongs to the previous image
  return (
    field === "image"
      ? lines.filter((line) => !line.startsWith("imageLocal:"))
      : lines
  ).join("\n");
}

/** View shared by the cards of a group, set by the first one. */
export function groupView(sections: string[]): "carousel" | "grid" {
  return /^view:[ \t]*["']?grid["']?[ \t]*$/m.test(sections[0] ?? "") ? "grid" : "carousel";
}

/** Appends cards at the end; a single card becomes a carousel. */
export function appendSections(sections: string[], added: string[]): string[] {
  const view = groupView(sections);
  return [...sections, ...added].map((s) => setField(s, "view", view));
}

/** Removes a card; the last one left becomes a single card again. */
export function removeSection(
  sections: string[],
  index: number,
  singleView: string
): string[] {
  const rest = sections.filter((_, i) => i !== index);
  return rest.length === 1 ? [setField(rest[0], "view", singleView)] : rest;
}

/** Adds the missing `view` fields; returns null when nothing is missing. */
export function addMissingViews(source: string, defaultView: string): string | null {
  const sections = splitSections(source);
  const view = sections.length > 1 ? groupView(sections) : defaultView;
  const upgraded = sections.map((s) =>
    /^view:/m.test(s) ? s : setField(s, "view", view)
  );
  if (upgraded.every((s, i) => s === sections[i])) return null;
  return joinSections(upgraded);
}
