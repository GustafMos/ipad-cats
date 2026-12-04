/*
 * iPad Cats: the learning "brain".
 *
 * The game learns what *your* cat likes. Every time a prey appears, it is built from
 * four traits: what it is (mouse, beetle, moth), its pace, its movement style and its
 * size. With Smart colors, the game also learns which color scheme works best and
 * whether the cat perks up when the colors change every now and then. When the prey leaves the screen, the game scores how interested the cat was:
 *   caught = 1, near miss or swipe at it = about 0.5, a pounce somewhere nearby = 0.2,
 *   ignored = 0.
 * Each trait value keeps a Beta distribution of those scores. New prey is picked by
 * Thompson sampling: values the cat loves are picked more often, but everything
 * still gets tried now and then, so the game keeps exploring and can notice when
 * tastes change. Old evidence slowly fades for the same reason.
 *
 * Ignored prey only counts as "not interesting" when the cat is actually around
 * (it touched the screen recently, or the Cat cam sees it). A cat that wandered off
 * says nothing about mice.
 *
 * Everything stays in this browser's local storage.
 */
(function () {
  'use strict';

  const KEY = 'ipadcats.brain.v1';
  const DECAY = 0.985;      // how fast old evidence fades, per observation
  const EXPLORE = 0.08;     // chance to pick a trait value completely at random

  const DIMS = {
    kind: ['mouse', 'beetle', 'moth'],
    pace: ['slow', 'normal', 'fast'],
    style: ['darty', 'smooth'],
    size: ['small', 'big'],
    palette: ['night', 'lime', 'sky', 'ice'],
    variety: ['steady', 'changing']
  };
  const LABELS = {
    kind: { title: 'Prey', mouse: '🐭 Mice', beetle: '🪲 Beetles', moth: '🦋 Moths' },
    pace: { title: 'Pace', slow: 'Slow', normal: 'Medium', fast: 'Fast' },
    style: { title: 'Movement', darty: 'Stop and dart', smooth: 'Smooth and flowing' },
    size: { title: 'Size', small: 'Small', big: 'Big' },
    palette: { title: 'Colors', night: 'Yellow on blue', lime: 'Lime on navy', sky: 'Blue on yellow', ice: 'White on blue' },
    variety: { title: 'Color changes', steady: 'Same colors', changing: 'Colors change now and then' }
  };
  const PACE = { slow: 0.75, normal: 1, fast: 1.3 };
  const SIZE = { small: 0.8, big: 1.25 };

  function fresh() {
    const s = { observations: 0, dims: {} };
    for (const d in DIMS) {
      s.dims[d] = {};
      DIMS[d].forEach(v => { s.dims[d][v] = { a: 1, b: 1, n: 0 }; });
    }
    return s;
  }

  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.dims) {
        // Fill in anything added in a newer version.
        const f = fresh();
        for (const d in f.dims) for (const v in f.dims[d]) {
          if (!s.dims[d]) s.dims[d] = {};
          if (!s.dims[d][v]) s.dims[d][v] = f.dims[d][v];
        }
        return s;
      }
    } catch (e) { }
    return fresh();
  }

  let state = loadState();
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { } }

  // ---- Beta sampling (Marsaglia-Tsang gamma) ----
  function randn() {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function gamma(k) {
    if (k < 1) return gamma(k + 1) * Math.pow(Math.random(), 1 / k);
    const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x, v;
      do { x = randn(); v = 1 + c * x; } while (v <= 0);
      v = v * v * v;
      const u = Math.random();
      if (u < 1 - 0.0331 * x * x * x * x) return d * v;
      if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
    }
  }
  function beta(a, b) { const x = gamma(a); return x / (x + gamma(b)); }

  function pickValue(dim, allowed) {
    const values = allowed && allowed.length ? allowed : DIMS[dim];
    if (Math.random() < EXPLORE) return values[(Math.random() * values.length) | 0];
    let best = values[0], bestScore = -1;
    values.forEach(v => {
      const s = state.dims[dim][v];
      const score = beta(s.a, s.b);
      if (score > bestScore) { bestScore = score; best = v; }
    });
    return best;
  }

  const Brain = {
    DIMS, LABELS,

    /** Build the traits for a new prey. `fixedKind` pins the prey type (when not in Smart mode). */
    choose(smart, fixedKind) {
      if (!smart) {
        return {
          kind: fixedKind,
          pace: 'normal',
          style: Math.random() < 0.5 ? 'darty' : 'smooth',
          size: Math.random() < 0.5 ? 'small' : 'big',
          paceMul: 1, sizeMul: 1
        };
      }
      const cfg = {
        kind: pickValue('kind'),
        pace: pickValue('pace'),
        style: pickValue('style'),
        size: pickValue('size')
      };
      cfg.paceMul = PACE[cfg.pace];
      cfg.sizeMul = SIZE[cfg.size];
      return cfg;
    },

    /** Pick a scene-level trait (palette, variety), optionally avoiding one value. */
    pickScene(dim, avoid) {
      return pickValue(dim, DIMS[dim].filter(v => v !== avoid));
    },

    /** The value the cat likes best so far (no exploration). */
    best(dim) {
      return DIMS[dim].slice().sort((x, y) => {
        const a = state.dims[dim][x], b = state.dims[dim][y];
        return b.a / (b.a + b.b) - a.a / (a.a + a.b);
      })[0];
    },

    /** Record how interesting a prey was, from 0 (ignored) to 1 (caught). */
    record(cfg, reward) {
      reward = Math.max(0, Math.min(1, reward));
      for (const d in DIMS) {
        const v = cfg[d];
        if (!v || !state.dims[d][v]) continue;
        // Fade old evidence in this trait toward the neutral prior.
        DIMS[d].forEach(x => {
          const s = state.dims[d][x];
          s.a = 1 + (s.a - 1) * DECAY;
          s.b = 1 + (s.b - 1) * DECAY;
        });
        const s = state.dims[d][v];
        s.a += reward;
        s.b += 1 - reward;
        s.n++;
      }
      state.observations++;
      persist();
    },

    /** For the "What your cat likes" panel: each trait sorted from most to least liked. */
    summary() {
      const out = [];
      for (const d in DIMS) {
        const rows = DIMS[d].map(v => {
          const s = state.dims[d][v];
          return { value: v, label: LABELS[d][v], score: s.a / (s.a + s.b), n: s.n };
        }).sort((x, y) => y.score - x.score);
        out.push({ dim: d, title: LABELS[d].title, rows });
      }
      return { observations: state.observations, dims: out };
    },

    reset() { state = fresh(); persist(); }
  };

  window.Brain = Brain;
})();
