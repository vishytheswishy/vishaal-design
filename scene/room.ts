// The fridge, the furniture and the room around them. scripts/room.py models them in Blender, with baked ambient
// occlusion, and packs them into room.bin. This file gives them colour.
import * as THREE from "three";
import { random, solid } from "./materials";
import { newCanvas } from "./papers";

export const FLOOR = -15.3; // the fridge door is at z = 0

function texture(size: number, isColor: boolean, draw: (g: CanvasRenderingContext2D, n: number) => void) {
  const [canvas, g] = newCanvas(size, size);
  draw(g, size);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  if (isColor) map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
const grey = (v: number) => {
  const level = Math.trunc(v * 255);
  return `rgb(${level},${level},${level})`;
};

/** The fridge door's orange-peel bumps. */
const orangePeel = () =>
  texture(512, false, (g, n) => {
    g.fillStyle = "#808080";
    g.fillRect(0, 0, n, n);
    for (let i = 0; i < 5200; i++) {
      const x0 = random() * n,
        y0 = random() * n,
        r = 2 + random() * 4.5;
      for (const dx of [-n, 0, n])
        for (const dy of [-n, 0, n]) {
          const x = x0 + dx,
            y = y0 + dy;
          if (x < -9 || x > n + 9 || y < -9 || y > n + 9) continue;
          const bump = g.createRadialGradient(x, y, 0, x, y, r);
          bump.addColorStop(0, "rgba(255,255,255,.5)");
          bump.addColorStop(1, "rgba(255,255,255,0)");
          g.fillStyle = bump;
          g.fillRect(x - r, y - r, 2 * r, 2 * r);
        }
    }
  });
const ribs = (low: number, isColor: boolean) => {
  const map = texture(64, isColor, (g, n) => {
    for (let x = 0; x < n; x++) {
      g.fillStyle = grey(low + (1 - low) * Math.sin((x / n) * Math.PI) ** 0.7);
      g.fillRect(x, 0, 1, n);
    }
  });
  map.repeat.set(19, 1);
  return map;
};
const woodGrain = () =>
  texture(256, true, (g, n) => {
    for (let y = 0; y < n; y++) {
      g.fillStyle = grey(0.86 + 0.14 * Math.sin(y * 0.22 + Math.sin(y * 0.07) * 3) ** 2);
      g.fillRect(0, y, n, 1);
    }
  });
const planks = () =>
  texture(512, true, (g) => {
    const tones = ["#fff", "#f3ece6", "#faf4ee", "#ece2da"],
      gap = "#c9a593";
    for (let row = 0; row < 4; row++) {
      for (let k = 0; k < 2; k++) {
        const x = (k * 256 + row * 148) % 512;
        g.fillStyle = tones[(row * 3 + k * 2 + (row > 1 ? 1 : 0)) % 4];
        g.fillRect(x, row * 128, 256, 128);
        g.fillRect(x - 512, row * 128, 256, 128);
        g.fillStyle = gap;
        g.fillRect(x, row * 128, 3, 128);
      }
      g.fillStyle = gap;
      g.fillRect(0, row * 128, 512, 9);
    }
  });
const wavyChecks = () =>
  texture(256, true, (g, n) => {
    g.fillStyle = "#fff1c9";
    g.fillRect(0, 0, n, n);
    g.fillStyle = "#9fd08f";
    for (const at of [0, 128]) {
      const edge = (k: number, x: number) => g.lineTo(x + 9 * Math.sin((k / 32) * Math.PI * 2), at + k * 4);
      g.beginPath();
      for (let k = 0; k <= 32; k++) edge(k, at);
      for (let k = 32; k >= 0; k--) edge(k, at + 128);
      g.fill();
    }
  });

/** `corner` is the colour a surface falls towards where light doesn't reach. */
type Surface = { material: THREE.MeshPhysicalMaterial; corner: string };

function surfaces(): Record<string, Surface> {
  const paint = (color: string, corner: string, options: THREE.MeshPhysicalMaterialParameters = {}): Surface => ({
    material: solid(color, options),
    corner,
  });
  const cord = {
    map: ribs(0.74, true),
    bumpMap: ribs(0, false),
    bumpScale: 2.2,
    roughness: 0.95,
    sheen: 0.5,
    sheenRoughness: 0.5,
  };
  const corduroy = (color: string, corner: string, sheenColor: string) => paint(color, corner, { ...cord, sheenColor });
  const sage = corduroy("#8ccb7a", "#3f7a55", "#ecf8e4");
  const butterCloth = corduroy("#ffdf75", "#b9832c", "#fff5cc");
  const pinkCloth = corduroy("#ffb0c0", "#b3566f", "#ffd6de");
  const twoSided = { side: THREE.DoubleSide };
  return {
    door: paint("#c2ebc6", "#5f9c86", {
      roughness: 0.42,
      bumpMap: orangePeel(),
      bumpScale: 0.55,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35,
    }),
    shell: paint("#b7e2b4", "#4f8f78"),
    rubber: paint("#5d8a78", "#2a2233", { roughness: 0.9 }),
    chrome: paint("#eef1f6", "#8d869c", { metalness: 0.85, roughness: 0.2, envMapIntensity: 2.6 }),
    dark: paint("#3b3247", "#2a2233", { roughness: 0.45 }),
    cloth: corduroy("#ff9a5c", "#a8431f", "#ffd9bd"),
    clothTrim: paint("#f2793a", "#8f3a1c", { roughness: 0.8 }),
    base: paint("#e0773c", "#6d2f22", { roughness: 0.9 }),
    sage,
    sageTrim: sage,
    butterCloth,
    butterClothTrim: butterCloth,
    pinkCloth,
    pinkClothTrim: pinkCloth,
    pouf: paint("#8fc1f0", "#3f62ad", { roughness: 0.9 }),
    wood: paint("#c98a55", "#6d3b22", { roughness: 0.6 }),
    oak: paint("#eebb83", "#94552e", { roughness: 0.6, map: woodGrain() }),
    oakDark: paint("#a8683c", "#4a2a26", { roughness: 0.8 }),
    leaf: paint("#63b06a", "#1f5a44", twoSided),
    orange: paint("#ff9450", "#a8431f", { roughness: 0.4 }),
    orangeHard: paint("#ff9a3d", "#b0501f"),
    butter: paint("#ffe07a", "#c08a2c", { roughness: 0.35, clearcoat: 0.5 }),
    pink: paint("#ffb0c0", "#b3566f", { roughness: 0.4, clearcoat: 0.4 }),
    sageHard: paint("#8ccb7a", "#2f6b4f"),
    lilac: paint("#cdb8f0", "#7a62b0"),
    sky: paint("#8fc1f0", "#3a58ad", { roughness: 0.4 }),
    cream: paint("#fff3dc", "#b59a86"),
    paper: paint("#fffdf6", "#c9b9a5", { roughness: 0.9 }),
    plush: paint("#fff0d4", "#c08f6a", { roughness: 1, sheen: 0.6, sheenColor: "#ffffff" }),
    plushTrim: paint("#ff9e5e", "#a8431f", { roughness: 0.9 }),
    rope: paint("#e9bd84", "#8a5530", { roughness: 1 }),
    shade: paint("#ffe9b0", "#ffcf7a", { ...twoSided, roughness: 1, emissive: "#ffb54a", emissiveIntensity: 0.55 }),
    rug: paint("#ffffff", "#7a6d8a", { roughness: 1, map: wavyChecks() }),
    floor: paint("#f0c196", "#8a4f45", { roughness: 1, map: planks() }),
    wall: paint("#ffd3a6", "#c4784f", { roughness: 1 }),
    skirt: paint("#fff0da", "#c99a78", { roughness: 0.7 }),
  };
}

/** Texture coordinates for the parts that room.py leaves unmapped. */
const planar: Record<string, (x: number, y: number, z: number) => [number, number]> = {
  door: (x, y) => [x / 2.1, y / 2.1],
  rug: (x, _, z) => [x / 5.6, z / 5.6],
  floor: (x, _, z) => [x / 34, z / 7.6],
};
const anywhere = (x: number, y: number, z: number): [number, number] => [x / 9, (y + z) / 5];

type Vec = [number, number, number];
/** Where one part's data sits in room.bin, and the ranges its 16-bit numbers cover. Written by room.py. */
type Part = {
  n: number; // vertices
  i: number; // indices
  wide: boolean; // 32-bit indices
  lo: Vec;
  hi: Vec;
  ul: [number, number];
  uh: [number, number];
  p: number; // byte offsets: position, normal, texture coordinates (or -1), occlusion, index
  nm: number;
  uv: number;
  ao: number;
  ix: number;
};

export async function fetchRoom(signal: AbortSignal) {
  const response = await fetch(new URL("./room.bin", import.meta.url), { signal });
  if (!response.ok || !response.body) throw new Error(`room.bin: ${response.status}`);
  return new Response(response.body.pipeThrough(new DecompressionStream("deflate"))).arrayBuffer();
}

export function buildRoom(data: ArrayBuffer) {
  const room = new THREE.Group();
  const looks = surfaces();
  const headerSize = new DataView(data).getUint32(0, true);
  const parts = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, headerSize))) as Record<string, Part>;
  const base = 4 + headerSize;
  for (const [name, part] of Object.entries(parts)) {
    const { material, corner } = looks[name];
    const mesh = new THREE.Mesh(unpack(data, base, name, part, material, new THREE.Color(corner)), material);
    material.vertexColors = true;
    mesh.castShadow = !["floor", "wall", "shade"].includes(name);
    mesh.receiveShadow = true;
    room.add(mesh);
  }

  // Plain wall and floor past the edge of the modelled room.
  const plain = (name: string, height: number) => {
    const material = looks[name].material.clone();
    material.vertexColors = false;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(400, height), material);
    mesh.receiveShadow = true;
    room.add(mesh);
    return mesh;
  };
  plain("wall", 200).position.set(0, 60, -8.66);
  const floor = plain("floor", 160);
  floor.position.set(0, FLOOR - 0.06, 60);
  floor.rotation.x = -Math.PI / 2;
  const { uv, position } = floor.geometry.attributes;
  for (let i = 0; i < 4; i++) uv.setXY(i, ...planar.floor(position.getX(i), 0, 60 - position.getY(i)));
  return room;
}

function unpack(
  data: ArrayBuffer,
  base: number,
  name: string,
  part: Part,
  material: THREE.MeshPhysicalMaterial,
  corner: THREE.Color,
) {
  const { n } = part;
  const packed = new Uint16Array(data, base + part.p, n * 4);
  const occlusion = new Uint8Array(data, base + part.ao, n);
  const positions = new Float32Array(n * 3),
    colors = new Float32Array(n * 3),
    uvs = new Float32Array(n * 2);
  // Vertex colours multiply the material's colour, so divide it out, except where the colour comes from a texture.
  const tint = material.color;
  const textured = name === "rug" || name === "oak";
  const deep = textured
    ? corner.toArray()
    : [corner.r / tint.r, corner.g / tint.g, corner.b / tint.b].map((v) => Math.min(1, v));
  for (let i = 0; i < n; i++) {
    const light = Math.min(1, (occlusion[i] / 255) * 1.3) ** 1.1;
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = part.lo[k] + (packed[i * 4 + k] / 65535) * (part.hi[k] - part.lo[k]);
      colors[i * 3 + k] = deep[k] + (1 - deep[k]) * light;
    }
  }
  if (part.uv >= 0) {
    const packedUv = new Uint16Array(data, base + part.uv, n * 2);
    for (let i = 0; i < n * 2; i++) uvs[i] = part.ul[i % 2] + (packedUv[i] / 65535) * (part.uh[i % 2] - part.ul[i % 2]);
  } else {
    const project = planar[name] ?? anywhere;
    for (let i = 0; i < n; i++) uvs.set(project(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]), i * 2);
  }
  const normals = new Int8Array(data, base + part.nm, n * 4).filter((_, i) => i % 4 < 3);
  const index = part.wide
    ? new Uint32Array(data, base + part.ix, part.i)
    : new Uint16Array(data, base + part.ix, part.i);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3, true));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}
