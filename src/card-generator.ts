import { App, Editor, Notice, TFile, requestUrl } from "obsidian";
import { MetadataParser, LinkMetadata } from "./metadata-parser";
import { EditorExtensions } from "./editor-extensions";
import { LinkMatch, normalizeUrl } from "./utils";
import { joinSections } from "./card-block";
import type { CardView, CacheLocation } from "./settings";
import { t } from "./i18n";
import {
  hashUrl,
  downloadImage,
  getCacheFolderPath,
  ensureFolder,
  addToManifest,
} from "./image-cache";

/**
 * Fits a new block in the line it goes to. In a quote or callout the ">" is
 * repeated on each line, otherwise the card would end up outside.
 */
function fitBlock(block: string, lineStart: string): string {
  const prefix = /^(?:[ \t]*>)+[ \t]?/.exec(lineStart)?.[0];
  if (!prefix) return block;
  const isLineEmpty = lineStart.trimEnd() === prefix.trimEnd();
  const lines = (isLineEmpty ? block.trimStart() : block).split("\n");
  // Markdown wants a space after ">", which may be missing on this line
  const glue = isLineEmpty && !/\s$/.test(lineStart) ? " " : "";
  return glue + lines.join(`\n${prefix.trimEnd()} `);
}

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
    const results = await Promise.all(
      links.map((link) => this.fetchMetadata(normalizeUrl(link.url)))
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
    const lines = [`url: ${md.url}`, `title: "${md.title}"`];
    if (md.description) lines.push(`description: "${md.description}"`);
    if (md.host) lines.push(`host: ${md.host}`);
    if (md.favicon) lines.push(`favicon: ${md.favicon}`);
    if (md.image) lines.push(`image: ${md.image}`);
    if (md.imageLocal) lines.push(`imageLocal: ${JSON.stringify(md.imageLocal)}`);
    lines.push("watched: false", `view: ${view}`);
    return lines.join("\n");
  }

  private async fetchMetadata(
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
    try {
      const folder = getCacheFolderPath(
        sourceFile,
        this.cacheLocation,
        this.cacheFolder
      );
      await ensureFolder(this.app!, folder);

      const filename = await hashUrl(metadata.image!);
      const existing = this.app!.vault.getAbstractFileByPath(
        `${folder}/${filename}`
      );
      if (!existing) {
        const buffer = await downloadImage(metadata.image!);
        await this.app!.vault.createBinary(`${folder}/${filename}`, buffer);
      }

      const file = this.app!.vault.getAbstractFileByPath(
        `${folder}/${filename}`
      );

      await addToManifest(this.app!, folder, {
        filename,
        originalUrl: metadata.image!,
        cachedAt: new Date().toISOString(),
        size: file && file instanceof TFile ? file.stat.size : 0,
      });

      metadata.imageLocal = `${folder}/${filename}`;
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
