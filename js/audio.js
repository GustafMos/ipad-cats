/*
 * iPad Cats: sound effects.
 * Everything is synthesized with the Web Audio API, so there are no audio files to load.
 * Cats hear high frequencies very well, so prey sounds sit in the 2 to 8 kHz range
 * (squeaks, rustles, clicks). The treat cue is a lower bell meant for the human.
 */
(function () {
  'use strict';

  const Sfx = {
    ctx: null,
    master: null,
    noise: null,
    enabled: true,

    // iPhone/iPad treat Web Audio like a ringtone: Silent mode mutes it. Asking for a
    // "playback" audio session (and, on older iOS, keeping a silent <audio> element
    // playing) makes the game sound like a video or music app instead.
    _playbackSession() {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
      if (!this.keepAlive) {
        const rate = 8000, n = rate / 2;
        const buf = new ArrayBuffer(44 + n * 2);
        const v = new DataView(buf);
        const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
        w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
        v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true);
        v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
        const a = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
        a.loop = true;
        a.setAttribute('playsinline', '');
        a.setAttribute('x-webkit-airplay', 'deny');
        this.keepAlive = a;
      }
      const pr = this.keepAlive.play();
      if (pr && pr.catch) pr.catch(() => { });
    },

    // Must be called from a user gesture (iPad Safari only allows audio after a tap).
    unlock() {
      this._playbackSession();
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.9;
        // Gentle limiter so overlapping effects never clip.
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.ratio.value = 6;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        this.noise = this._makeNoise();
      }
      if (this.ctx.state !== 'running') this.ctx.resume();
      // Play a silent blip; this fully unlocks audio on older iOS versions.
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      g.gain.value = 0;
      o.connect(g); g.connect(this.master);
      o.start(); o.stop(this.ctx.currentTime + 0.01);
    },

    // Cheap re-check on every tap: iOS can suspend audio after a call, Siri, etc.
    resume() {
      if (!this.ctx) return;
      if (this.ctx.state !== 'running') this.ctx.resume();
      if (this.keepAlive && this.keepAlive.paused) { const pr = this.keepAlive.play(); if (pr && pr.catch) pr.catch(() => { }); }
    },

    _ready() {
      return this.enabled && this.ctx && this.ctx.state === 'running';
    },

    _makeNoise() {
      const len = this.ctx.sampleRate * 1;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return buf;
    },

    _env(gainNode, t, peak, attack, decay) {
      const g = gainNode.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(0.0001, t);
      g.exponentialRampToValueAtTime(peak, t + attack);
      g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    },

    _tone(type, freq, t, peak, attack, decay, dest) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      o.connect(g); g.connect(dest || this.master);
      this._env(g, t, peak, attack, decay);
      o.start(t); o.stop(t + attack + decay + 0.05);
      return o;
    },

    _noiseBurst(t, dur, freq, q, peak) {
      const s = this.ctx.createBufferSource();
      s.buffer = this.noise;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = q;
      const g = this.ctx.createGain();
      s.connect(f); f.connect(g); g.connect(this.master);
      this._env(g, t, peak, 0.005, dur);
      s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    },

    // A mouse squeak: fast up-down pitch chirp with vibrato.
    squeak(volume = 0.25) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime + 0.01;
      const base = 2600 + Math.random() * 1600;
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const st = t + i * (0.09 + Math.random() * 0.05);
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(base * 0.8, st);
        o.frequency.exponentialRampToValueAtTime(base * 1.45, st + 0.035);
        o.frequency.exponentialRampToValueAtTime(base * 1.05, st + 0.08);
        const lfo = this.ctx.createOscillator();
        const lg = this.ctx.createGain();
        lfo.frequency.value = 55; lg.gain.value = base * 0.04;
        lfo.connect(lg); lg.connect(o.frequency);
        o.connect(g); g.connect(this.master);
        this._env(g, st, volume, 0.008, 0.08);
        o.start(st); o.stop(st + 0.12);
        lfo.start(st); lfo.stop(st + 0.12);
      }
    },

    // Quiet scratchy rustle of little feet.
    rustle(volume = 0.12) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime + 0.01;
      const n = 3 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        this._noiseBurst(t + i * 0.035 + Math.random() * 0.02, 0.03, 4500 + Math.random() * 2500, 3, volume);
      }
    },

    // Beetle click-clicks.
    click(volume = 0.15) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime + 0.01;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this._noiseBurst(t + i * 0.05, 0.012, 6500, 8, volume);
    },

    // Soft wing flutter for moths.
    flutter(volume = 0.08) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime + 0.01;
      for (let i = 0; i < 6; i++) this._noiseBurst(t + i * 0.045, 0.03, 1800 + Math.random() * 800, 1.2, volume);
    },

    // The catch reward: a loud squeak plus a sparkly rising arpeggio.
    caught() {
      if (!this._ready()) return;
      this.squeak(0.45);
      const t = this.ctx.currentTime + 0.06;
      const notes = [1568, 2093, 2637, 3136, 4186];
      notes.forEach((f, i) => {
        this._tone('triangle', f, t + i * 0.055, 0.22, 0.005, 0.28);
        this._tone('sine', f * 2, t + i * 0.055, 0.06, 0.005, 0.18);
      });
      this._noiseBurst(t, 0.25, 7000, 0.8, 0.12);
    },

    // Reward for any touch: a soft, friendly bird-like chirp (two quick rising notes).
    chirp(volume = 0.2) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime + 0.005;
      [0, 0.07].forEach((d, i) => {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sine';
        const f = 1800 + i * 500 + Math.random() * 300;
        o.frequency.setValueAtTime(f, t + d);
        o.frequency.exponentialRampToValueAtTime(f * 1.6, t + d + 0.06);
        o.connect(g); g.connect(this.master);
        this._env(g, t + d, volume, 0.006, 0.09);
        o.start(t + d); o.stop(t + d + 0.12);
      });
    },

    // Soft twinkle that announces the golden prey.
    shimmer() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime + 0.01;
      [2637, 3136, 3951, 4699].forEach((f, i) => this._tone('sine', f, t + i * 0.045, 0.06, 0.004, 0.18));
    },

    // A miss: tiny soft tick so the touch still feels responsive.
    tap() {
      if (!this._ready()) return;
      this._noiseBurst(this.ctx.currentTime + 0.005, 0.02, 3000, 2, 0.06);
    },

    // Treat cue for the human: a two-note bell, clearly different from the game sounds.
    treatBell() {
      if (!this._ready()) return;
      const t = this.ctx.currentTime + 0.05;
      const bell = (f, st) => {
        this._tone('sine', f, st, 0.35, 0.004, 1.4);
        this._tone('sine', f * 2.76, st, 0.08, 0.004, 0.6);
        this._tone('sine', f * 5.4, st, 0.03, 0.004, 0.3);
      };
      bell(1046.5, t);
      bell(784, t + 0.32);
      bell(1046.5, t + 0.64);
    }
  };

  window.Sfx = Sfx;
})();
