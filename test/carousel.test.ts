import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawCarousel } from "../src/carousel";
import { mapLimit } from "../src/utils";
import { observerCount, resize } from "./mocks/setup";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A carousel 100 wide, laid out by hand: slides of `width` with no gap. */
function setup(total: number, width: number, firstSlide = 0) {
  const root = document.createElement("div");
  const carousel = drawCarousel(root, total, "default", firstSlide, () => {});
  const viewport = root.querySelector<HTMLElement>(".cards4links-carousel-viewport")!;
  let left = 0;
  const max = Math.max(0, total * width - 100);
  Object.defineProperties(viewport, {
    clientWidth: { get: () => 100 },
    scrollWidth: { get: () => Math.max(100, total * width) },
    scrollLeft: { get: () => left },
  });
  root.querySelectorAll(".cards4links-carousel-slide").forEach((slide, i) =>
    Object.defineProperty(slide, "offsetLeft", { get: () => i * width })
  );
  const swipe = (to: number) => {
    left = Math.max(0, Math.min(to, max));
    viewport.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(100);
  };
  // A smooth scroll takes time: `left` changes only when the test says so
  const requested: number[] = [];
  viewport.scrollTo = ((o: ScrollToOptions) => {
    if (o.behavior === "instant") left = o.left!;
    else requested.push(o.left!);
  }) as typeof viewport.scrollTo;
  resize();

  const dots = () => [...root.querySelectorAll<HTMLElement>(".cards4links-carousel-dot")];
  return {
    carousel,
    viewport,
    swipe,
    requested,
    dots,
    left: () => left,
    active: () => dots().findIndex((d) => d.getAttribute("aria-current") === "true"),
    counter: () => root.querySelector(".cards4links-carousel-counter")?.textContent,
    nav: root.querySelector<HTMLElement>(".cards4links-carousel-nav")!,
    prev: root.querySelector<HTMLButtonElement>(".cards4links-carousel-prev")!,
    next: root.querySelector<HTMLButtonElement>(".cards4links-carousel-next")!,
  };
}

describe("carousel navigation", () => {
  it("has no controls when every card is in view", () => {
    expect(setup(2, 50).nav.hasAttribute("hidden")).toBe(true);
    expect(setup(3, 50).nav.hasAttribute("hidden")).toBe(false);
  });

  it("has one dot per position, and the last one can be reached", () => {
    const c = setup(4, 50);
    expect(c.dots()).toHaveLength(3);
    c.swipe(1000);
    expect(c.active()).toBe(2);
    expect(c.next.disabled).toBe(true);
    expect(c.prev.disabled).toBe(false);
  });

  it("counts the cards in view when they are many", () => {
    const c = setup(12, 50);
    expect(c.dots()).toHaveLength(0);
    expect(c.counter()).toBe("1–2 / 12");
    c.swipe(1000);
    expect(c.counter()).toBe("11–12 / 12");
  });

  it("counts one at a time on a phone, with the next card peeking in", () => {
    const c = setup(12, 88);
    expect(c.counter()).toBe("1 / 12");
    c.swipe(10000);
    expect(c.counter()).toBe("12 / 12");
  });

  it("does not lose quick presses while still scrolling", () => {
    const c = setup(6, 100);
    c.next.click();
    c.next.click();
    c.next.click();
    expect(c.requested).toEqual([100, 200, 300]);
  });

  it("moves with the keyboard and keeps the keys from the editor", () => {
    const c = setup(5, 100);
    const outer = vi.fn();
    c.viewport.parentElement!.addEventListener("keydown", outer);
    const press = (key: string, extra = {}) =>
      c.viewport.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...extra }));
    press("ArrowRight");
    press("End");
    press("Home");
    expect(c.requested).toEqual([100, 400, 0]);
    expect(outer).not.toHaveBeenCalled();
    press("a");
    press("ArrowRight", { ctrlKey: true });
    expect(outer).toHaveBeenCalledTimes(2);
  });

  it("opens on the requested slide and reports the one in view", () => {
    const c = setup(5, 100, 3);
    expect(c.left()).toBe(300);
    expect(c.active()).toBe(3);
    expect(c.carousel.current()).toBe(3);
    c.swipe(100);
    expect(c.carousel.current()).toBe(1);
  });

  it("tells Obsidian mobile to leave swipes alone", () => {
    expect(setup(3, 100).viewport.dataset.ignoreSwipe).toBe("true");
  });

  it("stops watching the size when removed", () => {
    const before = observerCount();
    const c = setup(3, 100);
    expect(observerCount()).toBe(before + 1);
    c.carousel.destroy();
    expect(observerCount()).toBe(before);
  });
});

it("runs a limited number of requests at a time, in order", async () => {
  vi.useRealTimers();
  let running = 0;
  let most = 0;
  const results = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, n));
    running--;
    return n * 10;
  });
  expect(results).toEqual([50, 10, 40, 20, 30]);
  expect(most).toBe(2);
});
