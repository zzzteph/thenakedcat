# thenakedcat.games

The Naked Cat's website, served by GitHub Pages at https://thenakedcat.games.
`.github/workflows/pages.yml` publishes it on every push to `main` (and by
hand, and weekly), taking Upstream's privacy policy fresh from the game's
repository each time. Settings > Pages: Source "GitHub Actions", custom
domain `thenakedcat.games`.

- `index.html` - the home page.
- `games/upstream/policy.html` - Upstream's privacy policy (the app links to
  it; Google Play's store listing uses it too).
- `games/endless-hopper/` - Endless Hopper, playable in the browser: a Godot
  4.7 web export (single-threaded, so no special server headers are needed).
  The engine is stored gzipped as `index.wasm.gz` and unpacked by the page;
  `index.pck` is the game itself. To update it, export the Godot project's
  Web preset and replace `index.pck` (and `index.js`, the worklets and
  `index.wasm.gz` after a Godot upgrade).
- `games/groundworks/` - Groundworks, playable in the browser: a Godot 4.6
  web export (single-threaded, portrait-first), set up the same way as
  Endless Hopper: the engine is gzipped as `index.wasm.gz`, `index.pck` is
  the game. To update it, export the Godot project's Web preset and replace
  `index.pck` (and `index.js`, the worklets and `index.wasm.gz` after a
  Godot upgrade; then fix `GZ_BYTES` and `fileSizes` in its `index.html`).
- `games/rope-racers/`, `games/slot/`, `games/shear-line/` - only the home
  page's icons. These games are built and hosted by their own repositories,
  and the home page links out to them:
  - Rope Racers - zzzteph/rope-racers, at https://rope.thenakedcat.games (its own
    server; the game itself is single-player now).
  - SLOT - zzzteph/slot-racers, at https://zzzteph.github.io/slot-racers/.
  - Shear Line - zzzteph/lockpick.fun, at https://lockpick.fun.
- `app-ads.txt` - the AdMob publisher line Google checks for apps whose
  developer website is this domain.
