// thenakedcat.games: the navbar burger, the home page's platform filter, and the Share dropdown.
(() => {
  // ---- Navbar burger (Bulma leaves it to the page).
  document.querySelectorAll('.navbar-burger').forEach((burger) => {
    const menu = document.getElementById(burger.dataset.target);
    burger.addEventListener('click', () => {
      const open = burger.classList.toggle('is-active');
      menu.classList.toggle('is-active', open);
      burger.setAttribute('aria-expanded', String(open));
    });
  });

  // ---- Platform filter: buttons with data-filter, columns with data-platforms. ?platform= survives a reload.
  const tabs = document.querySelectorAll('[data-filter]');
  const columns = document.querySelectorAll('[data-platforms]');
  const empty = document.querySelector('[data-empty]');
  function show(filter) {
    let shown = 0;
    tabs.forEach((t) => {
      const on = t.dataset.filter === filter;
      t.classList.toggle('is-primary', on);
      t.setAttribute('aria-pressed', String(on));
    });
    columns.forEach((col) => {
      const on = filter === 'all' || col.dataset.platforms.split(' ').includes(filter);
      col.hidden = !on;
      if (on) shown++;
    });
    if (empty) empty.hidden = shown > 0;
  }
  tabs.forEach((t) =>
    t.addEventListener('click', (e) => {
      e.preventDefault();
      show(t.dataset.filter);
      const url = new URL(location.href);
      if (t.dataset.filter === 'all') url.searchParams.delete('platform');
      else url.searchParams.set('platform', t.dataset.filter);
      history.replaceState(null, '', url);
    }),
  );
  const start = new URLSearchParams(location.search).get('platform');
  if (start && document.querySelector(`[data-filter="${CSS.escape(start)}"]`)) show(start);

  // ---- Share: the phone's own share sheet where there is one, else the dropdown of links.
  document.querySelectorAll('[data-share-menu]').forEach((dd) => {
    const btn = dd.querySelector('[data-share]');
    const data = { title: btn.dataset.title, text: btn.dataset.text, url: btn.dataset.url };
    const set = (open) => { dd.classList.toggle('is-active', open); btn.setAttribute('aria-expanded', String(open)); };
    btn.addEventListener('click', async () => {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share(data); } catch { /* closed */ }
        return;
      }
      set(!dd.classList.contains('is-active'));
    });
    const copy = dd.querySelector('[data-copy]');
    copy.addEventListener('click', async (e) => {
      e.preventDefault();
      try {
        await navigator.clipboard.writeText(data.url);
        copy.textContent = 'Link copied';
      } catch {
        prompt('Copy this link:', data.url);
      }
      setTimeout(() => { copy.textContent = 'Copy link'; }, 2000);
    });
    document.addEventListener('click', (e) => { if (!dd.contains(e.target)) set(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dd.classList.contains('is-active')) { set(false); btn.focus(); } });
  });
})();
