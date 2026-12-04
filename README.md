# 🐾 iPad Cats

A free, open-source touch game **for cats and their humans**. Play it at **https://gustafmos.github.io/ipad-cats/**

Mice, beetles and moths scurry across the screen. Every catch pops in a burst of stars, a glow and a squeak. Now and then a **golden prey** appears: it glows, pulses and leaves a trail of stars. Catching it rings a unique bell (like a clicker), and the screen tells the human **"Treat now!"**. Sessions end on a last golden catch and a treat, the way a real hunt ends: catch, then eat.

The design follows animal-behavior research on play and learning. See **[SCIENCE.md](SCIENCE.md)** for the reasoning and sources.

## Made for cat eyes and ears

- **Cat-visible colors.** Cats are dichromats: they see blues and yellow-greens vividly and reds poorly. Every color theme is yellow or lime on blue (or blue on yellow), the strongest contrast cats can see. No reds or pinks.
- **Prey-like movement.** Stop-and-go runs, sudden darts, zigzags, twitching while paused, fleeing from near misses, and slipping off the edge to reappear somewhere else.
- **High-pitched sounds.** Squeaks, rustles and clicks in the 2 to 8 kHz range, where cats hear well. All sounds are synthesized live; there are no audio files.
- **Paw-friendly hit areas.** The touch zone is much larger than the drawn prey, and swipes catch too (Fruit-Ninja style), so a sloppy swat still counts.

## It learns what your cat likes

In **Smart** mode (the default) every prey is built from four traits: type (mouse, beetle, moth), pace, movement style (stop-and-dart or smooth) and size. When a prey leaves the screen, the game scores how interested your cat was: caught, swatted at, touched nearby (gentle nose boops count), or ignored. With the Cat cam on, *watching* counts too: a cat in view scores a little, and a cat whose head visibly follows the prey scores almost as much as a near-miss. A small learning algorithm (Thompson sampling) then shows more of what your cat chases, while still trying the other options now and then so it can notice when tastes change. Ignored prey only counts against a trait when the cat is actually around.

With **Smart colors** (also the default), play is split into rounds of about a minute. Each round gets a color scheme (yellow on blue, lime on navy, blue on yellow, white on blue) and is either steady or switches colors every 15 to 25 seconds. The game learns which schemes your cat plays best with, and whether color changes keep it more interested.

Open **🧠 What your cat likes** on the home screen to see what it has learned. It's all stored in your browser and can be reset.

## Touch training for shy cats

Lots of cats watch the screen but don't dare to touch it. With **Touch training** (on by default) every touch anywhere makes sparkles and a soft chirp, and the game starts easy: slow prey, more pauses, catch zones twice as big, and prey that sneaks *closer* to where the paw landed instead of running away. Each touch and catch builds a "touch confidence" level, and the game gradually turns into the full version. If the cat stops touching for a while, it eases off again.

## Cat cam (optional)

Turn on **Cat cam** to let the game use the iPad's front camera to tell whether a cat is in view. It runs a small object-detection model ([COCO-SSD](https://github.com/tensorflow/tfjs-models/tree/master/coco-ssd) on TensorFlow.js) entirely on the iPad: nothing is recorded, stored or uploaded, and the model is bundled with the game. The game uses it to:

- only learn from "ignored" prey when the cat was actually there,
- lure the cat back with squeaks and dashing prey when it wanders off,
- show you how long your cat was in view.

It works best with the iPad propped up so the camera can see where your cat sits.

## Paw-proofing

- No buttons on screen while playing except a small **hold-to-pause** button. It needs a steady 2-second press, which paws practically never do. Sliding off it cancels.
- Pinch-zoom, double-tap zoom, long-press menus and scrolling are blocked.
- The screen stays awake while playing (Wake Lock), and the game pauses if the app goes to the background.
- iPadOS can't let a web page block the Home gesture. For that, turn on **Guided Access**: Settings → Accessibility → Guided Access, then triple-click the top (or Home) button while the game is open.

## Tips

- Tap **⛶ Fullscreen** on the home screen. Some iPad browsers (Brave, Chrome, Firefox) can't do fullscreen for web pages; there, tap **Share → Add to Home Screen** and launch from there, which is always fullscreen and also works offline.
- **No sound?** Tap **🔊 Test sound** and check the volume. The game requests a "playback" audio session so it plays even in Silent mode, but some older iPads may still need Silent mode off.
- Lay the iPad flat on the floor, turn up brightness and volume, and consider a screen protector.
- Keep sessions short (5 to 10 minutes) and end on a catch with a real treat or a toy they can physically catch.

## Settings

Prey type (Smart, mice, beetles, moths, mix), how many at once (1 to 3), speed (kitten/senior, normal, zoomies), golden prey frequency (about every 45 s, 1.5 min, 3 min, or off), session length (5, 10, 15 min, no limit), touch training, colors, Cat cam and sound.

## Privacy

No ads, no analytics, no cookies, no network requests beyond loading the page. Settings, the all-time catch count and what the game learned live in your browser's local storage. The Cat cam never leaves the device.

## Development

Plain HTML, CSS and JavaScript. No build step and no dependencies.

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

- `js/game.js`: prey behavior, drawing, effects, touch handling, screens
- `js/audio.js`: synthesized sound effects (Web Audio API)
- `js/brain.js`: the learning engine (Thompson sampling over prey traits)
- `js/catcam.js`: optional on-device cat detection with the front camera
- `vendor/`, `models/`: TensorFlow.js, COCO-SSD and its weights (Apache-2.0, see `vendor/README.md`)
- `sw.js`: offline cache

Contributions welcome! Ideas: more prey, a cat-human "button board" mode.

## License

[MIT](LICENSE)
