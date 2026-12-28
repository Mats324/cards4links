import type { Extension, Text } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  MatchDecorator,
  ViewPlugin,
  type PluginValue,
  type ViewUpdate,
} from "@codemirror/view";
import { Platform, setIcon } from "obsidian";
import { extractUrlFromLink, findBareUrls, findLinks, isImage, lineUrlRegex, linkLineRegex } from "./utils";
import { findCodeRanges } from "./card-block";
import { hostOf } from "./card-view";
import { t } from "./i18n";

export interface HoverConvertPayload {
  url: string;
  /** Zero-based, as in Obsidian's Editor; CodeMirror lines start at 1. */
  line: number;
  fromCh: number;
  toCh: number;
}

const SHOW_DELAY_MS = 150;
const HIDE_DELAY_MS = 150;
const POPOVER_MARGIN = 16;
const POPOVER_OFFSET = 6;
/** Pause after typing or moving the cursor before suggesting a card. */
const SUGGEST_DELAY_MS = 600;
const SUGGEST_LIFETIME_MS = 8000;

export interface CardPromptOptions {
  isHoverOn(): boolean;
  isSuggestOn(): boolean;
  hoverLifetimeMs(): number;
  onConvert(payload: HoverConvertPayload): void;
  /** Link copied and not offered yet; "" when it cannot be known, null if none. */
  nextCopied(): Promise<string | null>;
}

const hoverUrlRegex = new RegExp(
  `${linkLineRegex.source}|${lineUrlRegex.source}`,
  "gi"
);

const urlMarkDecoration = Decoration.mark({ class: "cards4links-hover-url" });

/** Document range of the hovered link. */
export function payloadRange(
  doc: Text,
  payload: HoverConvertPayload
): { from: number; to: number } {
  const line = doc.line(payload.line + 1);
  const from = Math.min(line.from + payload.fromCh, line.to);
  const to = Math.max(from, Math.min(line.from + payload.toCh, line.to));
  return { from, to };
}

/** Where a card would break the note: code blocks and note properties. */
function findClosedRanges(text: string): { start: number; end: number }[] {
  const properties = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?=\n|$)/.exec(text);
  const ranges = findCodeRanges(text);
  return properties ? [{ start: 0, end: properties[0].length }, ...ranges] : ranges;
}

/**
 * Offers to turn a link into a card: when the pointer is on it and, on every
 * device, when the cursor is. Nothing in the note moves, the offer floats.
 */
export function cardPromptExtension(options: CardPromptOptions): Extension {
  return ViewPlugin.fromClass(
    class HoverEnhancePlugin implements PluginValue {
      view: EditorView;
      decorations: DecorationSet;
      private matcher: MatchDecorator;
      private popover: HTMLElement | null = null;
      private payload: HoverConvertPayload | null = null;
      private activeSpan: HTMLElement | null = null;
      private codeDoc: Text | null = null;
      private codeRanges: { start: number; end: number }[] = [];
      private showTimer = -1;
      private hideTimer = -1;
      private shownAt = -1;
      /** What opened the popover: the pointer does not close a suggestion. */
      private isSuggestion = false;
      private suggestTimer = -1;
      /** Link suggested last, not to insist while the cursor stays on it. */
      private lastSuggested = "";
      /** Links refused or already converted in this editor. */
      private declined = new Set<string>();
      private lastClientX = -1;
      private lastClientY = -1;

      constructor(view: EditorView) {
        this.view = view;
        this.matcher = new MatchDecorator({
          regexp: hoverUrlRegex,
          decorate: (add, from, to, match) => {
            const isLink = match[0].charAt(0) === "[";
            if (isLink && !extractUrlFromLink(match[0])) return;
            add(from, to, urlMarkDecoration);
          },
        });
        this.decorations = this.matcher.createDeco(view);
        view.scrollDOM.addEventListener("scroll", this.onScroll);
      }

      update(update: ViewUpdate): void {
        this.decorations = this.matcher.updateDeco(update, this.decorations);
        if (update.docChanged || update.selectionSet || update.focusChanged) {
          if (update.docChanged || this.isSuggestion) this.hardHide();
          this.scheduleSuggestion();
          if (update.docChanged) return;
        }
        if (!update.geometryChanged || !this.popover) return;
        if (!this.positionPopover(this.popover)) this.hide();
      }

      destroy(): void {
        this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
        window.clearTimeout(this.suggestTimer);
        this.hardHide();
      }

      private scheduleSuggestion(): void {
        window.clearTimeout(this.suggestTimer);
        this.suggestTimer = window.setTimeout(() => this.suggest(), SUGGEST_DELAY_MS);
      }

      private suggest(): void {
        const { state, hasFocus } = this.view;
        const { head, empty } = state.selection.main;
        if (!hasFocus || !navigator.onLine || this.popover || !empty) return;
        void this.suggestCopied(head);
        if (!options.isSuggestOn()) return;

        const payload = this.findNearCursor(head);
        const key = payload ? `${payload.line} ${payload.url}` : "";
        if (key === this.lastSuggested) return;
        this.lastSuggested = key;
        if (!payload || this.declined.has(payload.url) || isImage(payload.url)) return;

        this.showSuggestion(payload);
      }

      private showSuggestion(payload: HoverConvertPayload, label?: string): void {
        this.payload = payload;
        this.showPopover(true, label);
        this.hideTimer = window.setTimeout(() => this.hardHide(), SUGGEST_LIFETIME_MS);
      }

      /** On an empty line, offers a card for the link just copied. */
      private async suggestCopied(head: number): Promise<void> {
        const { state } = this.view;
        const line = state.doc.lineAt(head);
        if (!/^[ \t>]*$/.test(line.text) || this.isInCode(head)) return;

        const url = await options.nextCopied();
        // Reading takes a moment: the user may have gone on
        if (url === null || this.view.state !== state || this.popover) return;
        const ch = head - line.from;
        this.showSuggestion(
          { url, line: line.number - 1, fromCh: ch, toCh: ch },
          url ? t("hover.copied", { host: hostOf(url) }) : t("hover.copiedUnknown")
        );
      }

      /**
       * The link the cursor is on. A tap on a link opens it on phones, so there
       * the closest link of the line will do.
       */
      private findNearCursor(head: number): HoverConvertPayload | null {
        const exact = this.findPayload(head);
        if (exact || !Platform.isMobile) return exact;

        const line = this.view.state.doc.lineAt(head);
        const distance = ({ start, end }: { start: number; end: number }) =>
          Math.max(line.from + start - head, head - line.from - end);
        const [closest] = findLinks(line.text).sort((a, b) => distance(a) - distance(b));
        return closest ? this.findPayload(line.from + closest.start + 1) : null;
      }

      private readonly onScroll = (): void => {
        if (!this.popover) return;
        if (!this.positionPopover(this.popover)) this.hide();
      };

      handleMousemove(event: MouseEvent): void {
        this.lastClientX = event.clientX;
        this.lastClientY = event.clientY;
        if (!options.isHoverOn()) {
          if (!this.isSuggestion) this.hardHide();
          return;
        }
        const span = this.urlSpanFromEvent(event);
        if (span) {
          if (span !== this.activeSpan) {
            if (this.isSuggestion) this.hardHide();
            this.activeSpan = span;
            const pos = this.view.posAtCoords({
              x: event.clientX,
              y: event.clientY,
            });
            this.payload = pos == null ? null : this.findPayload(pos);
            if (!this.payload) {
              this.activeSpan = null;
              return;
            }
            this.prepareShow();
          } else {
            this.cancelHideTimer();
          }
          return;
        }
        if (this.isSuggestion) return;
        this.activeSpan = null;
        if (this.popover && this.isOverPopover(event.clientX, event.clientY)) {
          this.cancelHideTimer();
          return;
        }
        this.scheduleHide();
      }

      handleMouseleave(): void {
        if (this.isSuggestion) return;
        this.scheduleHide();
      }

      private urlSpanFromEvent(event: MouseEvent): HTMLElement | null {
        let node = event.target as Node | null;
        if (!node) return null;
        if (!node.instanceOf(Element)) node = node.parentElement;
        if (!node || !node.instanceOf(Element)) return null;
        const el = node.closest(".cards4links-hover-url");
        return el && el.instanceOf(HTMLElement) ? el : null;
      }

      private isOverPopover(clientX: number, clientY: number): boolean {
        const el = this.popover;
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        return (
          clientX >= rect.left - POPOVER_MARGIN &&
          clientX <= rect.right + POPOVER_MARGIN &&
          clientY >= rect.top - POPOVER_MARGIN &&
          clientY <= rect.bottom + POPOVER_MARGIN
        );
      }

      /** Converting a URL inside a code block would break the block. */
      private isInCode(pos: number): boolean {
        const { doc } = this.view.state;
        if (this.codeDoc !== doc) {
          this.codeDoc = doc;
          this.codeRanges = findClosedRanges(doc.toString());
        }
        return this.codeRanges.some((r) => pos >= r.start && pos <= r.end);
      }

      private findPayload(pos: number): HoverConvertPayload | null {
        if (this.isInCode(pos)) return null;
        const line = this.view.state.doc.lineAt(pos);
        const { text } = line;
        // A card takes several lines: in a table it would break the row
        if (/^[ \t>]*\|/.test(text) || text.includes("[Fetching Data#")) return null;

        for (const match of text.matchAll(linkLineRegex)) {
          const start = match.index ?? 0;
          const end = start + match[0].length;
          if (pos >= line.from + start && pos <= line.from + end) {
            const url = extractUrlFromLink(match[0]);
            if (url) {
              return {
                url,
                line: line.number - 1,
                fromCh: start,
                toCh: end,
              };
            }
            break;
          }
        }
        for (const { url, start, end } of findBareUrls(text)) {
          if (pos >= line.from + start && pos <= line.from + end) {
            return { url, line: line.number - 1, fromCh: start, toCh: end };
          }
        }
        return null;
      }

      private prepareShow(): void {
        if (!this.payload) return;
        this.cancelHideTimer();
        if (this.showTimer >= 0) {
          window.clearTimeout(this.showTimer);
        }
        this.showTimer = window.setTimeout(() => {
          this.showTimer = -1;
          this.showPopover();
        }, SHOW_DELAY_MS);
      }

      private scheduleHide(): void {
        if (this.hideTimer >= 0) return;
        this.hideTimer = window.setTimeout(() => {
          this.hideTimer = -1;
          this.hide();
        }, HIDE_DELAY_MS);
      }

      private cancelHideTimer(): void {
        if (this.hideTimer >= 0) {
          window.clearTimeout(this.hideTimer);
          this.hideTimer = -1;
        }
      }

      private clearTimers(): void {
        this.cancelHideTimer();
        if (this.showTimer >= 0) {
          window.clearTimeout(this.showTimer);
          this.showTimer = -1;
        }
      }

      private showPopover(isSuggestion = false, label?: string): void {
        if (!this.payload || (!isSuggestion && !this.activeSpan)) return;
        this.removePopover();

        const popover = createDiv({ cls: "cards4links-hover-tooltip" });
        const button = popover.createEl("button", {
          cls: "cards4links-hover-convert",
        });
        setIcon(button, "wand-2");
        button.createSpan({ text: label ?? t(isSuggestion ? "hover.suggest" : "hover.convertButton") });

        button.addEventListener("mousedown", (e) => {
          e.preventDefault();
          e.stopPropagation();
        });
        button.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.view.focus();
          const payload = this.payload;
          this.removePopover();
          if (!payload) return;
          this.declined.add(payload.url);
          options.onConvert(payload);
        });
        if (isSuggestion) this.addDismiss(popover);

        this.view.dom.appendChild(popover);
        this.popover = popover;
        this.isSuggestion = isSuggestion;
        if (!this.positionPopover(popover)) {
          this.hardHide();
          return;
        }
        this.shownAt = Date.now();
      }

      private addDismiss(popover: HTMLElement): void {
        const button = popover.createEl("button", {
          cls: "cards4links-hover-dismiss",
          attr: { "aria-label": t("hover.dismiss") },
        });
        setIcon(button, "x");
        // Keep the focus in the editor, and the keyboard open on phones
        button.addEventListener("mousedown", (e) => e.preventDefault());
        button.addEventListener("click", (e) => {
          e.stopPropagation();
          if (this.payload) this.declined.add(this.payload.url);
          this.hardHide();
        });
      }

      private positionPopover(popover: HTMLElement): boolean {
        const payload = this.payload;
        if (!payload) return false;
        const { from, to } = payloadRange(this.view.state.doc, payload);
        const fromRect = this.view.coordsAtPos(from, -1);
        const toRect = this.view.coordsAtPos(to, 1);
        if (!fromRect || !toRect) return false;

        const editorRect = this.view.dom.getBoundingClientRect();
        const offsetParent = popover.offsetParent;
        const base = offsetParent
          ? offsetParent.getBoundingClientRect()
          : editorRect;

        const center = (fromRect.left + toRect.right) / 2;
        const width = popover.offsetWidth;
        const height = popover.offsetHeight;

        let left = center - base.left - width / 2;
        const minLeft = editorRect.left - base.left + POPOVER_MARGIN;
        const maxLeft = editorRect.right - base.left - width - POPOVER_MARGIN;
        if (maxLeft < minLeft) {
          left = editorRect.left - base.left + POPOVER_MARGIN;
        } else {
          left = Math.max(minLeft, Math.min(left, maxLeft));
        }

        const belowTop = toRect.bottom - base.top + POPOVER_OFFSET;
        const belowFits =
          belowTop + height <= editorRect.bottom - base.top - POPOVER_MARGIN;
        const top = belowFits
          ? belowTop
          : fromRect.top - base.top - height - POPOVER_OFFSET;
        const minTop = editorRect.top - base.top + POPOVER_MARGIN;
        const maxTop = editorRect.bottom - base.top - height - POPOVER_MARGIN;
        const clampedTop = Math.max(minTop, Math.min(top, maxTop));

        popover.style.left = `${Math.round(left)}px`;
        popover.style.top = `${Math.round(clampedTop)}px`;
        return true;
      }

      private removePopover(): void {
        if (this.popover) {
          this.popover.remove();
          this.popover = null;
        }
      }

      private isPointerOnKeepAlive(): boolean {
        if (this.lastClientX < 0) return false;
        const el = document.elementFromPoint(this.lastClientX, this.lastClientY);
        if (this.popover && el && this.popover.contains(el)) return true;
        if (el && el.instanceOf(Element)) {
          return (
            el.closest(".cards4links-hover-url") === this.activeSpan &&
            this.activeSpan !== null
          );
        }
        return false;
      }

      private hide(): void {
        if (this.isPointerOnKeepAlive()) return;
        if (!this.graceElapsed()) {
          this.deferHide();
          return;
        }
        this.hardHide();
      }

      private hardHide(): void {
        this.clearTimers();
        this.removePopover();
        this.payload = null;
        this.activeSpan = null;
        this.shownAt = -1;
        this.isSuggestion = false;
      }

      private graceElapsed(): boolean {
        return (
          this.shownAt < 0 ||
          Date.now() >= this.shownAt + options.hoverLifetimeMs()
        );
      }

      private deferHide(): void {
        if (this.hideTimer >= 0) return;
        const delay = Math.max(
          0,
          this.shownAt + options.hoverLifetimeMs() - Date.now()
        );
        this.hideTimer = window.setTimeout(() => {
          this.hideTimer = -1;
          this.hide();
        }, delay);
      }
    },
    {
      decorations: (value) => value.decorations,
      eventHandlers: {
        mousemove(event) {
          this.handleMousemove(event);
        },
        mouseleave() {
          this.handleMouseleave();
        },
      },
    }
  );
}