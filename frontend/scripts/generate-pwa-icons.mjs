// Renders the PWA icons and iOS splash screens: the forge hammer in glowing metal (the ember gradient of
// the app's buttons) on a dark tile lit from where it strikes, with a few sparks. Output goes to public/.
// Run:  npm i --no-save sharp && node scripts/generate-pwa-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const publicDir = process.env.PUBLIC_DIR ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const VERSION = 'forge-3';
const BG = '#16130f';
const HAMMER = [
  'm15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9',
  'm18 15 4-4',
  'm21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5',
];
// Sparks flying off the striking face (lucide grid units).
const SPARKS = [[21.5, 16.9, 0.82], [23.1, 15.0, 0.56], [19.8, 18.8, 0.5]];

// Tile on a 512 canvas. `rounded` adds the corner radius and a faint ember rim; without it the artwork
// is full-bleed (iOS and maskable icons are masked by the system; everything stays in the safe zone).
const HAMMER_SCALE = 11; // 24-unit lucide grid -> 264 px, centered
const OFFSET = 256 - 12 * HAMMER_SCALE;
const tile = (rounded) => `
  <defs>
    <radialGradient id="heat" gradientUnits="userSpaceOnUse" cx="${OFFSET + 18 * HAMMER_SCALE}" cy="${OFFSET + 14 * HAMMER_SCALE}" r="330">
      <stop offset="0" stop-color="#ff7a1a" stop-opacity="0.34"/>
      <stop offset="0.45" stop-color="#ff7a1a" stop-opacity="0.1"/>
      <stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="metal" gradientUnits="userSpaceOnUse" x1="3" y1="21" x2="21" y2="4">
      <stop offset="0" stop-color="#ff7a1a"/>
      <stop offset="0.55" stop-color="#ffb347"/>
      <stop offset="1" stop-color="#ffe3ad"/>
    </linearGradient>
    <filter id="blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="0.9"/></filter>
    <clipPath id="shape"><rect width="512" height="512" rx="${rounded ? 128 : 0}"/></clipPath>
  </defs>
  <g clip-path="url(#shape)">
    <rect width="512" height="512" fill="${BG}"/>
    <rect width="512" height="512" fill="url(#heat)"/>
  </g>
  ${rounded ? '<rect x="4" y="4" width="504" height="504" rx="124" fill="none" stroke="#ff9a3c" stroke-opacity="0.3" stroke-width="8"/>' : ''}
  <g transform="translate(${OFFSET} ${OFFSET}) scale(${HAMMER_SCALE})" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <g stroke="#ff8a2a" stroke-width="3.2" opacity="0.45" filter="url(#blur)">${HAMMER.map((d) => `<path d="${d}"/>`).join('')}</g>
    <g stroke="url(#metal)" stroke-width="1.9">${HAMMER.map((d) => `<path d="${d}"/>`).join('')}</g>
    ${SPARKS.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r * 1.9}" fill="#ff8a2a" opacity="0.35" filter="url(#blur)"/><circle cx="${x}" cy="${y}" r="${r}" fill="#ffd38f"/>`).join('')}
  </g>`;

const svg = (rounded) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${tile(rounded)}</svg>`;
const png = (source, size, file) => sharp(Buffer.from(source), { density: 384 }).resize(size, size).png().toFile(join(publicDir, file));

writeFileSync(join(publicDir, 'favicon.svg'), svg(true));
await png(svg(true), 192, 'icon-192.png');
await png(svg(true), 512, 'icon-512.png');
await png(svg(false), 512, 'icon-maskable-512.png');
await png(svg(false), 180, 'apple-touch-icon.png');

// iOS ignores the manifest splash: one launch image per device size (portrait), matched by media query.
const devices = [
  [440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3],
  [375, 812, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [375, 667, 2],
  [820, 1180, 2], [834, 1194, 2], [834, 1112, 2], [768, 1024, 2], [1024, 1366, 2],
];
mkdirSync(join(publicDir, 'splash'), { recursive: true });
const links = [];
for (const [w, h, ratio] of devices) {
  const width = w * ratio;
  const height = h * ratio;
  const box = Math.round(Math.min(width, height) * 0.26);
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="${BG}"/>
    <svg x="${Math.round((width - box) / 2)}" y="${Math.round((height - box) / 2)}" width="${box}" height="${box}" viewBox="0 0 512 512">${tile(true)}</svg>
  </svg>`;
  const file = `splash/launch-${width}x${height}.png`;
  await sharp(Buffer.from(source), { density: 72 }).png({ compressionLevel: 9 }).toFile(join(publicDir, file));
  links.push(`    <link rel="apple-touch-startup-image" href="/${file}?v=${VERSION}" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)" />`);
}
console.log(links.join('\n'));
