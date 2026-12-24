// How far it has got, from 0 to 100, scratched on by a hand that isn't still: HallTally (look/tally.gd) for a page that waits for
// the game. The strokes and the way they are drawn are the same there and here (tests/menu_test.gd holds one against the other).
//
//   const count = sinewTally(element, { high: 190 });   // it is drawn into that; how high a figure is, in the element's own units (--u)
//   count.to(0.37);                                       // runs up to there, and does not go back
//   count.full()                                          // it says 100, and that has been seen
//
// A page that is busy starting a game stands still for a second at a time, and a number that stands still is not this number.
// So it is drawn four times, each by itself, and they take turns by themselves (that is not done by the page but by whatever
// puts its layers together, and goes on); one of them is drawn anew whenever there is time.
(function () {
	const FIGURES = [
		[[3.3, 0.3, 1.0, 1.7, 0.5, 5.2, 1.3, 8.8, 3.2, 9.8, 5.1, 8.2, 5.6, 4.6, 4.7, 1.2, 2.7, 0.1]],
		[[1.0, 2.9, 2.4, 1.6, 3.4, 0.0, 3.3, 3.4, 3.1, 6.8, 3.3, 10.1], [1.6, 9.8, 3.2, 10.0, 5.1, 9.6]],
		[[0.7, 2.6, 1.5, 0.7, 3.4, 0.1, 5.1, 1.5, 4.7, 4.0, 2.6, 6.9, 0.5, 9.7], [0.3, 9.6, 2.7, 9.4, 5.7, 9.9]],
		[[0.8, 1.0, 2.7, 0.1, 4.8, 1.1, 4.6, 3.3, 2.5, 4.7], [2.3, 4.6, 4.9, 5.4, 5.4, 7.6, 3.8, 9.7, 1.8, 9.8, 0.5, 8.4]],
		[[3.7, 0.0, 2.2, 3.3, 0.3, 6.6, 2.9, 6.7, 6.0, 6.3], [4.3, 3.4, 4.1, 6.7, 4.3, 10.2]],
		[[5.2, 0.3, 3.0, 0.4, 1.2, 0.2], [1.3, 0.1, 1.0, 2.4, 0.9, 4.4, 3.2, 3.8, 5.2, 5.3, 5.3, 7.9, 3.5, 9.8, 1.6, 9.7, 0.4, 8.5]],
		[[4.6, 0.2, 2.4, 2.2, 0.9, 5.2, 0.8, 8.1, 2.5, 9.9, 4.7, 9.0, 5.2, 6.9, 3.7, 5.1, 1.8, 5.6, 0.9, 7.3]],
		[[0.4, 0.5, 2.8, 0.3, 5.6, 0.1, 4.1, 3.4, 2.7, 6.7, 2.0, 10.1], [1.7, 5.3, 3.4, 5.0, 4.9, 5.2]],
		[[4.8, 1.4, 3.2, 0.1, 1.3, 1.0, 1.4, 3.1, 3.3, 4.6, 5.2, 6.6, 4.6, 9.2, 2.6, 9.9, 0.8, 8.5, 1.1, 6.4, 3.2, 4.5, 4.9, 2.8, 4.7, 1.2]],
		[[5.0, 2.9, 3.6, 4.9, 1.6, 4.6, 0.8, 2.7, 1.8, 0.6, 3.7, 0.1, 5.2, 1.7, 5.1, 4.8, 4.4, 7.5, 2.9, 10.1]],
	];
	const BONE = [240, 230, 204], RUST = [199, 33, 20], COLD = [115, 173, 184];
	const TURNS = 4, BEAT = 66;       // of them; ms that each is there
	const PAD = 0.55;                 // (of a figure's height: so much room round it for what slips)

	const R = Math.random;
	const N = (dev) => dev * Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
	const between = (a, b) => a + (b - a) * R();
	const mix = (a, b, k) => a + (b - a) * k;
	const ink = (c, a) => 'rgba(' + c.map(Math.round).join(',') + ',' + a + ')';

	// The way a hand goes through those places.
	function bent(p) {
		const out = [];
		for (let i = 0; i < p.length - 1; i++) {
			const a = p[Math.max(i - 1, 0)], b = p[i], c = p[i + 1], d = p[Math.min(i + 2, p.length - 1)];
			for (let j = 0; j < 4; j++) {
				const t = j / 4;
				out.push([0, 1].map((x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * t + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * t * t + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * t * t * t)));
			}
		}
		out.push(p[p.length - 1]);
		return out;
	}

	// One of them: now thick and now thin, and here and there the point has not touched.
	function scratch(g, p, colour, thick) {
		g.strokeStyle = colour;
		for (let i = 0, last = p.length - 1; i < last;) {
			const j = Math.min(i + 1 + Math.floor(R() * 3), last);
			if (R() > 0.11) {
				g.lineWidth = Math.max(1.2, thick * between(0.3, 1.35) * (i === 0 || j === last ? 0.5 : 1));
				g.beginPath();
				g.moveTo(p[i][0], p[i][1]);
				for (let k = i + 1; k <= j; k++) g.lineTo(p[k][0], p[k][1]);
				g.stroke();
			}
			i = j;
		}
	}

	// ... each stretch of it where it is, or to the side of that.
	function slip(g, p, slips, colour, thick) {
		let run = [], was = 0;
		for (const q of p) {
			let by = 0;
			for (const z of slips) if (q[1] > z[0] && q[1] < z[1]) by = z[2];
			if (by !== was && run.length) {
				run.push([q[0] + was, q[1]]);
				scratch(g, run, colour, thick);
				run = [];
			}
			was = by;
			run.push([q[0] + by, q[1]]);
		}
		if (run.length > 1) scratch(g, run, colour, thick);
	}

	function number(g, s, lean, at, k, bad, slips, c, a, times, thick) {
		g.setTransform(Math.cos(lean), Math.sin(lean), -Math.sin(lean), Math.cos(lean), at[0], at[1]);
		const off = 0.16 + 0.24 * bad, wide = s.length * 6 + (s.length - 1) * 0.7;
		for (let i = 0; i < s.length; i++) {
			const o = [i * 6.7 - wide * 0.5, -5 + N(0.1 + 0.25 * bad)], grow = 1 + N(0.01 + 0.03 * bad);
			for (const q of FIGURES[+s[i]]) for (let time = 0; time < times; time++) {
				let p = [];
				for (let j = 0; j < q.length; j += 2) p.push([(o[0] + q[j] * grow + N(off)) * k, (o[1] + q[j + 1] * grow + N(off)) * k]);
				for (const [e, f] of [[0, 1], [p.length - 1, p.length - 2]]) {
					const d = [p[e][0] - p[f][0], p[e][1] - p[f][1]], l = Math.hypot(d[0], d[1]) || 1, far = k * between(-0.1, 1);
					p[e] = [p[e][0] + d[0] / l * far, p[e][1] + d[1] / l * far];
				}
				p = bent(p).map((v) => [v[0] + N(0.1) * k * (0.6 + bad), v[1] + N(0.1) * k * (0.6 + bad)]);
				slip(g, p, slips, ink(c, a * (time < 2 ? 1 : between(0.35, 0.9))), k * thick * (time < 2 ? 0.4 : 0.17));
			}
		}
	}

	// All of it, once. high: of a figure, in the canvas' own dots; its top left corner is at (PAD, PAD) of that.
	function draw(canvas, n, high) {
		const g = canvas.getContext('2d'), s = String(n), k = high / 10, bad = n / 100 * 0.7;
		g.setTransform(1, 0, 0, 1, 0, 0);
		g.clearRect(0, 0, canvas.width, canvas.height);
		g.lineCap = 'butt';
		const wide = (s.length * 6 + (s.length - 1) * 0.7) * k, off = R() < 0.14 + 0.16 * bad;
		const jump = [N(1) * high * mix(0.018, 0.04, bad), N(1) * high * mix(0.018, 0.04, bad)];
		if (off) { jump[0] += between(-0.3, 0.3) * high; jump[1] += between(-0.1, 0.1) * high; }
		const slips = [];
		for (let j = Math.floor(R() * 3) + (off ? 1 : 0) + Math.floor(2 * bad * R()); j > 0; j--) {
			const y = between(-0.55, 0.45) * high;
			slips.push([y, y + between(0.05, 0.24) * high, between(0.06, mix(0.16, 0.42, bad)) * high * (R() < 0.5 ? 1 : -1)]);
		}
		const at = [PAD * high + wide / 2 + jump[0], PAD * high + high / 2 + jump[1]], lean = N(0.016 + 0.026 * bad);
		const c = BONE.map((v, i) => mix(v, RUST[i], Math.max(0, Math.min(0.85, bad * 1.5 - 0.45))));
		number(g, s, lean, [at[0] + high * 0.02, at[1] + high * 0.024], k, bad, slips, [5, 3, 3], 0.6, 2, 2.4);
		const apart = high * mix(0.035, 0.075, bad) * between(0.5, 1.5) * (off ? 2.4 : 1);
		for (const side of [-1, 1])
			number(g, s, lean + between(-0.03, 0.03), [at[0] + side * apart, at[1] + between(-0.03, 0.03) * high], k * between(0.98, 1.03), bad, slips, side < 0 ? RUST : COLD, 0.5, 1, 0.9);
		number(g, s, lean, at, k, bad, slips, c, 1, 4 + Math.floor(2.6 * bad), 1);
		g.setTransform(Math.cos(lean), Math.sin(lean), -Math.sin(lean), Math.cos(lean), at[0], at[1]);
		for (let j = 0; j < 5 + 9 * bad; j++) if (R() < 0.5) {
			const from = [between(-0.62, 0.62) * wide, between(-0.62, 0.62) * high], turn = -1.2 + N(0.35), l = high * between(0.08, 0.5);
			scratch(g, [from, [from[0] + Math.cos(turn) * l / 2 + between(-6, 6), from[1] + Math.sin(turn) * l / 2], [from[0] + Math.cos(turn) * l, from[1] + Math.sin(turn) * l]], ink(c, between(0.25, 0.7)), 1.6);
		}
	}

	window.sinewTally = function (into, how) {
		const high = how.high, still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
		const style = document.createElement('style');
		style.textContent = '@keyframes sinew-turn { 0% { opacity: 1; } ' + 100 / TURNS + '%, 100% { opacity: 0; } }'
			+ '.sinew-turn { position: absolute; left: calc(var(--u) * ' + -PAD * high + '); top: calc(var(--u) * ' + -PAD * high + '); width: calc(var(--u) * ' + (2 + 2 * PAD) * high + '); height: calc(var(--u) * ' + (1 + 2 * PAD) * high + ');'
			+ (still ? '' : ' opacity: 0; will-change: opacity; animation: sinew-turn ' + TURNS * BEAT + 'ms step-end infinite;') + ' }';
		document.head.appendChild(style);
		const sheets = [];
		for (let i = 0; i < (still ? 1 : TURNS); i++) {
			const c = document.createElement('canvas');
			c.className = 'sinew-turn';
			c.style.animationDelay = -i * BEAT + 'ms';
			into.appendChild(c);
			sheets.push(c);
		}
		let to = 0, is = 0, said = -1, was = 0, next = 0, seen = 0, over = false;
		// (its own dots: as many as it has on the glass, and no more than anybody can tell)
		function fit(c) {
			const w = Math.min(900, Math.round(c.clientWidth * Math.min(2, window.devicePixelRatio || 1)));
			if (w && c.width !== w) { c.width = w; c.height = Math.round(w * (1 + 2 * PAD) / (2 + 2 * PAD)); }
			return c.width / (2 + 2 * PAD);
		}
		function all(n) { for (const c of sheets) draw(c, n, fit(c)); }
		function step(t) {
			if (over) return;
			requestAnimationFrame(step);
			if (t - was < BEAT) return;
			const past = Math.min(100, t - was) / 1000;
			was = t;
			is = Math.min(to * 100, is + past * Math.max(45, (to * 100 - is) * 5));
			const n = Math.floor(is + 0.001);
			if (n !== said) {
				said = n;
				all(n);
				if (n === 100) seen = performance.now();
				if (how.says) how.says(n);
			} else if (!still) {
				const c = sheets[next++ % sheets.length];
				draw(c, n, fit(c));
			}
		}
		requestAnimationFrame(step);
		return {
			to: (k) => { to = Math.max(to, Math.min(1, k)); },
			n: () => said,
			full: () => said === 100 && performance.now() - seen > 300,
			gone: () => { over = true; into.textContent = ''; },
		};
	};
}());
