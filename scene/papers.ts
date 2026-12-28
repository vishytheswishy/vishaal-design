// Everything printed on the fridge, drawn to canvases. Sizes are in hundredths of a world unit.
// Type is Pixelify Sans over Geist Pixel.
import { ICONS } from "@/components/Icon";
import {
  type Article,
  CONTACT_NOTE,
  ELSEWHERE,
  EMAIL,
  INTRO,
  type IconName,
  type Job,
  LINKEDIN,
  LOFI,
  type LogoName,
  MIXES,
  OUTSIDE,
  PATH,
  PROJECTS,
  READING,
  SPOTIFY,
  STARTUPS_ADVISED,
  WORK,
  WRITING,
} from "@/content/site";

/** An image that has loaded, or a blank canvas standing in for one that didn't. */
export type Picture = HTMLImageElement | HTMLCanvasElement;
/** An area of a sheet that does something, as fractions of its width and height: a link, or a job with a note. */
export type Hot = { x: number; y: number; w: number; h: number; href?: string; job?: Job };
export type Sheet = { canvas: HTMLCanvasElement; hot: Hot[]; w: number; h: number };
type Draw = CanvasRenderingContext2D;
type TextStyle = { color?: string; align?: "left" | "center" | "right"; href?: string; big?: boolean };

const INK = "#2a2233";
const BLUE = "#3a58ad";
const RED = "#c4512a";
const GREEN = "#2f6b4f";
const SOFT = "#5f566c";
const PAPER = "#fffdf6";
let SCALE = 8.2; // canvas pixels per unit
/** Prints smaller, for screens that can't show more than `detail` pixels per world unit. */
export const printFor = (detail: number) => (SCALE = Math.min(SCALE, detail / 100));
const fontOf = (size: number, big = false) => (big ? `700 ${size}px "Pixelify"` : `${size}px "Geist Pixel"`);

export function newCanvas(
  width: number,
  height: number,
  options?: CanvasRenderingContext2DSettings,
): [HTMLCanvasElement, Draw] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext("2d", options)!];
}

/* ---------- dithered ink ---------- */
// Each ink fades into a second one, a square cell at a time, with the same 4x4 matrix as the room.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Second ink for headings. */
const MIX: Record<string, string> = {
  [RED]: "#ff9e5e",
  [GREEN]: "#63b06a",
  [BLUE]: "#8fc1f0",
  [INK]: "#a58bd8",
  [PAPER]: "#ffd95e",
};
/** Drop shadow for headings. */
const SHADOW: Record<string, string> = {
  [RED]: "#ffbd8a",
  [GREEN]: "#b3dda6",
  [BLUE]: "#c3e0fa",
  [INK]: "#cdb8f0",
  [PAPER]: INK,
};
/** Second ink for body text. */
const DEEP: Record<string, string> = {
  [INK]: "#6a4fa3",
  [SOFT]: "#8a5a86",
  [BLUE]: "#7a4fb8",
  [RED]: "#8f2f5a",
  [GREEN]: "#3a58ad",
  "#8d869c": "#a5748f",
};

const tiles = new Map<string, HTMLCanvasElement>();
/** A strip four cells wide that repeats sideways and thickens from `from` to `to`, top to bottom. */
function tile(g: Draw, color: string, rows: number, cell: number, from: number, to: number) {
  const key = [color, rows, cell, from, to].join();
  let strip = tiles.get(key);
  if (!strip) {
    const size = Math.max(1, Math.round(cell));
    const [canvas, q] = newCanvas(size * 4, size * rows);
    q.fillStyle = color;
    for (let y = 0; y < rows; y++) {
      const level = from + ((to - from) * y) / Math.max(1, rows - 1);
      for (let x = 0; x < 4; x++)
        if ((BAYER[(y % 4) * 4 + x] + 0.5) / 16 < level) q.fillRect(x * size, y * size, size, size);
    }
    tiles.set(key, (strip = canvas));
  }
  return g.createPattern(strip, "repeat")!;
}

let mask: Draw | undefined; // scratch space for one line of text
/** Draws a line with its left edge at `x`. All sizes are in canvas pixels; `unit` is the size of one sheet unit. */
function inkText(g: Draw, text: string, x: number, y: number, px: number, color: string, big: boolean, unit: number) {
  const m = (mask ??= newCanvas(1, 1)[1]);
  const pad = Math.ceil(px * 0.3);
  const font = fontOf(px, big);
  m.font = font;
  const w = Math.ceil(m.measureText(text).width) + pad * 2;
  const h = Math.ceil(px * 1.35);
  if (m.canvas.width < w) m.canvas.width = w;
  if (m.canvas.height < h) m.canvas.height = h;
  const stamp = (first: string, second: string, from: number, to: number, cell: number, offset: number) => {
    m.globalCompositeOperation = "source-over";
    m.clearRect(0, 0, m.canvas.width, m.canvas.height);
    m.font = font;
    m.fillStyle = first;
    m.fillText(text, pad, px);
    m.globalCompositeOperation = first === second ? "destination-in" : "source-atop";
    m.fillStyle = tile(m, second, Math.ceil(h / Math.max(1, Math.round(cell))), cell, from, to);
    m.fillRect(0, 0, w, h);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(m.canvas, 0, 0, w, h, Math.round(x - pad + offset), Math.round(y - px + offset), w, h);
    g.restore();
  };
  if (big) {
    const shadow = SHADOW[color] ?? "#fff";
    stamp(shadow, shadow, 0.5, 0.5, unit * 0.5, unit * 0.8);
    stamp(color, MIX[color] ?? color, -0.3, 0.62, unit * 0.5, 0);
  } else stamp(color, DEEP[color] ?? color, -0.1, 0.9, unit * 0.42, 0);
}

/** A centred caption, for a photo's mat. */
export function label(g: Draw, text: string, x: number, y: number, px: number) {
  g.font = fontOf(px, true);
  inkText(g, text, x - g.measureText(text).width / 2, y, px, RED, true, px / 20);
}

function wrapped(g: Draw, text: string, max: number, font: string) {
  g.font = font;
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const longer = lines.length ? lines.at(-1) + " " + word : word;
    if (lines.length && g.measureText(longer).width <= max) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/* ---------- a sheet of paper and its pens ---------- */
class Pen {
  readonly hot: Hot[] = [];
  constructor(
    readonly g: Draw,
    readonly w: number,
    readonly h: number,
  ) {}
  measure(text: string, size: number, big = false) {
    this.g.font = fontOf(size, big);
    return this.g.measureText(text).width;
  }
  /** Returns the width of the text. */
  text(
    text: string,
    x: number,
    y: number,
    size: number,
    { color = INK, align = "left", href, big = false }: TextStyle = {},
  ) {
    const width = this.measure(text, size, big);
    const left = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
    inkText(this.g, text, left * SCALE, y * SCALE, size * SCALE, color, big, SCALE);
    if (href) this.link(left - 2, y - size, width + 4, size * 1.45, href);
    return width;
  }
  /** Returns the baseline of the line after the last one. */
  wrap(text: string, x: number, y: number, max: number, leading: number, size: number, style: TextStyle = {}) {
    for (const line of wrapped(this.g, text, max, fontOf(size, style.big))) {
      this.text(line, x, y, size, style);
      y += leading;
    }
    return y;
  }
  /** An underlined link. Returns its width. */
  anchor(text: string, x: number, y: number, size: number, href: string, color = BLUE, drop = 2) {
    const width = this.text(text, x, y, size, { color, href });
    this.rect(x, y + drop, width, 0.7, color);
    return width;
  }
  icon(name: IconName, x: number, y: number, size: number, href: string) {
    this.g.save();
    this.g.translate(x, y);
    this.g.scale(size / 24, size / 24);
    this.g.fillStyle = BLUE;
    this.g.fill(new Path2D(ICONS[name]));
    this.g.restore();
    this.link(x - 3, y - 2, size + 6, size + 4, href);
  }
  rect(x: number, y: number, w: number, h: number, color: string) {
    this.g.fillStyle = color;
    this.g.fillRect(x, y, w, h);
  }
  dots(x: number, y: number, width: number) {
    for (let i = 0; i < width; i += 2.4) this.rect(x + i, y, 1.2, 0.8, INK);
  }
  /** A dithered wash that thickens from `from` to `to`, top to bottom. */
  fade(x: number, y: number, w: number, h: number, color: string, from = 0, to = 1, cell = 1) {
    const { g } = this;
    const px = Math.round(cell * SCALE);
    const rows = Math.max(1, Math.round((h * SCALE) / px));
    g.save();
    g.setTransform(1, 0, 0, 1, Math.round(x * SCALE), Math.round(y * SCALE));
    g.fillStyle = tile(g, color, rows, px, from, to);
    g.fillRect(0, 0, w * SCALE, rows * px);
    g.restore();
  }
  link(x: number, y: number, w: number, h: number, href: string) {
    this.area(x, y, w, h, { href });
  }
  area(x: number, y: number, w: number, h: number, does: Pick<Hot, "href" | "job">) {
    this.hot.push({ x: x / this.w, y: y / this.h, w: w / this.w, h: h / this.h, ...does });
  }
}

function sheet(w: number, h: number, tint: string, draw: (pen: Pen) => void): Sheet {
  const [canvas, g] = newCanvas(Math.round(w * SCALE), Math.round(h * SCALE));
  g.scale(SCALE, SCALE);
  const pen = new Pen(g, w, h);
  pen.fade(0, h - 26, w, 26, tint, -0.05, 0.85);
  pen.fade(0, 0, w, 7, tint, 0.6, -0.1);
  draw(pen);
  return { canvas, hot: pen.hot, w: w / 100, h: h / 100 };
}

/* ---------- the cards ---------- */
export const hello = () =>
  sheet(196, 105, "#ffd95e", (pen) => {
    pen.text(INTRO.title, 11, 31, 17, { big: true, color: RED });
    pen.wrap(INTRO.body, 11, 48, 176, 14, 11.4);
  });

export const path = () =>
  sheet(150, 200, "#ffd6de", (pen) => {
    const x = 11,
      size = 9.4,
      leading = 12.2;
    let y = 24;
    pen.text(PATH.title, x, y, 18, { big: true, color: RED });
    y += 20;
    pen.text("in order", x, y, size, { color: RED });
    y += leading;
    for (const major of PATH.dropped) {
      const width = pen.text(major, x, y, size, { color: "#8d869c" });
      pen.rect(x - 1, y - 3.8, width + 2, 1, RED);
      y += leading;
    }
    pen.fade(x - 2, y - 9, pen.measure(PATH.finished, size) + 4, 12.4, "#ffd95e", 0.35, 1.1);
    pen.text(PATH.finished, x, y, size);
    y += 22;
    pen.text("also", x, y, size, { color: RED });
    y += leading + 1;
    for (const { text, href, icon } of PATH.also) {
      if (href) {
        const width = pen.anchor(text, x, y, size, href);
        if (icon) pen.icon(icon, x + width + 5, y - size + 0.6, size * 1.15, href);
      } else y = pen.wrap(text, x, y, 130, leading - 1, size) + 3;
    }
  });

/** Bullets, then links in a row. Returns the baseline for what comes next. */
function bullets(pen: Pen, { details, links = [] }: Job, x: number, y: number, max: number, size: number) {
  const leading = size * 1.26,
    indent = size;
  for (const detail of details) {
    pen.rect(x, y - size * 0.52, size * 0.36, size * 0.36, RED);
    y = pen.wrap(detail, x + indent, y, max - indent, leading, size) + size * 0.4;
  }
  let left = x + indent;
  for (const { label, href } of links) left += pen.anchor(label, left, y + 1.5, size * 0.93, href) + size;
  return y + (links.length && size * 1.55);
}
/** The height of those bullets. */
function bulletsHeight({ details, links }: Job, max: number, size: number) {
  const g = (mask ??= newCanvas(1, 1)[1]);
  const lines = details.reduce((sum, detail) => sum + wrapped(g, detail, max - size, fontOf(size)).length, 0);
  return lines * size * 1.26 + details.length * size * 0.4 + (links ? size * 1.55 : 0);
}

/** A strip across a sheet that folds away like an accordion, in units from the sheet's top. */
export type Fold = { from: number; length: number; panels: number };
/** The work receipt. On phones each job can be opened, and `open` has its details in a strip below it. */
export function receipt(
  logos: Record<LogoName, Picture>,
  { phone, open }: { phone: boolean; open?: Job },
): Sheet & { fold?: Fold } {
  const left = 9,
    indent = 30,
    right = 142,
    small = 7,
    print = 7.8;
  const length = open ? bulletsHeight(open, right - left, print) + 13 : 0;
  const panels = 2 * Math.max(1, Math.round(length / 44));
  let fold: Fold | undefined;
  const paper = sheet(150, 252 + length, "#ffdcbc", (pen) => {
    let y = 23;
    pen.text("work", 75, y, 20, { big: true, align: "center" });
    pen.dots(left, (y += 9), right - left);
    y += 13;
    pen.g.imageSmoothingQuality = "high";
    for (const job of WORK) {
      const top = y - 9;
      const logo = logos[job.logo];
      const k = 16 / Math.max(logo.width, logo.height),
        w = logo.width * k,
        h = logo.height * k;
      pen.g.drawImage(logo, left + 8 - w / 2, y + 1.5 - h / 2, w, h);
      const width = pen.text(job.company, indent, y, 8.4);
      // there's more
      if (phone) pen.text(job === open ? "-" : "+", indent + width + 5, y, 8.4, { color: RED });
      for (let x = 0; x < width - 1; x += 2.4) pen.rect(indent + x, y + 2, 1.2, 0.8, RED);
      if (job.when) pen.text(job.when, right, y, small, { align: "right" });
      y += 9.4;
      for (const role of job.roles) {
        if (role.when) pen.text(role.when, right, y, small, { align: "right" });
        for (const line of role.lines) {
          pen.text(line, indent, y, small, { color: SOFT });
          y += 9;
        }
      }
      pen.area(0, top, 150, y - top - 4, { job });
      if (job === open) {
        const from = y - 4;
        fold = { from: from / 100, length: length / 100, panels };
        pen.rect(0, from, 150, length, "#fff1bd");
        for (let i = 0; i < panels; i++)
          pen.fade(
            0,
            from + (i * length) / panels,
            150,
            length / panels,
            "#ffd95e",
            i % 2 ? 0.3 : -0.1,
            i % 2 ? -0.1 : 0.3,
          );
        bullets(pen, job, left, from + 13, right - left, print);
        y += length;
      }
      y += 5.4;
    }
    pen.dots(left, (y -= 5), right - left);
    y += 11;
    pen.text("startups advised", left, y, small);
    pen.text(STARTUPS_ADVISED, right, y, small, { align: "right" });
    pen.text("linkedin.com/in/vishaaly", 75, y + 17, small, { align: "center", color: BLUE, href: LINKEDIN });
  });
  return { ...paper, fold };
}

/** A card with more about one job. */
export const jobCard = (job: Job) =>
  sheet(200, 45 + bulletsHeight(job, 178, 8.4), "#ffd95e", (pen) => {
    pen.text(job.company, 11, 27, 16, { big: true, color: RED });
    bullets(pen, job, 12, 43, 178, 8.4);
  });

export const menu = () =>
  sheet(148, 240, "#b3dda6", (pen) => {
    pen.rect(0, 0, 148, 32, GREEN);
    pen.fade(0, 0, 148, 32, "#63b06a", -0.2, 0.75);
    for (let i = 0; i < 148; i += 6) pen.rect(i, 32, 3, 3, "#63b06a");
    pen.text("projects", 10, 23, 18, { big: true, color: PAPER });
    let y = 51;
    for (const project of PROJECTS) {
      pen.text(project.name, 10, y, 13, { big: true, color: GREEN, href: project.links[0].href });
      pen.text(project.year, 138, y, 8.4, { align: "right", color: SOFT });
      y = pen.wrap(project.body, 10, y + 10, 130, 8.8, 7);
      let x = 10;
      for (const { label, href } of project.links) x += pen.anchor(label, x, y, 7, href, RED, 1.6) + 9;
      y += 14.8;
    }
  });

const articles = (title: string, height: number, tint: string, items: Article[]) =>
  sheet(150, height, tint, (pen) => {
    pen.text(title, 10, 22, 15, { big: true, color: RED });
    let y = 37;
    for (const item of items) {
      const top = y;
      y = pen.wrap(item.title, 10, y, 128, 9, 7.6);
      pen.text(item.source, 10, y, 6.6, { color: SOFT });
      pen.link(6, top - 8, 138, y - top + 11, item.href);
      y += 13;
    }
  });
export const reading = () => articles("reading", 98, "#ffd95e", READING);
export const writing = () => articles("writing", 94, "#b3dda6", WRITING);

/** A poster of the three newest mixes, each with a pixel record. */
export const mixes = () =>
  sheet(248, 134, "#ffd95e", (pen) => {
    const all = "everything on spotify",
      labels = ["#ff9e5e", "#8ccb7a", "#ffb0c0"];
    pen.text("mixes", 14, 32, 25, { big: true, color: RED });
    pen.anchor(all, 234 - pen.measure(all, 8.6), 29, 8.6, SPOTIFY);
    MIXES.forEach(({ name, href, detail }, i) => {
      const x = 14,
        y = 43 + i * 28;
      pen.rect(x + 4, y, 16, 24, INK);
      pen.rect(x, y + 4, 24, 16, INK);
      pen.rect(x + 2, y + 2, 20, 20, INK);
      pen.fade(x + 4, y, 16, 24, "#6a4fa3", -0.1, 0.6, 0.8);
      pen.rect(x + 8, y + 8, 8, 8, labels[i % labels.length]);
      pen.rect(x + 11, y + 11, 2, 2, PAPER);
      pen.text(name, x + 32, y + 11, 13);
      pen.text(detail, x + 32, y + 21.5, 8, { color: SOFT });
      pen.link(x - 2, y - 2, 224, 28, href);
    });
  });

export const tape = () =>
  sheet(128, 80, "#a58bd8", (pen) => {
    pen.rect(9, 8, 110, 50, PAPER);
    for (const [y, h, color, second] of [
      [32, 6, "#ff9e5e", "#ffd95e"],
      [38, 5, "#ffb0c0", PAPER],
      [43, 5, "#8ccb7a", "#d2eec7"],
    ] as const) {
      pen.rect(9, y, 110, h, color);
      pen.fade(9, y, 110, h, second, 0.7, 0);
    }
    pen.text(LOFI.title, 14, 22, 8.2, { color: BLUE });
    pen.rect(34, 30, 60, 20, INK);
    pen.rect(31, 33, 66, 14, INK);
    for (const x of [46, 82]) {
      pen.rect(x - 6, 36, 12, 8, PAPER);
      pen.rect(x - 4, 34, 8, 12, PAPER);
      pen.rect(x - 2, 38, 4, 4, INK);
    }
    pen.link(0, 0, 128, 80, LOFI.href);
  });

export const outside = () =>
  sheet(142, 127, "#ffa3b8", (pen) => {
    pen.text("outside work", 10, 24, 15.5, { big: true, color: RED });
    let y = 41;
    for (const { label, href } of OUTSIDE) {
      if (href) pen.anchor(label, 10, y, 8.6, href);
      else y = pen.wrap(label, 10, y, 122, 10.5, 8.6) - 10.5;
      y += 13;
    }
  });

export const elsewhere = () =>
  sheet(84, 78, "#ffd95e", (pen) => {
    ELSEWHERE.forEach(({ label, href }, i) => {
      const y = 19 + i * 16.4;
      pen.rect(9, y + 2.4, pen.text(label, 9, y, 10.4), 0.7, INK);
      pen.link(4, y - 11, 76, 16, href);
    });
  });

export const BOARD_STEPS = 7;
/** The whiteboard, with `step` letters of the heading written so far. The address arrives with the last one. */
export const board = (step: number) =>
  sheet(270, 170, "#e8ddfb", (pen) => {
    pen.text("contact".slice(0, step), 19, 74, 58, { big: true, color: BLUE });
    if (step < BOARD_STEPS) return;
    const width = pen.text(EMAIL, 21, 108, 15, { color: GREEN });
    pen.rect(21, 112, width, 1.2, GREEN);
    pen.link(14, 91, width + 14, 27, "mailto:" + EMAIL);
    pen.wrap(CONTACT_NOTE, 21, 131, 190, 15, 11.4, { color: RED });
  });
