// thenakedcat.games: the home page's platform filter, and the Share button on game pages.
(() => {
  // ---- Filter: chips with data-filter, cards with data-platforms. ?platform=windows survives a reload.
  const chips = document.querySelectorAll('.chip[data-filter]');
  const cards = document.querySelectorAll('.card[data-platforms]');
  const empty = document.querySelector('.empty');
  function show(filter) {
    let shown = 0;
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.filter === filter)));
    cards.forEach((card) => {
      const on = filter === 'all' || card.dataset.platforms.split(' ').includes(filter);
      card.hidden = !on;
      if (on) shown++;
    });
    if (empty) empty.hidden = shown > 0;
  }
  if (chips.length) {
    chips.forEach((c) =>
      c.addEventListener('click', () => {
        const f = c.dataset.filter;
        show(f);
        const url = new URL(location.href);
        if (f === 'all') url.searchParams.delete('platform');
        else url.searchParams.set('platform', f);
        history.replaceState(null, '', url);
      }),
    );
    const start = new URLSearchParams(location.search).get('platform');
    if (start && document.querySelector(`.chip[data-filter="${CSS.escape(start)}"]`)) show(start);
  }

  // ---- Share: the phone's own share sheet where there is one, else a small menu of links.
  document.querySelectorAll('[data-share]').forEach((btn) => {
    const menu = btn.parentElement.querySelector('.share-menu');
    const data = { title: btn.dataset.title, text: btn.dataset.text, url: btn.dataset.url };
    btn.addEventListener('click', async () => {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share(data); } catch { /* closed */ }
        return;
      }
      menu.hidden = !menu.hidden;
      btn.setAttribute('aria-expanded', String(!menu.hidden));
    });
    const copy = menu.querySelector('[data-copy]');
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(data.url);
        copy.textContent = 'Link copied';
      } catch {
        prompt('Copy this link:', data.url);
      }
      setTimeout(() => { copy.textContent = 'Copy link'; }, 2000);
    });
    document.addEventListener('click', (e) => {
      if (!menu.hidden && !btn.parentElement.contains(e.target)) {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; btn.focus(); }
    });
  });
})();
