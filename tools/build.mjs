#!/usr/bin/env node
// Builds thenakedcat.games into _site/ from games.json.
//
//   node tools/build.mjs                    pages only; games play from builds committed in
//                                           games/<slug>/play/, or from their old homes
//   node tools/build.mjs --fetch            also download each game's newest web build from its
//                                           repository's releases (needs `gh`, and a token that can
//                                           read the game repositories: SOURCES_TOKEN or GH_TOKEN)
//   node tools/build.mjs --fetch --mirror   also copy the downloads (Windows, Linux, macOS, APK)
//                                           into this repository's public releases, so the game
//                                           repositories can stay private (SITE_TOKEN or GH_TOKEN,
//                                           allowed to write releases here)
//
// Nothing here needs npm: Node 20+, `gh` and `unzip`.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const FETCH = args.includes('--fetch');
const MIRROR = args.includes('--mirror');
const OUT = path.resolve(ROOT, args.includes('--out') ? args[args.indexOf('--out') + 1] : '_site');
const TMP = path.join(OUT, '.tmp');

const catalogue = JSON.parse(fs.readFileSync(path.join(ROOT, 'games.json'), 'utf8'));
const SITE = catalogue.site;
const SITE_REPO = process.env.GITHUB_REPOSITORY || SITE.repo;
const SOURCES_TOKEN = process.env.SOURCES_TOKEN || process.env.GH_TOKEN || '';
const SITE_TOKEN = process.env.SITE_TOKEN || process.env.GH_TOKEN || '';

const PLATFORMS = {
  web: 'Browser',
  windows: 'Windows',
  linux: 'Linux',
  macos: 'macOS',
  android: 'Android',
};
const warnings = [];
const warn = (msg) => { warnings.push(msg); console.warn('WARNING: ' + msg); };

// ---------------------------------------------------------------- files

function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }
function mkdirp(p) { fs.mkdirSync(p, { recursive: true }); }
function write(rel, text) {
  const p = path.join(OUT, rel);
  mkdirp(path.dirname(p));
  fs.writeFileSync(p, text);
}
function copy(src, dest) { fs.cpSync(src, dest, { recursive: true }); }

// ---------------------------------------------------------------- GitHub

function gh(argv, token, opts = {}) {
  return execFileSync('gh', argv, {
    env: token ? { ...process.env, GH_TOKEN: token } : process.env,
    encoding: opts.binary ? undefined : 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  });
}

function releasesOf(repo, tag) {
  const list = JSON.parse(gh(['api', `repos/${repo}/releases?per_page=50`], SOURCES_TOKEN));
  return list
    .filter((r) => !r.draft && (!tag || r.tag_name === tag))
    .sort((a, b) => new Date(b.published_at) - new Date(a.published_at));
}

// The newest release with an asset matching `pattern`: builds for different platforms may sit on
// different releases (a web build on every push, an APK only when it is signed, ...).
function newestAsset(releases, pattern) {
  const re = new RegExp(pattern);
  for (const r of releases) {
    const a = r.assets.find((x) => re.test(x.name));
    if (a) return { release: r, asset: a };
  }
  return null;
}

function versionOf(release, asset) {
  const fromTag = release.tag_name.replace(/^v/, '');
  if (/^\d/.test(fromTag)) return fromTag;
  const m = asset && asset.name.match(/v?(\d+(?:\.\d+)+)/);
  return m ? m[1] : release.published_at.slice(0, 10);
}

function download(repo, release, asset, dir, token) {
  mkdirp(dir);
  gh(['release', 'download', release.tag_name, '-R', repo, '-p', asset.name, '-D', dir, '--clobber'], token);
  return path.join(dir, asset.name);
}

// ---------------------------------------------------------------- builds

function fetchGame(game) {
  const info = { play: null, downloads: {}, version: null, date: null, notes: null };
  const src = game.source;
  if (FETCH && src) {
    let releases = [];
    try {
      releases = releasesOf(src.repo, src.tag);
    } catch (e) {
      warn(`${game.slug}: cannot read the releases of ${src.repo} (${String(e.stderr || e.message).trim().split('\n')[0]})`);
    }
    if (!releases.length && !src.tag) warn(`${game.slug}: ${src.repo} has no releases yet`);

    // The web build: unpacked into games/<slug>/play/.
    const web = src.web && newestAsset(releases, src.web);
    if (web) {
      try {
        const zip = download(src.repo, web.release, web.asset, path.join(TMP, game.slug), SOURCES_TOKEN);
        const dest = path.join(OUT, 'games', game.slug, 'play');
        rmrf(dest);
        mkdirp(dest);
        execFileSync('unzip', ['-q', '-o', zip, '-d', dest]);
        if (!fs.existsSync(path.join(dest, 'index.html'))) throw new Error('no index.html in ' + web.asset.name);
        info.play = `/games/${game.slug}/play/`;
        info.version = versionOf(web.release, web.asset);
        info.date = web.release.published_at.slice(0, 10);
        console.log(`${game.slug}: web build ${web.asset.name} (${web.release.tag_name})`);
      } catch (e) {
        warn(`${game.slug}: web build ${web.asset.name} could not be unpacked: ${e.message}`);
      }
    } else if (src.web && releases.length) {
      warn(`${game.slug}: no release of ${src.repo} has a web build (${src.web})`);
    }

    // The downloads: mirrored into this repository's releases, one per game version.
    for (const [platform, pattern] of Object.entries(src.downloads || {})) {
      const hit = newestAsset(releases, pattern);
      if (!hit) continue;
      const version = versionOf(hit.release, hit.asset);
      const tag = `${game.slug}-v${version}`;
      const url = `https://github.com/${SITE_REPO}/releases/download/${tag}/${hit.asset.name}`;
      if (MIRROR) {
        try {
          mirror(game, tag, version, hit);
        } catch (e) {
          warn(`${game.slug}: could not mirror ${hit.asset.name}: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
          continue;
        }
      }
      info.downloads[platform] = { name: hit.asset.name, url, size: hit.asset.size, version };
      if (!info.version) {
        info.version = version;
        info.date = hit.release.published_at.slice(0, 10);
      }
      console.log(`${game.slug}: ${platform} download ${hit.asset.name}${MIRROR ? ' (mirrored)' : ''}`);
    }
  }

  // No web build from a release: a build committed in games/<slug>/play/, else the game's old home.
  if (!info.play) {
    if (fs.existsSync(path.join(ROOT, 'games', game.slug, 'play', 'index.html'))) {
      copy(path.join(ROOT, 'games', game.slug, 'play'), path.join(OUT, 'games', game.slug, 'play'));
      info.play = `/games/${game.slug}/play/`;
      if (FETCH && src) warn(`${game.slug}: playing the build committed in games/${game.slug}/play/`);
    } else if (game.fallback_play) {
      info.play = game.fallback_play;
      if (FETCH && src) warn(`${game.slug}: playing at its old home, ${game.fallback_play}`);
    }
  }
  return info;
}

// A game version's downloads, as a release of this (public) repository. Existing assets are kept:
// a version is published once.
const mirrorCache = new Map();
function mirror(game, tag, version, hit) {
  let have = mirrorCache.get(tag);
  if (have === undefined) {
    try {
      const r = JSON.parse(gh(['release', 'view', tag, '-R', SITE_REPO, '--json', 'assets'], SITE_TOKEN));
      have = new Set(r.assets.map((a) => a.name));
    } catch {
      have = null;
    }
  }
  if (have && have.has(hit.asset.name)) return;
  const file = download(game.source.repo, hit.release, hit.asset, path.join(TMP, game.slug, 'mirror'), SOURCES_TOKEN);
  if (!have) {
    const notes = `${game.name} ${version}: the downloads for ${SITE.url}/games/${game.slug}/`;
    gh(['release', 'create', tag, file, '-R', SITE_REPO, '--title', `${game.name} ${version}`, '--notes', notes], SITE_TOKEN);
    have = new Set();
  } else {
    gh(['release', 'upload', tag, file, '-R', SITE_REPO, '--clobber'], SITE_TOKEN);
  }
  have.add(hit.asset.name);
  mirrorCache.set(tag, have);
  fs.rmSync(file, { force: true });
}

// ---------------------------------------------------------------- HTML

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const abs = (p) => SITE.url + p;
const year = new Date().getUTCFullYear();

function layout({ title, description, path: pagePath, image, body, head = '', bodyClass = '' }) {
  const fullTitle = title ? `${title} - ${SITE.name}` : `${SITE.name} - ${SITE.tagline}`;
  const img = image ? abs(image) : abs('/assets/card.png');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${abs(pagePath)}">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/favicon.png" type="image/png" sizes="64x64">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<meta name="theme-color" content="#121a20">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title || SITE.name)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${abs(pagePath)}">
<meta property="og:image" content="${img}">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/assets/site.css">
${head}</head>
<body${bodyClass ? ` class="${bodyClass}"` : ''}>
<header class="top">
<a class="brand" href="/"><img src="/assets/favicon.svg" alt="" width="36" height="36"><span>${esc(SITE.name)}</span></a>
<nav><a href="/#games">Games</a><a href="/about/">About</a><a href="/privacy/">Privacy</a></nav>
</header>
<main>
${body}
</main>
<footer class="bottom">
<span>&copy; ${year} ${esc(SITE.name)}</span>
<a href="/about/">About</a>
<a href="/privacy/">Privacy policy</a>
<a href="${esc(SITE.github)}">GitHub</a>
</footer>
</body>
</html>
`;
}

function platformsOf(game, info) {
  const set = new Set(game.platforms || []);
  if (!info.play) set.delete('web');
  for (const p of Object.keys(info.downloads)) set.add(p);
  for (const l of game.links || []) if (l.platform) set.add(l.platform);
  return Object.keys(PLATFORMS).filter((p) => set.has(p));
}

const badges = (platforms) =>
  `<ul class="badges">${platforms.map((p) => `<li class="badge badge-${p}">${PLATFORMS[p]}</li>`).join('')}</ul>`;

const mb = (n) => (n / 1048576 >= 10 ? Math.round(n / 1048576) : (n / 1048576).toFixed(1)) + ' MB';

function cover(game, cls = 'cover') {
  const shot = game.shots && game.shots[0];
  const icon = `/games/${game.slug}/${game.icon}`;
  if (shot) {
    return `<div class="${cls}"><img src="/games/${game.slug}/shots/${shot.file}" alt="${esc(shot.alt)}" loading="lazy"><img class="cover-icon" src="${icon}" alt=""></div>`;
  }
  return `<div class="${cls} cover-plain" style="--accent:${game.accent}"><img class="cover-icon cover-icon-big" src="${icon}" alt=""></div>`;
}

function card(game, info) {
  const platforms = platformsOf(game, info);
  const page = `/games/${game.slug}/`;
  const play = info.play ? `<a class="btn btn-play" href="${info.play}">Play</a>` : '';
  return `<article class="card" data-platforms="${platforms.join(' ')}" style="--accent:${game.accent}">
<a class="card-link" href="${page}" aria-label="${esc(game.name)}">${cover(game)}</a>
<div class="card-body">
<h2><a href="${page}">${esc(game.name)}</a></h2>
<p>${esc(game.tagline)}</p>
${badges(platforms)}
<div class="actions">${play}<a class="btn" href="${page}">Details</a></div>
</div>
</article>`;
}

function homePage(games) {
  const used = new Set(games.flatMap(({ game, info }) => platformsOf(game, info)));
  const chips = ['all', ...Object.keys(PLATFORMS).filter((p) => used.has(p))]
    .map((p) => `<button type="button" class="chip" data-filter="${p}" aria-pressed="${p === 'all'}">${p === 'all' ? 'All games' : PLATFORMS[p]}</button>`)
    .join('');
  const body = `<section class="intro">
<h1>${esc(SITE.name)}</h1>
<p class="lede">${esc(SITE.tagline)} Play them in your browser, or download them for your computer or phone.</p>
</section>
<section id="games" aria-label="Games">
<div class="filter" role="group" aria-label="Show games for">${chips}</div>
<div class="grid">
${games.map(({ game, info }) => card(game, info)).join('\n')}
</div>
<p class="empty" hidden>No games for that platform yet.</p>
</section>
<script src="/assets/site.js" defer></script>`;
  return layout({
    title: '',
    description: `${SITE.name} makes small, sharp games: ${games.map(({ game }) => game.name).join(', ')}. Play them in your browser or download them.`,
    path: '/',
    body,
  });
}

function gamePage(game, info) {
  const platforms = platformsOf(game, info);
  const page = `/games/${game.slug}/`;
  const buttons = [];
  if (info.play) buttons.push(`<a class="btn btn-play btn-big" href="${info.play}">Play in your browser</a>`);
  for (const p of ['windows', 'linux', 'macos', 'android']) {
    const d = info.downloads[p];
    if (d) buttons.push(`<a class="btn btn-big" href="${d.url}" download>${p === 'android' ? 'Download APK' : 'Download for ' + PLATFORMS[p]}<small>${mb(d.size)}</small></a>`);
  }
  for (const l of game.links || []) buttons.push(`<a class="btn btn-big" href="${esc(l.href)}">${esc(l.label)}</a>`);
  buttons.push(shareButton(game, abs(page)));

  const shots = (game.shots || []).slice(1);
  const version = info.version
    ? `<p class="version">Version ${esc(info.version)}${info.date ? ` &middot; ${info.date}` : ''}</p>`
    : '';
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    name: game.name,
    description: game.tagline,
    url: abs(page),
    image: abs(game.shots && game.shots[0] ? `/games/${game.slug}/shots/${game.shots[0].file}` : `/games/${game.slug}/${game.icon}`),
    gamePlatform: platforms.map((p) => PLATFORMS[p]),
    applicationCategory: 'Game',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: { '@type': 'Organization', name: SITE.name, url: SITE.url },
    ...(info.version ? { softwareVersion: info.version } : {}),
  };
  const body = `<p class="crumbs"><a href="/#games">&larr; All games</a></p>
<section class="game-hero" style="--accent:${game.accent}">
${cover(game, 'cover cover-hero')}
<div class="game-head">
<h1>${esc(game.name)}</h1>
<p class="lede">${esc(game.tagline)}</p>
${badges(platforms)}
<div class="actions">${buttons.join('')}</div>
${version}
</div>
</section>
<div class="game-body">
<section class="prose">
${game.description.map((p) => `<p>${esc(p)}</p>`).join('\n')}
${game.features && game.features.length ? `<h2>What's in it</h2>\n<ul>${game.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
</section>
${game.controls && game.controls.length ? `<section class="controls"><h2>Controls</h2>
<table>${game.controls.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
</section>` : ''}
</div>
${shots.length ? `<section class="shots"><h2>Screenshots</h2><div class="shot-grid">${shots
    .map((s) => `<a href="/games/${game.slug}/shots/${s.file}"><img src="/games/${game.slug}/shots/${s.file}" alt="${esc(s.alt)}" loading="lazy"></a>`)
    .join('')}</div></section>` : ''}
${info.downloads.android ? `<p class="note">The APK installs outside Google Play: Android will ask you to allow installs from your browser or file manager.</p>` : ''}
<p class="note">${esc(game.name)} keeps your progress on your device. See the <a href="/privacy/">privacy policy</a>.</p>
<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  return layout({
    title: game.name,
    description: `${game.name}: ${game.tagline} Free to play in your browser${platforms.some((p) => p !== 'web') ? ', or download it for ' + platforms.filter((p) => p !== 'web').map((p) => PLATFORMS[p]).join(', ') : ''}.`,
    path: page,
    image: shareImage(game),
    body: body + '\n<script src="/assets/site.js" defer></script>',
  });
}

// A Share button: the phone's share sheet, or a menu of links (assets/site.js). The link's preview is
// the page's og:image, games/<slug>/card.jpg when there is one.
function shareButton(game, url) {
  const text = `${game.name}: ${game.tagline} Free to play in your browser.`;
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  const links = [
    ['X', `https://x.com/intent/post?text=${t}&url=${u}`],
    ['Reddit', `https://www.reddit.com/submit?url=${u}&title=${encodeURIComponent(game.name + ': ' + game.tagline)}`],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ['WhatsApp', `https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`],
    ['Telegram', `https://t.me/share/url?url=${u}&text=${t}`],
    ['Email', `mailto:?subject=${encodeURIComponent(game.name)}&body=${encodeURIComponent(text + '\n\n' + url)}`],
  ];
  return `<div class="share"><button type="button" class="btn btn-big" data-share aria-expanded="false" data-title="${esc(game.name)}" data-text="${esc(text)}" data-url="${esc(url)}">Share</button>
<div class="share-menu" hidden><button type="button" data-copy>Copy link</button>${links
    .map(([n, h]) => `<a href="${esc(h)}" target="_blank" rel="noopener">${n}</a>`).join('')}</div></div>`;
}

function shareImage(game) {
  if (fs.existsSync(path.join(ROOT, 'games', game.slug, 'card.jpg'))) return `/games/${game.slug}/card.jpg`;
  return game.shots && game.shots[0] ? `/games/${game.slug}/shots/${game.shots[0].file}` : null;
}

function contentPage(name, title, description, pagePath, extra = {}) {
  const body = fs.readFileSync(path.join(ROOT, 'content', name), 'utf8');
  return layout({ title, description, path: pagePath, body: `<article class="prose page">\n${body}</article>`, ...extra });
}

// ---------------------------------------------------------------- build

rmrf(OUT);
mkdirp(OUT);

for (const f of ['CNAME', 'app-ads.txt', '.nojekyll']) copy(path.join(ROOT, f), path.join(OUT, f));
copy(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));

const games = catalogue.games.map((game) => {
  const dir = path.join(ROOT, 'games', game.slug);
  for (const f of fs.readdirSync(dir)) {
    if (f === 'play' || f === 'policy.html') continue;
    copy(path.join(dir, f), path.join(OUT, 'games', game.slug, f));
  }
  return { game, info: fetchGame(game) };
});
rmrf(TMP);

write('index.html', homePage(games));
for (const { game, info } of games) write(`games/${game.slug}/index.html`, gamePage(game, info));

write('about/index.html', contentPage('about.html', 'About', `${SITE.name} makes small, sharp games, free to play in your browser.`, '/about/'));
const privacy = contentPage('privacy.html', 'Privacy policy', `How ${SITE.name}'s games and website handle your information.`, '/privacy/');
write('privacy/index.html', privacy);
// The address the Upstream app and its Google Play listing use: the same policy.
write('games/upstream/policy.html', privacy);
write('404.html', contentPage('404.html', 'Not found', 'That page is not here.', '/404.html'));

write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${abs('/sitemap.xml')}\n`);
const urls = ['/', '/about/', '/privacy/', ...games.map(({ game }) => `/games/${game.slug}/`)];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${abs(u)}</loc></url>`).join('\n')}
</urlset>
`);

// What was built, for the workflow's summary.
const summary = games.map(({ game, info }) =>
  `| ${game.name} | ${info.play ? (info.play.startsWith('/') ? 'here' : info.play) : '-'} | ${info.version || '-'} | ${Object.keys(info.downloads).join(', ') || '-'} |`);
const report = ['| Game | Plays | Version | Downloads |', '| --- | --- | --- | --- |', ...summary,
  ...(warnings.length ? ['', '**Warnings**', '', ...warnings.map((w) => '- ' + w)] : [])].join('\n');
console.log('\n' + report);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
