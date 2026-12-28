// The camera's path: a list of framings in scroll order, measured in fridge units and screen heights.
import type { ChapterId } from "@/content/site";

/** Centre x and y, width and height. Each framing is a rectangle that has to fit on screen. */
type Rect = [x: number, y: number, w: number, h: number];
type Framing = {
  chapter: ChapterId;
  desktop: Rect;
  /** Phones see a chapter in one or two parts. */
  phone: Rect[];
  /** On phones, the words come first and the photos are in the second part. */
  wordsFirst?: boolean;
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
/** Screens of scroll in a beat. Phones go faster, since they have more stops to make. */
const BEAT = 0.3,
  PHONE_BEAT = 0.2;

const FRAMINGS: Framing[] = [
  { chapter: "start", desktop: [0, 0.1, 7.3, 4.65], phone: [[0, -0.48, 3.7, 6]], yaw: 0.1, roll: -0.02 },
  {
    chapter: "background",
    desktop: [0, 0, 4.2, 2.7],
    phone: [
      [-1, 0.02, 2.5, 3],
      [1.12, -0.02, 1.76, 2.5],
    ],
    yaw: -0.16,
    roll: 0.035,
  },
  {
    chapter: "work",
    desktop: [0.06, 0.04, 4.3, 2.95],
    phone: [
      [-1.2, -0.02, 1.6, 2.9],
      [0.9, -0.38, 2.4, 2.6],
    ],
    wordsFirst: true,
    yaw: 0.15,
    roll: -0.03,
  },
  {
    chapter: "projects",
    desktop: [0, -0.02, 4.2, 2.8],
    phone: [
      [1.12, 0, 1.72, 2.8],
      [-0.98, 0.1, 2.5, 2.8],
    ],
    wordsFirst: true,
    yaw: -0.13,
    roll: -0.03,
  },
  {
    chapter: "reading",
    desktop: [0, 0, 4.0, 2.65],
    phone: [
      [-1.04, 0, 1.75, 2.6],
      [1, 0.1, 2.5, 2.8],
    ],
    wordsFirst: true,
    yaw: 0.16,
    roll: 0.03,
  },
  {
    chapter: "outside-work",
    desktop: [0, 0, 4.1, 2.75],
    phone: [
      [1.06, 0, 1.74, 2.9],
      [-1, 0, 2.5, 2.9],
    ],
    wordsFirst: true,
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
  /** The chapter's photos arrive here. */
  photos: boolean;
  /** The camera arrives at scroll position `start` and holds until `end`. */
  start: number;
  end: number;
  /** Where links to this shot scroll to. */
  rest: number;
  /** Screens of scroll in a beat. */
  beat: number;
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
  const beat = phone ? PHONE_BEAT : BEAT;
  let scroll = 0;
  for (const framing of FRAMINGS) {
    const { chapter, yaw = 0, roll = 0, lift = -0.05, wide = false, pan = false, wordsFirst = false } = framing;
    const parts = phone ? framing.phone : [framing.desktop];
    parts.forEach(([dx, dy, w, h], part) => {
      const photos = part === (wordsFirst ? parts.length - 1 : 0) && !pan;
      const arrivals = photos ? (BEATS[chapter] ?? 0) * beat : 0;
      const travel = chapter === "start" ? 0 : pan ? 72 / 20 : wide ? 1.1 : part ? 0.45 : phone ? 0.6 : 0.75;
      const hold = wide ? 0.25 : photos ? 0.35 + arrivals + (chapter === "contact" ? 0.9 : 0) : 0.8;
      const [cx, cy] = CENTERS[chapter];
      const start = scroll + travel;
      scroll = start + hold;
      shots.push({
        chapter,
        opens: part === 0 && !pan,
        photos,
        start,
        end: scroll,
        rest: photos ? scroll - 0.04 : start + 0.15, // once everything is up
        beat,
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
  }
  return shots;
}

/** How many beats into `chapter` the reader is. Negative before it starts. */
export function beatsInto(shots: Shot[], chapter: ChapterId, scroll: number) {
  const { start, beat } = shots.find((shot) => shot.opens && shot.chapter === chapter)!;
  return (scroll - start + 0.22) / beat;
}
export const beatsAfter = (shots: Shot[], chapter: ChapterId, scroll: number) =>
  beatsInto(shots, chapter, scroll) - (BEATS[chapter] ?? 0);

/** Whether it's time for something to go up. Beats from 1 on are for the photos, wherever they are. */
export function isDue(shots: Shot[], chapter: ChapterId, beat: number, scroll: number) {
  const photos = shots.find((shot) => shot.photos && shot.chapter === chapter)!;
  if (beat < 1 || photos.opens) return beatsInto(shots, chapter, scroll) >= beat;
  return (scroll - photos.start + 0.4) / photos.beat >= beat;
}
