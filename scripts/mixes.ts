// Asks Spotify for the three playlists Vishaal added to most recently, and saves them to content/mixes.json.
// Run: bunx playwright-core install chromium (once), then bun run mixes. It reads the public pages, so it needs no
// login or API key.
import { chromium } from "playwright-core";
const USER = "22r7genjh464siu4g3v2ndcbq";
const EXTRA = ["0dG6GLxi44Im2Rub2DDuBZ"]; // "mass appeal" is public but not shown on the profile
const DAY = 864e5,
  UNIT: Record<string, number> = { second: 1e3, minute: 6e4, hour: 36e5, day: DAY, week: 7 * DAY, month: 30 * DAY };
const when = (s: string) => {
  const m = s.match(/^(\d+) (second|minute|hour|day|week|month)s? ago$/);
  return m ? Date.now() - +m[1] * UNIT[m[2]] : /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(s) ? Date.parse(s) : NaN;
};

const browser = await chromium.launch(),
  ctx = await browser.newContext({ viewport: { width: 1600, height: 2400 }, locale: "en-US" });
const page = await ctx.newPage();
await page.goto(`https://open.spotify.com/user/${USER}/playlists`);
await page.waitForSelector('main a[href*="/playlist/"]');
const ids = new Set(EXTRA);
for (let i = 0; i < 10; i++) {
  for (const id of await page.$$eval('main a[href*="/playlist/"]', (a) =>
    a.map((x) => x.getAttribute("href")!.split("/").pop()!),
  ))
    if (!id.startsWith("37i9")) ids.add(id); // 37i9: made by Spotify
  await page.mouse.move(800, 900);
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(500);
}
const queue = [...ids],
  found: { name: string; id: string; first: number; last: number; songs: number }[] = [];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    const p = await ctx.newPage();
    for (let id; (id = queue.shift());) {
      await p.goto("https://open.spotify.com/playlist/" + id);
      await p.waitForSelector('[data-testid="tracklist-row"]');
      const dates = new Map<string, number>();
      const total = +((await p.locator("main").innerText()).match(/([\d,]+) songs?/)?.[1].replace(",", "") ?? 0);
      await p.mouse.move(700, 1400);
      for (let i = 0, still = 0; i < 80 && still < 6 && dates.size < total; i++) {
        const n = dates.size;
        for (const [k, cells] of await p.$$eval('[role="row"]', (r) =>
          r
            .filter(
              (x) => x.querySelector('[data-testid="tracklist-row"]') || x.matches('[data-testid="tracklist-row"]'),
            )
            .map((x) => [x.getAttribute("aria-rowindex") ?? "", (x as HTMLElement).innerText.split("\n")] as const),
        ))
          for (const s of cells) {
            const d = when(s.trim());
            if (d) dates.set(k, d);
          }
        still = dates.size === n ? still + 1 : 0;
        await p.mouse.wheel(0, 1200);
        await p.waitForTimeout(250);
      }
      if (!dates.size) throw new Error("no dates for " + id);
      const v = [...dates.values()];
      found.push({
        name: (await p.locator("main h1").first().innerText()).trim(),
        id,
        first: Math.min(...v),
        last: Math.max(...v),
        songs: dates.size,
      });
      if (dates.size < total) console.warn(id, "read", dates.size, "of", total);
    }
  }),
);
await browser.close();
found.sort((a, b) => b.last - a.last);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
console.table(found.map((f) => ({ name: f.name, last: iso(f.last), first: iso(f.first), songs: f.songs })));
await Bun.write(
  new URL("../content/mixes.json", import.meta.url),
  JSON.stringify(
    found.slice(0, 3).map((f) => ({ name: f.name, id: f.id, songs: f.songs, updated: iso(f.last) })),
    null,
    2,
  ) + "\n",
);
