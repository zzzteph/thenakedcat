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
- `app-ads.txt` - the AdMob publisher line Google checks for apps whose
  developer website is this domain.
