import { isSafeLink, parseUrl } from "./utils";
import type { LinkMetadata } from "./metadata-parser";
import type { CardTheme, CardView, ThumbnailPosition } from "./settings";

export interface CardLook {
  view: CardView;
  thumbnail: ThumbnailPosition;
  theme: CardTheme;
}

export interface RenderedCard {
  container: HTMLElement;
  /** Bottom row, with the site; buttons can be added to it. */
  footer: HTMLElement;
}

export function hostOf(url: string): string {
  return parseUrl(url)?.hostname ?? "";
}

/** Shapes that lose too much when cut to fill the space, such as logos. */
function isOddShape({ naturalWidth, naturalHeight }: HTMLImageElement): boolean {
  const ratio = naturalWidth / naturalHeight;
  return ratio < 1.3 || ratio > 2.8;
}

/**
 * Draws a card. The layout of each view is all in the stylesheet, driven by the
 * data attributes. `localImage` is tried before the remote one.
 */
export function drawCard(
  parent: HTMLElement,
  data: LinkMetadata,
  look: CardLook,
  localImage?: string | null
): RenderedCard {
  const container = parent.createDiv({
    cls: "cards4links-container",
    attr: {
      "data-view": look.view,
      "data-thumbnail": look.thumbnail,
      "data-theme": look.theme,
      "data-watched": data.watched ? "true" : "false",
    },
  });
  const card = container.createDiv({ cls: "cards4links-card" });
  const main = card.createDiv({ cls: "cards4links-main" });

  // The stylesheet stretches this link over the whole card
  main.createEl("a", {
    cls: "cards4links-title-text",
    text: String(data.title),
    attr: isSafeLink(String(data.url)) ? { href: String(data.url) } : {},
  });
  if (data.description) {
    main.createDiv({
      cls: "cards4links-description",
      text: String(data.description),
    });
  }

  const host = String(data.host || hostOf(data.url));
  const footer = main.createDiv({ cls: "cards4links-footer" });
  const site = footer.createDiv({ cls: "cards4links-host" });
  if (data.favicon) {
    const icon = site.createEl("img", {
      cls: "cards4links-favicon",
      attr: { src: data.favicon, alt: "" },
    });
    icon.addEventListener("error", () => icon.remove());
  }
  site.createSpan({ text: host });

  const media = card.createDiv({ cls: "cards4links-media" });
  const sources = [localImage, data.image].filter((s): s is string => Boolean(s));
  const showNext = (): void => {
    const src = sources.shift();
    if (!src) {
      // Groups show the initial instead, single cards only the text
      container.dataset.image = "none";
      const name = host.replace(/^www\./, "");
      media.createSpan({ cls: "cards4links-initial", text: name.charAt(0).toUpperCase() });
      return;
    }
    const img = media.createEl("img", {
      cls: "cards4links-thumbnail",
      attr: { src, alt: "", draggable: "false" },
    });
    img.addEventListener("load", () => {
      if (isOddShape(img)) container.dataset.fit = "contain";
    });
    img.addEventListener("error", () => {
      img.remove();
      showNext();
    });
  };
  showNext();

  return { container, footer };
}
