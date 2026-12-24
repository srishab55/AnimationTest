/* =========================================================================
   For Yashi — a photo made of flowers that fly in and bloom into place.

   HOW TO PERSONALISE (edit the CONFIG block below):
     • headline / subline / eyebrow  -> the words she reads
     • swap the photo                 -> replace assets/yashi_cw.jpg and
                                         re-run the one-liner in README to
                                         regenerate assets/image-data.js
     • music                          -> drop a file at assets/music.mp3
   ========================================================================= */

const CONFIG = {
  eyebrow:  "for you",
  headline: "Happy Birthday, Yashi",
  subline:  "every one of these little flowers is a reason I love you",

  // size of each mark (multiplies the auto-computed base size)
  flowerScale:     1.5,    // bigger = chunkier blossoms
  dotScale:        0.82,   // fuller, more filled-in points

  // feel of the animation
  revealStaggerMs: 1700,   // how spread out the flowers' start times are
  travelBaseMs:    1500,   // base flight time for a flower
  travelVarMs:     950,    // random extra flight time
  idleAmplitude:   0.8,    // gentle sway once formed (px)

  // cursor interaction
  repelRadius:     140,    // cursor influence radius (px)
  repelPush:       0.85,   // how far marks bulge away (fraction of radius)
  repelEase:       0.18,   // smoothing of the push + return (higher = snappier)
};

// ---------------------------------------------------------------------------
const canvas = document.getElementById("scene");
const ctx = canvas.getContext("2d", { alpha: true });
const veil = document.getElementById("veil");
const messageEl = document.getElementById("message");
const hintEl = document.getElementById("hint");
const modeBtn = document.getElementById("mode");
const replayBtn = document.getElementById("replay");
const musicBtn = document.getElementById("music");
const songEl = document.getElementById("song");

// fill in the words
document.querySelector("#message .eyebrow").textContent = CONFIG.eyebrow;
document.getElementById("headline").textContent = CONFIG.headline;
document.getElementById("subline").textContent = CONFIG.subline;

let W = 0, H = 0, DPR = 1;
let particles = [];
let bgPetals = [];
let revealStart = 0;
let formed = false;
let messageTimer = null;

const mouse = { x: -9999, y: -9999, active: false };

// --- flower sprite sheet: a few white blossoms we later tint per pixel ------
const SPRITE_PX = 30;
const DOT_SHAPE = 10;            // special "shape" id for the particle / dot style
const baseSprites = [];          // flower sprites (shapes 0..2)
let dotSprite = null;            // soft round dot sprite
const tintCache = new Map();

// render style: "flowers" or "dots" (remembered between visits)
let renderMode = "flowers";
try {
  const saved = localStorage.getItem("yashi-mode");
  if (saved === "dots" || saved === "flowers") renderMode = saved;
} catch (_) {}
const _modeFromUrl = location.search.match(/mode=(dots|flowers)/); // ?mode=dots to preview/bookmark
if (_modeFromUrl) renderMode = _modeFromUrl[1];

function makeFlowerSprite(size, petals, petalLen, petalW) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const cx = size / 2, cy = size / 2;
  g.fillStyle = "#fff";
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    g.save();
    g.translate(cx, cy);
    g.rotate(a);
    g.beginPath();
    g.ellipse(0, -petalLen * 0.62, petalW, petalLen, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  // soft center
  g.beginPath();
  g.arc(cx, cy, size * 0.12, 0, Math.PI * 2);
  g.fill();
  return c;
}

function makeDotSprite(size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.8, "rgba(255,255,255,1)");
  grad.addColorStop(1, "rgba(255,255,255,0)"); // crisp point with a touch of softness
  g.fillStyle = grad;
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  return c;
}

function buildSprites() {
  baseSprites.length = 0;
  const s = SPRITE_PX;
  baseSprites.push(makeFlowerSprite(s, 5, s * 0.30, s * 0.17)); // classic bloom
  baseSprites.push(makeFlowerSprite(s, 6, s * 0.28, s * 0.14)); // fuller
  baseSprites.push(makeFlowerSprite(s, 4, s * 0.33, s * 0.19)); // simple
  dotSprite = makeDotSprite(s);
}

function tinted(shape, r, g, b) {
  // quantise colour to keep the cache small but tonally rich
  const key = (shape << 18) | ((r >> 3) << 12) | ((g >> 3) << 6) | (b >> 3);
  let cv = tintCache.get(key);
  if (cv) return cv;
  const base = shape === DOT_SHAPE ? dotSprite : baseSprites[shape];
  cv = document.createElement("canvas");
  cv.width = base.width;
  cv.height = base.height;
  const g2 = cv.getContext("2d");
  g2.drawImage(base, 0, 0);
  g2.globalCompositeOperation = "source-in";
  g2.fillStyle = `rgb(${r},${g},${b})`;
  g2.fillRect(0, 0, cv.width, cv.height);
  tintCache.set(key, cv);
  return cv;
}

// --- easing -----------------------------------------------------------------
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const rand = (a, b) => a + Math.random() * (b - a);

// --- image + layout ---------------------------------------------------------
const photo = new Image();
let imgReady = false;

function layoutRect() {
  const availW = W * 0.92;
  const availH = H * 0.82;              // leave breathing room for the message
  const aspect = photo.width / photo.height;
  let dh = availH;
  let dw = dh * aspect;
  if (dw > availW) { dw = availW; dh = dw / aspect; }
  const ox = (W - dw) / 2;
  const oy = (H - dh) / 2 - H * 0.015;  // nudge up a touch
  return { ox, oy, dw, dh };
}

// sample the photo onto a grid; each cell becomes one flower
function sampleTargets() {
  const { ox, oy, dw, dh } = layoutRect();

  // draw the photo into an offscreen buffer at display size, then read pixels
  const buf = document.createElement("canvas");
  const bw = Math.round(dw), bh = Math.round(dh);
  buf.width = bw;
  buf.height = bh;
  const bg = buf.getContext("2d");
  bg.drawImage(photo, 0, 0, bw, bh);
  const data = bg.getImageData(0, 0, bw, bh).data;

  // pick a gap that yields a pleasing number of flowers for this screen
  const area = bw * bh;
  const isSmall = Math.min(W, H) < 620;
  const desired = Math.max(2600, Math.min(isSmall ? 4800 : 8600, Math.floor(area / 44)));
  const gap = Math.max(4, Math.round(Math.sqrt(area / desired)));

  const list = [];
  const diag = Math.hypot(W, H);
  const cx = W / 2, cy = H / 2;

  // gentle lift so a dimly-lit photo glows a little more as flowers
  const CONTRAST = 1.12, BRIGHT = 0.035, SAT = 1.18;
  const enhance = (r, g, b) => {
    r /= 255; g /= 255; b /= 255;
    r = (r - 0.5) * CONTRAST + 0.5 + BRIGHT;
    g = (g - 0.5) * CONTRAST + 0.5 + BRIGHT;
    b = (b - 0.5) * CONTRAST + 0.5 + BRIGHT;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    r = lum + (r - lum) * SAT;
    g = lum + (g - lum) * SAT;
    b = lum + (b - lum) * SAT;
    return [
      Math.max(0, Math.min(255, Math.round(r * 255))),
      Math.max(0, Math.min(255, Math.round(g * 255))),
      Math.max(0, Math.min(255, Math.round(b * 255))),
    ];
  };

  for (let y = Math.floor(gap / 2); y < bh; y += gap) {
    for (let x = Math.floor(gap / 2); x < bw; x += gap) {
      const i = (y * bw + x) * 4;
      const [r, g, b] = enhance(data[i], data[i + 1], data[i + 2]);

      // flowers start somewhere off around the screen and swirl inward
      const ang = Math.random() * Math.PI * 2;
      const radius = diag * rand(0.35, 0.72);

      list.push({
        tx: ox + x + rand(-gap * 0.25, gap * 0.25),
        ty: oy + y + rand(-gap * 0.25, gap * 0.25),
        sx: cx + Math.cos(ang) * radius,
        sy: cy + Math.sin(ang) * radius,
        r, g, b,
        shape: (Math.random() * baseSprites.length) | 0,
        size: gap * rand(1.5, 2.1),
        // flight timing
        delay: Math.random() * CONFIG.revealStaggerMs,
        dur: CONFIG.travelBaseMs + Math.random() * CONFIG.travelVarMs,
        // floaty flight curl
        curlAmp: rand(18, 60),
        curlFreq: rand(1.5, 3.5),
        curlPhase: Math.random() * Math.PI * 2,
        curlDir: Math.random() < 0.5 ? 1 : -1,
        // idle life
        idlePhase: Math.random() * Math.PI * 2,
        idleSpeed: rand(0.6, 1.4),
        // live render state
        x: 0, y: 0, p: 0,
      });
    }
  }
  return list;
}

function makeBgPetals() {
  const n = Math.max(10, Math.min(26, Math.floor((W * H) / 70000)));
  const arr = [];
  for (let i = 0; i < n; i++) {
    arr.push({
      x: Math.random() * W,
      y: Math.random() * H,
      size: rand(10, 26),
      shape: (Math.random() * baseSprites.length) | 0,
      vy: rand(6, 16),
      vx: rand(-6, 6),
      drift: Math.random() * Math.PI * 2,
      alpha: rand(0.05, 0.14),
      tint: Math.random() < 0.5 ? [233, 184, 188] : [217, 138, 147],
    });
  }
  return arr;
}

// --- build / rebuild ---------------------------------------------------------
function build(withReveal) {
  particles = sampleTargets();
  bgPetals = makeBgPetals();
  formed = false;

  if (withReveal) {
    revealStart = performance.now();
    for (const p of particles) { p.x = p.sx; p.y = p.sy; p.p = 0; }
    scheduleMessage(CONFIG.revealStaggerMs + CONFIG.travelBaseMs + CONFIG.travelVarMs + 400);
  } else {
    // snap straight to the formed photo (used on resize)
    revealStart = performance.now() - 999999;
    for (const p of particles) { p.x = p.tx; p.y = p.ty; p.p = 1; }
    formed = true;
    showMessage();
  }
}

function scheduleMessage(ms) {
  hideMessage();
  clearTimeout(messageTimer);
  messageTimer = setTimeout(showMessage, ms);
}
function showMessage() {
  formed = true;
  messageEl.classList.add("show");
  modeBtn.classList.add("show");
  replayBtn.classList.add("show");
  hintEl.classList.add("show");
  if (!songEl.hidden && !musicBtn.hidden) musicBtn.classList.add("show");
  // let the hint linger, then gently fade it
  clearTimeout(showMessage._h);
  showMessage._h = setTimeout(() => hintEl.classList.add("fade"), 6000);
}
function hideMessage() {
  messageEl.classList.remove("show");
  hintEl.classList.remove("show", "fade");
}

// --- the loop ----------------------------------------------------------------
let last = performance.now();

function frame(now) {
  const dt = Math.min(50, now - last) / 1000;
  last = now;

  ctx.clearRect(0, 0, W, H);

  // background drifting petals (behind, very soft)
  ctx.globalCompositeOperation = "source-over";
  for (const b of bgPetals) {
    b.y += b.vy * dt;
    b.drift += dt * 0.6;
    b.x += (b.vx + Math.sin(b.drift) * 8) * dt;
    if (b.y - b.size > H) { b.y = -b.size; b.x = Math.random() * W; }
    if (b.x < -b.size) b.x = W + b.size;
    if (b.x > W + b.size) b.x = -b.size;
    ctx.globalAlpha = b.alpha;
    const bShape = renderMode === "dots" ? DOT_SHAPE : b.shape;
    const spr = tinted(bShape, b.tint[0], b.tint[1], b.tint[2]);
    ctx.drawImage(spr, b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
  }

  // the portrait flowers
  const haveMouse = mouse.active;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];

    let px, py, alpha;

    const t = now - revealStart - p.delay;
    if (t <= 0) {
      continue; // not launched yet — stay hidden
    } else if (p.p < 1) {
      // in flight
      p.p = Math.min(1, t / p.dur);
      const e = easeOutCubic(p.p);
      let bx = p.sx + (p.tx - p.sx) * e;
      let by = p.sy + (p.ty - p.sy) * e;
      // swirl that fades as it arrives, so it lands exactly on target
      const swirl = (1 - e) * p.curlAmp * Math.sin(p.p * p.curlFreq * Math.PI + p.curlPhase);
      const dx = p.tx - p.sx, dy = p.ty - p.sy;
      const len = Math.hypot(dx, dy) || 1;
      bx += (-dy / len) * swirl * p.curlDir;
      by += (dx / len) * swirl * p.curlDir;
      p.x = bx; p.y = by;
      alpha = Math.min(1, p.p * 2.2);
      px = bx; py = by;
    } else {
      // formed: gentle idle "breathing" home, with a smooth cursor repel
      const sway = CONFIG.idleAmplitude;
      const homeX = p.tx + Math.sin(now * 0.001 * p.idleSpeed + p.idlePhase) * sway;
      const homeY = p.ty + Math.cos(now * 0.0011 * p.idleSpeed + p.idlePhase) * sway;

      // where this mark wants to be this frame (home, unless the cursor is near)
      let targetX = homeX, targetY = homeY;
      if (haveMouse) {
        const mdx = p.x - mouse.x, mdy = p.y - mouse.y; // from the mark's LIVE position
        const md2 = mdx * mdx + mdy * mdy;
        const R = CONFIG.repelRadius;
        if (md2 < R * R) {
          const md = Math.sqrt(md2) || 0.0001;
          const f = 1 - md / R;                         // 1 at cursor → 0 at edge
          const amt = f * f * R * CONFIG.repelPush;     // soft-edged bulge outward
          targetX = homeX + (mdx / md) * amt;
          targetY = homeY + (mdy / md) * amt;
        }
      }

      // ease the live position toward its target: smooth push away + glide back
      p.x += (targetX - p.x) * CONFIG.repelEase;
      p.y += (targetY - p.y) * CONFIG.repelEase;

      px = p.x;
      py = p.y;
      alpha = 1;
    }

    ctx.globalAlpha = alpha;
    const eff = renderMode === "dots" ? DOT_SHAPE : p.shape;
    const spr = tinted(eff, p.r, p.g, p.b);
    const s = p.size * (renderMode === "dots" ? CONFIG.dotScale : CONFIG.flowerScale);
    ctx.drawImage(spr, px - s / 2, py - s / 2, s, s);
  }

  ctx.globalAlpha = 1;
  requestAnimationFrame(frame);
}

// --- sizing ------------------------------------------------------------------
function sizeCanvas() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.floor(W * DPR);
  canvas.height = Math.floor(H * DPR);
  canvas.style.width = W + "px";
  canvas.style.height = H + "px";
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

let resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {       // rebuild to the formed photo, no replay
    sizeCanvas();
    if (imgReady) build(false);
  }, 220);
});

// --- interaction -------------------------------------------------------------
function setMouse(x, y) { mouse.x = x; mouse.y = y; mouse.active = true; }
window.addEventListener("mousemove", e => setMouse(e.clientX, e.clientY));
window.addEventListener("mouseleave", () => { mouse.active = false; });
window.addEventListener("touchmove", e => {
  if (e.touches[0]) setMouse(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: true });
window.addEventListener("touchend", () => { mouse.active = false; });

function replay() {
  hintEl.classList.remove("fade");
  build(true);
}
function updateModeBtn() {
  modeBtn.textContent = renderMode === "flowers" ? "✿ flowers" : "● particles";
}
updateModeBtn();
modeBtn.addEventListener("click", e => {
  e.stopPropagation();
  renderMode = renderMode === "flowers" ? "dots" : "flowers";
  try { localStorage.setItem("yashi-mode", renderMode); } catch (_) {}
  updateModeBtn();
});

replayBtn.addEventListener("click", e => { e.stopPropagation(); replay(); });

// tap/click on empty space replays (but not when formed is still animating)
canvas.addEventListener("click", () => { if (formed) replay(); });

// --- optional music ----------------------------------------------------------
let playing = false;
songEl.addEventListener("canplay", () => { musicBtn.hidden = false; });
songEl.addEventListener("error", () => { musicBtn.hidden = true; });
musicBtn.addEventListener("click", e => {
  e.stopPropagation();
  if (playing) { songEl.pause(); musicBtn.textContent = "♪"; }
  else { songEl.play().catch(() => {}); musicBtn.textContent = "♪ ❙❙"; }
  playing = !playing;
});
// nudge the browser to check whether a song exists
try { songEl.load(); } catch (_) {}

// --- go ----------------------------------------------------------------------
photo.onload = () => {
  imgReady = true;
  buildSprites();
  sizeCanvas();
  const still = location.search.indexOf("still") >= 0; // ?still = snap to formed (for previews)
  build(!still);
  veil.classList.add("hide");
  requestAnimationFrame(frame);
};
photo.onerror = () => {
  veil.querySelector("p").textContent = "couldn't load the photo :(";
};
photo.src = window.YASHI_IMAGE_DATA;
