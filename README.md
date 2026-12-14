# thenakedcat.games

The Naked Cat's website, served by GitHub Pages at https://thenakedcat.games. Every page is built
from `games.json` by `tools/build.mjs`; the games themselves are built and released by their own
repositories, and the website copies in what it needs when it publishes.

## How it fits together

```
game repository (private)                 this repository (public)
  push / tag -> its pipeline               .github/workflows/pages.yml (push, every 6 h, by hand,
    builds web + desktop + APK               or a "game-released" dispatch)
    -> a GitHub release with                 node tools/build.mjs --fetch --mirror
       <name>-web.zip, -windows.zip,           - web build  -> _site/games/<slug>/play/   (GitHub Pages)
       -linux.zip, .apk ...                    - downloads  -> releases here, <slug>-v<version>
                                               - pages      -> home, game pages, About, Privacy, 404
```

- **Web builds** are served by GitHub Pages (a site can be up to 1 GB, and `.wasm` is served
  compressed). **Downloads** (Windows, Linux, macOS zips and APKs) are mirrored into this
  repository's releases, so the game repositories can stay private and the files have no size
  worries. The download buttons link there.
- The newest release of each game repository with a matching file wins, per file: a web build and an
  APK may come from different releases.
- A game with no web build in a release yet plays from a build committed in `games/<slug>/play/`
  (Endless Hopper and Groundworks, for now: delete those folders once their repositories have
  released), or from `fallback_play` in `games.json`.

## The games

| Game | Repository | Web | Downloads |
| --- | --- | --- | --- |
| Upstream | zzzteph/upstream | every push to main | APK (with the signing secrets); Google Play |
| Paper Shootout | zzzteph/papercut | `v*` tags | Windows, APK |
| Endless Hopper | zzzteph/endless-hopper | `v*` tags | Windows, APK |
| Groundworks | zzzteph/groudworks | `v*` tags | APK |
| Rim | zzzteph/rim | every push to main | Windows |
| SLOT | zzzteph/slot-racers | every push to main | Windows |
| Rope Racers | zzzteph/rope-racers | Actions > release | Windows, Linux, macOS |
| Shear Line | zzzteph/lockpick.fun | every push to main (`latest`) | Windows, Linux |

## Files

- `games.json` - the catalogue: each game's name, pitch, description, features, controls,
  screenshots, platforms, and where its builds come from (`source.repo`, and a regular expression per
  file: `web`, `downloads.windows`, `downloads.android`, ...). The order is the home page's order.
- `games/<slug>/` - each game's icon, `shots/` (screenshots, the first is the cover) and `card.jpg`
  (its link preview).
- `content/` - the About, Privacy policy and 404 pages (HTML, wrapped in the site's layout). The privacy
  policy is one for every game and the website; it is also published at `games/upstream/policy.html`,
  the address the Upstream app and its Google Play listing use.
- `assets/` - the stylesheet, the script (platform filter, Share button), the icon and the studio's
  link preview.
- `tools/build.mjs` - builds `_site/`. `node tools/build.mjs` builds the pages only (games play from
  committed builds or their old homes); `--fetch` also downloads the web builds (needs `gh` and a token
  that can read the game repositories); `--mirror` also copies the downloads into this repository's
  releases.
- `tools/cards.mjs` - renders the link previews (`games/<slug>/card.jpg`, `assets/card.png`) and the
  icon's PNGs with Playwright. Run it after changing a game's name, pitch or first screenshot, and
  commit what it writes.
- `CNAME`, `app-ads.txt` (the AdMob line Google checks), `.nojekyll` - copied as they are.

## Adding a game

1. Give its repository a pipeline that publishes releases with a web zip (and any downloads).
2. Add it to `games.json`, with its icon and screenshots in `games/<slug>/`.
3. `node tools/cards.mjs`, then commit. The next publish picks it up.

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
