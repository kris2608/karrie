import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Karrie } from "../src/components/mascot/Karrie";

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

const markup = renderToStaticMarkup(createElement(Karrie, { mood: "greeting" }));
const cart = markup
  .replace(/^<svg[^>]*>/, "")
  .replace(/<\/svg>$/, "")
  .replace(/ (class|style)="[^"]*"/g, "");
const withoutShadow = cart.replace(/<ellipse cx="142" cy="218"[^>]*><\/ellipse>/, "");

// Karrie spans roughly x 18–248 and y 18–220 in its 260×230 viewBox; the boxes below centre on that.
const scene = (x: number, y: number, size: number) => {
  const right = x + size;
  const bottom = y + size;
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#d4f4f0"/>
<path d="M${x} 196C${x + size * 0.3} 180 ${right - size * 0.3} 184 ${right} 198V${bottom}H${x}Z" fill="#c9ecb5"/>
<path d="M${x} 226C${x + size * 0.35} 214 ${right - size * 0.3} 216 ${right} 228V${bottom}H${x}Z" fill="#a9dd92"/>`;
};

const svg = (viewBox: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>\n`;

const favicon = svg("15 0 236 236", withoutShadow);
const icon = svg("-7 -20 280 280", scene(-7, -20, 280) + cart);

// Maskable: Karrie at 66% width (~30% larger than the previous 280/448 scene) on a
// full-bleed mint canvas, with a soft grass oval. Artwork stays inside the 80%
// adaptive-icon safe zone. PNGs are opaque RGB with no alpha channel.
const MASKABLE_SCALE = 1.4692173913043478;
const MASKABLE_TX = 60.594086956521735;
const MASKABLE_TY = 65.80313043478262;
const maskable = svg(
  "0 0 512 512",
  `<rect width="512" height="512" fill="#d4f4f0"/>` +
    `<ellipse cx="256" cy="396.8" rx="153.6" ry="38.4" fill="#c9ecb5"/>` +
    `<ellipse cx="256" cy="404.48" rx="120.32" ry="23.04" fill="#a9dd92"/>` +
    `<g transform="translate(${MASKABLE_TX} ${MASKABLE_TY}) scale(${MASKABLE_SCALE})">${withoutShadow}</g>`,
);

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  const found = candidates.find((candidate) => candidate && fs.existsSync(candidate));
  if (!found) throw new Error("Chrome of Edge niet gevonden; zet CHROME_PATH.");
  return found;
}

const chrome = findChrome();
const work = fs.mkdtempSync(path.join(os.tmpdir(), "karrie-icons-"));

function renderPng(source: string, size: number, file: string, background = "#ffffff") {
  const page = path.join(work, `${file}.html`);
  fs.writeFileSync(
    page,
    `<!doctype html><style>html,body{margin:0;overflow:hidden;background:${background}}svg{display:block;width:${size}px;height:${size}px}</style>${source}`,
  );
  execFileSync(chrome, [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    `--user-data-dir=${path.join(work, "profile")}`,
    `--window-size=${size},${size}`,
    `--screenshot=${path.join(publicDir, file)}`,
    pathToFileURL(page).href,
  ]);
}

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function pngChunk(type: string, data: Buffer) {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/** Chrome screenshots are RGBA; maskable icons must be opaque 8-bit RGB. */
function writeOpaqueRgbPng(file: string) {
  const input = fs.readFileSync(file);
  if (!input.subarray(0, 8).equals(PNG_SIG)) throw new Error(`${file} is geen PNG.`);

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset + 8 <= input.length) {
    const length = input.readUInt32BE(offset);
    const type = input.subarray(offset + 4, offset + 8).toString("ascii");
    const data = input.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8]!;
      colorType = data[9]!;
      if (data[10] !== 0 || data[11] !== 0 || data[12] !== 0) {
        throw new Error(`${file}: alleen niet-geïnterlinieerde PNG wordt ondersteund.`);
      }
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`${file}: verwacht 8-bit RGB of RGBA, kreeg bitDepth=${bitDepth} colorType=${colorType}.`);
  }
  if (colorType === 2) return;

  const bpp = 4;
  const stride = width * bpp;
  const inflated = inflateSync(Buffer.concat(idat));
  const rgba = Buffer.alloc(height * stride);
  let src = 0;
  for (let y = 0; y < height; y++) {
    const filter = inflated[src++]!;
    const row = y * stride;
    const prev = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const raw = inflated[src++]!;
      const left = x >= bpp ? rgba[row + x - bpp]! : 0;
      const up = y > 0 ? rgba[prev + x]! : 0;
      const upLeft = y > 0 && x >= bpp ? rgba[prev + x - bpp]! : 0;
      let value = raw;
      if (filter === 1) value = (raw + left) & 255;
      else if (filter === 2) value = (raw + up) & 255;
      else if (filter === 3) value = (raw + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) value = (raw + paeth(left, up, upLeft)) & 255;
      else if (filter !== 0) throw new Error(`${file}: onbekende PNG-filter ${filter}.`);
      rgba[row + x] = value;
    }
  }

  const rgbStride = width * 3;
  const rawRgb = Buffer.alloc(height * (1 + rgbStride));
  for (let y = 0; y < height; y++) {
    const dest = y * (1 + rgbStride);
    rawRgb[dest] = 0;
    for (let x = 0; x < width; x++) {
      const i = y * stride + x * 4;
      const alpha = rgba[i + 3]! / 255;
      const o = dest + 1 + x * 3;
      rawRgb[o] = Math.round(rgba[i]! * alpha + 0xd4 * (1 - alpha));
      rawRgb[o + 1] = Math.round(rgba[i + 1]! * alpha + 0xf4 * (1 - alpha));
      rawRgb[o + 2] = Math.round(rgba[i + 2]! * alpha + 0xf0 * (1 - alpha));
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  fs.writeFileSync(
    file,
    Buffer.concat([PNG_SIG, pngChunk("IHDR", ihdr), pngChunk("IDAT", deflateSync(rawRgb)), pngChunk("IEND", Buffer.alloc(0))]),
  );
}

function renderMaskablePng(source: string, size: number, file: string) {
  renderPng(source, size, file, "#d4f4f0");
  writeOpaqueRgbPng(path.join(publicDir, file));
}

fs.writeFileSync(path.join(publicDir, "favicon.svg"), favicon);
renderPng(icon, 180, "apple-touch-icon.png");
renderPng(icon, 192, "pwa-192x192.png");
renderPng(icon, 512, "pwa-512x512.png");
renderMaskablePng(maskable, 512, "pwa-512x512-maskable.png");
renderMaskablePng(maskable, 192, "pwa-192x192-maskable.png");
fs.rmSync(work, { recursive: true, force: true });
console.log("Iconen bijgewerkt in public/");
