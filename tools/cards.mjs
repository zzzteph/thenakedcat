#!/usr/bin/env node
// Renders the images the site's link previews use, with the Chromium that Playwright drives:
//   assets/favicon.png, assets/apple-touch-icon.png   from assets/logo.png (the studio's cat)
//   assets/card.png                                   the studio's preview (home, About, ...)
//   games/<slug>/card.jpg                             each game's preview: screenshot, icon, name
// Run it after changing games.json or a game's first screenshot, and commit what it writes:
//   node tools/cards.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { site, games } = JSON.parse(fs.readFileSync(path.join(ROOT, 'games.json'), 'utf8'));
const url = (rel) => pathToFileURL(path.join(ROOT, rel)).href;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const card = ({ bg, tall, icon, round, title, line, accent }) => `<!DOCTYPE html><html><head><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; font-family: ${FONT}; color: #eef4f7; background: #0b1013; }
  .bg { position: absolute; inset: 0; background: ${bg ? `url("${bg}") center / cover` : `radial-gradient(circle at 70% 35%, ${accent}66, #0b1013 70%)`};${tall ? ' filter: blur(24px) brightness(.55); transform: scale(1.1);' : ''} }
  .phone { position: absolute; right: 90px; top: 40px; height: 550px; border-radius: 22px; box-shadow: 0 12px 40px rgba(0,0,0,.6); }
  .shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(8,12,15,.92) 0%, rgba(8,12,15,.78) 42%, rgba(8,12,15,.05) 75%),
           linear-gradient(0deg, rgba(8,12,15,.85) 0%, rgba(8,12,15,0) 45%); }
  .box { position: absolute; left: 64px; bottom: 58px; right: 64px; }
  .icon { width: 120px; height: 120px; border-radius: 26px; box-shadow: 0 8px 30px rgba(0,0,0,.6); margin-bottom: 26px; }
  h1 { font-size: 76px; line-height: 1.02; font-weight: 800; letter-spacing: .01em; max-width: 760px; }
  p { margin-top: 14px; font-size: 32px; line-height: 1.25; color: #cfdde4; max-width: 640px; }
  .foot { margin-top: 26px; display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 700; }
  .play { background: ${accent}; color: #12100a; padding: 8px 20px; border-radius: 12px; }
  .site { color: #9fb3bd; }
</style></head><body><div class="bg"></div><div class="shade"></div>${tall ? `<img class="phone" src="${bg}">` : ''}<div class="box">
  <img class="icon" src="${icon}"${round ? ' style="border-radius:50%;object-fit:cover"' : ''}>
  <h1>${esc(title)}</h1><p>${esc(line)}</p>
  <div class="foot"><span class="play">Play free</span><span class="site">${esc(site.url.replace('https://', ''))}</span></div>
</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
const tmp = path.join(ROOT, '.card.html');

async function render(html, out, opts = {}) {
  fs.writeFileSync(tmp, html);
  await page.goto(pathToFileURL(tmp).href);
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: path.join(ROOT, out), ...opts });
  console.log('wrote', out);
}

// A game's own site/ folder (copied in by tools/pull-builds.sh) wins over games.json.
function pictures(g) {
  const dir = path.join(ROOT, 'games', g.slug, 'site');
  const out = { name: g.name, tagline: g.tagline, accent: g.accent,
    icon: `games/${g.slug}/${g.icon}`, shot: g.shots && g.shots[0] ? `games/${g.slug}/shots/${g.shots[0].file}` : null };
  if (!fs.existsSync(dir)) return out;
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, 'game.json'), 'utf8'));
    for (const k of ['name', 'tagline', 'accent']) if (typeof j[k] === 'string' && j[k]) out[k] = j[k];
  } catch { /* no or bad game.json */ }
  if (fs.existsSync(path.join(dir, 'icon.png'))) out.icon = `games/${g.slug}/site/icon.png`;
  const shots = fs.existsSync(path.join(dir, 'shots'))
    ? fs.readdirSync(path.join(dir, 'shots')).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    : [];
  if (shots.length) out.shot = `games/${g.slug}/site/shots/${shots[0]}`;
  return out;
}

fs.writeFileSync(tmp, '<!DOCTYPE html><title>.</title>');
await page.goto(pathToFileURL(tmp).href); // file:// images load from a file:// page
for (const g of games) {
  const p = pictures(g);
  if (fs.existsSync(path.join(ROOT, 'games', g.slug, 'site', 'card.jpg'))) continue; // the game ships its own
  let tall = false;
  if (p.shot) {
    const dims = await page.evaluate(async (src) => {
      const img = new Image(); img.src = src; await img.decode(); return [img.naturalWidth, img.naturalHeight];
    }, url(p.shot));
    tall = dims[1] > dims[0];
  }
  await render(card({ bg: p.shot ? url(p.shot) : null, tall, icon: url(p.icon), title: p.name, line: p.tagline, accent: p.accent }),
    `games/${g.slug}/card.jpg`, { type: 'jpeg', quality: 86 });
}
await render(card({ bg: null, round: true, icon: url('assets/logo.png'), title: site.name, line: site.tagline + ' ' + games.length + ' games to play in your browser.', accent: '#ffc928' }), 'assets/card.png');

for (const [size, out] of [[64, 'assets/favicon.png'], [180, 'assets/apple-touch-icon.png']]) {
  await page.setViewportSize({ width: size, height: size });
  await render(`<html><body style="margin:0;background:transparent"><img src="${url('assets/logo.png')}" width="${size}" height="${size}"${size < 100 ? ' style="border-radius:50%;object-fit:cover"' : ''}></body></html>`, out, { omitBackground: true });
}
fs.rmSync(tmp, { force: true });
await browser.close();
