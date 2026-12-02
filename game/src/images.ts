// Scene pictures: small WebP files with a content hash in the name (public/images/v), listed in
// public/images/manifest.json as { id: hash }. Because the name changes when a picture changes,
// browsers can cache them forever (see vercel.json), so each picture downloads once.
export type ImgManifest = Record<string, string>;

let pending: Promise<ImgManifest> | null = null;
export function loadManifest(): Promise<ImgManifest> {
  if (!pending) {
    pending = fetch("/images/manifest.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : {}))
      .then((m) => (m && typeof m === "object" && !Array.isArray(m) ? (m as ImgManifest) : {}))
      .catch(() => ({}));
  }
  return pending;
}

/** URL of a picture: the 1920px version for the projector, or the 1280px one for phones. */
export const imgUrl = (m: ImgManifest, id: string | null | undefined, phone = false) =>
  id && m[id] ? `/images/v/${id}.${m[id]}${phone ? ".m" : ""}.webp` : null;

/** The picture to show for `id`. An outfit version (e.g. "P3b") falls back to its base ("P3") if it hasn't been made. */
export function pickImg(m: ImgManifest, id: string | null | undefined): string | null {
  if (!id) return null;
  if (m[id]) return id;
  const base = id.replace(/[abcd]$/, "");
  return base !== id && m[base] ? base : null;
}

// ---------- preloading ----------
const kept: HTMLImageElement[] = []; // keep references so the browser keeps the downloaded pictures at hand
const started = new Set<string>();

function load(url: string): Promise<void> {
  if (started.has(url)) return Promise.resolve();
  started.add(url);
  return new Promise((resolve) => { const im = new Image(); kept.push(im); im.onload = im.onerror = () => resolve(); im.src = url; });
}

/** Start these first (the current scene). */
export function warm(urls: (string | null)[]) { for (const u of urls) if (u) void load(u); }

/** Download every picture in the background, 3 at a time, reporting progress (used during the lobby). */
export function preloadAll(urls: string[], onProgress: (done: number, total: number) => void) {
  const queue = urls.slice(); const total = queue.length; let done = 0;
  onProgress(0, total);
  const worker = async () => { for (let u = queue.shift(); u; u = queue.shift()) { await load(u); onProgress(++done, total); } };
  for (let i = 0; i < 3; i++) void worker();
}
