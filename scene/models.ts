// The things stuck to the fridge. Everything is centred on its origin, with its back at z = 0.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import letterShapes from "./letters.json";
import { CLEAR, canvasTexture, ghostMaterial, inkMaterial, photoMaterial, solid } from "./materials";
import { type Fold, type Hot, label, newCanvas, type Picture, type Sheet } from "./papers";

type Point = [x: number, y: number];
export type InkMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

function add(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const box = (w: number, h: number, d: number, segments: number, radius: number) =>
  new RoundedBoxGeometry(w, h, d, segments, radius);

/* ---------- paper and photos ---------- */
/** How far a curled sheet stands off the fridge. `x` and `y` run from -0.5 to 0.5 across it. */
function lift(x: number, y: number, curl: number, lean: number) {
  const down = Math.max(0, 0.32 - y);
  const side = Math.max(0, Math.abs(x) - 0.3);
  return curl * down * down * (1 + lean * x * 1.6) + curl * 0.88 * side * side;
}
const leanOf = (w: number) => ((Math.trunc(w * 100) % 3) - 1) * 0.5;
function sheetGeometry(w: number, h: number, curl: number, lean = 0) {
  const geometry = new THREE.PlaneGeometry(w, h, 20, 24);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++)
    position.setZ(i, lift(position.getX(i) / w, position.getY(i) / h, curl, lean));
  geometry.computeVertexNormals();
  return geometry;
}

/** A printed card. Its ink mesh carries the card's links in `userData.hot`. */
export function paper(sheet: Sheet, color: string, { curl = 0.14, roughness = 0.95 } = {}) {
  return printed(sheetGeometry(sheet.w, sheet.h, curl, leanOf(sheet.w)), sheet, color, roughness);
}
function printed(geometry: THREE.BufferGeometry, sheet: Sheet, color: string, roughness: number) {
  const group = new THREE.Group();
  add(group, geometry, solid(color, { roughness, side: THREE.DoubleSide }));
  const ink: InkMesh = new THREE.Mesh(geometry, inkMaterial(canvasTexture(sheet.canvas, 8)));
  ink.layers.set(CLEAR);
  ink.userData.hot = sheet.hot satisfies Hot[];
  group.add(ink);
  return { group, ink };
}

/**
 * A printed card with a strip folded into it like an accordion. `unfold` takes 0 to 1 and returns how much longer that
 * makes the card. Its top edge stays where it is when the strip is folded away.
 */
export function foldedPaper(sheet: Sheet, fold: Fold, color: string, curl: number) {
  const { w, h } = sheet;
  const shut = h - fold.length;
  const across = 16;
  // Each section has its own vertices, so the creases stay sharp.
  const panel = fold.length / fold.panels;
  const sections = [
    { from: 0, length: fold.from, rows: 12, turn: 0 },
    ...Array.from({ length: fold.panels }, (_, i) => ({
      from: fold.from + i * panel,
      length: panel,
      rows: 2,
      turn: i % 2 ? -1 : 1,
    })),
    { from: fold.from + fold.length, length: h - fold.from - fold.length, rows: 12, turn: 0 },
  ];
  const uv: number[] = [],
    index: number[] = [];
  for (const { from, length, rows } of sections)
    for (let row = 0; row <= rows; row++)
      for (let column = 0; column <= across; column++) {
        const at = uv.length / 2;
        uv.push(column / across, 1 - (from + (length * row) / rows) / h);
        if (row < rows && column < across)
          index.push(at, at + across + 1, at + 1, at + 1, at + across + 1, at + across + 2);
      }
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.Float32BufferAttribute(new Float32Array((uv.length / 2) * 3), 3);
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);

  function unfold(open: number) {
    const angle = (1 - open) * 1.5 + 0.08; // never quite flat again
    const longer = fold.length * Math.cos(angle);
    let i = 0,
      top = 0,
      out = 0;
    for (const { length, rows, turn } of sections) {
      const down = turn ? Math.cos(angle) : 1,
        forward = turn * Math.sin(angle);
      for (let row = 0; row <= rows; row++) {
        const along = (length * row) / rows;
        const y = top + along * down;
        for (let column = 0; column <= across; column++) {
          const x = column / across - 0.5;
          position.setXYZ(
            i++,
            x * w,
            shut / 2 - y,
            out + along * forward + lift(x, 0.5 - y / (shut + longer), curl, leanOf(w)),
          );
        }
      }
      top += length * down;
      out += length * forward;
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return longer;
  }
  unfold(0);
  return { ...printed(geometry, sheet, color, 0.95), unfold };
}

/** A canvas shown at full resolution, with its shadow in the pixel world. */
function clearMesh(canvas: HTMLCanvasElement, geometry: THREE.BufferGeometry, cutout: boolean) {
  const group = new THREE.Group();
  const map = canvasTexture(canvas, 16);
  const photo = new THREE.Mesh(geometry, photoMaterial(map, cutout));
  photo.layers.set(CLEAR);
  photo.receiveShadow = true;
  group.add(photo);
  add(group, geometry, ghostMaterial(cutout ? { map, alphaTest: 0.5 } : {})).receiveShadow = false;
  return group;
}

const FRAMES = ["#8fc1f0", "#ffd95e", "#8ccb7a", "#ffb0c0", "#ff9e5e", "#cdb8f0"];
/**
 * A photo behind a cream mat, in a moulded frame. The photo stays sharp; the frame belongs to the pixel world.
 * `detail` is the most pixels per unit that the screen can show.
 */
export function print(image: Picture, height: number, frame: number, detail: number, caption?: string) {
  const mat = 0.05,
    bar = 0.115,
    depth = 0.12;
  const h = height * 0.85,
    w = (h * image.width) / image.height;
  const W = w + mat * 2,
    H = h + mat * 2 + (caption ? 0.25 : 0);
  const k = Math.min(image.height / h, detail);
  const [canvas, g] = newCanvas(W * k, H * k);
  g.imageSmoothingQuality = "high";
  g.fillStyle = "#fffdf6";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(image, mat * k, mat * k, w * k, h * k);
  if (caption) label(g, caption, canvas.width / 2, (h + mat + 0.22) * k, 0.22 * k);

  const group = clearMesh(canvas, sheetGeometry(W, H, 0), false);
  for (const mesh of group.children) mesh.position.z = 0.035;
  const wood = solid(FRAMES[frame % FRAMES.length], { roughness: 0.45, clearcoat: 0.3 });
  for (const side of [-1, 1]) {
    add(group, box(W + bar * 1.64, bar, depth, 2, 0.035), wood, 0, side * (H / 2 + bar * 0.32), depth / 2);
    add(group, box(bar, H + bar * 0.2, depth, 2, 0.035), wood, side * (W / 2 + bar * 0.32), 0, depth / 2);
  }
  group.userData.deep = true;
  return group;
}

/** An unframed photo, cropped to fill, for the window and pictures on the far wall. */
export function poster(image: Picture, w: number, h: number) {
  const k = Math.min(image.width / w, image.height / h);
  const [canvas, g] = newCanvas(w * 110, h * 110);
  const left = (image.width - w * k) / 2,
    top = (image.height - h * k) / 2;
  g.drawImage(image, left, top, w * k, h * k, 0, 0, canvas.width, canvas.height);
  return clearMesh(canvas, sheetGeometry(w, h, 0), false);
}

/** A cut-out photo with a stepped, pixel-shaped white border. */
export function sticker(image: Picture, height: number, detail: number, cell = 0.034) {
  const k = Math.min(image.height / height, detail),
    pad = 3;
  const w = (image.width / image.height) * height;
  const nx = Math.ceil(w / cell) + pad * 2,
    ny = Math.ceil(height / cell) + pad * 2;
  const [, small] = newCanvas(nx, ny, { willReadFrequently: true });
  small.imageSmoothingQuality = "high";
  small.drawImage(image, pad, pad, w / cell, height / cell);
  const pixels = small.getImageData(0, 0, nx, ny).data;
  const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < nx && y < ny && pixels[(y * nx + x) * 4 + 3] > 40;
  const nearFilled = (x: number, y: number) => {
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (filled(x + i, y + j)) return true;
    return false;
  };
  const size = cell * k;
  const [canvas, g] = newCanvas(nx * size, ny * size);
  g.fillStyle = "#fffdf6";
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++)
      if (nearFilled(x, y))
        g.fillRect(Math.floor(x * size), Math.floor(y * size), Math.ceil(size) + 1, Math.ceil(size) + 1);
  g.imageSmoothingQuality = "high";
  g.drawImage(image, pad * size, pad * size, w * k, height * k);
  return clearMesh(canvas, sheetGeometry(nx * cell, ny * cell, 0.1), true);
}

/* ---------- magnets ---------- */
export function dome(color: string, radius = 0.115) {
  const group = new THREE.Group();
  const cap = new THREE.SphereGeometry(radius, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  const top = add(group, cap, solid(color, { roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04 }));
  top.rotation.x = Math.PI / 2;
  top.scale.y = 0.62;
  const rim = new THREE.CylinderGeometry(radius * 1.12, radius * 1.16, 0.05, 48);
  add(group, rim, solid(color, { roughness: 0.2 }), 0, 0, 0.02).rotation.x = Math.PI / 2;
  return group;
}

export function clip(color: string) {
  const group = new THREE.Group();
  const plastic = solid(color, { roughness: 0.2, clearcoat: 1 });
  add(group, box(1, 0.26, 0.16, 5, 0.07), plastic, 0, 0, 0.06);
  const tab = new THREE.Shape();
  tab.moveTo(-0.36, 0);
  tab.quadraticCurveTo(-0.3, 0.42, 0, 0.42);
  tab.quadraticCurveTo(0.3, 0.42, 0.36, 0);
  const extruded = { depth: 0.05, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4 };
  add(group, new THREE.ExtrudeGeometry(tab, extruded), plastic, 0, 0.1, 0.03).rotation.x = 0.25;
  return group;
}

export function sofa() {
  const group = new THREE.Group();
  const plastic = solid("#ff9450", { roughness: 0.35, clearcoat: 0.6 });
  add(group, box(1.5, 0.26, 0.2, 6, 0.07), plastic, 0, -0.17, 0.1);
  for (const seat of [-1, 0, 1]) {
    add(group, box(0.4, 0.34, 0.14, 6, 0.07), plastic, seat * 0.41, 0.14, 0.08);
    add(group, box(0.4, 0.16, 0.26, 6, 0.06), plastic, seat * 0.41, -0.06, 0.16);
  }
  for (const arm of [-1, 1]) add(group, box(0.2, 0.42, 0.28, 6, 0.08), plastic, arm * 0.72, -0.08, 0.13);
  return group;
}

/** The whiteboard's frame and pens. */
export function boardFrame() {
  const group = new THREE.Group();
  const white = solid("#fffdf6", { roughness: 0.3, clearcoat: 0.6 });
  for (const side of [-1, 1]) {
    add(group, box(2.95, 0.13, 0.14, 5, 0.06), white, 0, side * 0.9, 0.07);
    add(group, box(0.13, 1.9, 0.14, 5, 0.06), white, side * 1.42, 0, 0.07);
  }
  ["#4e79c7", "#7cc46a", "#ff8a4d"].forEach((color, i) => {
    const barrel = new THREE.CapsuleGeometry(0.055, 0.62, 6, 20);
    const cap = new THREE.CapsuleGeometry(0.062, 0.2, 6, 20);
    add(group, barrel, solid("#fffdf6", { roughness: 0.3 }), -0.95 + i * 0.6, -0.79, 0.2).rotation.z =
      Math.PI / 2 + 0.02 * i;
    add(group, cap, solid(color, { roughness: 0.2, clearcoat: 1 }), -0.7 + i * 0.6, -0.79, 0.2).rotation.z =
      Math.PI / 2;
  });
  return group;
}

/** A thin border around a wall poster. */
export function posterRails(w: number, h: number, color: string) {
  const group = new THREE.Group();
  const paint = solid(color);
  for (const side of [-1, 1]) {
    add(group, box(w + 0.08, 0.05, 0.07, 3, 0.02), paint, 0, side * (h / 2 + 0.01), 0.02);
    add(group, box(0.05, h + 0.02, 0.07, 3, 0.02), paint, side * (w / 2 + 0.015), 0, 0.02);
  }
  return group;
}

type Glyph = { w: number; h: number; x: number; y: number; cmds: GlyphCommand[] };
type GlyphCommand =
  | { type: "M" | "L"; x: number; y: number }
  | { type: "Q"; x: number; y: number; x1: number; y1: number }
  | { type: "C"; x: number; y: number; x1: number; y1: number; x2: number; y2: number }
  | { type: "Z" };
const GLYPHS = letterShapes as Record<string, Glyph>;
const LETTER_UNITS = 70;
export const letterWidth = (char: string, size: number) => (GLYPHS[char].w * size) / LETTER_UNITS;

/** A letter magnet. The outlines are Pixelify Sans, saved in letters.json. */
export function letter(char: string, color: string, size: number) {
  const glyph = GLYPHS[char];
  const outline = new THREE.ShapePath();
  const s = size / LETTER_UNITS;
  const X = (v: number) => (v - glyph.x - glyph.w / 2) * s;
  const Y = (v: number) => -(v - glyph.y - glyph.h / 2) * s;
  for (const c of glyph.cmds) {
    if (c.type === "M") outline.moveTo(X(c.x), Y(c.y));
    else if (c.type === "L") outline.lineTo(X(c.x), Y(c.y));
    else if (c.type === "Q") outline.quadraticCurveTo(X(c.x1), Y(c.y1), X(c.x), Y(c.y));
    else if (c.type === "C") outline.bezierCurveTo(X(c.x1), Y(c.y1), X(c.x2), Y(c.y2), X(c.x), Y(c.y));
  }
  const bevel = { depth: 0.2, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.03, bevelSegments: 1 };
  const group = new THREE.Group();
  const plastic = solid(color, { roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  add(group, new THREE.ExtrudeGeometry(outline.toShapes(), bevel), plastic, 0, 0, 0.06);
  return group;
}

// Charlie as a magnet, one block per pixel.
const CAT = [
  "KK.......KK",
  "KPK.....KPK",
  "KPKKKKKKKPK",
  "KKKKKWKKKKK",
  "KKYKKWKKYKK",
  "KKYKWWWKYKK",
  "KKKWWPWWKKK",
  ".KWWWKWWWK.",
  "..WWWWWWW..",
];
const CAT_COLORS: Record<string, string> = { K: "#2a2233", W: "#fffdf6", P: "#ffb0c0", Y: "#ffd95e" };
export function kitty() {
  const group = new THREE.Group();
  const s = 0.5 / 11;
  for (const [key, color] of Object.entries(CAT_COLORS)) {
    const depth = key === "K" ? 0.16 : key === "W" ? 0.19 : 0.21;
    const blocks: THREE.BufferGeometry[] = [];
    CAT.forEach((row, y) =>
      [...row].forEach((char, x) => {
        if (char === key)
          blocks.push(new THREE.BoxGeometry(s, s, depth).translate((x - 5) * s, (4 - y) * s, depth / 2));
      }),
    );
    add(group, mergeGeometries(blocks), solid(color, { roughness: 0.4 }));
  }
  return group;
}

/* ---------- the koi ---------- */
/** An ellipse of colour on the koi: centre along and across the body, then half length and half width. */
type Patch = [along: number, across: number, length: number, width: number];
const PATCHES: Patch[] = [
  [0.1, 0.1, 0.1, 0.75],
  [0.36, -0.35, 0.12, 0.62],
  [0.42, 0.3, 0.07, 0.5],
  [0.66, 0.35, 0.11, 0.75],
  [0.9, -0.1, 0.07, 1],
];
const SPOTS: Patch[] = [
  [0.25, 0.62, 0.035, 0.26],
  [0.5, -0.62, 0.04, 0.28],
  [0.55, 0.12, 0.028, 0.2],
  [0.79, -0.4, 0.03, 0.3],
];

/** A calico koi seen from above: a swept body with painted patches, and pleated fins. */
export function koi() {
  const group = new THREE.Group();
  const cream = new THREE.Color("#fff6e2"),
    orange = new THREE.Color("#ff8a45"),
    deep = new THREE.Color("#ef6a2c");
  const ink = new THREE.Color("#3d3350"),
    pink = new THREE.Color("#ffc2b0");
  const skin = solid("#fff", {
    vertexColors: true,
    roughness: 0.32,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2,
    side: THREE.DoubleSide,
  });

  // `t` runs from nose (0) to tail (1).
  const spine = (t: number): Point => [-0.6 + t * 0.98, 0.085 * Math.sin(t * 5.4 - 0.5)];
  const heading = (t: number): Point => {
    const [ax, ay] = spine(t - 0.01),
      [bx, by] = spine(t + 0.01);
    const length = Math.hypot(bx - ax, by - ay);
    return [(bx - ax) / length, (by - ay) / length];
  };
  const girth = (t: number) => {
    const nose = Math.min(1, t / 0.16);
    return 0.172 * Math.sqrt(nose * (2 - nose)) * (1 - 0.8 * Math.max(0, (t - 0.3) / 0.7) ** 1.35);
  };

  /** A grid of points, `rows` by `columns`, joined into a surface. */
  const surface = (rows: number, columns: number, at: (i: number, j: number) => [number[], THREE.Color]) => {
    const points: number[] = [],
      colors: number[] = [],
      index: number[] = [];
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= columns; j++) {
        const [point, color] = at(i, j);
        points.push(...point);
        colors.push(color.r, color.g, color.b);
        if (i === rows || j === columns) continue;
        const a = i * (columns + 1) + j,
          b = a + columns + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    add(group, geometry, skin);
  };

  const inside = (patches: Patch[], t: number, u: number) =>
    patches.some(([a, b, c, d]) => ((t - a) / c) ** 2 + ((u - b) / d) ** 2 < 1 + 0.22 * Math.sin(t * 60 + u * 7));
  surface(110, 40, (i, j) => {
    const t = i / 110,
      angle = (j / 40) * Math.PI * 2;
    const r = girth(t),
      [x, y] = spine(t),
      [dx, dy] = heading(t);
    const u = Math.cos(angle),
      v = Math.sin(angle);
    const color = (inside(SPOTS, t, u) ? ink : inside(PATCHES, t, u) ? orange : cream).clone();
    if (t > 0.2 && Math.abs(Math.sin(t * 62 + u * 5) * Math.sin(t * 62 - u * 5)) < 0.1) color.multiplyScalar(0.86); // scales
    if (t > 0.185 && t < 0.2 && Math.abs(u) > 0.3) color.multiplyScalar(0.72); // gills
    return [[x - dy * u * r, y + dx * u * r, 0.13 + v * r * 0.82], color];
  });

  /** A fan of soft rays growing from `t` on one side of the body. Angles are measured from the spine. */
  const fin = (
    t: number,
    side: number,
    length: number,
    from: number,
    to: number,
    rays: number,
    root: THREE.Color,
    z = 0.09,
    lift = 0.05,
  ) => {
    const [x, y] = spine(t),
      [dx, dy] = heading(t),
      r = girth(t) * 0.72 * side;
    const across = rays * 6,
      along = 14,
      base = Math.atan2(dy, dx);
    surface(across, along, (i, j) => {
      const s = i / across,
        d = j / along,
        pleat = Math.cos(s * rays * Math.PI * 2);
      const angle = base + side * (from + (to - from) * s + 0.16 * d * d);
      const reach = length * (0.72 + 0.28 * Math.sin(Math.PI * (s * 0.8 + 0.12))) * (1 + 0.035 * pleat) * d;
      const color = root.clone().lerp(cream, Math.min(1, d * 1.15));
      if (pleat < -0.35 && d > 0.2) color.lerp(pink, 0.8);
      const height = z + lift * Math.sin(d * 2.4) + 0.014 * pleat * d;
      return [[x - dy * r + Math.cos(angle) * reach, y + dx * r + Math.sin(angle) * reach, height], color];
    });
  };
  for (const side of [1, -1]) {
    fin(0.27, side, 0.34, 0.35, 1.5, 7, orange);
    fin(0.6, side, 0.2, 0.25, 1.1, 5, orange);
  }
  fin(0.985, 1, 0.44, -0.12, 0.62, 6, deep, 0.1, 0.06);
  fin(0.985, -1, 0.36, -0.12, 0.7, 6, deep, 0.12, 0.04);
  // the fin along its back
  surface(30, 1, (i, j) => {
    const t = 0.34 + (i / 30) * 0.36,
      [x, y] = spine(t),
      [dx, dy] = heading(t);
    const e = j * 0.085 * Math.sin(Math.PI * (i / 30) ** 0.7);
    const height = 0.13 + girth(t) * 0.8 + (j ? 0.05 : -0.01);
    return [[x - dy * e + dx * e * 0.5, y + dx * e + dy * e * 0.5, height], j ? pink : orange];
  });

  for (const side of [1, -1]) {
    const [x, y] = spine(0.1),
      [dx, dy] = heading(0.1),
      r = girth(0.1) * 0.8 * side;
    const eye = (color: string, radius: number, ox: number, oy: number, z: number) =>
      add(
        group,
        new THREE.SphereGeometry(radius, 20, 14),
        solid(color, { roughness: 0.15 }),
        x - dy * r + ox,
        y + dx * r + oy,
        z,
      );
    eye("#fffdf6", 0.036, 0, 0, 0.2);
    eye("#2a2233", 0.026, -0.008, 0.008 * side, 0.225);
  }
  return group;
}
