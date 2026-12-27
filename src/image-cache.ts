import { App, TFile, TFolder, normalizePath, requestUrl } from "obsidian";
import type { CacheLocation } from "./settings";

export interface CacheEntry {
  filename: string;
  originalUrl: string;
  cachedAt: string;
  size: number;
}

export interface Manifest {
  version: number;
  files: CacheEntry[];
}

function extension(url: string): string {
  const match = url.match(/\.(jpe?g|png|gif|webp|bmp|svg|ico)(\?|#|$)/i);
  return match ? match[1].toLowerCase() : "jpg";
}

export async function hashUrl(url: string): Promise<string> {
  const data = new TextEncoder().encode(url);
  const hash = await crypto.subtle.digest("SHA-256", data);
  const hex = Array.from(new Uint8Array(hash.slice(0, 8)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${hex}.${extension(url)}`;
}

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

/** Downloads an image; refuses other content and files that are too large. */
async function downloadImage(url: string): Promise<ArrayBuffer> {
  const { arrayBuffer, headers = {} } = await requestUrl(url);
  const typeHeader = Object.keys(headers).find((h) => h.toLowerCase() === "content-type");
  const type = typeHeader ? headers[typeHeader] : "";
  if (type && !/^(image\/|application\/octet-stream|binary\/)/i.test(type)) {
    throw new Error(`not an image: ${type}`);
  }
  if (arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
    throw new Error(`image too large: ${arrayBuffer.byteLength} bytes`);
  }
  return arrayBuffer;
}

/** Splits a vault path in folder and file name. */
function splitPath(path: string): [string, string] {
  const slash = path.lastIndexOf("/");
  return [path.slice(0, Math.max(slash, 0)), path.slice(slash + 1)];
}

/**
 * Saves an image in the cache, at `path`, and records it in the manifest next to
 * it. A file already there is kept, unless `refresh` asks for a new download.
 */
export async function storeImage(
  app: App,
  url: string,
  path: string,
  refresh = false
): Promise<void> {
  const [folder, filename] = splitPath(path);
  const existing = app.vault.getAbstractFileByPath(path);
  if (existing && !refresh) return;

  const buffer = await downloadImage(url);
  if (existing instanceof TFile) {
    await app.vault.modifyBinary(existing, buffer);
  } else {
    if (folder) await ensureFolder(app, folder);
    await app.vault.createBinary(path, buffer);
  }
  await addToManifest(app, folder, {
    filename,
    originalUrl: url,
    cachedAt: new Date().toISOString(),
    size: buffer.byteLength,
  });
}

/** Downloads the image again when its time in the cache is over. */
export async function refreshExpired(
  app: App,
  url: string,
  path: string,
  ttlDays: number
): Promise<void> {
  if (ttlDays <= 0) return;
  const [folder, filename] = splitPath(path);
  const manifest = await getManifest(app, folder);
  const entry = manifest.files.find((f) => f.filename === filename);
  if (entry && isExpired(entry, ttlDays)) await storeImage(app, url, path, true);
}

export function getCacheFolderPath(
  noteFile: TFile | null,
  location: CacheLocation,
  folderName: string
): string {
  const parent = location === "note-relative" ? noteFile?.parent : null;
  return normalizePath(parent ? `${parent.path}/${folderName}` : folderName);
}

async function ensureFolder(app: App, path: string): Promise<void> {
  const existing = app.vault.getAbstractFileByPath(path);
  if (existing && existing instanceof TFolder) return;
  await app.vault.createFolder(path);
}

const MANIFEST_FILE = "_manifest.json";

function parseManifest(content: string): Manifest {
  try {
    const manifest = JSON.parse(content) as Manifest | null;
    if (manifest && Array.isArray(manifest.files)) return manifest;
  } catch {
    // Unreadable manifest: start over with an empty one
  }
  return { version: 1, files: [] };
}

export async function getManifest(app: App, folder: string): Promise<Manifest> {
  const file = app.vault.getAbstractFileByPath(`${folder}/${MANIFEST_FILE}`);
  if (!(file instanceof TFile)) return { version: 1, files: [] };
  return parseManifest(await app.vault.read(file));
}

/** Folders to manage: the configured one, or every per-note cache folder. */
export function findCacheFolders(
  app: App,
  location: CacheLocation,
  folderName: string
): string[] {
  const configured = normalizePath(folderName);
  if (location !== "note-relative") return [configured];

  const suffix = `/${configured}/${MANIFEST_FILE}`;
  return app.vault
    .getFiles()
    .filter((file) => `/${file.path}`.endsWith(suffix))
    .map((file) => file.path.slice(0, -(MANIFEST_FILE.length + 1)))
    .sort();
}

/** Edits the manifest atomically: several cards can refresh at once. */
async function updateManifest(
  app: App,
  folder: string,
  update: (files: CacheEntry[]) => CacheEntry[]
): Promise<void> {
  const path = `${folder}/${MANIFEST_FILE}`;
  const apply = (content: string): string => {
    const manifest = parseManifest(content);
    manifest.files = update(manifest.files);
    return JSON.stringify(manifest, null, 2);
  };

  const existing = app.vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) {
    await app.vault.process(existing, apply);
  } else {
    await app.vault.create(path, apply(""));
  }
}

async function addToManifest(
  app: App,
  folder: string,
  entry: CacheEntry
): Promise<void> {
  await updateManifest(app, folder, (files) => {
    const idx = files.findIndex((f) => f.filename === entry.filename);
    if (idx < 0) return [...files, entry];
    return files.map((f, i) => (i === idx ? entry : f));
  });
}

async function removeFromManifest(
  app: App,
  folder: string,
  filenames: string[]
): Promise<void> {
  await updateManifest(app, folder, (files) =>
    files.filter((f) => !filenames.includes(f.filename))
  );
}

export async function deleteFiles(
  app: App,
  folder: string,
  filenames: string[]
): Promise<void> {
  for (const name of filenames) {
    if (name === MANIFEST_FILE) continue;
    const path = `${folder}/${name}`;
    const file = app.vault.getAbstractFileByPath(path);
    if (file) {
      await app.fileManager.trashFile(file);
    }
  }
  await removeFromManifest(app, folder, filenames);
}

export function resolveResourceUrl(app: App, localPath: string): string | null {
  const file = app.vault.getAbstractFileByPath(normalizePath(localPath));
  if (!file || !(file instanceof TFile)) return null;
  return app.vault.getResourcePath(file);
}

/** Reads a YAML scalar that may be quoted; paths can contain spaces. */
function unquote(value: string): string {
  if (/^".*"$/.test(value)) {
    try {
      return JSON.parse(value) as string;
    } catch {
      return value.slice(1, -1);
    }
  }
  return /^'.*'$/.test(value) ? value.slice(1, -1).replace(/''/g, "'") : value;
}

export async function scanReferences(app: App): Promise<Set<string>> {
  const refs = new Set<string>();
  const files = app.vault.getMarkdownFiles();
  for (const file of files) {
    const content = await app.vault.cachedRead(file);
    const regex = /imageLocal:[ \t]*(\S.*)/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
      refs.add(normalizePath(unquote(match[1].trim())));
    }
  }
  return refs;
}

export function isExpired(
  entry: CacheEntry,
  ttlDays: number
): boolean {
  if (ttlDays <= 0) return false;
  const age = Date.now() - new Date(entry.cachedAt).getTime();
  return age > ttlDays * 86400000;
}
