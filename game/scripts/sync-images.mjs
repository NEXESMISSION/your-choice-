// Convert the ChatGPT scene PNGs (../images/scenes) into small, cache-forever WebP files in public/images/v
// and write public/images/manifest.json ({ id: hash }). Each picture gets two sizes:
//   v/<id>.<hash>.webp    1920x1080 for the projector
//   v/<id>.<hash>.m.webp  1280x720 for phones (tap game)
// The hash changes when the picture changes, so browsers can cache them forever (see vercel.json).
// Usage: npm run assets   (re-run whenever scene images are added or changed)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dirname, "..", "..", "images", "scenes");
const PUB = path.join(__dirname, "..", "public", "images");
const OUT = path.join(PUB, "v");
const SETTINGS = "webp-q72-m60-v1"; // bump to re-encode everything
fs.mkdirSync(OUT, { recursive: true });

const manifestPath = path.join(PUB, "manifest.json");
let old = {};
try { const m = JSON.parse(fs.readFileSync(manifestPath, "utf8")); if (!Array.isArray(m)) old = m; } catch { /* first run */ }

const files = fs.existsSync(SRC) ? fs.readdirSync(SRC).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)) : [];
const manifest = {};
let made = 0, before = 0, after = 0;
for (const f of files.sort()) {
  const id = path.parse(f).name;
  if (!/^[A-Za-z0-9_]+$/.test(id)) continue;
  const src = path.join(SRC, f);
  const hash = crypto.createHash("sha1").update(fs.readFileSync(src)).update(SETTINGS).digest("hex").slice(0, 10);
  manifest[id] = hash;
  const big = path.join(OUT, `${id}.${hash}.webp`), small = path.join(OUT, `${id}.${hash}.m.webp`);
  if (!fs.existsSync(big)) {
    await sharp(src).resize({ width: 1920, height: 1080, fit: "cover", position: "attention" }).webp({ quality: 72, effort: 6 }).toFile(big);
    made++;
  }
  if (!fs.existsSync(small)) await sharp(src).resize({ width: 1280, height: 720, fit: "cover", position: "attention" }).webp({ quality: 60, effort: 6 }).toFile(small);
  after += fs.statSync(big).size;
  const jpg = path.join(PUB, id + ".jpg"); if (fs.existsSync(jpg)) before += fs.statSync(jpg).size;
}
// When the PNG sources aren't on this computer, keep what the previous manifest had (don't wipe the game).
if (!files.length && Object.keys(old).length) Object.assign(manifest, old);

// remove outdated files: old JPEGs and WebPs whose hash is no longer in the manifest
const keep = new Set(Object.entries(manifest).flatMap(([id, h]) => [`${id}.${h}.webp`, `${id}.${h}.m.webp`]));
let removed = 0;
for (const f of fs.readdirSync(OUT)) if (!keep.has(f)) { fs.unlinkSync(path.join(OUT, f)); removed++; }
for (const f of fs.readdirSync(PUB)) if (/\.jpe?g$/i.test(f) && files.length) { fs.unlinkSync(path.join(PUB, f)); removed++; }

fs.writeFileSync(manifestPath, JSON.stringify(manifest));
const kb = (n) => Math.round(n / 1024);
console.log(`${made} converted, ${removed} old files removed, ${Object.keys(manifest).length} scene images ready.`);
if (before) console.log(`projector pictures: ${kb(before)} KB as JPEG -> ${kb(after)} KB as WebP (${Math.round((1 - after / before) * 100)}% smaller)`);
