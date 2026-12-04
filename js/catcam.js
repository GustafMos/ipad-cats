/*
 * iPad Cats: Cat cam (optional, off by default).
 *
 * Uses the iPad's front camera and a small object-detection model (COCO-SSD,
 * running with TensorFlow.js) to notice whether a cat is in view. Everything runs
 * on the device: no image or video is stored or sent anywhere. The model and
 * library are bundled with the game, so nothing is fetched from third parties.
 *
 * What the game does with it:
 * - Knows whether the cat is actually around, so the learning brain only counts
 *   "ignored" prey when the cat could have seen it.
 * - Lures the cat back with squeaks and dashing prey when it wanders off.
 * - Shows the human how long the cat was in view.
 */
(function () {
  'use strict';

  const DETECT_EVERY_MS = 450;
  const PRESENT_MS = 4000;   // counts as "present" for this long after the last sighting

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });
  }

  const CatCam = {
    status: 'off',          // off | loading | on | error
    error: '',
    video: null,
    stream: null,
    model: null,
    lastSeen: 0,
    box: null,              // last cat box, normalized 0..1 {x, y, w, h, score}
    active: false,          // detection loop runs only while needed
    listeners: [],

    supported() {
      return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && window.isSecureContext;
    },

    onChange(fn) { this.listeners.push(fn); },
    _emit() { this.listeners.forEach(fn => { try { fn(this); } catch (e) { } }); },

    /** Must be called from a tap (camera permission prompt). */
    async start() {
      if (this.status === 'on' || this.status === 'loading') return;
      if (!this.supported()) {
        this.status = 'error';
        this.error = 'The camera needs Safari over https (it works on the GitHub Pages site).';
        this._emit();
        return;
      }
      this.status = 'loading';
      this.error = '';
      this._emit();
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
        if (!this.video) {
          this.video = document.createElement('video');
          this.video.setAttribute('playsinline', '');
          this.video.muted = true;
        }
        this.video.srcObject = this.stream;
        await this.video.play();
        if (!this.model) {
          if (!window.tf) await loadScript('vendor/tf.min.js');
          if (!window.cocoSsd) await loadScript('vendor/coco-ssd.min.js');
          this.model = await window.cocoSsd.load({
            base: 'lite_mobilenet_v2',
            modelUrl: new URL('models/ssdlite_mobilenet_v2/model.json', location.href).href
          });
        }
        this.status = 'on';
        this._emit();
        this._loop();
      } catch (e) {
        this.stop();
        this.status = 'error';
        this.error = e && e.name === 'NotAllowedError'
          ? 'Camera permission was denied. You can allow it in Settings → Safari → Camera.'
          : 'Cat cam could not start: ' + (e && e.message ? e.message : e);
        this._emit();
      }
    },

    stop() {
      if (this.stream) this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
      if (this.video) this.video.srcObject = null;
      this.box = null;
      this.status = 'off';
      this._emit();
    },

    async _loop() {
      if (this.status !== 'on') return;
      if (this.active && this.video && this.video.readyState >= 2) {
        try {
          const preds = await this.model.detect(this.video, 6, 0.3);
          // The model sometimes calls cats "dog" or "teddy bear" from odd angles.
          const cat = preds.find(p => p.class === 'cat')
            || preds.find(p => (p.class === 'dog' || p.class === 'teddy bear') && p.score > 0.5);
          const vw = this.video.videoWidth || 1, vh = this.video.videoHeight || 1;
          if (cat) {
            const [x, y, w, h] = cat.bbox;
            this.box = { x: x / vw, y: y / vh, w: w / vw, h: h / vh, score: cat.score, label: cat.class };
            this.lastSeen = performance.now();
          } else if (!this.present()) {
            this.box = null;
          }
          this._emit();
        } catch (e) { /* skip a frame */ }
      }
      setTimeout(() => this._loop(), DETECT_EVERY_MS);
    },

    present() { return this.status === 'on' && performance.now() - this.lastSeen < PRESENT_MS; },
    absentFor() { return this.status === 'on' ? (performance.now() - this.lastSeen) / 1000 : 0; },
    /** 0..1, how much of the camera view the cat fills (bigger = closer to the iPad). */
    closeness() { return this.present() && this.box ? Math.min(1, Math.sqrt(this.box.w * this.box.h) * 1.6) : 0; }
  };

  window.CatCam = CatCam;
})();
