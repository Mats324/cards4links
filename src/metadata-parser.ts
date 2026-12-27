import type { CardView, ThumbnailPosition } from "./settings";

export type ContentType = "video" | "article";

export interface LinkMetadata {
  url: string;
  title: string;
  description?: string;
  host?: string;
  favicon?: string;
  image?: string;
  imageLocal?: string;
  watched?: boolean;
  view?: CardView;
  /** Image position of this card, instead of the one in settings. */
  thumbnail?: ThumbnailPosition;
  contentType?: ContentType;
  /** Id of the matching Raindrop bookmark. */
  raindrop?: number;
}

export class MetadataParser {
  url: string;
  htmlDoc: Document;

  constructor(url: string, htmlText: string) {
    this.url = url;
    const parser = new DOMParser();
    this.htmlDoc = parser.parseFromString(htmlText, "text/html");
  }

  async parse(): Promise<LinkMetadata | undefined> {
    const title = this.getTitle()
      ?.replace(/\s+/g, " ")
      .trim();
    if (!title) return;

    const description = this.getDescription()
      ?.replace(/\s+/g, " ")
      .trim();
    const { hostname } = new URL(this.url);
    const favicon = await this.getFavicon();
    const image = await this.getImage();

    return {
      url: this.url,
      title,
      description,
      host: hostname,
      favicon,
      image,
    };
  }

  private getTitle(): string | undefined {
    const ogTitle = this.htmlDoc
      .querySelector("meta[property='og:title']")
      ?.getAttr("content");
    if (ogTitle) return ogTitle;
    return this.htmlDoc.querySelector("title")?.textContent ?? undefined;
  }

  private getDescription(): string | undefined {
    const ogDesc = this.htmlDoc
      .querySelector("meta[property='og:description']")
      ?.getAttr("content");
    if (ogDesc) return ogDesc;
    return (
      this.htmlDoc
        .querySelector("meta[name='description']")
        ?.getAttr("content") ?? undefined
    );
  }

  private async getFavicon(): Promise<string | undefined> {
    const href = this.htmlDoc
      .querySelector("link[rel~='icon' i][href]")
      ?.getAttr("href") ??
      this.htmlDoc
        .querySelector("link[rel^='apple-touch-icon' i][href]")
        ?.getAttr("href");
    if (href) return this.resolveUrlDual(href);
    return undefined;
  }

  private async getImage(): Promise<string | undefined> {
    const content = this.htmlDoc
      .querySelector("meta[property='og:image'][content]")
      ?.getAttr("content") ||
      this.htmlDoc
        .querySelector("meta[name='twitter:image'][content]")
        ?.getAttr("content");
    if (content) return this.resolveUrlDual(content);
    return undefined;
  }

  private resolveUrl(imageUrl: string): string | undefined {
    try {
      return new URL(imageUrl, this.url).href;
    } catch {
      return undefined;
    }
  }

  private resolveUrlDual(rawUrl: string): Promise<string | undefined> {
    const url = rawUrl.trim();
    if (!url.startsWith("//")) return Promise.resolve(this.resolveUrl(url));

    const httpsUrl = `https:${url}`;
    const httpUrl = `http:${url}`;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(httpsUrl);
      img.onerror = () => {
        const img2 = new Image();
        img2.onload = () => resolve(httpUrl);
        img2.onerror = () => resolve(httpsUrl);
        img2.src = httpUrl;
      };
      img.src = httpsUrl;
    });
  }
}
