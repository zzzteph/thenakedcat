// Is there any 3D to be had just now, and if not, when is there some again? For a page that waits for a game.
//
//   sinewLight.now()                      // "yes"; "not now": the browser has it, and does not give any; "never": it has none
//   sinewLight.comes({ says, back })      // looks again every few seconds. says(seconds left, or 0: it has been longer than it should be); back(): there it is
//   sinewLight.book.at("in the game")     // what it is doing from now on: kept in the browser, so that it can be read after the page has gone out or has been shut
//   sinewLight.book.out()                 // it has just gone out: { away: was the page behind another one just now, says: one line of what is known about it }
//   sinewLight.book.last                  // the line of the time before, if that did not end as it should (the whole page was killed); or ""
//   sinewLight.book.before                // the line of the time before, however it ended, if that is not ten minutes ago; or ""
//   sinewLight.reload()                   // may one tell them to press the browser's own button for it? (not in a frame)
//
// Why it is not given: what draws for a page is a program of its own, and when it is killed twice in two minutes (a phone does that to whoever takes too much, or
// is not looked at) Chrome gives this site nothing for two minutes from then on. A page that loads itself again does not change that. The browser's own button
// for it does, at once. (chromium: content/browser/gpu/gpu_data_manager_impl_private.cc, web_contents_impl.cc.) If it has been killed too often there is nothing
// until the browser has been shut and opened again.
(function () {
	const SECS = 130;       // two minutes, and a little
	const EVERY = 3;
	function now() {
		if (typeof WebGL2RenderingContext === 'undefined') return 'never';
		// (a new one each time: one that has been refused stays refused)
		const c = document.createElement('canvas');
		c.width = c.height = 1;
		let gl = null;
		try { gl = c.getContext('webgl2'); } catch (e) { /* not now */ }
		if (!gl) return 'not now';
		const info = gl.getExtension('WEBGL_debug_renderer_info');
		if (info && window.sinewLight) sinewLight.book.card(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
		const ext = gl.getExtension('WEBGL_lose_context');
		if (ext) ext.loseContext();
		return 'yes';
	}
	function comes(o) {
		const t0 = performance.now();
		let looked = 0;
		const each = () => {
			const t = (performance.now() - t0) / 1000;
			// (nobody is there: and then nothing is given either)
			if (!document.hidden && t - looked >= EVERY) {
				looked = t;
				if (now() === 'yes') {
					clearInterval(ticks);
					o.back();
					return;
				}
			}
			o.says(Math.max(0, Math.ceil(SECS - t)));
		};
		const ticks = setInterval(each, 1000);
		o.says(SECS);
	}

	// Nobody tells a page why it was put out. So what is known is written down as it goes: nothing of it leaves the browser, but it can be read out.
	const book = (function () {
		const KEY = 'sinew.book', t0 = performance.now();
		let stage = 'loading', since = 0, hid = -1e9, shown = 0, times = 0, card = '', ended = false;
		const secs = () => (performance.now() - t0) / 1000;
		const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
		const get = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
		const put = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* (in a frame there may be none) */ } };
		const was = get();
		function says() {
			const all = ['after ' + clock(secs()), stage + ' for ' + clock(secs() - since)];
			if (times) all.push('looked away ' + times + ' time' + (times > 1 ? 's' : ''));
			if (navigator.deviceMemory) all.push(navigator.deviceMemory + ' GB');
			if (performance.memory) all.push('page ' + Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB');
			if (card) all.push(card);
			return all.join(' \u00b7 ');
		}
		const keep = (over) => ended || put({ says: says(), over: !!over, outs: outs, t: Date.now() });
		let outs = Array.isArray(was.outs) ? was.outs.filter((t) => Date.now() - t < 600000) : [];
		document.addEventListener('visibilitychange', () => {
			if (document.hidden) { hid = secs(); times++; keep(true); } else { shown = secs(); keep(false); }
		});
		addEventListener('pagehide', () => keep(true));
		setInterval(() => { if (!document.hidden) keep(false); }, 5000);
		return {
			last: was.says && !was.over ? was.says : '',
			before: was.says && Date.now() - (was.t || 0) < 600000 ? was.says : '',
			outs: () => outs.length,
			at: (what) => { stage = what; since = secs(); keep(false); },
			card: (what) => { card = String(what || '').replace(/^ANGLE \((.*)\)$/, '$1').slice(0, 90); },
			out: () => {
				outs.push(Date.now());
				keep(true);
				ended = true;
				return { away: document.hidden || hid > 0 && secs() - shown < 5, says: says() };
			},
		};
	}());
	window.sinewLight = { now, comes, book, reload: () => window.top === window };
}());
