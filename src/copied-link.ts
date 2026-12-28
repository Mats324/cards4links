import { Platform } from "obsidian";
import { isImage, isUrl } from "./utils";

/**
 * Finds out whether a link was copied that has not been offered yet.
 *
 * The clipboard is read only after something may have changed it: a copy here,
 * or coming back from another app. On iPhone and iPad reading it asks the user
 * for permission, so there the answer is "" (maybe a link): it is up to the
 * caller to read it once the user has pressed the button.
 */
export class CopiedLink {
  private mayHaveChanged = true;
  private offered = "";

  /** To call after a copy, or when the app gets the focus back. */
  markChanged(): void {
    this.mayHaveChanged = true;
  }

  async next(): Promise<string | null> {
    if (!this.mayHaveChanged) return null;
    this.mayHaveChanged = false;
    if (Platform.isIosApp) return "";

    const url = await readCopiedLink();
    if (!url || url === this.offered) return null;
    this.offered = url;
    return url;
  }
}

/** The copied link, or null when the clipboard holds anything else. */
export async function readCopiedLink(): Promise<string | null> {
  try {
    const text = (await navigator.clipboard.readText()).trim();
    return isUrl(text) && !isImage(text) ? text : null;
  } catch {
    // No permission, or the window lost the focus meanwhile
    return null;
  }
}
