// Saves the outlines of the letter magnets to scene/letters.json, so the site doesn't need a font parser.
// Run: bun add --no-save opentype.js wawoff2 && bun scripts/letters.ts
// @ts-nocheck: those two aren't installed, because this only runs when the letters or the typeface change.
import opentype from "opentype.js";
import wawoff2 from "wawoff2";

const file = Bun.file(new URL("../scene/fonts/PixelifySans-Bold.woff2", import.meta.url));
const font = opentype.parse(new Uint8Array(await wawoff2.decompress(Buffer.from(await file.arrayBuffer()))).buffer);
const letters = {};
for (const char of "VISHAL") {
  const path = font.getPath(char, 0, 0, 100);
  const { x1, y1, x2, y2 } = path.getBoundingBox();
  letters[char] = { cmds: path.commands, w: x2 - x1, h: y2 - y1, x: x1, y: y1 };
}
await Bun.write(new URL("../scene/letters.json", import.meta.url), JSON.stringify(letters));
