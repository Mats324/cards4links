import { App, Editor, Notice, TFile, requestUrl } from "obsidian";
import { MetadataParser, LinkMetadata } from "./metadata-parser";
import { EditorExtensions } from "./editor-extensions";
import { LinkMatch, mapLimit, normalizeUrl } from "./utils";
import { joinSections } from "./card-block";
import type { CardView, CacheLocation } from "./settings";
import type { Bookmark } from "./raindrop";
import { t } from "./i18n";
import { getCacheFolderPath, hashUrl, storeImage } from "./image-cache";

const MAX_PARALLEL_FETCHES = 5;

/**
 * Fits a new block in the line it goes to. Each line repeats the ">" of a quote
 * or callout and the indent of a list item: otherwise the card would end up
 * outside, and break the list in two.
 */
function fitBlock(block: string, lineStart: string): string {
  const quote = /^(?:[ \t]*>)+[ \t]?/.exec(lineStart)?.[0] ?? "";
  const rest = lineStart.slice(quote.length);
  const item = /^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?/.exec(rest)?.[0] ?? "";
  const prefix = (quote && `${quote.trimEnd()} `) + item.replace(/[^\t]/g, " ");
  if (!prefix) return block;

  const isLineEmpty = rest.trim() === "" && quote !== "";
  const lines = (isLineEmpty ? block.trimStart() : block).split("\n");
  // Markdown wants a space after ">", which may be missing on this line
  const glue = isLineEmpty && !/\s$/.test(lineStart) ? " " : "";
  return glue + lines.join(`\n${prefix}`);
}

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

export interface FetchedCards {
  /** One cardlink section per link that could be fetched. */
  sections: string[];
  failed: LinkMatch[];
}

export class CardGenerator {
  constructor(
    private editor: Editor,
    private defaultView: CardView = "card",
    private cacheImages = false,
    private cacheFolder = "cards4links-cache",
    private cacheLocation: CacheLocation = "vault-absolute",
    private app?: App,
    private onCardsCreated?: (count: number) => void
  ) {}

  async convert(url: string): Promise<void> {
    const selectedText = this.editor.getSelection();
    const sourceFile = this.app?.workspace.getActiveFile() ?? null;
    const placeholder = `[Fetching Data#${this.randomId()}](${url})`;

    this.editor.replaceSelection(placeholder);
    new Notice(t("notice.fetchingMetadata"));

    const metadata = await this.fetchMetadata(normalizeUrl(url));
    if (!metadata) {
      new Notice(t("notice.fetchFailed"));
      this.replacePlaceholder(placeholder, selectedText || url);
      return;
    }

    if (this.cacheImages && metadata.image && this.app) {
      await this.cacheImage(metadata, sourceFile);
    }
    if (this.replacePlaceholder(placeholder, this.generateCodeBlock(metadata), true)) {
      this.onCardsCreated?.(1);
    }
  }

  /**
   * Replaces the selected links with a carousel. With no selection the carousel
   * is inserted at the cursor and the links stay where they are in the note.
   */
  async convertGroup(links: LinkMatch[]): Promise<void> {
    if (links.length < 2) {
      new Notice(t("notice.selectTwoUrls"));
      return;
    }

    const selectedText = this.editor.getSelection();
    const sourceFile = this.app?.workspace.getActiveFile() ?? null;
    const placeholder = `[Fetching Data#${this.randomId()}](${links.length} links)`;

    this.editor.replaceSelection(placeholder);
    new Notice(t("notice.fetchingMetadataGroup", { count: links.length }));

    const { sections, failed } = await this.fetchCards(links, sourceFile);

    if (sections.length === 0) {
      new Notice(t("notice.fetchFailedAll"));
      this.replacePlaceholder(placeholder, selectedText);
      return;
    }

    let content = "\n```cardlink\n" + joinSections(sections) + "\n```\n";
    if (selectedText && failed.length > 0) {
      content += failed.map((link) => link.raw).join("\n") + "\n";
    }
    if (!this.replacePlaceholder(placeholder, content, true)) return;

    this.onCardsCreated?.(sections.length);

    new Notice(t("notice.createdCarousel", { count: sections.length }));
    if (failed.length > 0) {
      new Notice(t("notice.linksNotFetched", { count: failed.length }));
    }
  }

  /** Fetches links as carousel sections, without touching the note. */
  async fetchCards(
    links: LinkMatch[],
    sourceFile: TFile | null
  ): Promise<FetchedCards> {
    const results = await mapLimit(links, MAX_PARALLEL_FETCHES, (link) =>
      this.fetchMetadata(normalizeUrl(link.url))
    );
    const metadataList = results.filter((r): r is LinkMetadata => r !== undefined);

    if (this.cacheImages && this.app) {
      for (const md of metadataList) {
        if (md.image) {
          await this.cacheImage(md, sourceFile);
        }
      }
    }

    return {
      sections: metadataList.map((md) => this.generateSection(md, "carousel")),
      failed: links.filter((_, i) => results[i] === undefined),
    };
  }

  /** Inserts ready-made cards after the cursor or selection. */
  async insertBookmarks(bookmarks: Bookmark[], sourceFile: TFile | null): Promise<void> {
    const cards = bookmarks.map((b): LinkMetadata => ({
      url: b.url,
      title: oneLine(b.title),
      description: b.description && oneLine(b.description),
      host: b.host,
      image: b.image,
      raindrop: b.id,
    }));
    this.editor.setCursor(this.editor.getCursor("to"));
    await this.insertCards(
      cards,
      cards.length > 1 ? "carousel" : this.defaultView,
      sourceFile
    );
  }

  /** Writes ready-made cards in place of the selection, or at the cursor. */
  async insertCards(
    cards: LinkMetadata[],
    view: CardView,
    sourceFile: TFile | null
  ): Promise<void> {
    if (this.cacheImages && this.app) {
      for (const card of cards) {
        if (card.image) await this.cacheImage(card, sourceFile);
      }
    }

    const sections = cards.map((card) => this.generateSection(card, view));
    const { line, ch } = this.editor.getCursor("from");
    this.editor.replaceSelection(
      fitBlock(
        "\n```cardlink\n" + joinSections(sections) + "\n```\n",
        this.editor.getLine(line).slice(0, ch)
      )
    );
    this.onCardsCreated?.(cards.length);
  }

  private replacePlaceholder(
    placeholder: string,
    content: string,
    isBlock = false
  ): boolean {
    const text = this.editor.getValue();
    const start = text.indexOf(placeholder);

    if (start < 0) {
      console.warn(
        `Cards4Links: could not find placeholder "${placeholder}" in editor`
      );
      return false;
    }

    const line = text.slice(text.lastIndexOf("\n", start - 1) + 1, start);
    EditorExtensions.applyChanges(this.editor, text, [
      {
        start,
        end: start + placeholder.length,
        content: isBlock ? fitBlock(content, line) : content,
      },
    ]);
    return true;
  }

  private generateCodeBlock(md: LinkMetadata): string {
    return "\n```cardlink\n" + this.generateSection(md, this.defaultView) + "\n```\n";
  }

  private generateSection(md: LinkMetadata, view: CardView): string {
    const lines = [`url: ${md.url}`, `title: ${JSON.stringify(md.title)}`];
    if (md.description) lines.push(`description: ${JSON.stringify(md.description)}`);
    if (md.host) lines.push(`host: ${md.host}`);
    if (md.favicon) lines.push(`favicon: ${md.favicon}`);
    if (md.image) lines.push(`image: ${md.image}`);
    if (md.imageLocal) lines.push(`imageLocal: ${JSON.stringify(md.imageLocal)}`);
    lines.push("watched: false", `view: ${view}`);
    if (md.thumbnail) lines.push(`thumbnail: ${md.thumbnail}`);
    if (md.raindrop) lines.push(`raindrop: ${md.raindrop}`);
    return lines.join("\n");
  }

  async fetchMetadata(
    url: string
  ): Promise<LinkMetadata | undefined> {
    try {
      const res = await requestUrl({ url });

      if (res.status !== 200) {
        console.warn(`Cards4Links: bad response status ${res.status}`);
        return undefined;
      }

      const parser = new MetadataParser(url, res.text);
      return await parser.parse();
    } catch (e) {
      console.error("Cards4Links fetch error:", e);
      return undefined;
    }
  }

  private async cacheImage(
    metadata: LinkMetadata,
    sourceFile: TFile | null
  ): Promise<void> {
    if (!this.app || !metadata.image || !/^https?:/i.test(metadata.image)) return;
    try {
      const folder = getCacheFolderPath(
        sourceFile,
        this.cacheLocation,
        this.cacheFolder
      );
      const path = `${folder}/${await hashUrl(metadata.image)}`;
      await storeImage(this.app, metadata.image, path);
      metadata.imageLocal = path;
    } catch (e) {
      console.error("Cards4Links: failed to cache image", e);
    }
  }

  private randomId(): string {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let result = "";
    for (let i = 0; i < 4; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  }
}
