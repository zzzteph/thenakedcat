# The Naked Cat

The website of The Naked Cat, a small game studio: **https://thenakedcat.games**

Every game is free to play in the browser, and most can be downloaded for Windows, Linux, macOS
or Android. On the home page each game has two buttons: **Play** opens the game on its own, filling
the browser window, and **Info** opens the game's page, where it plays in a smaller window (with a
Full screen button) next to its downloads and share buttons, with the description and screenshots
below. The
site is static, built by a Node script and hosted on GitHub Pages.

## Games

| Game | Page | Repository | Platforms |
| --- | --- | --- | --- |
| Room 100 | [/games/room100](https://thenakedcat.games/games/room100/) | paper-dungeon (private) | Browser, Android (18+) |
| Upstream | [/games/upstream](https://thenakedcat.games/games/upstream/) | [upstream](https://github.com/zzzteph/upstream) | Browser, Windows, Android (also on Google Play) |
| Paper Shootout | [/games/papercut](https://thenakedcat.games/games/papercut/) | papercut (private) | Browser, Windows, Android |
| Endless Hopper | [/games/endless-hopper](https://thenakedcat.games/games/endless-hopper/) | endless-hopper (private) | Browser, Windows, Android |
| Groundworks | [/games/groundworks](https://thenakedcat.games/games/groundworks/) | groudworks (private) | Browser, Windows, Android |
| SLOT | [/games/slot-racers](https://thenakedcat.games/games/slot-racers/) | slot-racers (private) | Browser, Windows |
| NET-WORK | [/games/net-work](https://thenakedcat.games/games/net-work/) | rim (private) | Browser, Windows |
| Rope Racers | [/games/rope-racers](https://thenakedcat.games/games/rope-racers/) | rope-racers (private) | Browser, Windows, Linux, macOS |
| Shear Line | [/games/shear-line](https://thenakedcat.games/games/shear-line/) | [lockpick.fun](https://github.com/zzzteph/lockpick.fun) | Browser, Windows, Linux |

## How it works

Each game lives in its own repository, which builds it and publishes GitHub releases. This
repository only builds the website:

1. **A game releases.** Its pipeline attaches the builds to a GitHub release: a web zip, plus any
   Windows, Linux, macOS zips or APK.
2. **The site rebuilds.** `.github/workflows/pages.yml` runs on every push here, every 6 hours, by
   hand, or when a game sends a `game-released` dispatch. It runs
   `node tools/build.mjs --fetch --mirror`, which:
   - unpacks each game's newest web build into `games/<slug>/play/` on the site;
   - copies the downloads into this repository's public releases (tagged `<slug>-v<version>`), so
     the game repositories can stay private;
   - reads each game's `site/` folder for its page: text, icon and screenshots;
   - writes the home page, a page per game, About, Privacy, 404, `sitemap.xml` and `robots.txt`.
3. **GitHub Pages serves the result.**

If a game's repository can't be read (no `GAMES_TOKEN`), the site uses the copies committed in
`games/<slug>/play/` and `games/<slug>/site/` instead.

## What a game repository provides

**Releases** with the builds attached. The file names are matched by patterns in `games.json`
(`source.web`, `source.downloads`), for example `endless-hopper-1.0.5-web.zip`,
`endless-hopper-1.0.5-windows.zip`, `endless-hopper-1.0.5-android.apk`.

**A `site/` folder** describing the game. The site reads it at the tag of the release it hosts, so the
page always matches the build:

```
site/
├── .gdignore       keeps Godot from importing the folder
├── game.json       the text (see below)
├── icon.png        512×512
├── shots/          3–6 screenshots, 1280×720 or 720×1280; 01.jpg is the cover
│   ├── 01.jpg
│   └── 02.jpg …
└── card.jpg        optional, 1200×630: the link preview (otherwise shots/01.jpg)
```

```json
{
  "name": "Endless Hopper",
  "tagline": "Hop across roads, rivers, railways and thin ice, as far as you can.",
  "description": ["First paragraph.", "Second paragraph."],
  "features": ["3 to 6 short points"],
  "controls": [["Arrow keys / WASD", "Hop"]],
  "platforms": ["web", "windows", "android"],
  "links": [{ "label": "Google Play", "href": "https://play.google.com/…" }],
  "accent": "#5ec8a8",
  "shots": [{ "file": "01.jpg", "alt": "Optional alt text for a screenshot" }]
}
```

A game for adults only adds `"age": 18` and a one-line `"content_warning"`: its card and page then
show an 18+ label, and its page shows the warning next to Play.

Anything left out falls back to the game's entry in `games.json`. To override what a repository
says, add `"override": { … }` to that entry.

## Caches and new versions

GitHub Pages lets browsers keep any file for 10 minutes and offers no way to clear that, and a Godot
build exported as a PWA keeps a copy of itself in a service worker. Either can give a player a new
`index.html` with an old `index.wasm` or `index.pck`, which does not start. So the deploy step changes
the deployed copy of each web build (never the one in `games/<slug>/play/`):

- its address carries a stamp of its files, `/games/<slug>/play/?v=…`, and so do its scripts;
- what the engine fetches is revalidated with the server instead of taken from the browser's cache;
- no service worker is installed, and one left by an earlier visit is removed with its caches;
- `play/version.json` holds the stamp, and a page older than that reloads itself once.

Nothing needs doing after an update: a deploy is a new version for every player.

## Common tasks

**Preview the site locally**

```bash
node tools/build.mjs && python3 -m http.server -d _site 8000
```

Add `--fetch` to pull the real builds and `site/` folders. That needs `gh`, signed in with access to
the game repositories.

**Update the committed fallback copies after a release**

```bash
tools/pull-builds.sh
```

It also re-renders each game's link preview (`games/<slug>/card.jpg`) from its `site/` folder. Then
commit `games/`. With `GAMES_TOKEN` set the builds and text are read live, but the previews still
come from here.

**Add a game**

1. Give its repository a release pipeline and a `site/` folder (see above).
2. Add an entry to `games.json` with `slug`, `name` and `source` (the repository and the file
   patterns). Its position in the list is its position on the home page.
3. Commit. The next build picks it up.

**Rebuild as soon as a game releases**

Add this step to the game's release job, with a token that can dispatch to this repository stored
as a secret there:

```bash
gh api repos/zzzteph/thenakedcat/dispatches -f event_type=game-released
```

**Re-render the link previews and favicons**

```bash
node tools/cards.mjs
```

Do this after changing `assets/logo.png` or the studio's name, then commit what it writes. A game
that ships its own `site/card.jpg` keeps it.

## Repository layout

```
games.json              the catalogue: order, sources, fallback text
games/<slug>/           per game: fallback icon and screenshots, play/ and site/ copies
content/                About, Privacy policy and 404 (HTML, wrapped in the site layout)
assets/                 Bulma 1.0.4, site.css, site.js, logo and favicons
tools/build.mjs         builds _site/
tools/pull-builds.sh    copies released builds and site/ folders into games/
tools/cards.mjs         renders the link previews and favicons (Playwright)
CNAME, app-ads.txt      the domain, and the AdMob line Google checks
```

Every page carries a description, a canonical URL, Open Graph and X card tags (1200×630 previews),
and schema.org data (`WebSite`, `Organization`, `VideoGame`, `BreadcrumbList`). The sitemap lists the
screenshots. Every page has share buttons: X, LinkedIn, and More (the phone's share sheet, or Copy
link, Reddit, Facebook, WhatsApp, Telegram, Bluesky, Email).

The design is plain [Bulma](https://bulma.io): light or dark, following the visitor's system. It's
served from `assets/`, with no CDN or other third party. The privacy policy covers every game and
the website. It's also published at `/games/upstream/policy.html`, the address the Upstream app
and its Google Play listing use.

## One-time setup

- **Settings > Pages:** source "GitHub Actions", custom domain `thenakedcat.games`.
- **Settings > Secrets and variables > Actions > `GAMES_TOKEN`:** a fine-grained personal access
  token with read-only **Contents** on the private game repositories. Mirroring the downloads uses
  the workflow's own token.
