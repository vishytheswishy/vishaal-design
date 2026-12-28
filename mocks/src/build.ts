// Bundles the fridge mock into one self-contained HTML file: ../fridge.html
import opentype from "opentype.js";
import wawoff2 from "wawoff2";
import mixes from "./mixes.json"; // made by mixes.ts
const nm = "node_modules/";
const b64 = async (p: string) => Buffer.from(await Bun.file(p).arrayBuffer()).toString("base64");

// Letter-magnet outlines, so the page doesn't need a font parser.
const ttf = await wawoff2.decompress(Buffer.from(await Bun.file(nm + "@fontsource/pixelify-sans/files/pixelify-sans-latin-700-normal.woff2").arrayBuffer()));
const font = opentype.parse(new Uint8Array(ttf).buffer);
const letters: Record<string, unknown> = {};
for (const ch of "VISHAL") {
  const p = font.getPath(ch, 0, 0, 100);
  const b = p.getBoundingBox();
  letters[ch] = { cmds: p.commands, w: b.x2 - b.x1, h: b.y2 - b.y1, x: b.x1, y: b.y1 };
}
await Bun.write("letters.json", JSON.stringify(letters));

const fonts: [string, string, string][] = [
  ["Pixelify", "700", "@fontsource/pixelify-sans/files/pixelify-sans-latin-700-normal.woff2"],
  ["Geist Pixel", "400", "geist/dist/fonts/geist-pixel/GeistPixel-Square.woff2"],
];
let css = "";
for (const [f, w, p] of fonts)
  css += `@font-face{font-family:"${f}";font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${await b64(nm + p)}) format("woff2")}\n`;

let img = "";
for (const f of [..."chair art booth lake torii window basket mirror lean tacos koi katsu library bench stacks glass flame cat starlink dock charlie city ben".split(" ").map(n => n + ".jpg"), "jsit.png", "rumor.png", "charliecut.png"])
  img += `export const ${f.split(".")[0]} = "data:image/${f.endsWith("png") ? "png" : "jpeg"};base64,${await b64("img/" + f)}";\n`;
for (const f of "darkmatter pedestal eclipse medeloop aws egnyte".split(" ")) img += `export const logo_${f} = "data:image/png;base64,${await b64(`logo/${f}.png`)}";\n`;
img += `export const room = "${await b64("room.bin")}";\n`; // made by room.py
await Bun.write("images.gen.js", img);

const out = await Bun.build({ entrypoints: ["main.js"], format: "iife", minify: true });
if (!out.success) throw new AggregateError(out.logs);
const js = (await out.outputs[0].text()).replaceAll("</script", "<\\/script");
const html = (await Bun.file("index.html").text()).replace("<!--MIXES-->", () => mixes.map(m => `<li><a href="https://open.spotify.com/playlist/${m.id}">${Bun.escapeHTML(m.name)}</a>, ${m.songs} songs</li>`).join("")).replace("/*FONTS*/", () => css).replace("/*JS*/", () => js);
await Bun.write("../fridge.html", html);
console.log("fridge.html", (html.length / 1e6).toFixed(2), "MB");
