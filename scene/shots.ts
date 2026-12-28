// The camera's path: a list of framings in scroll order, measured in fridge units and screen heights.
import type { ChapterId } from "@/content/site";

/** Centre x and y, width and height. Each framing is a rectangle that has to fit on screen. */
type Rect = [x: number, y: number, w: number, h: number];
type Framing = {
  chapter: ChapterId;
  desktop: Rect;
  /** Phones see a chapter in one or two parts. */
  phone: Rect[];
  yaw?: number;
  roll?: number;
  lift?: number;
  /** In the room, rather than up against the fridge. */
  wide?: boolean;
  /** Moves sideways at a steady speed. */
  pan?: boolean;
};

export const CENTERS: Record<ChapterId, [x: number, y: number]> = {
  start: [0, 0.1],
  background: [-2.35, -4.35],
  work: [2.05, -5.0],
  projects: [-2.3, -7.75],
  reading: [2.05, -8.5],
  "outside-work": [-2.35, -11.1],
  contact: [1.75, -12.0],
  room: [0, -5],
  mixes: [69.7, -3.9],
};

/** How many beats of scroll each chapter's things take to arrive. */
const BEATS: Partial<Record<ChapterId, number>> = {
  background: 5,
  work: 5,
  projects: 4,
  reading: 4,
  "outside-work": 5,
  contact: 2,
};
const BEAT = 0.3;

const FRAMINGS: Framing[] = [
  { chapter: "start", desktop: [0, 0.1, 7.3, 4.65], phone: [[0, -1.25, 3.7, 6]], yaw: 0.1, roll: -0.02 },
  {
    chapter: "background",
    desktop: [0, 0, 4.2, 2.7],
    phone: [
      [-0.85, 0, 2.05, 3],
      [1.14, -0.02, 1.72, 2.6],
    ],
    yaw: -0.16,
    roll: 0.035,
  },
  {
    chapter: "work",
    desktop: [0.06, 0.04, 4.3, 2.95],
    phone: [
      [0.86, 0.1, 2.15, 3.2],
      [-1.2, -0.02, 1.6, 2.9],
    ],
    yaw: 0.15,
    roll: -0.03,
  },
  {
    chapter: "projects",
    desktop: [0, -0.02, 4.2, 2.8],
    phone: [
      [-0.85, 0, 2.05, 3],
      [1.14, 0, 1.72, 2.8],
    ],
    yaw: -0.13,
    roll: -0.03,
  },
  {
    chapter: "reading",
    desktop: [0, 0, 4.0, 2.65],
    phone: [
      [0.75, 0, 2.05, 3],
      [-1.03, 0, 1.75, 2.9],
    ],
    yaw: 0.16,
    roll: 0.03,
  },
  {
    chapter: "outside-work",
    desktop: [0, 0, 4.1, 2.75],
    phone: [
      [-0.85, 0, 2.05, 3],
      [1.06, 0, 1.7, 2.9],
    ],
    yaw: -0.15,
    roll: 0.025,
  },
  { chapter: "contact", desktop: [0.12, 0, 4.4, 2.9], phone: [[0.08, 0, 3.75, 4]], yaw: 0.08, roll: -0.015 },
  // pull back to see the room, then walk along it
  { chapter: "room", desktop: [0, 0, 30, 29], phone: [[0, 0, 11, 29]], wide: true, lift: 0.07 },
  { chapter: "room", desktop: [70, 0, 30, 29], phone: [[72, 0, 11, 29]], wide: true, lift: 0.07, pan: true },
  { chapter: "mixes", desktop: [0, 0, 20, 16.4], phone: [[0, 0, 13.8, 20]], wide: true, lift: 0.02 },
];

export type Shot = {
  chapter: ChapterId;
  /** The chapter starts here. */
  opens: boolean;
  /** The camera arrives at scroll position `start` and holds until `end`. */
  start: number;
  end: number;
  x: number;
  y: number;
  w: number;
  h: number;
  yaw: number;
  roll: number;
  lift: number;
  wide: boolean;
  pan: boolean;
};

export function planShots(phone: boolean): Shot[] {
  const shots: Shot[] = [];
  let scroll = 0;
  for (const { chapter, desktop, phone: parts, yaw = 0, roll = 0, lift = -0.05, wide = false, pan = false } of FRAMINGS)
    (phone ? parts : [desktop]).forEach(([dx, dy, w, h], part) => {
      const first = chapter === "start";
      const travel = first ? 0 : pan ? 72 / (phone ? 13 : 20) : wide ? 1.1 : part ? 0.5 : 0.75;
      const hold = wide ? 0.25 : part ? 0.55 : 0.35 + (BEATS[chapter] ?? 0) * BEAT + (chapter === "contact" ? 0.9 : 0);
      const [cx, cy] = CENTERS[chapter];
      const start = scroll + travel;
      scroll = start + hold;
      const opens = part === 0 && !pan;
      shots.push({
        chapter,
        opens,
        start,
        end: scroll,
        x: cx + dx,
        y: cy + dy,
        w,
        h,
        yaw: phone ? yaw * 0.6 : yaw,
        roll,
        lift,
        wide,
        pan,
      });
    });
  return shots;
}

/** How many beats into `chapter` the reader is. Negative before it starts. */
export function beatsInto(shots: Shot[], chapter: ChapterId, scroll: number) {
  const opening = shots.find((shot) => shot.opens && shot.chapter === chapter)!;
  return (scroll - opening.start + 0.22) / BEAT;
}
export const beatsAfter = (shots: Shot[], chapter: ChapterId, scroll: number) =>
  beatsInto(shots, chapter, scroll) - (BEATS[chapter] ?? 0);
