import { requestUrl } from "obsidian";

const API = "https://api.raindrop.io/rest/v1";
const PAGE_SIZE = 25;

export type RaindropErrorKind = "auth" | "limit" | "network" | "failed";

export class RaindropError extends Error {
  constructor(
    public kind: RaindropErrorKind,
    detail: string
  ) {
    super(`Raindrop ${kind}: ${detail}`);
    this.name = "RaindropError";
  }
}

export interface RaindropCollection {
  id: number;
  title: string;
}

export interface RaindropCard {
  url: string;
  title: string;
  description?: string;
  image?: string;
}

export interface Bookmark extends RaindropCard {
  id: number;
  host: string;
}

export interface BookmarkPage {
  bookmarks: Bookmark[];
  hasMore: boolean;
}

interface ApiItem {
  _id: number;
  link?: string;
  title?: string;
  excerpt?: string;
  cover?: string;
  parent?: { $id?: number };
}

interface ApiResponse {
  ids?: number[];
  item?: ApiItem;
  items?: ApiItem[];
}

function webUrl(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

/** Bookmarks that are not web links cannot become cards. */
function toBookmark(item: ApiItem): Bookmark | null {
  const url = webUrl(item.link);
  if (!url) return null;
  return {
    id: item._id,
    url: url.href,
    host: url.hostname,
    title: item.title?.trim() || url.hostname,
    description: item.excerpt?.trim() || undefined,
    image: webUrl(item.cover)?.href,
  };
}

export function parseTags(text: string): string[] {
  const tags = text.split(",").map((tag) => tag.trim().replace(/^#/, ""));
  return [...new Set(tags.filter(Boolean))];
}

export class RaindropClient {
  constructor(private token: string) {}

  /** Saves a link and returns its id; a link already saved is not duplicated. */
  async save(card: RaindropCard, collectionId: number, tags: string[]): Promise<number> {
    const existing = await this.request("POST", "/import/url/exists", {
      urls: [card.url],
    });
    if (existing.ids?.length) return existing.ids[0];

    const { item } = await this.request("POST", "/raindrop", {
      link: card.url,
      // Unquoted YAML titles such as 1984 are read as numbers
      title: String(card.title),
      excerpt: card.description,
      cover: webUrl(card.image)?.href,
      collection: { $id: collectionId },
      tags,
      // Raindrop fills in what the card lacks
      ...(card.description && card.image ? {} : { pleaseParse: {} }),
    });
    if (!item) throw new RaindropError("failed", "no item in the response");
    return item._id;
  }

  /** Searches every collection; an empty query lists the latest bookmarks. */
  async search(query: string, page: number): Promise<BookmarkPage> {
    const params = new URLSearchParams({
      page: String(page),
      perpage: String(PAGE_SIZE),
      sort: query ? "score" : "-created",
    });
    if (query) params.set("search", query);
    const { items = [] } = await this.request("GET", `/raindrops/0?${params.toString()}`);
    return {
      bookmarks: items.map(toBookmark).filter((b): b is Bookmark => b !== null),
      hasMore: items.length === PAGE_SIZE,
    };
  }

  /** Lists all collections, nested ones as "Parent / Child". */
  async collections(): Promise<RaindropCollection[]> {
    const [roots, children] = await Promise.all([
      this.request("GET", "/collections"),
      this.request("GET", "/collections/childrens"),
    ]);
    const items = [...(roots.items ?? []), ...(children.items ?? [])];
    const byId = new Map(items.map((item) => [item._id, item]));

    const path = (item: ApiItem): string => {
      const names: string[] = [];
      const seen = new Set<number>();
      let current: ApiItem | undefined = item;
      while (current && !seen.has(current._id)) {
        seen.add(current._id);
        names.unshift(current.title ?? "");
        current = byId.get(current.parent?.$id ?? NaN);
      }
      return names.join(" / ");
    };

    return items
      .map((item) => ({ id: item._id, title: path(item) }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body?: unknown
  ): Promise<ApiResponse> {
    let response;
    try {
      response = await requestUrl({
        url: API + path,
        method,
        headers: { Authorization: `Bearer ${this.token}` },
        contentType: "application/json",
        body: body === undefined ? undefined : JSON.stringify(body),
        throw: false,
      });
    } catch {
      throw new RaindropError("network", "no answer");
    }

    const { status } = response;
    if (status === 401 || status === 403) throw new RaindropError("auth", `status ${status}`);
    if (status === 429) throw new RaindropError("limit", `status ${status}`);
    if (status < 200 || status >= 300) throw new RaindropError("failed", `status ${status}`);
    try {
      return response.json as ApiResponse;
    } catch {
      throw new RaindropError("failed", "unreadable response");
    }
  }
}
