import { setIcon } from "obsidian";
import { t } from "./i18n";
import type { CardTheme } from "./settings";

const SETTLE_MS = 80;
/** With more stops than this, a counter replaces the dots. */
const MAX_DOTS = 7;

export interface Carousel {
  /** First slide in view. */
  current(): number;
  destroy(): void;
}

/**
 * Draws a carousel: slides to swipe, and below them a row with arrows and dots
 * that is there only when something is out of view.
 */
export function drawCarousel(
  parent: HTMLElement,
  total: number,
  theme: CardTheme,
  firstSlide: number,
  drawSlide: (slide: HTMLElement, index: number) => void
): Carousel {
  const root = parent.createDiv({
    cls: "cards4links-carousel",
    attr: {
      role: "region",
      "aria-label": t("aria.carousel"),
      "aria-roledescription": t("aria.carouselRoledescription"),
      "data-theme": theme,
    },
  });
  const viewport = root.createDiv({
    cls: "cards4links-carousel-viewport",
    // Obsidian mobile would take a swipe as "open the sidebar"
    attr: { tabindex: "0", "data-ignore-swipe": "true" },
  });
  const track = viewport.createDiv({ cls: "cards4links-carousel-track" });
  const slides: HTMLElement[] = [];
  for (let i = 0; i < total; i++) {
    const slide = track.createDiv({
      cls: "cards4links-carousel-slide",
      attr: {
        role: "group",
        "aria-roledescription": t("aria.slideRoledescription"),
        "aria-label": t("aria.slideOf", { current: i + 1, total }),
      },
    });
    drawSlide(slide, i);
    slides.push(slide);
  }

  const nav = root.createDiv({ cls: "cards4links-carousel-nav" });
  nav.addEventListener("mousedown", (e) => e.preventDefault());
  const addArrow = (cls: string, icon: string, label: string, step: number) => {
    const button = nav.createEl("button", {
      cls: `${cls} clickable-icon`,
      attr: { "aria-label": label },
    });
    setIcon(button, icon);
    button.addEventListener("click", () => goTo(target + step));
    return button;
  };
  const prev = addArrow("cards4links-carousel-prev", "chevron-left", t("aria.previousSlide"), -1);
  const position = nav.createDiv({ cls: "cards4links-carousel-position" });
  const next = addArrow("cards4links-carousel-next", "chevron-right", t("aria.nextSlide"), 1);

  /** Where a goTo() is heading; same as the active stop when at rest. */
  let target = 0;
  let timer = 0;
  let placed = false;

  /** Scroll positions the carousel can rest at. The last slides share one. */
  const getStops = (): number[] => {
    const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const stops: number[] = [];
    for (const slide of slides) {
      const left = Math.min(slide.offsetLeft, max);
      if (stops.length === 0 || left - stops[stops.length - 1] > 1) stops.push(left);
    }
    return stops;
  };

  const nearest = (offsets: number[]): number =>
    offsets.reduce(
      (best, left, i) =>
        Math.abs(left - viewport.scrollLeft) < Math.abs(offsets[best] - viewport.scrollLeft)
          ? i
          : best,
      0
    );

  const scrollTo = (left: number, isSmooth: boolean): void => {
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    viewport.scrollTo({ left, behavior: isSmooth && !calm ? "smooth" : "instant" });
  };

  const goTo = (stop: number): void => {
    const stops = getStops();
    target = Math.max(0, Math.min(stop, stops.length - 1));
    scrollTo(stops[target], true);
    show(target, stops.length);
  };

  const show = (active: number, count: number): void => {
    nav.toggleAttribute("hidden", count < 2);
    prev.toggleAttribute("disabled", active === 0);
    next.toggleAttribute("disabled", active >= count - 1);

    if (count > MAX_DOTS) {
      const visible = Math.max(1, total - count + 1);
      const first = Math.min(active + 1, total);
      const last = Math.min(active + visible, total);
      position.empty();
      position.createSpan({
        cls: "cards4links-carousel-counter",
        text: `${first === last ? first : `${first}–${last}`} / ${total}`,
      });
      return;
    }
    if (position.querySelectorAll("button").length !== count) {
      position.empty();
      for (let i = 0; i < count; i++) {
        position
          .createEl("button", {
            cls: "cards4links-carousel-dot",
            attr: { "aria-label": t("aria.goToSlide", { index: i + 1 }) },
          })
          .addEventListener("click", () => goTo(i));
      }
    }
    position.querySelectorAll("button").forEach((dot, i) => {
      dot.classList.toggle("cards4links-carousel-dot-active", i === active);
      if (i === active) dot.setAttribute("aria-current", "true");
      else dot.removeAttribute("aria-current");
    });
  };

  const refresh = (): void => {
    if (!placed && viewport.clientWidth > 0) {
      placed = true;
      const slide = slides[Math.min(firstSlide, total - 1)];
      if (firstSlide > 0) scrollTo(slide.offsetLeft, false);
    }
    const stops = getStops();
    target = nearest(stops);
    show(target, stops.length);
  };

  viewport.addEventListener(
    "scroll",
    () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, SETTLE_MS);
    },
    { passive: true }
  );
  viewport.addEventListener("keydown", (e) => {
    const moves: Record<string, number> = {
      ArrowLeft: target - 1,
      ArrowRight: target + 1,
      Home: 0,
      End: total - 1,
    };
    if (!(e.key in moves) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    // The editor would move its cursor too
    e.stopPropagation();
    goTo(moves[e.key]);
  });

  // Runs once laid out, before the first paint, and whenever the width changes
  const observer = new ResizeObserver(refresh);
  observer.observe(viewport);

  return {
    current: () => (placed ? nearest(slides.map((s) => s.offsetLeft)) : firstSlide),
    destroy: () => {
      observer.disconnect();
      window.clearTimeout(timer);
    },
  };
}
