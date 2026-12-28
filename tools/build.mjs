#!/usr/bin/env node
// Builds thenakedcat.games into _site/ from games.json and each game repository's releases and site/.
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
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const FETCH = args.includes('--fetch');
const MIRROR = args.includes('--mirror');
const SAVE_SITE = args.includes('--save-site'); // copy each repository's site/ into games/<slug>/site/
const AS_RELEASED = args.includes('--as-released'); // leave web builds exactly as released (tools/pull-builds.sh)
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

// Through the REST API (`gh release download` needs GraphQL), straight to disk.
function download(repo, release, asset, dir, token) {
  mkdirp(dir);
  const file = path.join(dir, asset.name);
  const fd = fs.openSync(file, 'w');
  try {
    execFileSync('gh', ['api', '-H', 'Accept: application/octet-stream', `repos/${repo}/releases/assets/${asset.id}`], {
      env: token ? { ...process.env, GH_TOKEN: token } : process.env,
      stdio: ['ignore', fd, 'pipe'],
    });
  } finally {
    fs.closeSync(fd);
  }
  if (fs.statSync(file).size !== asset.size) throw new Error(`${asset.name}: got ${fs.statSync(file).size} bytes, expected ${asset.size}`);
  return file;
}

// A file or folder of a repository at `ref` (a tag; '' for the default branch).
const contentsPath = (repo, p, ref) => `repos/${repo}/contents/${p}${ref ? '?ref=' + encodeURIComponent(ref) : ''}`;
const listDir = (repo, p, ref) => JSON.parse(gh(['api', contentsPath(repo, p, ref)], SOURCES_TOKEN));
const rawFile = (repo, p, ref) =>
  gh(['api', '-H', 'Accept: application/vnd.github.raw', contentsPath(repo, p, ref)], SOURCES_TOKEN, { binary: true });

// ---------------------------------------------------------------- images

// Width and height of a PNG or JPEG, from its header; null for anything else.
function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}
const isPortrait = (file) => {
  try {
    const s = imageSize(fs.readFileSync(file));
    return !!s && s.h > s.w;
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------- site/ folders
//
// Each game repository describes itself in site/:
//
//   site/game.json     {name, tagline, description[], features[], controls[[input, action]],
//                       platforms[], links[{label, href}], accent "#rrggbb", shots? [{file, alt}]}
//   site/icon.png      512×512
//   site/shots/*.jpg   3–6 screenshots, 1280×720 or 720×1280; the first is the cover
//   site/card.jpg      optional, 1200×630, the link preview
//
// It is read at the tag of the release the site hosts, so the page matches the build; a tag from
// before the folder existed falls back to the default branch, and a repository without the folder
// to the entry in games.json. games.json's `override` wins over both.

const SHOT = /^[\w.-]+\.(jpe?g|png|webp)$/i;
const MAX_IMAGE = 8 * 1024 * 1024;

// Where a site/ folder is read from: a game repository at the first of `refs` that has one (else its
// default branch), or the copy tools/pull-builds.sh commits in games/<slug>/site/.
function remoteSite(repo, refs) {
  for (const ref of [...new Set([...refs, ''])]) {
    let entries;
    try {
      entries = listDir(repo, 'site', ref);
    } catch {
      continue; // no site/ at this ref
    }
    if (Array.isArray(entries)) {
      return { at: ref ? `${repo}@${ref}` : `${repo} (default branch)`, entries, list: (p) => listDir(repo, p, ref), read: (p) => rawFile(repo, p, ref) };
    }
  }
  return null;
}
function localSite(slug) {
  const root = path.join(ROOT, 'games', slug);
  const list = (p) => fs.readdirSync(path.join(root, p), { withFileTypes: true })
    .map((d) => ({ name: d.name, type: d.isDirectory() ? 'dir' : 'file', size: d.isDirectory() ? 0 : fs.statSync(path.join(root, p, d.name)).size }));
  if (!fs.existsSync(path.join(root, 'site'))) return null;
  return { at: `games/${slug}/site/`, entries: list('site'), list, read: (p) => fs.readFileSync(path.join(root, p)) };
}

// The files of a site/ folder, copied into games/<slug>/site/ (tools/pull-builds.sh commits them).
function saveSite(slug, src) {
  const dest = path.join(ROOT, 'games', slug, 'site');
  rmrf(dest);
  const walk = (p, entries) => {
    for (const e of entries) {
      const rel = `${p}/${e.name}`;
      if (e.type === 'dir') walk(rel, src.list(rel));
      else if (e.type === 'file' && e.size <= MAX_IMAGE) {
        mkdirp(path.join(dest, path.dirname(rel.slice('site/'.length))));
        fs.writeFileSync(path.join(dest, rel.slice('site/'.length)), src.read(rel));
      }
    }
  };
  walk('site', src.entries);
}

function siteFolder(game, src) {
  const { at, entries } = src;
  const names = new Set(entries.map((e) => e.name));
  const dir = path.join(OUT, 'games', game.slug);

  if (names.has('game.json')) {
    let data;
    try {
      data = JSON.parse(src.read('site/game.json').toString('utf8'));
    } catch (e) {
      warn(`${game.slug}: site/game.json in ${at} is not valid JSON (${e.message})`);
      data = {};
    }
    const str = (v) => typeof v === 'string' && v.trim() !== '';
    const strs = (v) => Array.isArray(v) && v.length > 0 && v.every(str);
    if (str(data.name)) game.name = data.name.trim();
    if (str(data.tagline)) game.tagline = data.tagline.trim();
    if (strs(data.description)) game.description = data.description;
    if (strs(data.features)) game.features = data.features;
    if (Array.isArray(data.controls) && data.controls.every((c) => Array.isArray(c) && c.length === 2 && c.every(str))) game.controls = data.controls;
    if (Array.isArray(data.platforms)) {
      const known = data.platforms.filter((p) => p in PLATFORMS);
      if (known.length) game.platforms = known;
    }
    if (Array.isArray(data.links) && data.links.length) {
      game.links = data.links.filter((l) => l && str(l.label) && /^https?:\/\//.test(l.href || ''))
        .map((l) => ({ label: l.label, href: l.href, ...(l.platform in PLATFORMS ? { platform: l.platform } : {}) }));
    }
    if (/^#[0-9a-f]{6}$/i.test(data.accent || '')) game.accent = data.accent;
    if (Number.isInteger(data.age) && data.age > 0) game.age = data.age;
    if (str(data.content_warning)) game.content_warning = data.content_warning.trim();
    game.alts = Array.isArray(data.shots) ? Object.fromEntries(data.shots.filter((s) => s && str(s.file) && str(s.alt)).map((s) => [path.basename(s.file), s.alt])) : {};
  }

  const fetchImage = (from, to) => {
    const entry = entries.find((e) => e.name === path.basename(from)) || {};
    if (entry.size > MAX_IMAGE) {
      warn(`${game.slug}: ${from} is over ${MAX_IMAGE / 1048576} MB, skipped`);
      return false;
    }
    mkdirp(path.dirname(to));
    fs.writeFileSync(to, src.read(from));
    return true;
  };

  if (names.has('icon.png') && fetchImage('site/icon.png', path.join(dir, 'icon.png'))) game.icon = 'icon.png';

  if (names.has('shots')) {
    const files = src.list('site/shots')
      .filter((e) => e.type === 'file' && SHOT.test(e.name))
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    if (files.length) {
      const shotsDir = path.join(dir, 'shots');
      rmrf(shotsDir);
      mkdirp(shotsDir);
      const shots = [];
      for (const f of files) {
        if (f.size > MAX_IMAGE) {
          warn(`${game.slug}: site/shots/${f.name} is over ${MAX_IMAGE / 1048576} MB, skipped`);
          continue;
        }
        fs.writeFileSync(path.join(shotsDir, f.name), src.read(`site/shots/${f.name}`));
        shots.push({ file: f.name, alt: (game.alts || {})[f.name] || `${game.name}, screenshot ${shots.length + 1}` });
      }
      if (shots.length) game.shots = shots;
    }
  }
  delete game.alts;

  if (names.has('card.jpg') && fetchImage('site/card.jpg', path.join(dir, 'card.jpg'))) game.card = 'card.jpg';

  console.log(`${game.slug}: page from site/ in ${at}`);
  return true;
}

// ---------------------------------------------------------------- builds

function fetchGame(game) {
  const info = { play: null, downloads: {}, version: null, date: null, notes: null };
  let site = false;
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
      info.downloads[platform] = { name: hit.asset.name, url, size: hit.asset.size, version, from: hit.release.tag_name };
      if (!info.version) {
        info.version = version;
        info.date = hit.release.published_at.slice(0, 10);
      }
      console.log(`${game.slug}: ${platform} download ${hit.asset.name}${MIRROR ? ' (mirrored)' : ''}`);
    }

    // The page's text and pictures: site/ at the hosted release's tag.
    const tags = [web && web.release.tag_name, ...Object.values(info.downloads).map((d) => d.from), releases[0] && releases[0].tag_name];
    try {
      const remote = remoteSite(src.repo, tags.filter(Boolean));
      if (remote) {
        site = siteFolder(game, remote);
        if (SAVE_SITE) saveSite(game.slug, remote);
      }
    } catch (e) {
      warn(`${game.slug}: could not read site/ from ${src.repo}: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
    }
  }
  if (!site) {
    const local = localSite(game.slug);
    if (local) site = siteFolder(game, local);
    else if (FETCH && src) warn(`${game.slug}: no site/ folder in ${src.repo} or games/${game.slug}/, using games.json`);
  }
  Object.assign(game, game.override || {});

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
  if (info.play && info.play.startsWith('/games/') && !AS_RELEASED) info.play = freshPlay(game, info);
  return info;
}

// A web build that never mixes two versions in a player's browser. GitHub Pages lets browsers keep
// any file for 10 minutes, and Godot's PWA export keeps a copy of the game in a service worker until
// every tab of it is shut: a new index.html with an old index.wasm or index.pck does not start.
// So, in the deployed copy only (games/<slug>/play/ in this repository stays as released):
// - the build's address carries a stamp of its files (?v=…), so a new version is a new page;
// - its scripts are asked for under that stamp too, and what the engine fetches is revalidated;
// - no service worker is installed, and one left by an earlier visit is removed with its caches;
// - play/version.json holds the stamp: a page older than that reloads itself, once.
function freshPlay(game, info) {
  const dir = path.join(OUT, 'games', game.slug, 'play');
  const page = path.join(dir, 'index.html');
  const hash = createHash('sha256');
  const walk = (d) => {
    for (const name of fs.readdirSync(d).sort()) {
      const f = path.join(d, name);
      if (fs.statSync(f).isDirectory()) walk(f);
      else if (name !== 'version.json') hash.update(path.relative(dir, f)).update('\0').update(fs.readFileSync(f));
    }
  };
  walk(dir);
  const v = hash.digest('hex').slice(0, 10);
  let html = fs.readFileSync(page, 'utf8');
  if (html.includes('thenakedcat.games: one version at a time')) {
    warn(`${game.slug}: games/${game.slug}/play/index.html already has the version guard; it should be as released`);
    return `/games/${game.slug}/play/`;
  }
  html = html.replace(/"serviceWorker":"[^"]*"/g, '"serviceWorker":""');
  html = html.replace(/(<script\b[^>]*\bsrc=")(?![a-z]+:|\/\/)([^"?#]+)"/gi, `$1$2?v=${v}"`);
  const guard = `<script>/* thenakedcat.games: one version at a time */(function () {
  var V = ${JSON.stringify(v)}, here = location.pathname.replace(/[^/]*$/, '');
  var get = window.fetch;
  if (get) window.fetch = function (r, o) {
    if (typeof r === 'string' && !/^[a-z]+:|^\\/\\//i.test(r) && !(o && o.cache)) o = Object.assign({}, o, { cache: 'no-cache' });
    return get.call(this, r, o);
  };
  function clean() {
    var all = [];
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) all.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
      return Promise.all(rs.filter(function (r) { return new URL(r.scope).pathname.indexOf(here) === 0; }).map(function (r) { return r.unregister(); }));
    }));
    if (window.caches) all.push(caches.keys().then(function (ks) {
      return Promise.all(ks.filter(function (k) { return k.indexOf('-sw-cache-') >= 0; }).map(function (k) { return caches.delete(k); }));
    }));
    return Promise.all(all).catch(function () {});
  }
  function go(to) {
    var key = 'tnc-fresh:' + here;
    try { if (sessionStorage.getItem(key) === to) return; sessionStorage.setItem(key, to); } catch (e) {}
    clean().then(function () { location.replace(here + '?v=' + to + location.hash); });
  }
  if (navigator.serviceWorker && navigator.serviceWorker.controller) { go(V); return; }
  clean();
  if (get) get.call(window, here + 'version.json?' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { if (d && d.v && d.v !== V) go(d.v); }).catch(function () {});
}());</script>`;
  html = /<meta charset[^>]*>/i.test(html) ? html.replace(/(<meta charset[^>]*>)/i, (m) => `${m}\n${guard}`) : html.replace(/<head[^>]*>/i, (m) => `${m}\n${guard}`);
  fs.writeFileSync(page, html);
  fs.writeFileSync(path.join(dir, 'version.json'), JSON.stringify({ v, version: info.version || null }) + '\n');
  return `/games/${game.slug}/play/?v=${v}`;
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

// Width, height and type of an image already in _site/, for og:image:*.
function imageMeta(rel) {
  try {
    const buf = fs.readFileSync(path.join(OUT, rel));
    const s = imageSize(buf);
    return s ? { width: s.w, height: s.h, type: buf[0] === 0x89 ? 'image/png' : 'image/jpeg' } : null;
  } catch {
    return null;
  }
}
const xHandle = () => '@' + SITE.social.x.replace(/\/+$/, '').split('/').pop();

function layout({ title, description, path: pagePath, image, imageAlt, body, head = '', ld = [], noindex = false }) {
  const fullTitle = title ? `${title} - ${SITE.name}` : `${SITE.name} - ${SITE.tagline}`;
  const imgRel = image || '/assets/card.png';
  const img = abs(imgRel);
  const meta = imageMeta(imgRel);
  const alt = imageAlt || (title ? `${title}, a game by ${SITE.name}` : `${SITE.name}: ${SITE.tagline}`);
  const nav = [['/#games', 'Games'], ['/about/', 'About'], ['/privacy/', 'Privacy']]
    .map(([href, label]) => `<a class="navbar-item${pagePath !== '/' && href.startsWith(pagePath) ? ' is-active' : ''}" href="${href}">${label}</a>`)
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="color-scheme" content="light dark">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<meta name="author" content="${esc(SITE.name)}">
<meta name="robots" content="${noindex ? 'noindex' : 'index, follow, max-image-preview:large'}">
${noindex ? '' : `<link rel="canonical" href="${abs(pagePath)}">\n`}<link rel="icon" href="/assets/favicon.png" type="image/png" sizes="64x64">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#14191d" media="(prefers-color-scheme: dark)">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="${esc(title || SITE.name)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${abs(pagePath)}">
<meta property="og:image" content="${img}">
${meta ? `<meta property="og:image:type" content="${meta.type}">
<meta property="og:image:width" content="${meta.width}">
<meta property="og:image:height" content="${meta.height}">
` : ''}<meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="${esc(xHandle())}">
<meta name="twitter:creator" content="${esc(xHandle())}">
<meta name="twitter:title" content="${esc(title || SITE.name)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${img}">
<meta name="twitter:image:alt" content="${esc(alt)}">
${ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>\n`).join('')}<link rel="stylesheet" href="/assets/bulma.min.css">
<link rel="stylesheet" href="/assets/site.css">
${head}</head>
<body>
<nav class="navbar has-shadow" aria-label="Main">
<div class="container">
<div class="navbar-brand">
<a class="navbar-item" href="/"><img class="logo" src="/assets/logo.png" alt="" width="32" height="32"><strong>${esc(SITE.name)}</strong></a>
<a role="button" class="navbar-burger" aria-label="Menu" aria-expanded="false" data-target="nav-menu"><span aria-hidden="true"></span><span aria-hidden="true"></span><span aria-hidden="true"></span><span aria-hidden="true"></span></a>
</div>
<div id="nav-menu" class="navbar-menu">
<div class="navbar-end">
${nav}
<div class="navbar-item"><a class="button is-warning is-small" href="${esc(SITE.social.coffee)}"><strong>Buy me a coffee</strong></a></div>
</div>
</div>
</div>
</nav>
<main>
${body}
</main>
<footer class="footer">
<div class="container">
<div class="columns">
<div class="column">
<p><strong>${esc(SITE.name)}</strong></p>
<p class="has-text-grey">${esc(SITE.tagline)}</p>
</div>
<div class="column is-narrow">
<p class="buttons">
<a class="button is-small is-text" href="/about/">About</a>
<a class="button is-small is-text" href="/privacy/">Privacy policy</a>
<a class="button is-small is-text" href="${esc(SITE.social.github)}">GitHub</a>
<a class="button is-small is-text" href="${esc(SITE.social.x)}">X</a>
<a class="button is-small is-text" href="${esc(SITE.social.group)}">Google Group</a>
<a class="button is-small is-text" href="${esc(SITE.social.coffee)}">Buy me a coffee</a>
</p>
</div>
</div>
<p class="is-size-7 has-text-grey">&copy; ${year} ${esc(SITE.name)}</p>
</div>
</footer>
<script src="/assets/site.js" defer></script>
</body>
</html>
`;
}

// What a player can actually get here: a browser build, the downloads, and links marked with a platform
// (Google Play). A platform game.json lists without a download is not shown.
function platformsOf(game, info) {
  const set = new Set(info.play ? ['web'] : []);
  for (const p of Object.keys(info.downloads)) set.add(p);
  for (const l of game.links || []) if (l.platform) set.add(l.platform);
  return Object.keys(PLATFORMS).filter((p) => set.has(p));
}

// An age label ("18+") for a game that is only for adults, by its "age" in games.json or site/game.json.
const ageTag = (game, size = '') => (game.age ? `<span class="tag is-danger${size}" title="For players ${game.age} and older">${game.age}+</span>` : '');

// A game listed before its first release: nothing to play or download yet.
const comingSoon = (info) => !info.play && !Object.keys(info.downloads).length;

const tags = (platforms, size = '', extra = '') =>
  `<div class="tags">${extra}${platforms.map((p) => `<span class="tag${size}">${PLATFORMS[p]}</span>`).join('')}</div>`;

const mb = (n) => (n / 1048576 >= 10 ? Math.round(n / 1048576) : (n / 1048576).toFixed(1)) + ' MB';

const shotUrl = (game, shot) => `/games/${game.slug}/shots/${shot.file}`;
const portrait = (game, shot) => isPortrait(path.join(OUT, 'games', game.slug, 'shots', shot.file));
const iconUrl = (game) => (game.icon ? `/games/${game.slug}/${game.icon}` : '/assets/logo.png');

// The first screenshot in a 16:9 frame; a portrait one sits whole over a blurred copy of itself.
function cover(game, withIcon = true) {
  const shot = game.shots && game.shots[0];
  const icon = withIcon ? `<img class="cover-icon" src="${iconUrl(game)}" alt="">` : '';
  if (!shot) return `<figure class="image is-16by9 cover cover-plain" style="--accent:${game.accent}"><img src="${iconUrl(game)}" alt=""></figure>`;
  const tall = portrait(game, shot);
  return `<figure class="image is-16by9 cover${tall ? ' cover-portrait' : ''}"${tall ? ` style="--shot:url('${shotUrl(game, shot)}')"` : ''}><img src="${shotUrl(game, shot)}" alt="${esc(shot.alt)}" loading="lazy">${icon}</figure>`;
}

// The game page's player: the game runs in a frame on its own page (16:9, or a tall 9:16 window for a
// portrait game), started by a click and able to go full screen. Without JavaScript, Play opens the
// game's own page.
function player(game, info) {
  const shot = game.shots && game.shots[0];
  const tall = shot ? portrait(game, shot) : false;
  const bg = shot ? ` style="--shot:url('${shotUrl(game, shot)}')"` : ` style="--accent:${game.accent}"`;
  const poster = shot
    ? `<img class="player-poster" src="${shotUrl(game, shot)}" alt="${esc(shot.alt)}">`
    : `<img class="player-poster player-icon" src="${iconUrl(game)}" alt="">`;
  return `<div class="player" id="play" data-src="${info.play}" data-shape="${tall ? 'portrait' : 'landscape'}">
<div class="player-stage${shot ? '' : ' player-plain'}"${bg}>
${poster}
<a class="button is-primary is-large player-start" href="${info.play}" data-start><strong>&#9654;&nbsp; Play</strong></a>
</div>
<div class="player-bar buttons are-small mt-3">
<button class="button" type="button" data-fullscreen>&#x26F6;&nbsp; Full screen</button>
<button class="button" type="button" data-restart hidden>&#x21bb;&nbsp; Restart</button>
<a class="button is-text" href="${info.play}" target="_blank" rel="noopener">Open in a new tab</a>
</div>
</div>`;
}

// One game per row: the cover on the left, the rest beside it (stacked on phones). Play opens the game
// on its own, filling the browser window; Info opens its page, where it plays in a smaller window.
function card(game, info) {
  const platforms = platformsOf(game, info);
  const page = `/games/${game.slug}/`;
  return `<div class="column is-full" data-platforms="${platforms.join(' ')}">
<div class="card">
<div class="columns is-gapless is-vcentered mb-0">
<div class="column is-5"><a href="${page}" aria-label="${esc(game.name)}">${cover(game)}</a></div>
<div class="column">
<div class="card-content">
<p class="title is-3 is-size-4-mobile"><a class="has-text-current" href="${page}">${esc(game.name)}</a></p>
<p class="subtitle is-5 is-size-6-mobile has-text-grey">${esc(game.tagline)}</p>
${tags(platforms, ' is-rounded', ageTag(game, ' is-rounded'))}
${info.version ? `<p class="is-size-7 has-text-grey mb-3">Version ${esc(info.version)}${info.date ? ` &middot; ${info.date}` : ''}</p>` : ''}
<div class="buttons">${info.play ? `<a class="button is-primary is-medium" href="${info.play}"><strong>&#9654;&nbsp; Play</strong></a>` : comingSoon(info) ? '<span class="button is-medium is-static">Coming soon</span>' : ''}<a class="button is-medium" href="${page}">Info</a></div>
</div>
</div>
</div>
</div>
</div>
`;
}

function homePage(games) {
  const used = new Set(games.flatMap(({ game, info }) => platformsOf(game, info)));
  const chips = ['all', ...Object.keys(PLATFORMS).filter((p) => used.has(p))]
    .map((p) => `<button type="button" class="button is-rounded is-small${p === 'all' ? ' is-primary' : ''}" data-filter="${p}" aria-pressed="${p === 'all'}">${p === 'all' ? 'All games' : PLATFORMS[p]}</button>`)
    .join('');
  const body = `<section class="section pb-4">
<div class="container">
<h1 class="title is-1">${esc(SITE.name)}</h1>
<p class="subtitle is-4 has-text-grey">${esc(SITE.tagline)} Play them in your browser, or download them for your computer or phone.</p>
${siteShare()}
</div>
</section>
<section class="section pt-4" id="games" aria-label="Games">
<div class="container">
<div class="buttons" role="group" aria-label="Show games for">${chips}</div>
<div class="columns is-multiline">
${games.map(({ game, info }) => card(game, info)).join('\n')}
</div>
<p class="has-text-grey" data-empty hidden>No games for that platform yet.</p>
</div>
</section>`;
  return layout({
    title: '',
    description: `${SITE.name} makes small, sharp games: ${games.map(({ game }) => game.name).join(', ')}. Play them in your browser or download them.`,
    path: '/',
    body,
    ld: [
      { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE.name, url: abs('/'), description: SITE.tagline, publisher: { '@id': abs('/#studio') } },
      organization(),
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: `Games by ${SITE.name}`,
        itemListElement: games.map(({ game }, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(`/games/${game.slug}/`), name: game.name })),
      },
    ],
  });
}

function organization() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': abs('/#studio'),
    name: SITE.name,
    url: abs('/'),
    logo: abs('/assets/logo.png'),
    description: SITE.tagline,
    sameAs: Object.values(SITE.social),
  };
}

function gamePage(game, info) {
  const platforms = platformsOf(game, info);
  const page = `/games/${game.slug}/`;
  const buttons = [];
  const embed = info.play && info.play.startsWith('/');
  if (comingSoon(info)) buttons.push('<span class="button is-medium is-static">Coming soon</span>');
  if (info.play && !embed) buttons.push(`<a class="button is-primary is-medium" href="${info.play}"><strong>Play in your browser</strong></a>`);
  const downloads = [];
  for (const p of ['windows', 'linux', 'macos', 'android']) {
    const d = info.downloads[p];
    if (d) downloads.push(`<a class="button" href="${d.url}" download>${p === 'android' ? 'Android APK' : PLATFORMS[p]}&nbsp;<span class="has-text-grey is-size-7">${mb(d.size)}</span></a>`);
  }
  for (const l of game.links || []) downloads.push(`<a class="button" href="${esc(l.href)}">${esc(l.label)}</a>`);

  const shots = (game.shots || []).slice(1);
  const OS = { windows: 'Windows', linux: 'Linux', macos: 'macOS', android: 'Android' };
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'VideoGame',
      '@id': abs(page) + '#game',
      name: game.name,
      headline: game.tagline,
      description: (game.description || []).join(' ') || game.tagline,
      url: abs(page),
      image: abs(shareImage(game) || '/assets/card.png'),
      ...(game.icon ? { thumbnailUrl: abs(iconUrl(game)) } : {}),
      ...(game.shots && game.shots.length ? { screenshot: game.shots.map((sh) => abs(shotUrl(game, sh))) } : {}),
      gamePlatform: platforms.map((p) => PLATFORMS[p]),
      ...(platforms.some((p) => OS[p]) ? { operatingSystem: platforms.filter((p) => OS[p]).map((p) => OS[p]).join(', ') } : {}),
      applicationCategory: 'GameApplication',
      playMode: 'SinglePlayer',
      ...(game.age ? { contentRating: `${game.age}+`, typicalAgeRange: `${game.age}-` } : {}),
      inLanguage: 'en',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: abs(page) },
      author: { '@id': abs('/#studio') },
      publisher: { '@id': abs('/#studio') },
      ...(info.version ? { softwareVersion: info.version } : {}),
      ...(info.date ? { dateModified: info.date } : {}),
      ...(info.play ? { potentialAction: { '@type': 'PlayAction', target: info.play.startsWith('/') ? abs(info.play.split('?')[0]) : info.play } } : {}),
    },
    organization(),
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Games', item: abs('/') },
        { '@type': 'ListItem', position: 2, name: game.name, item: abs(page) },
      ],
    },
  ];
  const body = `<section class="section pb-0">
<div class="container">
<p class="mb-5"><a class="button" href="/#games"><span class="icon" aria-hidden="true">&larr;</span><span>All games</span></a></p>
<div class="columns is-variable is-6 is-vcentered">
<div class="column is-7">${embed ? player(game, info) : cover(game)}</div>
<div class="column">
<h1 class="title is-1">${esc(game.name)}</h1>
<p class="subtitle is-5 has-text-grey">${esc(game.tagline)}</p>
${tags(platforms, ' is-rounded', ageTag(game, ' is-rounded'))}
${game.age ? `<div class="notification is-danger is-light is-size-7 py-3 px-4"><strong>For adults only (${game.age}+).</strong> ${esc(game.content_warning || '')}</div>` : ''}
${buttons.length ? `<div class="buttons">${buttons.join('')}</div>` : ''}
${downloads.length ? `<p class="heading has-text-grey mb-2">${Object.keys(info.downloads).length ? 'Download' : 'Also on'}</p><div class="buttons">${downloads.join('')}</div>` : ''}
${shareButtons({ name: game.name, text: `${game.name}: ${game.tagline} Free to play in your browser.`, url: abs(page) })}
${info.version ? `<p class="is-size-7 has-text-grey">Version ${esc(info.version)}${info.date ? ` &middot; ${info.date}` : ''}</p>` : ''}
</div>
</div>
</div>
</section>
<section class="section">
<div class="container">
<div class="columns is-variable is-6">
<div class="column is-7">
<div class="content is-medium">
${(game.description || []).map((p) => `<p>${esc(p)}</p>`).join('\n')}
</div>
${game.features && game.features.length ? `<h2 class="title is-4">What's in it</h2>
<div class="content"><ul>${game.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}
</div>
<div class="column">
${game.controls && game.controls.length ? `<div class="box">
<h2 class="title is-5">Controls</h2>
<table class="table is-fullwidth is-narrow"><tbody>${game.controls.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
</div>` : ''}
${info.downloads.android ? `<div class="notification is-warning is-light is-size-7">The APK installs outside Google Play: Android will ask you to allow installs from your browser or file manager.</div>` : ''}
<p class="mb-3">Found a bug, or have an idea for ${esc(game.name)}? Post it in the <a href="${esc(SITE.social.group)}">Google Group</a>.</p>
<p class="is-size-7 has-text-grey">${esc(game.name)} keeps your progress on your device. See the <a href="/privacy/">privacy policy</a>.</p>
</div>
</div>
${shots.length ? `<h2 class="title is-4 mt-5">Screenshots</h2>
<div class="columns is-multiline is-mobile">${shots.map((s) => {
    const tall = portrait(game, s);
    return `<div class="column ${tall ? 'is-half-mobile is-one-quarter-tablet is-one-fifth-desktop' : 'is-full-mobile is-half-tablet is-one-third-desktop'}"><a href="${shotUrl(game, s)}"><figure class="image ${tall ? 'is-9by16' : 'is-16by9'} shot"><img src="${shotUrl(game, s)}" alt="${esc(s.alt)}" loading="lazy"></figure></a></div>`;
  }).join('')}</div>` : ''}
</div>
</section>`;
  return layout({
    title: game.name,
    description: `${game.name}: ${game.tagline} Free to play in your browser${platforms.some((p) => p !== 'web') ? ', or download it for ' + platforms.filter((p) => p !== 'web').map((p) => PLATFORMS[p]).join(', ') : ''}.`,
    path: page,
    image: shareImage(game),
    imageAlt: `${game.name}: ${game.tagline}`,
    body,
    ld,
  });
}

// Sharing: one-click X and LinkedIn, and More: the phone's own share sheet, or a Bulma dropdown of
// the other places (assets/site.js). The link's preview is the page's og:image.
function shareButtons({ name, text, url }) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  const links = [
    ['Reddit', `https://www.reddit.com/submit?url=${u}&title=${encodeURIComponent(text)}`],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ['WhatsApp', `https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`],
    ['Telegram', `https://t.me/share/url?url=${u}&text=${t}`],
    ['Bluesky', `https://bsky.app/intent/compose?text=${encodeURIComponent(text + ' ' + url)}`],
    ['Email', `mailto:?subject=${encodeURIComponent(name)}&body=${encodeURIComponent(text + '\n\n' + url)}`],
  ];
  const x = `https://x.com/intent/post?text=${t}&url=${u}&via=${encodeURIComponent(xHandle().slice(1))}`;
  const linkedin = `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
  return `<div class="buttons">
<a class="button is-black" href="${esc(x)}" target="_blank" rel="noopener">Post on X</a>
<a class="button is-linkedin" href="${esc(linkedin)}" target="_blank" rel="noopener">Share on LinkedIn</a>
<div class="dropdown" data-share-menu>
<div class="dropdown-trigger"><button type="button" class="button is-light" data-share aria-haspopup="true" aria-expanded="false" data-title="${esc(name)}" data-text="${esc(text)}" data-url="${esc(url)}">More</button></div>
<div class="dropdown-menu" role="menu"><div class="dropdown-content">
<a href="#" class="dropdown-item" data-copy>Copy link</a>
<hr class="dropdown-divider">
${links.map(([n, h]) => `<a class="dropdown-item" href="${esc(h)}" target="_blank" rel="noopener">${n}</a>`).join('\n')}
</div></div>
</div>
</div>`;
}
const siteShare = () => shareButtons({ name: SITE.name, text: `${SITE.name}: small, sharp games, free to play in your browser.`, url: abs('/') });

// The link preview: site/card.jpg, else the card tools/cards.mjs made from the committed pictures, else
// the first screenshot.
function shareImage(game) {
  if (game.card) return `/games/${game.slug}/${game.card}`;
  return game.shots && game.shots[0] ? shotUrl(game, game.shots[0]) : null;
}

function contentPage(name, title, description, pagePath, { share = false, ...extra } = {}) {
  const body = fs.readFileSync(path.join(ROOT, 'content', name), 'utf8');
  return layout({
    title, description, path: pagePath,
    body: `<section class="section">\n<div class="container is-max-tablet">\n<div class="content">\n${body}</div>\n${share ? `<h2 class="title is-5 mt-6">Tell a friend</h2>\n${siteShare()}\n` : ''}</div>\n</section>`,
    ...extra,
  });
}

// ---------------------------------------------------------------- build

rmrf(OUT);
mkdirp(OUT);

for (const f of ['CNAME', 'app-ads.txt', '.nojekyll']) copy(path.join(ROOT, f), path.join(OUT, f));
copy(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));

const games = catalogue.games.map((entry) => {
  const game = structuredClone(entry);
  const dir = path.join(ROOT, 'games', game.slug);
  game.card = fs.existsSync(path.join(dir, 'card.jpg')) ? 'card.jpg' : null;
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (f === 'play' || f === 'site' || f === 'policy.html') continue;
    copy(path.join(dir, f), path.join(OUT, 'games', game.slug, f));
  }
  const info = fetchGame(game);
  Object.assign(game, { tagline: '', description: [], accent: '#5ec8a8', ...game });
  return { game, info };
});
rmrf(TMP);

write('index.html', homePage(games));
for (const { game, info } of games) write(`games/${game.slug}/index.html`, gamePage(game, info));

write('about/index.html', contentPage('about.html', 'About', `Who makes the games on ${SITE.name}, and where to send feedback.`, '/about/', { share: true, ld: [organization()] }));
const privacy = contentPage('privacy.html', 'Privacy policy', `How ${SITE.name}'s games and website handle your information.`, '/privacy/');
write('privacy/index.html', privacy);
// The address the Upstream app and its Google Play listing use: the same policy.
write('games/upstream/policy.html', privacy);
write('404.html', contentPage('404.html', 'Not found', 'That page is not here.', '/404.html', { noindex: true }));

write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${abs('/sitemap.xml')}\n`);
const today = new Date().toISOString().slice(0, 10);
const pages = [
  { loc: '/', images: ['/assets/card.png'] },
  ...games.map(({ game, info }) => ({
    loc: `/games/${game.slug}/`,
    lastmod: info.date,
    images: [shareImage(game), ...(game.shots || []).map((sh) => shotUrl(game, sh))].filter(Boolean),
  })),
  { loc: '/about/' },
  { loc: '/privacy/' },
];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${pages.map((pg) => `  <url>
    <loc>${abs(pg.loc)}</loc>
    <lastmod>${pg.lastmod || today}</lastmod>
${[...new Set(pg.images || [])].map((im) => `    <image:image><image:loc>${esc(abs(im))}</image:loc></image:image>\n`).join('')}  </url>`).join('\n')}
</urlset>
`);

write('site.webmanifest', JSON.stringify({
  name: SITE.name,
  short_name: SITE.name,
  description: SITE.tagline,
  start_url: '/',
  display: 'browser',
  background_color: '#14191d',
  theme_color: '#14191d',
  icons: [
    { src: '/assets/favicon.png', sizes: '64x64', type: 'image/png' },
    { src: '/assets/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    { src: '/assets/logo.png', sizes: '274x274', type: 'image/png' },
  ],
}, null, 2) + '\n');

// What was built, for the workflow's summary.
const summary = games.map(({ game, info }) =>
  `| ${game.name} | ${info.play ? (info.play.startsWith('/') ? 'here' : info.play) : '-'} | ${info.version || '-'} | ${Object.keys(info.downloads).join(', ') || '-'} |`);
const report = ['| Game | Plays | Version | Downloads |', '| --- | --- | --- | --- |', ...summary,
  ...(warnings.length ? ['', '**Warnings**', '', ...warnings.map((w) => '- ' + w)] : [])].join('\n');
console.log('\n' + report);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
