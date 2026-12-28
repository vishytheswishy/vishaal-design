// Everything printed on the fridge. Units: 1 = 1/100 of a world unit. Type is Pixelify Sans over Geist Pixel.
export const INK = "#2a2233", BLUE = "#3a58ad", RED = "#c4512a", GREEN = "#2f6b4f", SOFT = "#5f566c";
const SCALE = 8.2, BIG = 'px "Pixelify"', TXT = 'px "Geist Pixel"';
// Ordered dither on paper. Each ink fades into a second one, a square cell at a time, with the same 4x4 matrix as the room.
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const MIX = { [RED]: "#ff9e5e", [GREEN]: "#63b06a", [BLUE]: "#8fc1f0", [INK]: "#a58bd8", "#fffdf6": "#ffd95e" }, DEEP = { [INK]: "#6a4fa3", [SOFT]: "#8a5a86", [BLUE]: "#7a4fb8", [RED]: "#8f2f5a", [GREEN]: "#3a58ad", "#8d869c": "#a5748f" };
const LITE = { [RED]: "#ffbd8a", [GREEN]: "#b3dda6", [BLUE]: "#c3e0fa", [INK]: "#cdb8f0", "#fffdf6": "#2a2233" }; const tiles = new Map();
function tile(g, color, rows, cell, from, to) { // a strip, four cells wide, that repeats sideways
  const key = [color, rows, cell, from, to].join(); let c = tiles.get(key);
  if (!c) { const p = Math.max(1, Math.round(cell)); c = document.createElement("canvas"); c.width = p * 4; c.height = p * rows; const q = c.getContext("2d"); q.fillStyle = color; for (let y = 0; y < rows; y++) for (let x = 0; x < 4; x++) if ((B4[y % 4 * 4 + x] + .5) / 16 < from + (to - from) * y / Math.max(1, rows - 1)) q.fillRect(x * p, y * p, p, p); tiles.set(key, c); }
  return g.createPattern(c, "repeat");
}
const mask = document.createElement("canvas");
function inkText(g, s, x, y, px, font, ls, color, big, k) { // x, y and px in canvas pixels, x is the left edge
  const m = mask.getContext("2d"), pad = Math.ceil(px * .3); m.font = font; m.letterSpacing = ls; const W = Math.ceil(m.measureText(s).width) + pad * 2, H = Math.ceil(px * 1.35); if (mask.width < W || mask.height < H) { mask.width = Math.max(mask.width, W); mask.height = Math.max(mask.height, H); }
  const stamp = (c1, c2, from, to, cell, dx) => { m.globalCompositeOperation = "source-over"; m.clearRect(0, 0, mask.width, mask.height); m.font = font; m.letterSpacing = ls; m.fillStyle = c1; m.fillText(s, pad, px); m.globalCompositeOperation = c1 === c2 ? "destination-in" : "source-atop"; m.fillStyle = tile(m, c2, Math.ceil(H / Math.max(1, Math.round(cell))), cell, from, to); m.fillRect(0, 0, W, H); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(mask, 0, 0, W, H, Math.round(x - pad + dx), Math.round(y - px + dx), W, H); g.restore(); };
  if (big) { const lite = LITE[color] ?? "#fff"; stamp(lite, lite, .5, .5, k * .5, k * .8); stamp(color, MIX[color] ?? color, -.3, .62, k * .5, 0); } else stamp(color, DEEP[color] ?? color, -.1, .9, k * .42, 0);
}
export function label(g, s, x, y, px) { g.font = "700 " + px + BIG; inkText(g, s, x - g.measureText(s).width / 2, y, px, g.font, "0px", RED, true, px / 20); }
export function sheet(w, h, draw, tint = "#ffdcbc") {
  const c = document.createElement("canvas"); c.width = Math.round(w * SCALE); c.height = Math.round(h * SCALE);
  const g = c.getContext("2d"); g.scale(SCALE, SCALE); g.fillStyle = g.strokeStyle = INK; const hot = [];
  const t = {
    g, w, h,
    text(s, x, y, size, { color = INK, align = "left", href, big, ls = 0 } = {}) {
      g.font = big ? "700 " + size + BIG : size + TXT; g.letterSpacing = ls + "px";
      const m = g.measureText(s).width, x0 = align === "center" ? x - m / 2 : align === "right" ? x - m : x, px = size * SCALE;
      inkText(g, s, x0 * SCALE, y * SCALE, px, big ? "700 " + px + BIG : px + TXT, ls * SCALE + "px", color, big, SCALE);
      if (href) t.link(x0 - 2, y - size, m + 4, size * 1.45, href); return m;
    },
    // a dithered wash: `color` thickens from `from` to `to`, top to bottom
    fade(x, y, a, b, color, from = 0, to = 1, cell = 1) { const px = Math.round(cell * SCALE), n = Math.max(1, Math.round(b * SCALE / px)); g.save(); g.setTransform(1, 0, 0, 1, Math.round(x * SCALE), Math.round(y * SCALE)); g.fillStyle = tile(g, color, n, px, from, to); g.fillRect(0, 0, a * SCALE, n * px); g.restore(); },
    bar(x, y, m, color = INK, lw = .7) { g.fillStyle = color; g.fillRect(x, y, m, lw); },
    dots(x, y, m, color = INK) { g.fillStyle = color; for (let i = 0; i < m; i += 2.4) g.fillRect(x + i, y, 1.2, .8); },
    link(x, y, a, b, href) { hot.push({ x: x / w, y: y / h, w: a / w, h: b / h, href }); },
    wrap(s, x, y, max, lh, size, o = {}) {
      g.font = o.big ? "700 " + size + BIG : size + TXT; g.letterSpacing = "0px"; let line = "";
      for (const word of s.split(" ")) { const n = line ? line + " " + word : word; g.font = o.big ? "700 " + size + BIG : size + TXT; if (g.measureText(n).width > max && line) { t.text(line, x, y, size, o); y += lh; line = word; } else line = n; }
      t.text(line, x, y, size, o); return y + lh;
    },
  };
  if (tint) { t.fade(0, h - 26, w, 26, tint, -.05, .85); t.fade(0, 0, w, 7, tint, .6, -.1); }
  draw(t); return { canvas: c, hot, w: w / 100, h: h / 100 };
}

export const hello = () => sheet(196, 86, t => {
  t.text("Hi, I'm Vishaal", 11, 24, 18, { big: true, color: RED });
  t.wrap("I work at Darkmatter and live in San Francisco. This is my fridge.", 11, 41, 176, 14, 11.4);
}, "#ffd95e");

export const path = () => sheet(150, 196, t => {
  let y = 24; const x = 11; t.text("Four majors", x, y, 18, { big: true, color: RED }); y += 20;
  t.text("In order", x, y, 9.6, { color: RED }); y += 12.5;
  for (const s of ["biology (pre-med)", "aerospace engineering", "bioinformatics"]) { const m = t.text(s, x, y, 9.6, { color: "#8d869c" }); t.bar(x - 1, y - 3.8, m + 2, RED, 1); y += 12.5; }
  t.g.fillStyle = "#ffd95e"; t.g.font = '9.6px "Geist Pixel"'; const m = t.g.measureText("computer science").width; t.fade(x - 2, y - 9, m + 4, 12.4, "#ffd95e", .35, 1.1); t.text("computer science", x, y, 9.6); y += 22;
  t.text("Also", x, y, 9.6, { color: RED }); y += 12.5;
  for (const s of ["left school more than once", "lived in my car", "worked at McDonald's", "waited at Mori Kitchen", "had photos published"]) { t.text(s, x, y, 9.6); y += 12.5; }
}, "#ffd6de");

// Work: one entry per company, with its logo. `logo` maps a name to an image.
export const receipt = logo => sheet(150, 252, t => {
  const L = 9, X = 30, R = 142, f = 7; let y = 23; t.text("Work", 75, y, 20, { big: true, align: "center" }); y += 9; t.dots(L, y, R - L); y += 13;
  const row = (key, who, when, roles) => {
    const i = logo[key], k = 16 / Math.max(i.width, i.height); t.g.imageSmoothingQuality = "high"; t.g.drawImage(i, L + 8 - i.width * k / 2, y - 6.5 + 8 - i.height * k / 2, i.width * k, i.height * k);
    t.text(who, X, y, 8.4); if (when) t.text(when, R, y, f, { align: "right" }); y += 9.4;
    for (const [s, d] of roles) { t.text(s, X, y, f, { color: SOFT }); if (d) t.text(d, R, y, f, { align: "right" }); y += 9; } y += 5.4;
  };
  row("darkmatter", "Darkmatter", "now", [["AI infrastructure"]]);
  row("pedestal", "Pedestal", "01/25", [["founding engineer, hire no. 1,"], ["then head of product,"], ["now advisor"]]);
  row("eclipse", "Eclipse VC", "11/24", [["engineer in residence"]]);
  row("medeloop", "Medeloop AI", "04/24", [["ML engineer, clinical research"]]);
  row("aws", "AWS", "", [["AI/ML solutions architect", "12/23"], ["solutions architect", "06/22"], ["intern", "06/21"]]);
  row("egnyte", "Egnyte", "01/21", [["software intern"]]);
  y -= 5; t.dots(L, y, R - L); y += 11; t.text("Startups advised", L, y, f); t.text("800+", R, y, f, { align: "right" });
  t.text("linkedin.com/in/vishaaly", 75, y + 17, f, { align: "center", color: BLUE, href: "https://www.linkedin.com/in/vishaaly/" });
}, "#ffdcbc");

const LAUNCH = "https://www.linkedin.com/posts/henrycipolla_we-raised-a-47m-seed-round-to-surface-the-activity-7528542449514950656-XRpx";
export const pedestal = () => sheet(172, 84, t => {
  t.text("Pedestal", 10, 26, 15, { big: true, color: RED });
  const y = t.wrap("Helped close Maersk, Wayfair and every current customer. Reached 7-figure ARR within the year.", 10, 40, 154, 10.4, 8.2);
  const m = t.text("launch post on LinkedIn", 10, y + 2, 8.2, { color: BLUE, href: LAUNCH }); t.bar(10, y + 4, m, BLUE);
}, "#ffd95e");

export const menu = () => sheet(148, 240, t => {
  const { g } = t; g.fillStyle = GREEN; g.fillRect(0, 0, 148, 32); t.fade(0, 0, 148, 32, "#63b06a", -.2, .75); g.fillStyle = "#63b06a"; for (let i = 0; i < 148; i += 6) g.fillRect(i, 32, 3, 3);
  t.text("Projects", 10, 23, 18, { big: true, color: "#fffdf6" });
  let y = 51; const item = (name, year, body, links) => {
    t.text(name, 10, y, 13, { big: true, color: GREEN, href: links[0]?.[1] }); if (year) t.text(year, 138, y, 8.4, { align: "right", color: SOFT }); y += 10; y = t.wrap(body, 10, y, 130, 8.8, 7);
    let x = 10; for (const [s, h] of links) { const m = t.text(s, x, y, 7, { color: RED, href: h }); t.bar(x, y + 1.6, m, RED); x += m + 9; } if (links.length) y += 8.8; y += 6;
  };
  item("Salesparty", "2023", "Cut account research for AWS sellers from 1.5 hours to 20 minutes a week.", [["AWS on account summaries, 2024", "https://aws.amazon.com/blogs/machine-learning/aws-boosts-sales-pipeline-using-generative-ai-solution-built-on-amazon-bedrock/"]]);
  item("Magikarp", "2024", "A 7B code model. Reinforcement learning taught it AWS commands.", [["model", "https://huggingface.co/VishaalY/magikarp-7b"], ["dataset", "https://huggingface.co/datasets/VishaalY/synthetic-code-generations"]]);
  item("Nuvo", "2023", "What would Anthony Bourdain eat near you? Won the MongoDB SF AI Hackathon.", [["devpost", "https://devpost.com/software/nuvo"]]);
  item("Identify", "", "Identity checks as a managed service. Lives in Figma.", [["prototype", "https://www.figma.com/proto/WUcw1lDudEu3gYgUt6tXT0/Identify-Workflow?node-id=593-779&starting-point-node-id=593%3A779"]]);
}, "#b3dda6");

const card = (head, h, tint, items) => () => sheet(150, h, t => {
  t.text(head, 10, 22, 15, { big: true, color: RED }); let y = 37;
  for (const [title, src, href] of items) { const y0 = y; y = t.wrap(title, 10, y, 128, 9, 7.6); t.text(src, 10, y, 6.6, { color: SOFT }); t.link(6, y0 - 8, 138, y - y0 + 11, href); y += 13; }
}, tint);
export const reads = card("Reading", 98, "#ffd95e", [
  ["Dota 2 with Large Scale Deep RL", "OpenAI, 2019", "https://cdn.openai.com/dota-2.pdf"],
  ["Training Compute-Optimal LLMs", "DeepMind, 2022", "https://arxiv.org/abs/2203.15556"],
  ["Toy Models of Superposition", "Anthropic, 2022", "https://arxiv.org/abs/2209.10652"],
]);
export const writes = card("Writing", 94, "#b3dda6", [
  ["Fine-tune Code Llama on SageMaker JumpStart", "AWS Machine Learning Blog, 2024", "https://aws.amazon.com/blogs/machine-learning/fine-tune-code-llama-on-amazon-sagemaker-jumpstart/"],
  ["How to deploy LLaVA models to SageMaker endpoints", "Medium, 2024", "https://medium.com/@vishaaly/how-to-deploy-llava-models-to-sagemaker-endpoints-25a94a58f98c"],
]);

const SPOTIFY = "https://open.spotify.com/user/22r7genjh464siu4g3v2ndcbq";
const MIXES = [["mass appeal", "0dG6GLxi44Im2Rub2DDuBZ"], ["i have incurable adhd", "5BMonhxn7WBFmioG31MiXt"], ["club set", "74NYQHK17HOhBXc8AEPdZ6"], ["edm is cool i guess", "1kgH1zdif3MLQ9AUbhompg"], ["play this in order", "3sYfuMoaU8ViauMoXIjIDj"], ["fall 25", "0plIqoV22uco8MKe1bJYxQ"], ["winter 24", "6sulwRgcf1xQ12e7QRODti"], ["summer 24", "2d8PaTxXqL0TBYsRyVLy55"], ["leg day", "289DDTTAHDw6GJlWKLRfpM"], ["carbs", "6gPOzay6Hk7nvjbMH2jTV3"]];
export const mixes = () => sheet(248, 134, t => {
  t.text("Mixes", 14, 32, 25, { big: true, color: RED }); const m = t.text("everything on Spotify", 234, 29, 8.6, { align: "right", color: BLUE, href: SPOTIFY }); t.bar(234 - m, 31, m, BLUE);
  const { g } = t, C = ["#ff9e5e", "#8ccb7a", "#ffb0c0", "#8fc1f0", "#ffd95e"];
  MIXES.forEach(([s, id], i) => {
    const x = i < 5 ? 14 : 152, y = 52 + i % 5 * 17; // a little pixel record, then the name
    g.fillStyle = INK; g.fillRect(x + 2, y - 10, 8, 12); g.fillRect(x, y - 8, 12, 8); g.fillRect(x + 1, y - 9, 10, 10); t.fade(x + 2, y - 10, 8, 12, "#6a4fa3", -.1, .6, .5); g.fillStyle = C[i % 5]; g.fillRect(x + 4, y - 6, 4, 4); g.fillStyle = "#fffdf6"; g.fillRect(x + 5.5, y - 4.5, 1, 1);
    t.text(s, x + 17, y, 10.2); t.link(x - 2, y - 13, i < 5 ? 132 : 90, 17, "https://open.spotify.com/playlist/" + id);
  });
}, "#ffd95e");

const LOFI = "https://soundcloud.com/slipknotisnothere/low-fidelity-dorm-music";
export const tape = () => sheet(128, 80, t => {
  const { g } = t; g.fillStyle = "#fffdf6"; g.fillRect(9, 8, 110, 50); g.fillStyle = "#ff9e5e"; g.fillRect(9, 32, 110, 6); g.fillStyle = "#ffb0c0"; g.fillRect(9, 38, 110, 5); g.fillStyle = "#8ccb7a"; g.fillRect(9, 43, 110, 5); t.fade(9, 32, 110, 6, "#ffd95e", .7, 0); t.fade(9, 38, 110, 5, "#fffdf6", .6, 0); t.fade(9, 43, 110, 5, "#d2eec7", .7, 0);
  t.text("low fidelity dorm music", 14, 22, 8.2, { color: BLUE }); g.fillStyle = INK; g.fillRect(34, 30, 60, 20); g.fillRect(31, 33, 66, 14);
  for (const x of [46, 82]) { g.fillStyle = "#fffdf6"; g.fillRect(x - 6, 36, 12, 8); g.fillRect(x - 4, 34, 8, 12); g.fillStyle = INK; g.fillRect(x - 2, 38, 4, 4); }
  t.link(0, 0, 128, 80, LOFI);
}, "#a58bd8");
export const offhours = () => sheet(142, 117, t => {
  let y = 24; t.text("Outside work", 10, y, 15.5, { big: true, color: RED }); y += 17;
  for (const [s, h] of [["Mixes, one for leg day", SPOTIFY], ["Photos, see fridge"], ["Charlie, who is a cat"], ["Valorant, once top 10k"], ["One lofi album, sorry", LOFI], ["A feature on lofi covers", "https://www.youtube.com/watch?v=qdlE5HsdI98"]]) { const m = t.text(s, 10, y, 8.6, { color: h ? BLUE : INK, href: h }); if (h) t.bar(10, y + 2, m, BLUE); y += 13; }
}, "#ffa3b8");
export const links = () => sheet(84, 78, t => {
  let y = 19; for (const [s, h] of [["github", "https://github.com/vishytheswishy"], ["hugging face", "https://huggingface.co/VishaalY"], ["linkedin", "https://www.linkedin.com/in/vishaaly/"], ["instagram", "https://www.instagram.com/largefreakingsofa/"]]) { const m = t.text(s, 9, y, 10.4); t.bar(9, y + 2.4, m, INK); t.link(4, y - 11, 76, 16, h); y += 16.4; }
}, "#ffd95e");
// Whiteboard: `n` is how many letters of CONTACT are up so far.
export const board = n => sheet(270, 170, t => {
  t.text("CONTACT".slice(0, n), 19, 82, 58, { big: true, color: BLUE });
  if (n >= 7) { const m = t.text("vishaal.yalaman@gmail.com", 21, 117, 15, { color: GREEN }); t.bar(21, 121, m, GREEN, 1.2); t.link(14, 100, m + 14, 27, "mailto:vishaal.yalaman@gmail.com"); t.text("Charlie does not check email.", 21, 140, 11.4, { color: RED }); }
}, "#e8ddfb");
