// The site as one scene. The page's scroll drives a camera across a fridge door, then out into the room.
//
// Each frame has three passes. The pixel world is drawn with one sample per big pixel. Photos and type are drawn at
// full resolution, hidden wherever the pixel world is nearer. The last pass dithers the first to a fixed palette and
// lays the second over it.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { LOGOS, PHOTOS, type PhotoName } from "@/content/photos";
import { type ChapterId, type Job, type LogoName, WORK } from "@/content/site";
import { fetchTables, frag } from "./dither";
import { CLEAR, random, solid, world } from "./materials";
import * as models from "./models";
import * as papers from "./papers";
import { fetchFridge, fetchRoom, FLOOR, furnish } from "./room";
import { beatsAfter, beatsInto, CENTERS, isDue, planShots, type Shot } from "./shots";

/** The strip of the window under the nav, in CSS pixels. */
const NAV = 64;
const PIXEL = 2; // the size of a big pixel, in CSS pixels
const PHONE_ASPECT = 0.85; // screens narrower than this get the phone framings
const SMALL_SCREEN = 600; // the short side of anything smaller than a tablet, in CSS pixels

export type FridgeScene = {
  go(chapter: ChapterId, behavior?: ScrollBehavior): void;
  chapter(): ChapterId | undefined;
  /** Holds up the card about the job at `company`, or lets the cards take turns again. */
  showJob(company?: string): void;
};
type Options = {
  canvas: HTMLCanvasElement;
  /** Stretched to give the page its scroll length. */
  track: HTMLElement;
  /** Closes the scene. */
  signal: AbortSignal;
  onChapter: (chapter: ChapterId) => void;
};

/** Something that swings onto the fridge. `shown` runs from 0 to 1. */
type Swinging = { object: THREE.Object3D; z: number; rotation: number; shown: number; swing: number };
type Drop = Swinging & { chapter: ChapterId; beat: number };
type Spot = [x: number, y: number, scale?: number];
type Hero = { object: THREE.Object3D; desktop: Spot; mobile: Spot };
/** Something waiting to go up. `then` runs once it has. */
type Waiting = { object: THREE.Object3D; then?: () => void };
type Pose = Record<"x" | "y" | "distance" | "yaw" | "roll" | "lift", number>;
const POSE_KEYS = ["x", "y", "distance", "yaw", "roll", "lift"] as const;

/** Resolves once the first screen can be drawn. The rest of the fridge fills in behind it. */
export async function openFridge({ canvas, track, signal, onChapter }: Options): Promise<FridgeScene> {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const loading = new Map<string, Promise<papers.Picture>>();
  const nextFrame = () => new Promise(requestAnimationFrame);

  // Ask for what the first screen needs before doing anything slow.
  const firstFiles = Promise.all([
    fetchTables(signal),
    fetchFridge(signal),
    pictures("jsit", "booth", "chair"),
    document.fonts.load('700 10px "Pixelify"'),
    document.fonts.load('10px "Geist Pixel"'),
  ]);

  // Phones have small screens and little memory, so give them pictures and shadows to match.
  const shortSide = Math.min(screen.width, screen.height);
  const small = shortSide < SMALL_SCREEN;
  const maxDensity = () => Math.min(devicePixelRatio || 1, 2);
  /** The most pixels a world unit covers, when the camera is as close as it gets. */
  const detail = small ? (shortSide * maxDensity()) / 1.6 : Infinity;
  papers.printFor(detail);

  /* ---------- renderer, camera and light ---------- */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.debug.checkShaderErrors = false; // asking makes the browser stop and wait for the compiler
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const background = new THREE.Color("#ffdcb4");
  const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.3;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.5, 200);
  const halfView = Math.tan((camera.fov * Math.PI) / 360);

  const sun = new THREE.DirectionalLight("#fff9f0", 1.75);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  sun.shadow.radius = small ? 2.5 : 5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.01;
  const sky = new THREE.HemisphereLight("#fff8f0", "#ffe0c8", 0.95);
  for (const light of [sun, sky]) light.layers.enable(CLEAR);
  scene.add(sun, sun.target, sky);

  const composite = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL1,
    uniforms: {
      scene: { value: null },
      ink: { value: null },
      la: { value: null },
      lb: { value: null },
      cell: world.uCell,
    },
    vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: frag,
    depthTest: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), composite);
  quad.frustumCulled = false;
  const flat = new THREE.Scene().add(quad); // the finished frame
  const screenCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /* ---------- size ---------- */
  let width = 0,
    height = 0,
    density = 0; // of the canvas, in CSS pixels
  let columns = 1,
    rows = 1; // big pixels
  let phone = false;
  let shots: Shot[] = [];
  let pixelTarget: THREE.WebGLRenderTarget | undefined;
  let clearTarget: THREE.WebGLRenderTarget | undefined;
  let dirty = true; // something moved, so draw a frame
  let jump = true; // skip the easing, once

  function resize() {
    const newDensity = maxDensity();
    if (canvas.clientWidth === width && canvas.clientHeight === height && newDensity === density) return;
    const scroll = height ? scrollY / height : 0;
    const chapter = current;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    density = newDensity;
    renderer.setPixelRatio(density);
    renderer.setSize(width, height, false);
    const w = renderer.domElement.width,
      h = renderer.domElement.height;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    const cell = (world.uCell.value = Math.max(2, Math.round(PIXEL * density)));
    columns = Math.ceil(w / cell);
    rows = Math.ceil(h / cell);
    pixelTarget?.depthTexture?.dispose();
    pixelTarget?.dispose();
    pixelTarget = new THREE.WebGLRenderTarget(columns, rows, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthTexture: new THREE.DepthTexture(columns, rows, THREE.FloatType),
    });
    clearTarget?.dispose();
    clearTarget = new THREE.WebGLRenderTarget(w, h, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    composite.uniforms.scene.value = pixelTarget.texture;
    composite.uniforms.ink.value = clearTarget.texture;
    world.uDepth.value = pixelTarget.depthTexture;

    const wasPhone = phone;
    phone = width / height < PHONE_ASPECT;
    shots = planShots(phone);
    track.style.height = (shots.at(-1)!.end + 1) * height + "px";
    for (const hero of heroes) place(hero);
    if (wasPhone !== phone) printReceipt();
    if (chapter && wasPhone !== phone) go(chapter, "instant");
    else if (chapter) scrollTo({ top: scroll * height, behavior: "instant" });
    dirty = jump = true;
  }

  /* ---------- putting things up ---------- */
  const drops: Drop[] = [];
  const heroes: Hero[] = []; // the first screen has a phone layout
  function place({ object, desktop, mobile }: Hero) {
    const [x, y, scale = 1] = phone ? mobile : desktop;
    object.position.x = x;
    object.position.y = y;
    object.scale.setScalar(scale);
  }
  const touchable: THREE.Object3D[] = []; // can be clicked, or can cover something that can

  // The first time a shader or a picture is used, the browser stops until it's ready, long enough to feel while
  // scrolling. So nothing goes up until that's been done out of sight.
  const waiting: Waiting[] = [];
  async function prepare(object: THREE.Object3D) {
    renderer.setRenderTarget(pixelTarget!); // shaders depend on where they draw
    const compiled = renderer.compileAsync(object, camera, scene);
    renderer.setRenderTarget(null);
    await compiled;
  }
  function upload(object: THREE.Object3D) {
    object.traverse((mesh) => {
      const map = mesh instanceof THREE.Mesh && (mesh.material as THREE.MeshBasicMaterial).map;
      if (map) renderer.initTexture(map);
    });
  }
  function putUp({ object, then }: Waiting) {
    scene.add(object);
    touchable.push(object);
    then?.();
    dirty = true;
  }

  function stick(object: THREE.Object3D, x: number, y: number, z: number, degrees = 0, then?: () => void) {
    // frames are deep, so stacks of them need room
    const depth = object.userData.deep ? z * 1.9 : z > 0.1 ? z * 1.9 + 0.06 : z;
    object.position.set(x, y, depth);
    object.rotation.z = THREE.MathUtils.degToRad(degrees);
    waiting.push({ object, then });
  }
  function drop(
    object: THREE.Object3D,
    chapter: ChapterId,
    beat: number,
    x: number,
    y: number,
    z: number,
    degrees = 0,
  ) {
    const swing = random() - 0.5;
    object.visible = false;
    stick(object, x, y, z, degrees, () =>
      drops.push({ object, z: object.position.z, rotation: object.rotation.z, chapter, beat, shown: 0, swing }),
    );
  }
  /** Drops things around a chapter's centre. */
  const around = (chapter: ChapterId) => {
    const [cx, cy] = CENTERS[chapter];
    return (object: THREE.Object3D, beat: number, x: number, y: number, z: number, degrees = 0) =>
      drop(object, chapter, beat, cx + x, cy + y, z, degrees);
  };
  const hero = (object: THREE.Object3D, z: number, degrees: number, beat: number, desktop: Spot, mobile: Spot) => {
    drop(object, "start", beat, desktop[0], desktop[1], z, degrees);
    heroes.push({ object, desktop, mobile });
    place(heroes.at(-1)!);
  };
  const scaled = <T extends THREE.Object3D>(object: T, scale: number) => {
    object.scale.setScalar(scale);
    return object;
  };
  const card = (...args: Parameters<typeof models.paper>) => models.paper(...args).group;
  const { dome } = models;

  /* ---------- pictures ---------- */
  /** Loads each file once. A missing picture leaves a blank print, and the words around it still go up. */
  function load({ src, width, height }: { src: string; width: number; height: number }) {
    let picture = loading.get(src);
    if (!picture) {
      const image = new Image();
      image.src = src;
      picture = image.decode().then(
        () => image,
        () => {
          console.error("Couldn't load " + src);
          return papers.newCanvas(width, height)[0];
        },
      );
      loading.set(src, picture);
    }
    return picture;
  }
  async function pictures<Name extends PhotoName>(...names: Name[]) {
    const loaded = await Promise.all(names.map(async (name) => [name, await load(PHOTOS[name].src)] as const));
    return Object.fromEntries(loaded) as Record<Name, papers.Picture>;
  }
  let frames = 0;
  const print = (image: papers.Picture, size: number, caption?: string) =>
    models.print(image, size, frames++, detail, caption);

  /* ---------- the first screen ---------- */
  const LETTERS = ["#ff8a4d", "#6fc064", "#ff8fb0", "#ffd149", "#7fb8f0", "#ff8a4d", "#6fc064"];
  function buildStart({ jsit, booth, chair }: Record<"jsit" | "booth" | "chair", papers.Picture>) {
    const word = [..."VISHAAL"],
      size = 1.02,
      gap = 0.2;
    const bob = [0, 0.05, -0.03, 0.04, -0.04, 0.03, 0],
      tilt = [-4, 3, -3, 2, -3, 4, 5];
    /** Letter centres for a centred line. */
    const line = (letters: string[]) => {
      const widths = letters.map((char) => models.letterWidth(char, size));
      let x = -(widths.reduce((sum, w) => sum + w + gap, -gap) / 2);
      return widths.map((w) => {
        x += w + gap;
        return x - gap - w / 2;
      });
    };
    const one = line(word),
      two = [...line(word.slice(0, 4)), ...line(word.slice(4))];
    word.forEach((char, i) =>
      hero(
        models.letter(char, LETTERS[i], size),
        0,
        tilt[i],
        i,
        [one[i], 0.36 + bob[i]],
        [two[i], (i < 4 ? 0.62 : -0.55) + bob[i]],
      ),
    );
    hero(models.sticker(jsit, 1.42, detail), 0.12, 0, 8, [0.35, 1.49], [0.1, 1.66, 0.86]);
    hero(card(papers.hello(), "#ffe998"), 0.02, -2, 7, [0.05, -1.07], [-0.05, -1.6]);
    hero(dome("#ff8a4d"), 0.06, 0, 9, [0.94, -0.74], [0.84, -1.25]);
    hero(print(booth, 1.45), 0.02, 6, 9, [-2.1, -1.1], [-0.8, -2.66, 0.8]);
    hero(dome("#6fc064"), 0.11, 0, 9, [-2.17, -0.42], [-0.83, -2.13]);
    hero(print(chair, 1.36), 0.03, -5, 10, [2.15, -1.14], [0.85, -2.72, 0.82]);
    hero(models.sofa(), 0.11, -5, 11, [2.2, -0.5, 0.66], [0.88, -2.24, 0.54]);
  }

  /* ---------- the rest of the fridge, then the room ---------- */
  let whiteboard: models.InkMesh | undefined;
  let boardStep = 0;

  const builders: (() => Promise<void>)[] = [
    async () => {
      const put = around("background");
      const { torii, window, basket, lake } = await pictures("torii", "window", "basket", "lake");
      put(card(papers.path(), "#fffdf6"), 0, 1.12, 0, 0.02, 2);
      put(dome("#ffd149"), 0, 1.78, 1.02, 0.06);
      put(print(torii, 1.8), 1, -1.5, 0.3, 0.02, -9);
      put(print(window, 1.75), 2, -0.5, 0.22, 0.07, 9);
      put(print(basket, 1.7), 3, -1.42, -0.38, 0.13, 7);
      put(print(lake, 1.8), 4, -0.78, -0.12, 0.2, -3);
      put(models.clip("#ff8a4d"), 1, -0.76, 0.78, 0.24, -3);
    },
    async () => {
      const put = around("work");
      const [{ mirror, lean, dock, starlink }, loaded] = await Promise.all([
        pictures("mirror", "lean", "dock", "starlink"),
        Promise.all(Object.entries(LOGOS).map(async ([name, logo]) => [name, await load(logo)] as const)),
      ]);
      logos = Object.fromEntries(loaded) as Record<LogoName, papers.Picture>;
      printReceipt();
      put(scaled(receipt, RECEIPT.scale), 0, RECEIPT.x, RECEIPT.y, 0.02, -1.5);
      put(dome("#ff9fb3"), 0, -1.72, 1.06, 0.06);
      put(print(mirror, 1.7), 1, 0.4, -0.18, 0.04, 8);
      put(print(lean, 1.7), 2, 1.42, -0.2, 0.07, -8);
      put(print(dock, 1.6), 3, 0.42, -0.62, 0.13, -5);
      put(print(starlink, 1.66), 4, 1.22, -0.6, 0.2, 3);
      if (!phone) for (const job of WORK) waiting.push({ object: jobCard(job).object });
    },
    async () => {
      // koi for Magikarp, dinner for Nuvo
      const put = around("projects");
      const { tacos, katsu, koi } = await pictures("tacos", "katsu", "koi");
      put(card(papers.menu(), "#fffdf6", { roughness: 0.6 }), 0, 1.12, -0.02, 0.02, -2);
      put(dome("#7fb8f0"), 0, 1.8, 1.08, 0.06);
      put(print(tacos, 1.65), 1, -1.42, 0.2, 0.02, -10);
      put(print(katsu, 1.7), 2, -0.54, 0.24, 0.07, 9);
      put(print(koi, 1.75), 3, -0.85, -0.2, 0.13, -3);
      put(scaled(models.koi(), 0.98), 1, -0.86, 0.68, 0.2, -4);
    },
    async () => {
      const put = around("reading");
      const { stacks, bench, library } = await pictures("stacks", "bench", "library");
      put(card(papers.reading(), "#ffe998"), 0, -1.04, 0.6, 0.02, -2.5);
      put(card(papers.writing(), "#fffdf6"), 0.5, -1.06, -0.58, 0.03, 2);
      put(dome("#ff8a4d"), 0, -0.38, 1.07, 0.05);
      put(dome("#6fc064"), 0.5, -0.38, -0.1, 0.06);
      put(print(stacks, 1.8), 1, 1.45, 0.2, 0.02, 10);
      put(print(bench, 1.75), 2, 0.58, 0.22, 0.07, -9);
      put(print(library, 1.75), 3, 0.95, -0.18, 0.13, 3);
      put(scaled(models.sofa(), 0.8), 2, 0.92, 0.76, 0.18, 3);
    },
    async () => {
      const put = around("outside-work");
      const { glass, flame, cat, charlie, art } = await pictures("glass", "flame", "cat", "charlie", "art");
      put(card(papers.tape(), "#cdb8f0", { roughness: 0.3, curl: 0.03 }), 0, 1.05, 0.76, 0.02, 3);
      put(card(papers.outside(), "#ffd0d8"), 0, 1.05, -0.36, 0.03, -2);
      put(dome("#ffd149"), 0, 1.66, 0.13, 0.06);
      put(print(glass, 1.8), 1, -1.45, 0.32, 0.02, -10);
      put(print(flame, 1.8), 2, -0.6, 0.3, 0.07, 9);
      put(print(cat, 1.6), 3, -1.4, -0.38, 0.13, 8);
      put(print(charlie, 1.45, "charlie"), 4, -0.8, -0.14, 0.2, -4);
      put(models.kitty(), 4, -0.76, 0.68, 0.23, 5);
      // nowhere near a chapter, so only found on the way out
      drop(print(art, 1.5), "outside-work", 5, -3.75, -13.4, 0.02, -4);
      drop(models.kitty(), "outside-work", 5, -3.75, -12.75, 0.11);
      // spare letters, only noticed from across the room
      for (const [char, color, x, y, degrees] of [
        ["S", 4, 3.9, -13.9, 14],
        ["I", 0, 4, -6.75, 24],
        ["A", 4, 0.9, -10.17, -12],
        ["H", 1, 3.5, -2.95, 9],
        ["V", 1, -1.5, -13.7, 12],
      ] as const)
        stick(models.letter(char, LETTERS[color], 0.5), x, y, 0, degrees);
    },
    async () => {
      const put = around("contact");
      const board = models.boardFrame();
      const sheet = models.paper(papers.board(0), "#f7f6f2", { curl: 0, roughness: 0.2 });
      sheet.group.position.z = 0.03;
      board.add(sheet.group);
      whiteboard = sheet.ink;
      put(board, 0, -0.15, 0.05, 0.02, 1.2);
      put(card(papers.elsewhere(), "#ffe998", { curl: 0.16 }), 1, 1.22, -0.62, 0.22, -6);
    },
    async () => {
      const photos = pictures("rumor", "charliecut", "city", "starlink", "ben");
      let vertices = 0;
      for (const mesh of furniture.build(await fetchRoom(signal))) {
        await prepare(mesh);
        if (signal.aborted) return;
        scene.add(mesh);
        dirty = true;
        vertices += mesh.geometry.attributes.position.count;
        if (vertices > 40000) {
          vertices = 0;
          await nextFrame();
        }
      }
      const { rumor, charliecut, city, starlink, ben } = await photos;
      const inRoom = (object: THREE.Object3D, x: number, y: number, z: number) => {
        object.position.set(x, y, z);
        waiting.push({ object });
      };
      inRoom(models.sticker(rumor, 14, detail, 0.15), 15.6, FLOOR + 7.05, 5.1);
      const cat = models.sticker(charliecut, 3.75, detail, 0.13);
      cat.rotation.z = -0.29;
      inRoom(cat, 24.6, FLOOR + 5.5, 5.5);
      [city, starlink, ben].forEach((image, i) => inRoom(models.poster(image, 5.5, 7.7), 16.5 + i * 10, 5.2, -8.4));
      // over the decks
      const sheet = papers.mixes();
      const mixes = card(sheet, "#fff5cc", { curl: 0 });
      mixes.add(models.posterRails(sheet.w, sheet.h, "#8ccb7a"));
      inRoom(scaled(mixes, 4.9), 69.7, -3.25, -8.35);
    },
  ];

  /* ---------- cards about jobs ---------- */
  // One card at a time, taking turns. Hovering or focusing a job brings up its card and holds it there. Phones have no
  // room for the cards, so tapping a job unfolds its details from the receipt instead.
  const RECEIPT = { x: -1.2, y: -0.02, scale: 0.92, curl: 0.2 }; // from the middle of the work chapter
  const CARD = { x: 0.92, top: 1.28 };
  const cards = new Map<Job, Swinging>();
  let showing = WORK[0];
  let shownAt = 0;
  let held = false; // by the mouse or a finger
  let focused = false;
  let mouse: MouseEvent | undefined; // where the mouse is, if it's over the fridge

  const receipt = new THREE.Group();
  let logos: Record<LogoName, papers.Picture> | undefined;
  let opened: Job | undefined; // the job that's unfolded, or about to be
  let strip: { job: Job; shown: number; unfold: (open: number) => number } | undefined;
  let longer = 0; // how much the strip adds to the receipt

  /** Prints the receipt, with a folded strip for `open` if there is one. */
  function printReceipt(open?: Job) {
    if (!logos) return;
    for (const mesh of receipt.children.flatMap((sheet) => sheet.children as models.InkMesh[])) {
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
    const sheet = papers.receipt(logos, { phone, open });
    strip = undefined;
    longer = 0;
    if (open && sheet.fold) {
      const { group, unfold } = models.foldedPaper(sheet, sheet.fold, "#fffdf6", RECEIPT.curl);
      strip = { job: open, shown: 0, unfold };
      receipt.clear().add(group);
    } else receipt.clear().add(card(sheet, "#fffdf6", { curl: RECEIPT.curl }));
    dirty = true;
  }
  function foldReceipt(dt: number) {
    if (current !== "work" || !phone) opened = undefined;
    if (!strip) {
      if (opened) printReceipt(opened);
      return;
    }
    const due = strip.job === opened;
    if (due && strip.shown === 1) return;
    strip.shown = still ? +due : THREE.MathUtils.clamp(strip.shown + (due ? dt / 0.55 : -dt / 0.25), 0, 1);
    if (!due && !strip.shown) return printReceipt();
    longer = strip.unfold(1 - (1 - strip.shown) ** 3) * RECEIPT.scale;
    dirty = true;
  }

  function jobCard(job: Job) {
    const sheet = papers.jobCard(job);
    const object = card(sheet, "#ffe998", { curl: 0.1 });
    const pin = dome("#ff8a4d");
    pin.position.set(sheet.w / 2 - 0.2, sheet.h / 2 - 0.08, 0.05);
    object.add(pin);
    object.visible = false;
    const z = 0.55;
    const [cx, cy] = CENTERS.work;
    object.position.set(cx + CARD.x, cy + CARD.top - sheet.h / 2, z);
    const item: Swinging = { object, z, rotation: 0.02, shown: 0, swing: 0.5 };
    cards.set(job, item);
    return item;
  }
  function show(job: Job) {
    showing = job;
    if (!cards.has(job)) putUp({ object: jobCard(job).object }); // the window was phone-shaped until now
  }
  const showJob = (company?: string) => {
    const job = WORK.find((candidate) => candidate.company === company);
    if (phone && (job || focused)) opened = job;
    else if (job) show(job);
    focused = !!job;
  };
  /** Holds the card for whatever is at a point: a job on the receipt, or the card itself. */
  function point(event: MouseEvent) {
    const { hot, object } = hit(event);
    const onCard = !!object && object === cards.get(showing)?.object;
    held = !!hot?.job || onCard;
    if (hot?.job) show(hot.job);
    return hot;
  }
  function turnCards(now: number, scroll: number, dt: number) {
    const up = !phone && !!logos && beatsInto(shots, "work", scroll) >= 1;
    if (up) show(showing);
    if (current !== "work") held = false;
    if (held || focused || !up || current !== "work") shownAt = now;
    // long enough to read it
    else if (!still && now - shownAt > 2500 + showing.details.join().length * 24) {
      show(WORK[(WORK.indexOf(showing) + 1) % WORK.length]);
      shownAt = now;
    }
    for (const [job, item] of cards) swing(item, up && job === showing, dt);
  }

  /* ---------- camera ---------- */
  let pose: Pose | undefined;
  let current: ChapterId | undefined;
  const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
  function poseFor({ chapter, opens, x, y, w, h, yaw, roll, lift }: Shot): Pose {
    // step back from the receipt to fit what's unfolded
    if (longer && chapter === "work" && opens) {
      y -= longer / 2;
      h = Math.max(h, 2.6 + longer);
    }
    const distance = Math.max((h * height) / (height - NAV), w / camera.aspect) / 2 / halfView;
    return { x, y, distance, yaw, roll, lift };
  }
  function aim(scroll: number): { shot: Shot; goal: Pose } {
    const found = shots.findIndex((shot) => scroll < shot.end);
    const index = found < 0 ? shots.length - 1 : found;
    const shot = shots[index],
      previous = shots[index - 1];
    const goal = poseFor(shot);
    if (previous && scroll < shot.start) {
      const travelled = (scroll - previous.end) / (shot.start - previous.end);
      const k = shot.pan ? travelled : ease(travelled);
      const from = poseFor(previous);
      for (const key of POSE_KEYS) goal[key] = from[key] + (goal[key] - from[key]) * k;
      if (!shot.wide) goal.distance *= 1 + Math.sin(k * Math.PI) * 0.16; // step back while crossing the door
    } else goal.distance *= 1 - 0.035 * Math.min(1, (scroll - shot.start) / (shot.end - shot.start));
    return { shot, goal };
  }

  /* ---------- frame ---------- */
  let last = 0,
    start = 0,
    frame = 0;
  function swing(item: Swinging, due: boolean, dt: number) {
    if (item.shown === (due ? 1 : 0)) return;
    item.shown = still ? +due : THREE.MathUtils.clamp(item.shown + (due ? dt / 0.2 : -dt / 0.13), 0, 1);
    const away = (1 - item.shown) ** 3;
    const { object } = item;
    object.visible = item.shown > 0.02;
    object.position.z = item.z + away * 1.5;
    object.rotation.z = item.rotation + away * item.swing * 0.9;
    object.rotation.x = -away * 0.7 + Math.sin(item.shown * Math.PI) * (1 - item.shown) * 0.2;
    dirty = true;
  }
  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const scroll = scrollY / height;

    for (const item of drops) {
      const due =
        item.chapter === "start" ? now - start > 250 + item.beat * 90 : isDue(shots, item.chapter, item.beat, scroll);
      swing(item, due, dt);
    }
    turnCards(now, scroll, dt);
    foldReceipt(dt);

    if (whiteboard) {
      const written = Math.floor((beatsAfter(shots, "contact", scroll) + 0.6) * 2.6);
      const step = THREE.MathUtils.clamp(written, 0, papers.BOARD_STEPS);
      if (step !== boardStep) {
        boardStep = step;
        const board = papers.board(step);
        const map = whiteboard.material.map!;
        map.image = board.canvas;
        map.needsUpdate = true;
        whiteboard.userData.hot = board.hot;
        dirty = true;
      }
    }

    const { shot, goal } = aim(scroll);
    if (!pose || jump || still) {
      if (!pose || jump || POSE_KEYS.some((key) => pose![key] !== goal[key])) dirty = true;
      pose = goal;
      jump = false;
    } else {
      const k = 1 - Math.exp(-dt * 11);
      let moved = 0;
      for (const key of POSE_KEYS) {
        const step = (goal[key] - pose[key]) * k;
        pose[key] += step;
        moved += Math.abs(step);
      }
      if (moved > 1e-5) dirty = true;
      if (moved > 1e-3 && mouse && current === "work") point(mouse); // things moved under the mouse
    }
    if (shot.chapter !== current) onChapter((current = shot.chapter));
    if (!dirty) return;
    dirty = false;
    draw(pose);
  }

  function draw({ x, y, distance, yaw, roll, lift }: Pose) {
    camera.position.set(x + Math.sin(yaw) * distance, y + distance * lift, Math.cos(yaw) * distance);
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(x, y, 0);

    // The sun follows the camera, so its shadow map only covers what's in view.
    const reach = Math.max(3.4, distance * 0.42);
    const away = Math.max(1, reach / 12);
    sun.target.position.set(x, y, 0);
    sun.position.set(x - 5 * away, y + 8 * away, 12 * away);
    const side = reach * 1.5,
      top = reach * 1.2;
    Object.assign(sun.shadow.camera, { left: -side, right: side, top, bottom: -top, near: 0.5, far: 60 + reach });
    sun.shadow.camera.updateProjectionMatrix();

    const { width: w, height: h } = renderer.domElement;
    const cell = world.uCell.value;
    world.uSlack.value = ((distance * 2 * halfView) / rows) * 0.3;

    // the pixel world, on whole big pixels, so it can overhang the canvas
    const shift = (-NAV / 2) * density; // centre the shot in what the nav leaves free
    camera.setViewOffset(w, h, 0, h - rows * cell + shift, columns * cell, rows * cell);
    camera.layers.set(0);
    scene.background = background;
    renderer.shadowMap.autoUpdate = true;
    renderer.setRenderTarget(pixelTarget!);
    renderer.render(scene, camera);

    // photos and type
    camera.setViewOffset(w, h, 0, shift, w, h);
    camera.layers.set(CLEAR);
    scene.background = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(clearTarget!);
    renderer.clear();
    renderer.render(scene, camera);
    camera.layers.set(0);

    renderer.setRenderTarget(null);
    renderer.render(flat, screenCamera);
  }

  /* ---------- input ---------- */
  function go(chapter: ChapterId, behavior: ScrollBehavior = still ? "instant" : "smooth") {
    const shot = shots.find((candidate) => candidate.opens && candidate.chapter === chapter)!;
    scrollTo({ top: chapter === "start" ? 0 : shot.rest * height, behavior });
  }

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  /** What's at a point: the thing on the fridge, and the link or job on it. */
  function hit({ clientX, clientY }: MouseEvent): { hot?: papers.Hot; object?: THREE.Object3D | null } {
    pointer.set((clientX / width) * 2 - 1, 1 - (clientY / height) * 2);
    ray.setFromCamera(pointer, camera);
    const visible = touchable.filter((object) => object.visible);
    const [front] = ray.intersectObjects(visible); // on layer 0, so the paper is hit and not its ink
    const object = front?.object.parent;
    const ink = object?.children.find((mesh) => mesh.userData.hot);
    if (!ink || !front.uv) return { object };
    const { x } = front.uv,
      y = 1 - front.uv.y;
    const hot = ink.userData.hot as papers.Hot[];
    return {
      object,
      hot: hot.find((area) => x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h),
    };
  }

  function listen() {
    addEventListener("resize", resize, { signal });
    canvas.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType === "touch") return;
        mouse = event;
        canvas.classList.toggle("hot", !!point(event)?.href);
      },
      { signal },
    );
    canvas.addEventListener(
      "pointerleave",
      () => {
        mouse = undefined;
        held = false;
      },
      { signal },
    );
    let touched = false; // Safari says a tap's click came from a mouse, so ask the event before it
    canvas.addEventListener("pointerdown", (event) => void (touched = event.pointerType !== "mouse"), { signal });
    canvas.addEventListener(
      "click",
      (event) => {
        const { hot } = hit(event);
        const href = hot?.href;
        if (href?.startsWith("mailto:")) location.href = href;
        else if (href) window.open(href, "_blank", "noopener");
        if (href) return;
        if (!phone) {
          if (touched) point(event); // hovering already does this for a mouse
        } else if (hot?.job) opened = hot.job === opened ? undefined : hot.job;
      },
      { signal },
    );

    // Sideways input moves along too: trackpad, touch and arrow keys all drive the same scroll.
    const active = { signal, passive: false };
    canvas.addEventListener(
      "wheel",
      (event) => {
        if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
        event.preventDefault();
        scrollBy({ top: event.deltaX, behavior: "instant" });
      },
      active,
    );
    let touch: { x: number; y: number; sideways?: boolean } | undefined;
    canvas.addEventListener(
      "touchstart",
      ({ touches }) => (touch = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : undefined),
      { signal, passive: true },
    );
    canvas.addEventListener(
      "touchmove",
      (event) => {
        if (!touch) return;
        const { clientX: x, clientY: y } = event.touches[0];
        const dx = touch.x - x,
          dy = touch.y - y;
        if (touch.sideways === undefined && Math.hypot(dx, dy) >= 10) touch.sideways = Math.abs(dx) > Math.abs(dy);
        if (!touch.sideways) return;
        event.preventDefault();
        scrollBy({ top: dx * 2.2, behavior: "instant" });
        touch.x = x;
        touch.y = y;
      },
      active,
    );
    document.addEventListener(
      "keydown",
      (event) => {
        const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!direction || event.metaKey || event.altKey || event.ctrlKey) return;
        event.preventDefault();
        scrollBy({ top: direction * height * 0.3, behavior: still ? "instant" : "smooth" });
      },
      { signal },
    );
  }

  /* ---------- open ---------- */
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    track.style.height = "";
    environment.dispose();
    pixelTarget?.depthTexture?.dispose();
    pixelTarget?.dispose();
    clearTarget?.dispose();
    renderer.dispose();
  });
  resize();
  const furniture = furnish();
  scene.add(...furniture.backdrop);
  const [[low, high], fridge, first] = await firstFiles;
  signal.throwIfAborted();
  composite.uniforms.la.value = low;
  composite.uniforms.lb.value = high;
  buildStart(first);
  const meshes = [...furniture.build(fridge)];
  await Promise.all([
    ...[...furniture.backdrop, ...meshes, ...waiting.map(({ object }) => object)].map(prepare),
    renderer.compileAsync(flat, screenCamera),
  ]);
  signal.throwIfAborted();
  scene.add(...meshes);
  waiting.splice(0).forEach(putUp);
  listen();
  start = last = performance.now();
  frame = requestAnimationFrame(tick);

  void (async () => {
    for (const build of builders) {
      await build();
      for (const item of waiting.splice(0)) {
        await prepare(item.object);
        await nextFrame();
        if (signal.aborted) return;
        upload(item.object);
        putUp(item);
      }
    }
    loading.clear();
  })().catch((error: unknown) => signal.aborted || console.error(error));

  return { go, chapter: () => current, showJob };
}
