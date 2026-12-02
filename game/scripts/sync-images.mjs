// Convert the ChatGPT scene PNGs (../images/scenes) into projector-ready JPEGs in public/images
// and write public/images/manifest.json (the projector only uses images listed there).
// Usage: npm run assets   (re-run whenever new scene images are added)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dirname, "..", "..", "images", "scenes");
const OUT = path.join(__dirname, "..", "public", "images");
fs.mkdirSync(OUT, { recursive: true });

const files = fs.existsSync(SRC) ? fs.readdirSync(SRC).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)) : [];
let made = 0;
for (const f of files) {
  const id = path.parse(f).name;
  const src = path.join(SRC, f), dst = path.join(OUT, id + ".jpg");
  if (fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs) continue;
  await sharp(src).resize({ width: 1920, height: 1080, fit: "cover", position: "attention" }).jpeg({ quality: 82, mozjpeg: true }).toFile(dst);
  made++;
}
const ids = fs.readdirSync(OUT).filter((f) => f.endsWith(".jpg")).map((f) => path.parse(f).name).sort();
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(ids));
console.log(`${made} converted, ${ids.length} scene images ready: ${ids.join(" ")}`);
