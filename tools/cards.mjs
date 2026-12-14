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
const card = ({ bg, icon, title, line, accent }) => `<!DOCTYPE html><html><head><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; font-family: ${FONT}; color: #eef4f7; background: #0b1013; }
  .bg { position: absolute; inset: 0; background: ${bg ? `url("${bg}") center / cover` : `radial-gradient(circle at 70% 35%, ${accent}66, #0b1013 70%)`}; }
  .shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(8,12,15,.92) 0%, rgba(8,12,15,.78) 42%, rgba(8,12,15,.05) 75%),
           linear-gradient(0deg, rgba(8,12,15,.85) 0%, rgba(8,12,15,0) 45%); }
  .box { position: absolute; left: 64px; bottom: 58px; right: 64px; }
  .icon { width: 120px; height: 120px; border-radius: 26px; box-shadow: 0 8px 30px rgba(0,0,0,.6); margin-bottom: 26px; }
  h1 { font-size: 76px; line-height: 1.02; font-weight: 800; letter-spacing: .01em; max-width: 760px; }
  p { margin-top: 14px; font-size: 32px; line-height: 1.25; color: #cfdde4; max-width: 640px; }
  .foot { margin-top: 26px; display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 700; }
  .play { background: ${accent}; color: #12100a; padding: 8px 20px; border-radius: 12px; }
  .site { color: #9fb3bd; }
</style></head><body><div class="bg"></div><div class="shade"></div><div class="box">
  <img class="icon" src="${icon}">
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

for (const g of games) {
  await render(card({
    bg: g.shots && g.shots[0] ? url(`games/${g.slug}/shots/${g.shots[0].file}`) : null,
    icon: url(`games/${g.slug}/${g.icon}`),
    title: g.name,
    line: g.tagline,
    accent: g.accent,
  }), `games/${g.slug}/card.jpg`, { type: 'jpeg', quality: 86 });
}
await render(card({ bg: null, icon: url('assets/logo.png'), title: site.name, line: site.tagline + ' ' + games.length + ' games to play in your browser.', accent: '#ffc928' }), 'assets/card.png');

for (const [size, out] of [[64, 'assets/favicon.png'], [180, 'assets/apple-touch-icon.png']]) {
  await page.setViewportSize({ width: size, height: size });
  await render(`<html><body style="margin:0;background:transparent"><img src="${url('assets/logo.png')}" width="${size}" height="${size}"></body></html>`, out, { omitBackground: true });
}
fs.rmSync(tmp, { force: true });
await browser.close();
