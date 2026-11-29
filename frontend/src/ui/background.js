// Builds the decorative film strips with a random mix of frames on each page load:
// every frame gets a random tint and a ~40% chance of a play symbol.

const SVG = "http://www.w3.org/2000/svg";
const FRAMES = 12; // frames per repeating tile
const FRAME_W = 160; // must match the tile width used by the CSS animation (12 x 160 = 1920px)
const HEIGHT = 120;

function el(name, attrs) {
  const node = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function buildTile(id) {
  const pattern = el("pattern", { id, width: FRAMES * FRAME_W, height: HEIGHT, patternUnits: "userSpaceOnUse" });
  pattern.appendChild(el("rect", { class: "film-base", width: FRAMES * FRAME_W, height: HEIGHT }));

  const holes = el("g", { class: "film-holes" });
  for (let x = 10; x < FRAMES * FRAME_W; x += 40) {
    holes.appendChild(el("rect", { x, y: 8, width: 20, height: 12, rx: 3 }));
    holes.appendChild(el("rect", { x, y: 100, width: 20, height: 12, rx: 3 }));
  }
  pattern.appendChild(holes);

  let plays = 0;
  for (let i = 0; i < FRAMES; i++) {
    const x = i * FRAME_W + 8;
    const tint = Math.random() < 0.5 ? "url(#film-tint-a)" : "url(#film-tint-b)";
    pattern.appendChild(el("rect", { class: "film-frame", x, y: 28, width: 144, height: 64, rx: 7, fill: tint }));
    // Random play symbols, but never an empty strip.
    if (Math.random() < 0.4 || (i === FRAMES - 1 && plays === 0)) {
      plays += 1;
      const cx = x + 72;
      pattern.appendChild(el("path", { class: "film-play", d: `M${cx - 8} 49 L${cx - 8} 71 L${cx + 10} 60 Z` }));
    }
  }
  return pattern;
}

export function initBackground() {
  const defs = document.querySelector(".bg-deco defs");
  if (!defs) return;
  defs.querySelectorAll("pattern").forEach((p) => p.remove());
  document.querySelectorAll(".bg-deco .film").forEach((strip, i) => {
    const id = `film-tile-${i + 1}`;
    defs.appendChild(buildTile(id));
    strip.querySelector(".film-roll rect")?.setAttribute("fill", `url(#${id})`);
  });
}
