// The page and the fridge use the same files, so each one is downloaded once.
import type { StaticImageData } from "next/image";
import type { ChapterId, LogoName } from "./site";
import art from "@/photos/art.jpg";
import basket from "@/photos/basket.jpg";
import ben from "@/photos/ben.jpg";
import bench from "@/photos/bench.jpg";
import booth from "@/photos/booth.jpg";
import cat from "@/photos/cat.jpg";
import chair from "@/photos/chair.jpg";
import charlie from "@/photos/charlie.jpg";
import charliecut from "@/photos/charliecut.png";
import city from "@/photos/city.jpg";
import dock from "@/photos/dock.jpg";
import flame from "@/photos/flame.jpg";
import glass from "@/photos/glass.jpg";
import jsit from "@/photos/jsit.png";
import katsu from "@/photos/katsu.jpg";
import koi from "@/photos/koi.jpg";
import lake from "@/photos/lake.jpg";
import lean from "@/photos/lean.jpg";
import library from "@/photos/library.jpg";
import mirror from "@/photos/mirror.jpg";
import rumor from "@/photos/rumor.png";
import stacks from "@/photos/stacks.jpg";
import starlink from "@/photos/starlink.jpg";
import tacos from "@/photos/tacos.jpg";
import torii from "@/photos/torii.jpg";
import window from "@/photos/window.jpg";
import aws from "@/logos/aws.png";
import darkmatter from "@/logos/darkmatter.png";
import eclipse from "@/logos/eclipse.png";
import egnyte from "@/logos/egnyte.png";
import medeloop from "@/logos/medeloop.png";
import pedestal from "@/logos/pedestal.png";

export const PHOTOS = {
  jsit: { src: jsit, alt: "Vishaal sitting on the floor in a pink football shirt" },
  booth: { src: booth, alt: "Vishaal on the phone in an old telephone box" },
  chair: { src: chair, alt: "Vishaal sitting in a red armchair beside a shelf of toys" },
  torii: { src: torii, alt: "Vishaal under a row of red torii gates" },
  window: { src: window, alt: "Vishaal walking across a lawn, seen through a round window" },
  basket: { src: basket, alt: "Vishaal in a hot air balloon, with two more balloons behind" },
  lake: { src: lake, alt: "Vishaal on the shore of a lake" },
  mirror: { src: mirror, alt: "Vishaal taking a photo in a round mirror" },
  lean: { src: lean, alt: "Vishaal leaning into the frame in front of a long painting" },
  dock: { src: dock, alt: "Vishaal in a hard hat and orange vest, wheeling a tool case past a ship" },
  starlink: { src: starlink, alt: "Starlink dishes laid out on the deck of a ship" },
  tacos: { src: tacos, alt: "Plates of tacos on an orange table" },
  katsu: { src: katsu, alt: "Tonkatsu with cabbage, rice and miso soup" },
  koi: { src: koi, alt: "Vishaal photographing koi through the glass of a tank" },
  stacks: { src: stacks, alt: "Vishaal between tall library stacks" },
  bench: { src: bench, alt: "Vishaal reading a red book on a bench" },
  library: { src: library, alt: "Vishaal reading on a black sofa in a library" },
  glass: { src: glass, alt: "A stained glass ceiling" },
  flame: { src: flame, alt: "Vishaal watching a burner fill a red balloon" },
  cat: { src: cat, alt: "Vishaal feeding a fluffy cat in a wooden tub" },
  charlie: { src: charlie, alt: "Charlie, a black and white cat, lying beside a laptop" },
  art: { src: art, alt: "Vishaal posing in front of a painting" },
  rumor: { src: rumor, alt: "Vishaal sitting with one leg crossed, in sunglasses" },
  charliecut: { src: charliecut, alt: "Charlie stretched out" },
  city: { src: city, alt: "The San Francisco skyline from a rooftop" },
  ben: { src: ben, alt: "Big Ben at dusk" },
} satisfies Record<string, { src: StaticImageData; alt: string }>;
export type PhotoName = keyof typeof PHOTOS;

export const LOGOS: Record<LogoName, StaticImageData> = { aws, darkmatter, eclipse, egnyte, medeloop, pedestal };

/** Photos shown with each section of the page. */
export const ALBUM: Partial<Record<ChapterId, PhotoName[]>> = {
  start: ["jsit", "booth", "chair"],
  background: ["torii", "window", "basket", "lake"],
  work: ["mirror", "lean", "dock", "starlink"],
  projects: ["tacos", "katsu", "koi"],
  reading: ["stacks", "bench", "library"],
  "outside-work": ["glass", "flame", "cat", "charlie", "art"],
  room: ["rumor", "charliecut", "city", "ben"],
};
