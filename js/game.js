/*
 * iPad Cats: a touch game for cats and their humans.
 * MIT licensed. No dependencies, no tracking, no network calls.
 *
 * Design notes
 * - Cats are dichromats: they see blues and yellow-greens well and reds poorly.
 *   Every theme puts a yellow/lime prey on a blue background (or the reverse),
 *   which is the strongest contrast axis for cat vision.
 * - Prey moves like prey: stop-and-go, darting, zigzags, fleeing from near misses,
 *   and disappearing off the edge to reappear somewhere else.
 * - Hit areas are much larger than the drawn prey, because paws are imprecise.
 * - A catch triggers a big star burst, a glow and a squeak for the cat. Every few
 *   catches, a "Treat time!" banner and a bell tell the human to give a treat.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- settings
  const DEFAULTS = { prey: 'smart', count: '2', speed: '1', golden: '90', session: '10', theme: 'smart', sound: '1', cam: '0', training: 'auto' };
  const STORE_KEY = 'ipadcats.settings.v1';
  const TOTAL_KEY = 'ipadcats.allTime.v1';

  function load(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }

  const settings = Object.assign({}, DEFAULTS, load(STORE_KEY, {}));
  let allTime = load(TOTAL_KEY, 0) || 0;

  // ---- Touch training ----
  // Many cats happily watch the screen but are shy to touch it. "ease" goes from
  // 0 (beginner: slow prey, huge catch zones, prey comes closer after a touch,
  // big reward for any touch) to 1 (the normal game). It grows with every touch
  // and catch, and slowly drops back if the cat stops touching.
  const EASE_KEY = 'ipadcats.ease.v1';
  let ease = load(EASE_KEY, 0.15);
  if (typeof ease !== 'number') ease = 0.15;
  const easeNow = () => settings.training === 'off' ? 1 : ease;
  function bumpEase(amount) {
    ease = clamp(ease + amount, 0, 1);
    save(EASE_KEY, Math.round(ease * 1000) / 1000);
  }

  // ---------------------------------------------------------------- themes
  const THEMES = {
    night: {
      bgTop: '#0b1d5c', bgBottom: '#06103a',
      body: '#ffd60a', light: '#fff2a8', dark: '#0a1640', feet: '#e0b400',
      wing2: '#f4f7ff',
      sparks: ['#ffd60a', '#fff2a8', '#4cc9ff', '#ffffff', '#b8ff1f'],
      trail: '76, 201, 255'
    },
    sky: {
      bgTop: '#ffe14d', bgBottom: '#ffc800',
      body: '#1440ff', light: '#8fa8ff', dark: '#061453', feet: '#0a2bb3',
      wing2: '#ffffff',
      sparks: ['#1440ff', '#061453', '#ffffff', '#3fa9ff', '#0a2bb3'],
      trail: '20, 64, 255'
    },
    ice: {
      bgTop: '#0d2a7a', bgBottom: '#061647',
      body: '#ffffff', light: '#bdefff', dark: '#06103a', feet: '#7fd8ff',
      wing2: '#4cc9ff',
      sparks: ['#ffffff', '#bdefff', '#4cc9ff', '#ffd60a', '#7fd8ff'],
      trail: '189, 239, 255'
    },
    lime: {
      bgTop: '#0a1a52', bgBottom: '#040b2a',
      body: '#b8ff1f', light: '#e6ffa6', dark: '#061030', feet: '#86c400',
      wing2: '#4cc9ff',
      sparks: ['#b8ff1f', '#e6ffa6', '#4cc9ff', '#ffffff', '#ffd60a'],
      trail: '184, 255, 31'
    }
  };
  let palette = THEMES[settings.theme] ? settings.theme : 'night';
  let theme = THEMES[palette];

  // ---------------------------------------------------------------- canvas
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, DPR = 1, BASE = 34, bgGrad = null, prevGrad = null, bgFade = 0;
  function makeGrad(t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, t.bgTop);
    g.addColorStop(1, t.bgBottom);
    return g;
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    BASE = clamp(Math.min(W, H) * 0.045, 24, 46);
    bgGrad = makeGrad(theme);
    prevGrad = null; bgFade = 0;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  // ---------------------------------------------------------------- helpers
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = clamp(t, 0, 1);
    const x = ax + t * dx - px, y = ay + t * dy - py;
    return Math.sqrt(x * x + y * y);
  }
  /** |Pearson correlation| between columns i and j of rows; 0 if either barely moves. */
  function absCorr(rows, i, j) {
    let ma = 0, mb = 0;
    rows.forEach(r => { ma += r[i]; mb += r[j]; });
    ma /= rows.length; mb /= rows.length;
    let cov = 0, va = 0, vb = 0;
    rows.forEach(r => { const a = r[i] - ma, b = r[j] - mb; cov += a * b; va += a * a; vb += b * b; });
    if (va / rows.length < 0.002 || vb / rows.length < 0.00005) return 0;
    return Math.abs(cov / Math.sqrt(va * vb));
  }
  function angleLerp(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  // ---------------------------------------------------------------- prey
  const KINDS = {
    mouse: {
      size: 1, speed: 400, turn: 7, pauseChance: 0.55, pause: [0.25, 1.6], hop: [120, 0.55],
      exitChance: 0.18, sound: 'rustle', soundEvery: [1.5, 4]
    },
    beetle: {
      size: 0.78, speed: 270, turn: 12, pauseChance: 0.5, pause: [0.1, 0.9], hop: [60, 0.35],
      exitChance: 0.12, sound: 'click', soundEvery: [1.2, 3]
    },
    moth: {
      size: 0.95, speed: 250, turn: 2.6, pauseChance: 0.2, pause: [0.6, 1.6], hop: [160, 0.9],
      exitChance: 0.15, sound: 'flutter', soundEvery: [2, 5]
    }
  };

  class Prey {
    constructor(quiet, slot) {
      this.quiet = !!quiet;
      this.slot = slot || 0;
      this.pickTraits();
      this.state = 'hidden';
      this.timer = rand(0.2, 1.2);
      this.x = -100; this.y = -100; this.vx = 0; this.vy = 0;
      this.angle = 0;
      this.phase = Math.random() * 10;
      this.dash = 0;
      this.targetAge = 0;
      this.soundTimer = rand(1, 3);
      this.caughtT = 0;
    }

    pickTraits() {
      // Smart mode lets the learning brain decide; otherwise use the chosen prey type.
      const smart = settings.prey === 'smart' && !this.quiet;
      let fixed = settings.prey;
      if (fixed === 'mix' || fixed === 'smart') fixed = ['mouse', 'beetle', 'moth'][(this.slot + ((Math.random() * 3) | 0)) % 3];
      this.cfg = Brain.choose(smart, fixed);
      this.kind = this.cfg.kind;
      this.k = KINDS[this.kind];
      this.r = BASE * this.k.size * this.cfg.sizeMul;
      this.engage = 0;
      this.visibleT = 0;
      this.watchT = 0;
      this.follow = [];
      this.maxLife = rand(7, 14);
      this.done = false;
      // Golden prey: the one that always means a real treat.
      this.golden = !this.quiet && game.mode === 'play' && game.goldenDue && !game.prey.some(q => q !== this && q.golden && q.state !== 'hidden');
      if (this.golden) {
        game.goldenDue = false;
        this.maxLife = 25;
        this.r *= 1.15;
        this.trailT = 0;
      }
    }

    /** Tell the brain how interesting this prey was. Called once per appearance. */
    finish(reward) {
      if (this.done || this.quiet) return;
      this.done = true;
      if (this.golden) return; // golden prey is tuned to be easy, so it would skew the learning
      const r = Math.max(reward || 0, this.engage, this.watchScore());
      // Only learn from "ignored" prey when the cat is around to see it.
      if (r <= 0 && !catAround()) return;
      if (r <= 0 && this.visibleT < 1.5) return;
      if (settings.theme === 'smart') { this.cfg.palette = palette; this.cfg.variety = game.variety; }
      Brain.record(this.cfg, r);
    }

    spawn() {
      this.pickTraits();
      const m = this.r * 3;
      const edge = (Math.random() * 4) | 0;
      if (edge === 0) { this.x = rand(0, W); this.y = -m; }
      else if (edge === 1) { this.x = W + m; this.y = rand(0, H); }
      else if (edge === 2) { this.x = rand(0, W); this.y = H + m; }
      else { this.x = -m; this.y = rand(0, H); }
      this.vx = 0; this.vy = 0;
      this.newTarget(false);
      this.angle = Math.atan2(this.ty - this.y, this.tx - this.x);
      this.state = 'run';
      this.dash = 0.5; // enter with a burst
      this.soundTimer = rand(0.1, 0.8);
    }

    newTarget(allowExit) {
      const pad = this.r * 2.5;
      this.targetAge = 0;
      this.exiting = false;
      // Each appearance is short, so the game gets to try different prey often.
      const tired = allowExit && this.visibleT > this.maxLife;
      if (tired || (allowExit && !this.golden && Math.random() < this.k.exitChance)) {
        // Run off an edge, then come back somewhere else a moment later.
        const m = this.r * 4;
        const edge = (Math.random() * 4) | 0;
        this.tx = edge === 0 ? -m : edge === 1 ? W + m : rand(0, W);
        this.ty = edge === 2 ? -m : edge === 3 ? H + m : rand(0, H);
        if (edge <= 1) this.ty = rand(pad, H - pad);
        else this.tx = rand(pad, W - pad);
        this.exiting = true;
        return;
      }
      if (this.kind === 'beetle' && this.state !== 'hidden') {
        // Beetles make short scuttles from where they are.
        const a = Math.random() * Math.PI * 2;
        const d = rand(80, 260);
        this.tx = clamp(this.x + Math.cos(a) * d, pad, W - pad);
        this.ty = clamp(this.y + Math.sin(a) * d, pad, H - pad);
        return;
      }
      this.tx = rand(pad, Math.max(pad + 1, W - pad));
      this.ty = rand(pad + 40, Math.max(pad + 41, H - pad));
    }

    /** After a touch: shy cats get prey that comes closer; confident cats get prey that flees. */
    react(fx, fy) {
      if (Math.random() < easeNow() * 0.9 + 0.1) this.flee(fx, fy);
      else this.approach(fx, fy);
    }

    approach(fx, fy) {
      if (this.state !== 'run' && this.state !== 'pause') return;
      const dx = this.x - fx, dy = this.y - fy;
      const d = Math.hypot(dx, dy) || 1;
      if (d > 600) return;
      // Stop a short way from the paw and twitch there: "come and get me".
      const stop = rand(90, 160);
      if (d < stop) { this.state = 'pause'; this.timer = rand(0.8, 1.6); return; }
      const pad = this.r * 2;
      this.tx = clamp(fx + (dx / d) * stop, pad, W - pad);
      this.ty = clamp(fy + (dy / d) * stop, pad, H - pad);
      this.exiting = false;
      this.targetAge = 0;
      this.state = 'run';
      this.dash = 0;
    }

    flee(fx, fy) {
      if (this.state !== 'run' && this.state !== 'pause') return;
      const dx = this.x - fx, dy = this.y - fy;
      const d = Math.hypot(dx, dy) || 1;
      if (d > 240) return;
      const pad = this.r * 2;
      const dist = rand(220, 380);
      this.tx = clamp(this.x + (dx / d) * dist + rand(-80, 80), pad, W - pad);
      this.ty = clamp(this.y + (dy / d) * dist + rand(-80, 80), pad, H - pad);
      this.exiting = false;
      this.targetAge = 0;
      this.state = 'run';
      this.dash = 0.7;
    }

    /**
     * Watching counts too (needs the Cat cam): a cat in view while this prey was on
     * screen scores a little; a cat whose head visibly follows the prey scores a lot.
     */
    watchScore() {
      if (this.quiet || CatCam.status !== 'on' || this.visibleT < 1) return 0;
      const inView = Math.min(1, this.watchT / this.visibleT);
      let score = 0.25 * inView + 0.1 * CatCam.closeness();
      const f = this.follow;
      if (f.length >= 10) {
        // Does the cat's position in the camera image move along with the prey?
        // Check both axes both ways, since the iPad can be held any way round.
        let corr = 0;
        for (const i of [0, 1]) for (const j of [2, 3]) corr = Math.max(corr, absCorr(f, i, j));
        if (corr > 0.6) score = Math.max(score, 0.35 + 0.4 * (corr - 0.6) / 0.4);
      }
      return Math.min(0.75, score);
    }

    hitRadius() { return (this.r * 1.45 + 26) * (2 - easeNow()); }
    catchable() { return this.state === 'run' || this.state === 'pause'; }

    update(dt, speedMul) {
      this.phase += dt;
      if (this.state === 'hidden') {
        this.timer -= dt;
        if (this.timer <= 0) this.spawn();
        return;
      }
      if (this.state === 'caught') {
        this.caughtT += dt;
        if (this.caughtT > 0.5) { this.state = 'hidden'; this.timer = rand(0.7, 1.8); }
        return;
      }

      // Little noises while on screen.
      if (!this.quiet && this.onScreen()) {
        this.soundTimer -= dt;
        if (this.soundTimer <= 0) {
          this.soundTimer = rand(this.k.soundEvery[0], this.k.soundEvery[1]);
          if (this.kind === 'mouse' && Math.random() < 0.4) Sfx.squeak(0.18);
          else Sfx[this.k.sound]();
        }
      }

      if (this.onScreen()) {
        this.visibleT += dt;
        if (CatCam.present()) this.watchT += dt;
        if (this.golden) {
          // Leave a trail of stars and twinkle now and then, so it's unmistakable.
          this.trailT -= dt;
          if (this.trailT <= 0) {
            this.trailT = 0.06;
            particles.push({
              x: this.x + rand(-8, 8), y: this.y + rand(-8, 8), vx: rand(-20, 20), vy: rand(-20, 20), g: 0, drag: 1,
              life: 0.9, max: 0.9, size: rand(5, 10), rot: Math.random() * 6, vr: rand(-4, 4),
              color: goldenColors().trail, shape: 'star'
            });
          }
          if (Math.random() < dt * 0.8) Sfx.shimmer();
        }
      }

      const k = this.k;
      if (this.state === 'pause') {
        this.timer -= dt;
        this.vx *= Math.pow(0.0005, dt);
        this.vy *= Math.pow(0.0005, dt);
        // Mice twitch while paused, which is very enticing.
        if (this.kind === 'mouse' && Math.random() < dt * 2) this.angle += rand(-0.35, 0.35);
        if (this.timer <= 0) {
          this.state = 'run';
          this.newTarget(true);
          this.dash = Math.random() < (this.cfg.style === 'darty' ? 0.75 : 0.3) ? rand(0.2, 0.5) : 0;
        }
      } else {
        this.targetAge += dt;
        this.dash = Math.max(0, this.dash - dt);
        const dx = this.tx - this.x, dy = this.ty - this.y;
        const d = Math.hypot(dx, dy) || 1;
        let speed = k.speed * speedMul * this.cfg.paceMul * (this.dash > 0 ? 1.7 : 1) * (0.55 + 0.45 * easeNow());
        if (this.golden) speed *= 0.75; // catchable on purpose: the treat should be earnable
        if (!this.exiting) speed *= clamp(d / 90, 0.35, 1); // ease into the stop
        let dirx = dx / d, diry = dy / d;
        // Wobble: zigzag for mice, jitter for beetles, lazy loops for moths.
        const wob = this.kind === 'moth' ? Math.sin(this.phase * 3.1) * 0.9
          : this.kind === 'beetle' ? Math.sin(this.phase * 23) * 0.35
          : Math.sin(this.phase * 7) * 0.25;
        const smooth = this.cfg.style === 'smooth';
        const wb = smooth ? wob * 1.5 : wob;
        const wx = dirx - diry * wb, wy = diry + dirx * wb;
        const wl = Math.hypot(wx, wy) || 1;
        const turn = Math.min(1, k.turn * (smooth ? 0.7 : 1.2) * dt);
        this.vx += ((wx / wl) * speed - this.vx) * turn;
        this.vy += ((wy / wl) * speed - this.vy) * turn;

        if (this.exiting) {
          const m = this.r * 3.5;
          if (this.x < -m || this.x > W + m || this.y < -m || this.y > H + m) {
            this.finish(0);
            if (this.golden) { this.golden = false; goldenMissed(); }
            this.state = 'hidden';
            this.timer = rand(0.5, 2.2);
            return;
          }
        } else if (d < Math.max(18, this.r * 0.6) || this.targetAge > 4) {
          let pc = this.cfg.style === 'smooth' ? k.pauseChance * 0.35 : Math.min(0.85, k.pauseChance + 0.2);
          pc = Math.min(0.9, pc + 0.3 * (1 - easeNow())); // beginners get more pauses to pounce on
          if (Math.random() < pc) {
            this.state = 'pause';
            this.timer = rand(k.pause[0], k.pause[1]);
          } else {
            this.newTarget(true);
          }
        }
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;
      const sp = Math.hypot(this.vx, this.vy);
      if (sp > 25) this.angle = angleLerp(this.angle, Math.atan2(this.vy, this.vx), Math.min(1, dt * 14));
      this.speedNow = sp;
    }

    onScreen() { return this.x > -this.r && this.x < W + this.r && this.y > -this.r && this.y < H + this.r; }

    draw(c) {
      if (this.state === 'hidden') return;
      c.save();
      c.translate(this.x, this.y);
      let s = 1;
      if (this.state === 'caught') {
        const t = this.caughtT / 0.5;
        s = t < 0.25 ? 1 + t * 1.6 : Math.max(0, 1.4 * (1 - (t - 0.25) / 0.75));
        c.rotate(t * 6);
        c.globalAlpha = Math.max(0, 1 - t * 0.8);
      }
      if (this.golden && this.state !== 'caught') {
        const pulse = 0.5 + 0.5 * Math.sin(this.phase * 6);
        const R = this.r * (2.6 + 0.8 * pulse);
        const g = c.createRadialGradient(0, 0, this.r * 0.5, 0, 0, R);
        g.addColorStop(0, hexA(goldenColors().halo, 0.7 + 0.25 * pulse));
        g.addColorStop(1, hexA(goldenColors().halo, 0));
        c.fillStyle = g;
        c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.fill();
      }
      c.rotate(this.angle);
      c.scale(s, s);
      if (this.kind === 'mouse') drawMouse(c, this.r, this.phase, this.speedNow || 0, this.state === 'pause');
      else if (this.kind === 'beetle') drawBeetle(c, this.r, this.phase, this.speedNow || 0);
      else drawMoth(c, this.r, this.phase, this.state === 'pause');
      c.restore();
    }
  }

  // ---------------------------------------------------------------- prey art (all facing +x)
  function drawMouse(c, r, ph, speed, paused) {
    const T = theme;
    const stride = speed > 30 ? Math.sin(ph * 28) : 0;
    c.lineJoin = 'round';
    c.lineCap = 'round';

    // tail
    c.beginPath();
    c.moveTo(-0.85 * r, 0);
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      const x = -0.85 * r - t * 2.3 * r;
      const y = Math.sin(ph * (paused ? 3 : 9) + t * 4) * 0.4 * r * t;
      c.lineTo(x, y);
    }
    c.strokeStyle = T.dark; c.lineWidth = 0.26 * r; c.stroke();
    c.strokeStyle = T.body; c.lineWidth = 0.14 * r; c.stroke();

    // feet
    c.fillStyle = T.feet;
    const fo = stride * 0.22 * r;
    [[0.45, 0.55, fo], [0.45, -0.55, -fo], [-0.45, 0.58, -fo], [-0.45, -0.58, fo]].forEach(([fx, fy, o]) => {
      c.beginPath(); c.ellipse(fx * r + o, fy * r, 0.2 * r, 0.12 * r, 0, 0, Math.PI * 2); c.fill();
    });

    // body
    c.beginPath(); c.ellipse(0, 0, r, 0.64 * r, 0, 0, Math.PI * 2);
    c.fillStyle = T.body; c.fill();
    c.strokeStyle = T.dark; c.lineWidth = Math.max(2, 0.07 * r); c.stroke();
    c.beginPath(); c.ellipse(-0.15 * r, -0.2 * r, 0.5 * r, 0.22 * r, -0.1, 0, Math.PI * 2);
    c.fillStyle = T.light; c.globalAlpha *= 0.6; c.fill(); c.globalAlpha /= 0.6;

    // head with pointy snout
    c.beginPath();
    c.moveTo(0.45 * r, -0.45 * r);
    c.quadraticCurveTo(1.05 * r, -0.48 * r, 1.5 * r, 0);
    c.quadraticCurveTo(1.05 * r, 0.48 * r, 0.45 * r, 0.45 * r);
    c.quadraticCurveTo(0.3 * r, 0, 0.45 * r, -0.45 * r);
    c.fillStyle = T.body; c.fill();
    c.strokeStyle = T.dark; c.lineWidth = Math.max(2, 0.07 * r); c.stroke();

    // ears
    const twitch = paused ? Math.sin(ph * 12) * 0.05 * r : 0;
    [-1, 1].forEach(sd => {
      c.beginPath(); c.arc(0.62 * r + twitch, sd * 0.5 * r, 0.32 * r, 0, Math.PI * 2);
      c.fillStyle = T.body; c.fill();
      c.strokeStyle = T.dark; c.lineWidth = Math.max(2, 0.06 * r); c.stroke();
      c.beginPath(); c.arc(0.64 * r + twitch, sd * 0.5 * r, 0.18 * r, 0, Math.PI * 2);
      c.fillStyle = T.light; c.fill();
    });

    // eyes, nose
    c.fillStyle = T.dark;
    c.beginPath(); c.arc(1.05 * r, -0.2 * r, 0.08 * r, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(1.05 * r, 0.2 * r, 0.08 * r, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(1.5 * r, 0, 0.09 * r, 0, Math.PI * 2); c.fill();

    // whiskers
    const wt = Math.sin(ph * 20) * 0.06 * r;
    c.strokeStyle = T.dark; c.lineWidth = 1.5; c.globalAlpha *= 0.7;
    c.beginPath();
    [-1, 1].forEach(sd => {
      c.moveTo(1.4 * r, sd * 0.08 * r); c.lineTo(1.85 * r, sd * (0.42 * r + wt));
      c.moveTo(1.4 * r, sd * 0.08 * r); c.lineTo(1.9 * r, sd * (0.2 * r - wt));
    });
    c.stroke();
    c.globalAlpha /= 0.7;
  }

  function drawBeetle(c, r, ph, speed) {
    const T = theme;
    const g = speed > 20 ? Math.sin(ph * 40) : 0;
    c.lineCap = 'round';
    // legs (in a contrasting tone so they show on every background)
    c.strokeStyle = T.feet; c.lineWidth = Math.max(2, 0.12 * r);
    c.beginPath();
    [-0.45, 0, 0.45].forEach((lx, i) => {
      const o = (i % 2 ? g : -g) * 0.25 * r;
      [-1, 1].forEach(sd => {
        c.moveTo(lx * r, sd * 0.5 * r);
        c.lineTo(lx * r + 0.25 * r + o * sd, sd * 0.95 * r);
        c.lineTo(lx * r + 0.05 * r + o * sd, sd * 1.2 * r);
      });
    });
    // antennae
    c.moveTo(1.05 * r, -0.15 * r); c.quadraticCurveTo(1.5 * r, -0.3 * r, 1.65 * r, -0.65 * r + g * 0.05 * r);
    c.moveTo(1.05 * r, 0.15 * r); c.quadraticCurveTo(1.5 * r, 0.3 * r, 1.65 * r, 0.65 * r - g * 0.05 * r);
    c.stroke();
    // head
    c.beginPath(); c.arc(0.85 * r, 0, 0.36 * r, 0, Math.PI * 2); c.fillStyle = T.feet; c.fill();
    c.strokeStyle = T.dark; c.lineWidth = 2; c.stroke();
    // shell
    c.beginPath(); c.ellipse(0, 0, 0.9 * r, 0.72 * r, 0, 0, Math.PI * 2);
    c.fillStyle = T.body; c.fill();
    c.strokeStyle = T.dark; c.lineWidth = Math.max(2, 0.08 * r); c.stroke();
    c.beginPath(); c.moveTo(0.75 * r, 0); c.lineTo(-0.9 * r, 0); c.stroke();
    // spots
    c.fillStyle = T.dark;
    [[0.25, 0.35], [-0.35, 0.3], [0.25, -0.35], [-0.35, -0.3]].forEach(([sx, sy]) => {
      c.beginPath(); c.arc(sx * r, sy * r, 0.12 * r, 0, Math.PI * 2); c.fill();
    });
    c.beginPath(); c.ellipse(0.1 * r, -0.4 * r, 0.3 * r, 0.1 * r, 0, 0, Math.PI * 2);
    c.fillStyle = T.light; c.fill();
  }

  function drawMoth(c, r, ph, resting) {
    const T = theme;
    const flap = resting ? 0.85 + Math.sin(ph * 2) * 0.1 : 0.25 + Math.abs(Math.sin(ph * 13)) * 0.75;
    [-1, 1].forEach(sd => {
      c.save();
      c.scale(1, sd * flap);
      // fore wing
      c.beginPath();
      c.moveTo(0.3 * r, 0.05 * r);
      c.bezierCurveTo(0.9 * r, 0.6 * r, 0.9 * r, 1.4 * r, 0.1 * r, 1.45 * r);
      c.bezierCurveTo(-0.3 * r, 1.2 * r, -0.2 * r, 0.4 * r, -0.05 * r, 0.05 * r);
      c.closePath();
      c.fillStyle = T.body; c.fill();
      c.strokeStyle = T.dark; c.lineWidth = Math.max(2, 0.06 * r); c.stroke();
      // hind wing
      c.beginPath();
      c.moveTo(-0.1 * r, 0.05 * r);
      c.bezierCurveTo(-0.3 * r, 0.6 * r, -0.9 * r, 1.0 * r, -0.95 * r, 0.6 * r);
      c.bezierCurveTo(-1.0 * r, 0.25 * r, -0.5 * r, 0.05 * r, -0.1 * r, 0.05 * r);
      c.fillStyle = T.wing2; c.fill();
      c.stroke();
      // eye spot
      c.beginPath(); c.arc(0.3 * r, 0.85 * r, 0.2 * r, 0, Math.PI * 2); c.fillStyle = T.dark; c.fill();
      c.beginPath(); c.arc(0.3 * r, 0.85 * r, 0.08 * r, 0, Math.PI * 2); c.fillStyle = T.light; c.fill();
      c.restore();
    });
    // body
    c.beginPath(); c.ellipse(0, 0, 0.6 * r, 0.16 * r, 0, 0, Math.PI * 2); c.fillStyle = T.feet; c.fill();
    c.strokeStyle = T.dark; c.lineWidth = 2; c.stroke();
    c.strokeStyle = T.feet; c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(0.55 * r, -0.05 * r); c.quadraticCurveTo(0.9 * r, -0.1 * r, 1.05 * r, -0.4 * r);
    c.moveTo(0.55 * r, 0.05 * r); c.quadraticCurveTo(0.9 * r, 0.1 * r, 1.05 * r, 0.4 * r);
    c.stroke();
  }

  // ---------------------------------------------------------------- effects
  const particles = [];
  const ripples = [];
  const glows = [];

  function star(c, R) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 ? R * 0.45 : R;
      c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    c.closePath();
  }

  function burst(x, y, big) {
    const n = big ? 46 : 24;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(180, big ? 720 : 480);
      particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        g: 260, drag: 1.6, life: rand(0.7, 1.3), max: 1.3,
        size: rand(8, big ? 22 : 15), rot: Math.random() * 6, vr: rand(-8, 8),
        color: pick(theme.sparks), shape: Math.random() < 0.65 ? 'star' : 'dot'
      });
    }
    ripples.push({ x, y, r: 10, vr: 650, life: 0.6, max: 0.6, w: 10, color: theme.sparks[0] });
    ripples.push({ x, y, r: 10, vr: 420, life: 0.75, max: 0.75, w: 6, color: theme.sparks[2] });
    glows.push({ x, y, life: 0.45, max: 0.45, R: Math.max(W, H) * 0.45 });
    particles.push({ // one big spinning star
      x, y, vx: 0, vy: -60, g: 0, drag: 0, life: 0.8, max: 0.8,
      size: BASE * 1.6, rot: 0, vr: 5, color: theme.sparks[0], shape: 'bigstar'
    });
  }

  function touchRipple(x, y) {
    ripples.push({ x, y, r: 6, vr: 260, life: 0.35, max: 0.35, w: 4, color: `rgba(${theme.trail}, 0.9)` });
  }

  // Every touch gets a little reward, bigger for beginners, so touching the screen feels good.
  function touchReward(x, y) {
    const shy = 1 - easeNow();
    const n = Math.round(6 + 14 * shy);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(80, 220 + 200 * shy);
      particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 120, drag: 2.2,
        life: rand(0.4, 0.8), max: 0.8, size: rand(6, 10 + 6 * shy), rot: Math.random() * 6, vr: rand(-6, 6),
        color: pick(theme.sparks), shape: 'star'
      });
    }
    ripples.push({ x, y, r: 8, vr: 380, life: 0.5, max: 0.5, w: 6, color: theme.sparks[0] });
    Sfx.chirp(0.12 + 0.18 * shy);
  }

  function updateEffects(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vx -= p.vx * p.drag * dt; p.vy -= p.vy * p.drag * dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.life -= dt; r.r += r.vr * dt;
      if (r.life <= 0) ripples.splice(i, 1);
    }
    for (let i = glows.length - 1; i >= 0; i--) {
      glows[i].life -= dt;
      if (glows[i].life <= 0) glows.splice(i, 1);
    }
  }

  function drawEffects(c) {
    glows.forEach(g => {
      const a = (g.life / g.max) * 0.45;
      const grad = c.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.R);
      grad.addColorStop(0, hexA(theme.sparks[0], a));
      grad.addColorStop(1, hexA(theme.sparks[0], 0));
      c.fillStyle = grad;
      c.fillRect(0, 0, W, H);
    });
    ripples.forEach(r => {
      c.globalAlpha = Math.max(0, r.life / r.max);
      c.beginPath(); c.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      c.strokeStyle = r.color; c.lineWidth = r.w; c.stroke();
    });
    particles.forEach(p => {
      const a = Math.min(1, p.life / (p.max * 0.5));
      c.globalAlpha = a;
      c.save();
      c.translate(p.x, p.y); c.rotate(p.rot);
      if (p.shape === 'dot') {
        c.beginPath(); c.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
        c.fillStyle = p.color; c.fill();
      } else {
        const R = p.shape === 'bigstar' ? p.size * (1 + (1 - p.life / p.max) * 0.8) : p.size;
        star(c, R);
        c.fillStyle = p.color; c.fill();
        c.strokeStyle = theme.dark; c.lineWidth = p.shape === 'bigstar' ? 4 : 2; c.stroke();
      }
      c.restore();
    });
    c.globalAlpha = 1;
  }

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  // ---------------------------------------------------------------- touch input
  const pointers = new Map();

  function tryCatchSegment(ax, ay, bx, by) {
    let caughtAny = false;
    for (const p of game.prey) {
      if (!p.catchable()) continue;
      if (distToSegment(p.x, p.y, ax, ay, bx, by) <= p.hitRadius()) {
        onCatch(p);
        caughtAny = true;
      }
    }
    return caughtAny;
  }

  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (game.mode !== 'play') return;
    Sfx.resume();
    const x = e.clientX, y = e.clientY;
    pointers.set(e.pointerId, { x, y, trail: [{ x, y, t: game.time }] });
    touchRipple(x, y);
    game.lastTouch = game.time;
    bumpEase(0.008);
    if (!tryCatchSegment(x, y, x, y)) {
      touchReward(x, y);
      game.prey.forEach(p => {
        if (!p.catchable()) return;
        const d = Math.hypot(p.x - x, p.y - y);
        // Any touch counts, including gentle nose boops: the closer, the more it counts.
        if (d < p.hitRadius() * 2.6) p.engage = Math.max(p.engage, 0.6);   // near miss
        else if (d < 450) p.engage = Math.max(p.engage, 0.35);             // touched nearby
        else p.engage = Math.max(p.engage, 0.15);                          // touched the screen at all
        p.react(x, y);
      });
    }
  }, { passive: false });

  canvas.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (!p || game.mode !== 'play') return;
    const x = e.clientX, y = e.clientY;
    game.lastTouch = game.time;
    if (!tryCatchSegment(p.x, p.y, x, y)) { // swipes catch too, Fruit Ninja style
      game.prey.forEach(q => {
        if (q.catchable() && distToSegment(q.x, q.y, p.x, p.y, x, y) < q.hitRadius() * 2) q.engage = Math.max(q.engage, 0.45);
      });
    }
    p.x = x; p.y = y;
    p.trail.push({ x, y, t: game.time });
  });

  function endPointer(e) { pointers.delete(e.pointerId); }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', endPointer);

  function drawTrails(c) {
    const now = game.time;
    for (let i = trails.length - 1; i >= 0; i--) {
      const trail = trails[i];
      while (trail.length && now - trail[0].t > 0.18) trail.shift();
      if (!trail.length) { trails.splice(i, 1); continue; }
      if (trail.length < 2) continue;
      for (let j = 1; j < trail.length; j++) {
        const a = 1 - (now - trail[j].t) / 0.18;
        c.strokeStyle = `rgba(${theme.trail}, ${a * 0.85})`;
        c.lineWidth = 4 + a * 14;
        c.lineCap = 'round';
        c.beginPath(); c.moveTo(trail[j - 1].x, trail[j - 1].y); c.lineTo(trail[j].x, trail[j].y); c.stroke();
      }
    }
  }
  // Trails outlive the pointer briefly so the swipe fades out nicely.
  const trails = [];
  canvas.addEventListener('pointerdown', e => {
    const p = pointers.get(e.pointerId);
    if (p) trails.push(p.trail);
  });

  // ---------------------------------------------------------------- game state
  const game = {
    mode: 'home',     // home | play | pause
    prey: [],
    time: 0,
    catches: 0,
    playTime: 0,
    celebrate: 0,
    lastTouch: 0,
    goldens: 0,
    goldenDue: false,
    nextGolden: Infinity,
    lastHunt: false,
    lastLure: 0,
    catSeenTime: 0,
    roundT: 0,
    nextSwitch: 20,
    variety: null
  };

  function makePrey(quiet) {
    const n = quiet ? 1 : parseInt(settings.count, 10) || 2;
    game.prey = [];
    for (let i = 0; i < n; i++) {
      const p = new Prey(quiet, i);
      p.timer = 0.3 + i * 1.2;
      game.prey.push(p);
    }
  }

  const el = id => document.getElementById(id);
  const ui = {
    home: el('home'), pause: el('pause'), hud: el('hud'), treat: el('treat'),
    catchCount: el('catchCount'), allTime: el('allTime'), treatTitle: el('treatTitle'), treatSub: el('treatSub'),
    pauseTitle: el('pauseTitle'), pauseNote: el('pauseNote'), resume: el('resume'), goldenCount: el('goldenCount'),
    sessionCatches: el('sessionCatches'), sessionTime: el('sessionTime'),
    hold: el('hold'), holdRing: el('holdRing'),
    seenLine: el('seenLine'), seenTime: el('seenTime'), camDot: el('camDot'),
    camBox: el('camBox'), camCanvas: el('camCanvas'), camStatus: el('camStatus'),
    likesBody: el('likesBody')
  };

  function mmss(sec) {
    const s = Math.floor(sec);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function catAround() {
    return game.time - game.lastTouch < 20 || CatCam.present();
  }

  // When the cat seems to have wandered off, make some noise to lure it back.
  function updateLure() {
    // Cat stopped touching for a minute: make the game a bit easier again.
    if (game.time - game.lastTouch > 60 && game.time - (game.lastEaseDrop || 0) > 60) {
      game.lastEaseDrop = game.time;
      bumpEase(-0.05);
    }
    const camOn = CatCam.status === 'on';
    const away = camOn ? CatCam.absentFor() : game.time - game.lastTouch;
    if (away < (camOn ? 12 : 35) || game.celebrate > 0 || game.time - game.lastLure < 7) return;
    game.lastLure = game.time;
    const visible = game.prey.filter(p => p.catchable() && p.onScreen());
    if (visible.length) {
      const p = pick(visible);
      p.newTarget(false);
      p.state = 'run';
      p.dash = 0.9;
      Sfx.squeak(0.45);
    } else {
      const p = game.prey.find(q => q.state === 'hidden');
      if (p) p.timer = 0;
      Sfx.rustle(0.25);
    }
  }

  function easeHtml() {
    const pct = Math.round(ease * 100);
    const label = ease < 0.3 ? 'Beginner: slow prey, big catch zones, prey comes closer'
      : ease < 0.7 ? 'Getting brave: prey is speeding up' : 'Confident hunter: full game';
    return `<div class="like-group"><h3>Touch confidence</h3><div class="like-row"><span>${label}</span><div class="like-bar"><span style="width:${pct}%"></span></div><span class="like-n">${pct}%</span></div></div>`;
  }

  // ---- "What your cat likes" panel ----
  function renderLikes() {
    const sum = Brain.summary();
    if (!sum.observations) {
      ui.likesBody.innerHTML = '<p class="hint">Nothing learned yet. Play a few rounds in Smart mode.</p>' + easeHtml();
      return;
    }
    let html = `<p class="hint">Based on ${sum.observations} prey your cat saw.</p>` + easeHtml();
    sum.dims.forEach(g => {
      html += `<div class="like-group"><h3>${g.title}</h3>`;
      g.rows.forEach(r => {
        html += `<div class="like-row"><span>${r.label}</span><div class="like-bar"><span style="width:${Math.round(r.score * 100)}%"></span></div><span class="like-n">${r.n}×</span></div>`;
      });
      html += '</div>';
    });
    ui.likesBody.innerHTML = html;
  }
  el('resetBrain').addEventListener('click', () => {
    if (confirm('Forget everything the game learned about your cat?')) { Brain.reset(); renderLikes(); }
  });
  el('likes').addEventListener('toggle', renderLikes);

  // ---- Cat cam UI ----
  const camCtx = ui.camCanvas.getContext('2d');
  CatCam.onChange(cam => {
    // Record where the cat is vs where each prey is, to see if her head follows it.
    if (game.mode === 'play' && cam.present() && cam.box) {
      const cx = cam.box.x + cam.box.w / 2, cy = cam.box.y + cam.box.h / 2;
      game.prey.forEach(p => {
        if (!p.catchable() || !p.onScreen() || !p.follow) return;
        p.follow.push([p.x / W, p.y / H, cx, cy]);
      });
    }
    ui.camBox.hidden = cam.status === 'off';
    ui.camDot.hidden = cam.status !== 'on';
    ui.camDot.classList.toggle('seen', cam.present());
    ui.camStatus.textContent =
      cam.status === 'loading' ? 'Starting the camera and loading the cat detector…'
      : cam.status === 'error' ? cam.error
      : cam.status === 'on' ? (cam.present() ? `Cat spotted (${Math.round((cam.box ? cam.box.score : 0) * 100)}% sure)` : 'Looking for a cat…')
      : '';
    if (cam.status === 'error') {
      settings.cam = '0'; save(STORE_KEY, settings);
      document.querySelectorAll('[data-setting="cam"] button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === '0')));
      ui.camBox.hidden = false;
    }
  });
  function drawCamPreview() {
    if (ui.camBox.hidden || CatCam.status !== 'on' || !CatCam.video) return;
    const cw = ui.camCanvas.width, ch = ui.camCanvas.height;
    camCtx.save();
    camCtx.translate(cw, 0); camCtx.scale(-1, 1); // mirror, like a selfie
    camCtx.drawImage(CatCam.video, 0, 0, cw, ch);
    const b = CatCam.present() && CatCam.box;
    if (b) {
      camCtx.strokeStyle = '#ffd60a'; camCtx.lineWidth = 4;
      camCtx.strokeRect(b.x * cw, b.y * ch, b.w * cw, b.h * ch);
    }
    camCtx.restore();
  }

  function onCatch(p) {
    bumpEase(0.03);
    p.finish(1);
    p.state = 'caught';
    p.caughtT = 0;
    burst(p.x, p.y, true);
    Sfx.caught();
    game.catches++;
    allTime++;
    save(TOTAL_KEY, allTime);
    ui.catchCount.textContent = game.catches;
    if (p.golden) {
      p.golden = false;
      // The marker: a unique bell the instant the golden prey is caught, like a clicker.
      // Paired with a treat every single time, it bridges the seconds until the treat arrives.
      Sfx.treatBell();
      game.goldens++;
      scheduleGolden();
      setTimeout(() => startCelebration(game.lastHunt), 250);
    }
  }

  // ---- Golden prey schedule ----
  // Appears at unpredictable times (a variable interval around the chosen average).
  function scheduleGolden(soon) {
    const avg = parseInt(settings.golden, 10) || 0;
    game.goldenDue = false;
    if (!avg) { game.nextGolden = Infinity; return; }
    game.nextGolden = game.playTime + (soon ? rand(8, 15) : rand(avg * 0.5, avg * 1.5));
  }
  function goldenMissed() {
    // Not caught in time: try again soon, so the treat stays within reach.
    if (game.lastHunt) game.goldenDue = true;
    else scheduleGolden(true);
  }
  function updateGolden() {
    if (game.celebrate > 0 || game.goldenDue) return;
    const limit = (parseInt(settings.session, 10) || 0) * 60;
    if (limit && !game.lastHunt && game.playTime >= limit) {
      // Time's up: finish the way a real hunt ends, with a catch and then food.
      game.lastHunt = true;
      game.goldenDue = true;
    } else if (game.playTime >= game.nextGolden) {
      game.goldenDue = true;
    }
    if (game.goldenDue) {
      const p = game.prey.find(q => q.state === 'hidden');
      if (p) p.timer = Math.min(p.timer, 0.3);
    }
  }
  function goldenColors() {
    // On the yellow background, the special glow is white/blue instead of gold.
    return palette === 'sky' ? { halo: '#ffffff', trail: '#1440ff' } : { halo: '#ffd60a', trail: '#fff2a8' };
  }

  function startCelebration(final) {
    if (game.mode !== 'play') return;
    game.celebrate = final ? 6 : 5;
    game.final = !!final;
    game.fireworkTimer = 0;
    ui.treatTitle.textContent = final ? 'Great hunt! Treat time' : 'Treat now!';
    ui.treatSub.textContent = final
      ? 'Session done. Give a treat or a small meal now. Eating after the catch is how a real hunt ends.'
      : 'Your cat caught the golden one. Give a treat right away, within a few seconds.';
    ui.treat.hidden = false;
    // Restart the banner animation.
    ui.treat.style.animation = 'none'; void ui.treat.offsetWidth; ui.treat.style.animation = '';
    // Prey takes a break so the human can hand over the treat.
    game.prey.forEach(p => {
      if (p.state !== 'caught') { p.finish(0); p.state = 'hidden'; }
      p.timer = game.celebrate + rand(0.3, 1.5);
    });
  }

  function updateCelebration(dt) {
    if (game.celebrate <= 0) return;
    game.celebrate -= dt;
    game.fireworkTimer -= dt;
    if (game.fireworkTimer <= 0 && game.celebrate > 1.2) {
      game.fireworkTimer = 0.35;
      const x = rand(W * 0.15, W * 0.85), y = rand(H * 0.3, H * 0.85);
      burst(x, y, false);
    }
    // Gentle star rain.
    if (Math.random() < dt * 30 && game.celebrate > 1) {
      particles.push({
        x: rand(0, W), y: -20, vx: rand(-40, 40), vy: rand(150, 320), g: 60, drag: 0,
        life: 3, max: 3, size: rand(10, 20), rot: Math.random() * 6, vr: rand(-4, 4),
        color: pick(theme.sparks), shape: 'star'
      });
    }
    if (game.celebrate <= 0) {
      ui.treat.hidden = true;
      if (game.final) endSession(); else newRound();
    }
  }

  // ---------------------------------------------------------------- screens
  let wakeLock = null;
  async function keepAwake() {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch (e) { /* not supported or denied */ }
  }
  function releaseWake() { try { wakeLock && wakeLock.release(); } catch (e) { } wakeLock = null; }

  const isStandalone = () => window.navigator.standalone || window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const FS_HELP = 'This browser can\'t go fullscreen from a web page. Tap Share → Add to Home Screen, then open iPad Cats from your home screen. It always opens fullscreen from there.';

  /** Returns false when the browser has no fullscreen support for web pages. */
  function enterFullscreen() {
    if (isFullscreen() || isStandalone()) return true;
    const d = document.documentElement;
    const req = d.requestFullscreen || d.webkitRequestFullscreen || d.webkitRequestFullScreen;
    if (!req) return false;
    try {
      const r = req.call(d, { navigationUI: 'hide' });
      if (r && r.catch) r.catch(() => showHint(FS_HELP));
    } catch (e) { return false; }
    return true;
  }
  function exitFullscreen() {
    const ex = document.exitFullscreen || document.webkitExitFullscreen;
    if (ex) { try { const r = ex.call(document); if (r && r.catch) r.catch(() => { }); } catch (e) { } }
  }
  function showHint(text) {
    [el('homeHint'), el('pauseHint')].forEach(h => { h.textContent = text; h.hidden = !text; });
  }
  function syncFsButtons() {
    const fs = isFullscreen();
    document.querySelectorAll('.fs-btn').forEach(b => {
      b.textContent = fs ? '⛶ Exit fullscreen' : '⛶ Fullscreen';
      b.hidden = isStandalone();
    });
  }
  document.querySelectorAll('.fs-btn').forEach(b => b.addEventListener('click', () => {
    if (isFullscreen()) { exitFullscreen(); return; }
    showHint('');
    if (!enterFullscreen()) showHint(FS_HELP);
  }));
  document.addEventListener('fullscreenchange', syncFsButtons);
  document.addEventListener('webkitfullscreenchange', syncFsButtons);
  syncFsButtons();

  el('testSound').addEventListener('click', () => {
    const was = Sfx.enabled;
    Sfx.enabled = true;
    Sfx.unlock();
    setTimeout(() => { Sfx.caught(); Sfx.enabled = was || settings.sound === '1'; }, 60);
    showHint(settings.sound === '1' ? 'You should hear a squeak and a sparkle. Nothing? Check the volume and Silent mode in Control Center.' : 'Sound is set to Off below, so the game itself will be quiet.');
  });

  function startGame() {
    Sfx.enabled = settings.sound === '1';
    Sfx.unlock();
    enterFullscreen();
    keepAwake();
    applyTheme();
    if (settings.cam === '1') CatCam.start();
    game.catches = 0;
    game.playTime = 0;
    game.catSeenTime = 0;
    game.lastTouch = game.time;
    game.lastLure = game.time;
    game.celebrate = 0;
    game.goldens = 0;
    game.lastHunt = false;
    game.final = false;
    scheduleGolden();
    if (parseInt(settings.golden, 10)) game.nextGolden = Math.min(game.nextGolden, rand(20, 40)); // an early first one
    ui.catchCount.textContent = '0';
    particles.length = 0; ripples.length = 0; glows.length = 0;
    makePrey(false);
    newRound();
    game.mode = 'play';
    ui.home.hidden = true;
    ui.pause.hidden = true;
    ui.hud.hidden = false;
    ui.treat.hidden = true;
  }

  function endSession() {
    game.mode = 'play';
    pauseGame(true);
  }

  function pauseGame(done) {
    if (game.mode !== 'play') return;
    game.mode = 'pause';
    ui.pauseTitle.textContent = done === true ? 'Good hunt! 🐾' : 'Paused';
    ui.pauseNote.hidden = done !== true;
    ui.resume.textContent = done === true ? 'Play another round' : 'Resume';
    game.sessionDone = done === true;
    ui.goldenCount.textContent = game.goldens;
    ui.sessionCatches.textContent = game.catches;
    const s = Math.floor(game.playTime);
    ui.sessionTime.textContent = mmss(game.playTime);
    ui.seenLine.hidden = CatCam.status !== 'on';
    ui.seenTime.textContent = mmss(game.catSeenTime);
    ui.pause.hidden = false;
    ui.hud.hidden = true;
    ui.treat.hidden = true;
    pointers.clear();
  }

  function resumeGame() {
    if (game.sessionDone) { game.sessionDone = false; startGame(); return; }
    Sfx.unlock();
    keepAwake();
    game.mode = 'play';
    ui.pause.hidden = true;
    ui.hud.hidden = false;
    if (game.celebrate > 0) ui.treat.hidden = false;
  }

  function goHome() {
    game.mode = 'home';
    ui.pause.hidden = true;
    ui.hud.hidden = true;
    ui.treat.hidden = true;
    ui.home.hidden = false;
    ui.allTime.textContent = allTime;
    renderLikes();
    releaseWake();
    makePrey(true);
  }

  el('play').addEventListener('click', startGame);
  el('resume').addEventListener('click', resumeGame);
  el('quit').addEventListener('click', goHome);

  // Hold-to-pause: a steady 2 second press. Paw taps and swipes won't do it.
  const HOLD_MS = 2000;
  let holdStart = 0, holdId = null;
  ui.hold.addEventListener('pointerdown', e => {
    e.preventDefault();
    holdStart = performance.now();
    holdId = e.pointerId;
    try { ui.hold.setPointerCapture(e.pointerId); } catch (err) { }
  });
  function cancelHold(e) {
    if (e && holdId !== null && e.pointerId !== holdId) return;
    holdStart = 0; holdId = null;
    ui.holdRing.style.strokeDashoffset = 119.4;
  }
  ui.hold.addEventListener('pointerup', cancelHold);
  ui.hold.addEventListener('pointercancel', cancelHold);
  ui.hold.addEventListener('pointermove', e => {
    // Sliding off the button (like a swiping paw) cancels the hold.
    if (e.pointerId !== holdId) return;
    const r = ui.hold.getBoundingClientRect();
    const m = 20;
    if (e.clientX < r.left - m || e.clientX > r.right + m || e.clientY < r.top - m || e.clientY > r.bottom + m) cancelHold(e);
  });
  function updateHold() {
    if (!holdStart) return;
    const f = (performance.now() - holdStart) / HOLD_MS;
    ui.holdRing.style.strokeDashoffset = 119.4 * (1 - Math.min(1, f));
    if (f >= 1) { cancelHold(); pauseGame(); }
  }

  // Keyboard shortcut for desktop testing.
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' || e.key === 'p') {
      if (game.mode === 'play') pauseGame(); else if (game.mode === 'pause') resumeGame();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pauseGame();
    else if (game.mode === 'play') keepAwake();
  });

  // Block zoom, double-tap, long-press menus and rubber-band scrolling, all of which paws trigger.
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  document.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('touchmove', e => {
    if (game.mode === 'play' || !e.target.closest('.panel')) e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchstart', e => {
    if (game.mode === 'play' && e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  // ---------------------------------------------------------------- settings UI
  function applyTheme() {
    // Smart colors start from the scheme your cat likes best so far.
    setPalette(settings.theme === 'smart' ? Brain.best('palette') : settings.theme, false);
  }

  function setPalette(name, fade) {
    if (!THEMES[name]) name = 'night';
    const old = bgGrad;
    palette = name;
    theme = THEMES[name];
    document.querySelector('meta[name="theme-color"]').setAttribute('content', theme.bgBottom);
    document.body.dataset.theme = name;
    resize();
    if (fade && old) { prevGrad = old; bgFade = 1; }
  }

  // ---- Smart colors: rounds of about a minute, each with a color scheme and a
  // "steady" or "changing" style. The brain learns from how the cat plays in each.
  function newRound() {
    game.roundT = 0;
    game.nextSwitch = rand(15, 25);
    if (settings.theme !== 'smart') { game.variety = null; return; }
    game.variety = Brain.pickScene('variety');
    const next = Brain.pickScene('palette');
    if (next !== palette) setPalette(next, true);
  }

  function updateRound(dt) {
    game.roundT += dt;
    if (settings.theme !== 'smart' || game.celebrate > 0) return;
    if (game.roundT > 60) { newRound(); return; }
    if (game.variety === 'changing' && game.roundT > game.nextSwitch) {
      game.nextSwitch = game.roundT + rand(15, 25);
      setPalette(Brain.pickScene('palette', palette), true);
    }
  }

  document.querySelectorAll('.chips').forEach(group => {
    const key = group.dataset.setting;
    const buttons = group.querySelectorAll('button');
    const sync = () => buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === settings[key])));
    buttons.forEach(b => b.addEventListener('click', () => {
      settings[key] = b.dataset.value;
      save(STORE_KEY, settings);
      sync();
      if (key === 'theme') applyTheme();
      if (key === 'prey') makePrey(true);
      if (key === 'cam') { if (b.dataset.value === '1') CatCam.start(); else CatCam.stop(); }
    }));
    sync();
  });

  // ---------------------------------------------------------------- main loop
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    updateHold();
    CatCam.active = game.mode === 'play' || (game.mode === 'home' && !ui.camBox.hidden);
    drawCamPreview();

    if (game.mode !== 'pause') {
      game.time += dt;
      const speedMul = game.mode === 'home' ? 0.8 : parseFloat(settings.speed) || 1;
      game.prey.forEach(p => p.update(dt, speedMul));
      if (game.mode === 'play') {
        game.playTime += dt;
        if (CatCam.present()) game.catSeenTime += dt;
        updateCelebration(dt);
        updateLure();
        updateRound(dt);
        updateGolden();
      }
      updateEffects(dt);
    }

    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);
    if (bgFade > 0 && prevGrad) {
      // Cross-fade to a new color scheme instead of a hard flash.
      bgFade = Math.max(0, bgFade - dt / 1.2);
      ctx.globalAlpha = bgFade;
      ctx.fillStyle = prevGrad;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    game.prey.forEach(p => p.draw(ctx));
    drawTrails(ctx);
    drawEffects(ctx);

    requestAnimationFrame(frame);
  }

  resize();
  applyTheme();
  ui.allTime.textContent = allTime;
  renderLikes();
  makePrey(true);
  requestAnimationFrame(frame);

  // Offline support. Registration fails harmlessly on file:// URLs.
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }

  window.__ipadCats = { game, settings, startGame, pauseGame }; // handy for debugging
})();
