# 🐾 iPad Cats

A free, open-source touch game **for cats and their humans**. Play it at **https://gustafmos.github.io/ipad-cats/**

Mice, beetles and moths scurry across the screen. When your cat catches one with a paw, it pops in a burst of stars, a glow and a squeak. Every few catches the game shows a big **"Treat time!"** banner and rings a bell, so the human knows to hand over a real treat. The treat is the bonus; the catch itself is rewarding too.

## Made for cat eyes and ears

- **Cat-visible colors.** Cats are dichromats: they see blues and yellow-greens vividly and reds poorly. Every color theme is yellow or lime on blue (or blue on yellow), the strongest contrast cats can see. No reds or pinks.
- **Prey-like movement.** Stop-and-go runs, sudden darts, zigzags, twitching while paused, fleeing from near misses, and slipping off the edge to reappear somewhere else.
- **High-pitched sounds.** Squeaks, rustles and clicks in the 2 to 8 kHz range, where cats hear well. All sounds are synthesized live; there are no audio files.
- **Paw-friendly hit areas.** The touch zone is much larger than the drawn prey, and swipes catch too (Fruit-Ninja style), so a sloppy swat still counts.

## Paw-proofing

- No buttons on screen while playing except a small **hold-to-pause** button. It needs a steady 2-second press, which paws practically never do. Sliding off it cancels.
- Pinch-zoom, double-tap zoom, long-press menus and scrolling are blocked.
- The screen stays awake while playing (Wake Lock), and the game pauses if the app goes to the background.
- iPadOS can't let a web page block the Home gesture. For that, turn on **Guided Access**: Settings → Accessibility → Guided Access, then triple-click the top (or Home) button while the game is open.

## Tips

- In Safari, tap **Share → Add to Home Screen** and launch from there for true fullscreen. It also works offline after the first visit.
- Lay the iPad flat on the floor, turn up brightness and volume, and consider a screen protector.
- Keep sessions short (5 to 10 minutes) and end on a catch with a real treat or a toy they can physically catch.

## Settings

Prey type (mice, beetles, moths, mix), how many at once (1 to 3), speed (kitten/senior, normal, zoomies), treat cue frequency (every 1, 3, 5, 10 catches, or off), color theme and sound.

## Privacy

No ads, no analytics, no cookies, no network requests beyond loading the page. Settings and the all-time catch count live in your browser's local storage.

## Development

Plain HTML, CSS and JavaScript. No build step and no dependencies.

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

- `js/game.js`: prey behavior, drawing, effects, touch handling, screens
- `js/audio.js`: synthesized sound effects (Web Audio API)
- `sw.js`: offline cache

Contributions welcome! Ideas: more prey, a cat-human "button board" mode, play-session stats.

## License

[MIT](LICENSE)
