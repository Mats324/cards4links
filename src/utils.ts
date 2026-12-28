export const urlRegex =
  /^(https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.[^\s]{2,}|www\.[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.[^\s]{2,}|https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9]+\.[^\s]{2,}|www\.[a-zA-Z0-9]+\.[^\s]{2,})$/i;

export const lineUrlRegex =
  /(https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.[^\s]{2,}|www\.[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.[^\s]{2,}|https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9]+\.[^\s]{2,}|www\.[a-zA-Z0-9]+\.[^\s]{2,})/gi;

export const linkRegex =
  /^\[([^[\]]*)\]\((https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.(?:[^\s()]|\([^\s()]*\)){2,}|www\.[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.(?:[^\s()]|\([^\s()]*\)){2,}|https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9]+\.(?:[^\s()]|\([^\s()]*\)){2,}|www\.[a-zA-Z0-9]+\.(?:[^\s()]|\([^\s()]*\)){2,})\)$/i;

export const linkLineRegex =
  /\[([^[\]]*)\]\((https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.(?:[^\s()]|\([^\s()]*\)){2,}|www\.[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.(?:[^\s()]|\([^\s()]*\)){2,}|https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9]+\.(?:[^\s()]|\([^\s()]*\)){2,}|www\.[a-zA-Z0-9]+\.(?:[^\s()]|\([^\s()]*\)){2,})\)/gi;

export const imageRegex = /\.(gif|jpe?g|tiff?|png|webp|bmp|tga|psd|ai)$/i;

export function isUrl(text: string): boolean {
  return urlRegex.test(text);
}

export function isImage(text: string): boolean {
  return imageRegex.test(text);
}

export function parseUrl(url: string): URL | null {
  // URL.canParse and URL.parse are missing on older phones
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/**
 * False for links that would run code inside Obsidian. Notes can come from
 * other people; app links such as obsidian:// are fine.
 */
export function isSafeLink(url: string): boolean {
  return !/^(javascript|data|vbscript|blob):$/.test(parseUrl(url)?.protocol ?? "");
}

/** Like Promise.all over a map, with at most `limit` running at a time. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  run: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Adds https:// to addresses without a scheme, such as `www.` ones. */
export function normalizeUrl(url: string): string {
  // "site.com:8080" is a host with its port, not a scheme; "tel:123" is one
  const hasPort = /^(?!tel:|sms:)[\w.-]+:\d{1,5}(?:[/?#]|$)/i.test(url);
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(url) && !hasPort;
  return hasScheme ? url : `https://${url}`;
}

export interface LinkMatch {
  url: string;
  /** The link as written: a bare URL or a markdown link. */
  raw: string;
  start: number;
  end: number;
}

const count = (text: string, char: string): number => text.split(char).length - 1;

/** Drops punctuation that belongs to the sentence around a URL. */
function trimUrl(raw: string): string {
  let url = raw;
  for (;;) {
    const last = url.charAt(url.length - 1);
    const unbalanced =
      (last === ")" && count(url, ")") > count(url, "(")) ||
      (last === "]" && count(url, "]") > count(url, "["));
    if (!unbalanced && !/[.,;:!?'"*>]/.test(last)) return url;
    url = url.slice(0, -1);
  }
}

/** Finds the bare URLs in a text, without trailing punctuation. */
export function findBareUrls(text: string): LinkMatch[] {
  return [...text.matchAll(lineUrlRegex)].map((match) => {
    const url = trimUrl(match[0]);
    const start = match.index ?? 0;
    return { url, raw: url, start, end: start + url.length };
  });
}

/** Finds bare URLs and markdown links, in order. Image embeds are skipped. */
export function findLinks(text: string): LinkMatch[] {
  const links: LinkMatch[] = [];
  let rest = text;

  for (const match of text.matchAll(linkLineRegex)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    rest = rest.slice(0, start) + " ".repeat(raw.length) + rest.slice(end);
    if (text.charAt(start - 1) === "!") continue;
    const url = extractUrlFromLink(raw);
    if (url) links.push({ url, raw, start, end });
  }

  for (const link of findBareUrls(rest)) {
    const before = rest.slice(0, link.start);
    // Skip URLs glued to other text, such as link targets and HTML attributes
    if (/(?:^|[\s([*<])$/.test(before) && !before.endsWith("](")) links.push(link);
  }

  return links.sort((a, b) => a.start - b.start);
}

/** True when nothing but separators and list markers surrounds the links. */
export function hasOnlyLinks(text: string, links: LinkMatch[]): boolean {
  let rest = "";
  let last = 0;
  for (const link of links) {
    rest += text.slice(last, link.start);
    last = link.end;
  }
  rest += text.slice(last);
  return /^(?:[\s,;>]|[-*+](?=\s)|\d+[.)](?=\s))*$/.test(rest);
}

export function extractUrlFromLink(link: string): string {
  const match = linkRegex.exec(link);
  if (!match || match.length < 3) return "";
  return match[2];
}
