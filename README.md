# vishaal.design

My site. Scroll through a fridge door, then walk the room. Next.js, three.js and Bun.

```sh
bun install
bun dev
```

## Changing things

- **Words and links:** `content/site.ts`. The page's HTML and the cards on the fridge both read from it.
- **Photos:** put a WebP file in `photos/`, then add it with its alt text to `content/photos.ts`. Strip the location data first.
- **Mixes:** `bun mixes` fetches the three newest Spotify playlists into `content/mixes.json`.
- **Where things sit on the fridge:** the builders in `scene/fridge.ts`. The camera's stops are in `scene/shots.ts`.
- **The room:** `scripts/room.py` runs in Blender and writes `scene/fridge.bin`, which loads first, and
  `scene/room.bin`.
- **The palette:** edit `scripts/dither.ts`, then run it with `bun scripts/dither.ts` to write `scene/dither.bin`.

## How it works

The server sends a plain page with everything on it. If the browser has JavaScript and WebGL, the fridge is drawn over
it, and the plain page stays underneath for screen readers and keyboards. If the fridge can't open, the plain page
shows.

Each frame has a pixel layer, dithered to 28 colours, and a sharp layer for photos and type. `PIXEL` in
`scene/fridge.ts` sets the size of a big pixel.

## Before pushing

```sh
bun typecheck
bun run build
```

The fonts are Pixelify Sans and Geist Pixel, both under the Open Font License (`scene/fonts/`).
