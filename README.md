# thenakedcat.games

The Naked Cat's website, served by GitHub Pages at https://thenakedcat.games.
`.github/workflows/pages.yml` publishes it on every push to `main` (and by
hand, and weekly), taking Upstream's privacy policy fresh from the game's
repository each time. Settings > Pages: Source "GitHub Actions", custom
domain `thenakedcat.games`.

- `index.html` - the home page.
- `games/upstream/policy.html` - Upstream's privacy policy (the app links to
  it; Google Play's store listing uses it too).
- `app-ads.txt` - the AdMob publisher line Google checks for apps whose
  developer website is this domain.
