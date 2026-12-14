# thenakedcat.games

The Naked Cat's website, served by GitHub Pages at https://thenakedcat.games. Every page is built
by `tools/build.mjs`; the games themselves are built, released and described by their own
repositories, and the website copies in what it needs when it publishes.

## How it fits together

```
game repository (private)                 this repository (public)
  push / tag -> its pipeline               .github/workflows/pages.yml (push, every 6 h, by hand,
    builds web + desktop + APK               or a "game-released" dispatch)
    -> a GitHub release with                 node tools/build.mjs --fetch --mirror
       <name>-web.zip, -windows.zip,           - web build  -> _site/games/<slug>/play/   (GitHub Pages)
       -linux.zip, .apk ...                    - downloads  -> releases here, <slug>-v<version>
    and describes itself in site/              - site/      -> each game's page: text, icon, screenshots
                                               - pages      -> home, game pages, About, Privacy, 404
```

- **Web builds** are served by GitHub Pages (a site can be up to 1 GB, and `.wasm` is served
  compressed). **Downloads** (Windows, Linux, macOS zips and APKs) are mirrored into this
  repository's releases, so the game repositories can stay private and the files have no size
  worries. The download buttons link there.
- The newest release of each game repository with a matching file wins, per file: a web build and an
  APK may come from different releases.
- When the pipeline cannot read a game's releases (a private repository and no `GAMES_TOKEN`), the
  game plays from the build committed in `games/<slug>/play/`, else from `fallback_play` in
  `games.json`. `tools/pull-builds.sh` copies the newest released web builds there, and each repository's
  `site/` into `games/<slug>/site/`; run it and commit after a release. Groundworks' committed build predates its releases.

## Each game's site/ folder

A game's page comes from a `site/` folder in its repository, read at the tag of the release the
website hosts (so the page matches the build), else from the default branch:

```
site/
  .gdignore        keeps Godot from importing the folder
  game.json        {"name", "tagline", "description": [2 paragraphs], "features": [3-6],
                    "controls": [["input", "action"]], "platforms": ["web", "windows", "linux",
                    "macos", "android"], "links": [{"label", "href"}], "accent": "#rrggbb",
                    "shots": [{"file": "01.jpg", "alt": "..."}] (optional, alt text)}
  icon.png         512x512
  shots/01.jpg ... 3-6 screenshots, 1280x720 or 720x1280; 01 is the cover and the link preview
  card.jpg         optional, 1200x630: the link preview instead of 01
```

Each part is optional: whatever a repository leaves out comes from its entry in `games.json` and
`games/<slug>/`. `"override": {...}` in a `games.json` entry wins over the repository. The build's
summary warns about each game still without `site/`.

## The games

| Game | Repository | Web | Downloads |
| --- | --- | --- | --- |
| Upstream | zzzteph/upstream | every push to main | Windows, APK (with the signing secrets); Google Play |
| Paper Shootout | zzzteph/papercut | `v*` tags | Windows, APK |
| Endless Hopper | zzzteph/endless-hopper | `v*` tags | Windows, APK |
| Groundworks | zzzteph/groudworks | `v*` tags | APK |
| SLOT | zzzteph/slot-racers | every push to main | Windows |
| Rope Racers | zzzteph/rope-racers | Actions > release | Windows, Linux, macOS |
| Shear Line | zzzteph/lockpick.fun | every push to main (`latest`) | Windows, Linux |

## Files

- `games.json` - the catalogue: the home page's order, and for each game where its builds come from
  (`source.repo`, and a regular expression per file: `web`, `downloads.windows`,
  `downloads.android`, ...), plus the text used until its repository has `site/`.
- `games/<slug>/` - each game's fallback icon, `shots/` and `card.jpg` (its link preview), used until
  its repository has `site/`; and `play/`, a committed web build, for a game with none released.
- `content/` - the About, Privacy policy and 404 pages (HTML, wrapped in the site's layout). The privacy
  policy is one for every game and the website; it is also published at `games/upstream/policy.html`,
  the address the Upstream app and its Google Play listing use.
- `assets/` - [Bulma](https://bulma.io) 1.0.4 (`bulma.min.css`, MIT, served from here: no CDN),
  `site.css` (the few things Bulma has no class for), `site.js` (navbar burger, platform tabs, Share
  dropdown), `logo.png` (the studio's cat) and what `tools/cards.mjs` makes from it.
- `tools/build.mjs` - builds `_site/`. `node tools/build.mjs` builds the pages only (games play from
  committed builds or their old homes); `--fetch` also downloads the web builds (needs `gh` and a token
  that can read the game repositories); `--mirror` also copies the downloads into this repository's
  releases.
- `tools/cards.mjs` - renders the link previews (`games/<slug>/card.jpg`, `assets/card.png`) and the
  logo's favicon PNGs with Playwright. Run it after changing a game's name, pitch or first screenshot, and
  commit what it writes.
- `CNAME`, `app-ads.txt` (the AdMob line Google checks), `.nojekyll` - copied as they are.

## Adding a game

1. Give its repository a pipeline that publishes releases with a web zip (and any downloads), and a
   `site/` folder.
2. Add `{"slug", "name", "source"}` to `games.json` (`name` until the first build), then commit. The
   next publish picks it up.

To publish the moment a game releases, its release job can ask this repository to rebuild (with a
token allowed to dispatch here, as a secret in the game repository):

```
gh api repos/zzzteph/thenakedcat/dispatches -f event_type=game-released
```

## One-time setup

- Settings > Pages: Source "GitHub Actions", custom domain `thenakedcat.games`.
- Secret `GAMES_TOKEN`: a fine-grained personal access token, read-only "Contents" on the game
  repositories. Without it only public game repositories can be read.

## Preview locally

```
node tools/build.mjs && python3 -m http.server -d _site 8000
```
