// Works out how to dither every colour with the palette, and writes scene/dither.bin.
// Run: bun scripts/dither.ts
import { deflateSync } from "node:zlib";
import { COLORS as N } from "../scene/dither";

const PALETTE = [
  "#2a2233",
  "#2f6b4f",
  "#63b06a",
  "#8ccb7a",
  "#b3dda6",
  "#d2eec7",
  "#ecf8e4",
  "#c4512a",
  "#f07b3f",
  "#ff9e5e",
  "#ffbd8a",
  "#ffdcbc",
  "#e9b23c",
  "#ffd95e",
  "#ffe998",
  "#fff5cc",
  "#e8809a",
  "#ffb0c0",
  "#ffd6de",
  "#4e79c7",
  "#8fc1f0",
  "#c3e0fa",
  "#a58bd8",
  "#cdb8f0",
  "#e8ddfb",
  "#fffdf6",
  "#e4dccb",
  "#8d869c",
];

/** For every colour: the two palette colours to dither between, and how much of the second one to use. */
function tables() {
  const colors = PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
  const [WR, WG, WB] = [0.9, 1.5, 0.7]; // how much each channel counts
  // This tries 406 pairs for each of 32,768 colours so it's flat arrays and plain arithmetic.
  const count = (colors.length * (colors.length + 1)) / 2;
  const from = new Uint8Array(count),
    to = new Uint8Array(count),
    length = new Float64Array(count),
    step = new Float64Array(count * 3);
  let pair = 0;
  for (let a = 0; a < colors.length; a++)
    for (let b = a; b < colors.length; b++, pair++) {
      const [r, g, bl] = colors[b].map((v, i) => v - colors[a][i]);
      from[pair] = a;
      to[pair] = b;
      step.set([r, g, bl], pair * 3);
      length[pair] = WR * r * r + WG * g * g + WB * bl * bl;
    }
  const flat = Float64Array.from(colors.flat());
  const light = (i: number) => colors[i][0] * 0.3 + colors[i][1] * 0.59 + colors[i][2] * 0.11;
  const A = new Uint8Array(N * N * N * 4),
    B = new Uint8Array(N * N * N * 4);
  for (let o = 0; o < N * N * N; o++) {
    const r = (o % N) / (N - 1),
      g = (Math.floor(o / N) % N) / (N - 1),
      b = Math.floor(o / (N * N)) / (N - 1);
    let least = 1e9,
      best = 0,
      mix = 0;
    for (let k = 0; k < count; k++) {
      const p = from[k] * 3,
        len = length[k];
      const x = r - flat[p],
        y = g - flat[p + 1],
        z = b - flat[p + 2];
      const dx = step[k * 3],
        dy = step[k * 3 + 1],
        dz = step[k * 3 + 2];
      let t = len ? (WR * x * dx + WG * y * dy + WB * z * dz) / len : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - t * dx,
        ey = y - t * dy,
        ez = z - t * dz;
      // near misses cost a little, and so do pairs that are far apart
      const error = t * (1 - t) * len * 0.5 + WR * ex * ex + WG * ey * ey + WB * ez * ez;
      if (error < least) {
        least = error;
        best = k;
        mix = t;
      }
    }
    let low = from[best],
      high = to[best];
    if (light(low) > light(high)) {
      [low, high] = [high, low];
      mix = 1 - mix;
    }
    for (let i = 0; i < 3; i++) {
      A[o * 4 + i] = colors[low][i] * 255;
      B[o * 4 + i] = colors[high][i] * 255;
    }
    A[o * 4 + 3] = mix * 255;
    B[o * 4 + 3] = 255;
  }
  return Buffer.concat([A, B]);
}
await Bun.write(new URL("../scene/dither.bin", import.meta.url), deflateSync(tables(), { level: 9 }));
