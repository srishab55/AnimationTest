/* =========================================================================
   For Yashi — photos made of flowers that fly in and bloom into place.

   Interactions:
     • move the cursor   -> a trail of petals, and the marks part around it
     • click / tap        -> a burst of hearts
     • ♡ button           -> the whole portrait morphs into a glowing heart
     • 📷 button          -> morph between the two photos
     • ✿ flowers / ● particles -> switch the style of the marks
     • ✿ again            -> replay the bloom

   HOW TO PERSONALISE (edit the CONFIG block below):
     • headline / eyebrow -> the words she reads
     • loveNotes          -> the lines that rotate under her name
     • swap a photo        -> python3 assets/rebuild-image.py <photo> 0 <slot>  (see README)
     • music               -> drop a file at assets/music.mp3
   ========================================================================= */

const CONFIG = {
  eyebrow:  "for you",
  headline: "Happy Birthday, Yashi",

  loveNotes: [
    "every petal here is a little piece of my heart",
    "you are my favourite hello and my hardest goodbye",
    "a thousand flowers, and every one of them says I love you",
    "my whole world blooms because of you",
    "here's to you, and to us, and to every day after",
  ],
  noteIntervalMs:  5600,

  flowerScale:     1.5,
  dotScale:        0.82,

  revealStaggerMs: 1700,
  travelBaseMs:    1500,
  travelVarMs:     950,
  idleAmplitude:   0.8,

  repelRadius:     140,
  repelPush:       0.85,
  repelEase:       0.18,
};

// ---------------------------------------------------------------------------
const canvas = document.getElementById("scene");
const ctx = canvas.getContext("2d", { alpha: true });
const veil = document.getElementById("veil");
const messageEl = document.getElementById("message");
const subEl = document.getElementById("subline");
const hintEl = document.getElementById("hint");
const photoBtn = document.getElementById("photo");
const heartBtn = document.getElementById("heart");
const modeBtn = document.getElementById("mode");
const replayBtn = document.getElementById("replay");
const musicBtn = document.getElementById("music");
const songEl = document.getElementById("song");

document.querySelector("#message .eyebrow").textContent = CONFIG.eyebrow;
document.getElementById("headline").textContent = CONFIG.headline;
subEl.textContent = CONFIG.loveNotes[0];

let W = 0, H = 0, DPR = 1;
let particles = [];
let bgDrift = [];
let formed = false;
let revealing = false;
let scene = "photo";           // "photo" | "heart"
let messageTimer = null;
let morphLockUntil = 0;        // ignore new morphs until the current one settles

const mouse = { x: -9999, y: -9999, active: false };

const ROMANTIC = [
  [233, 120, 150], [244, 170, 186], [255, 214, 220],
  [214, 72, 96], [255, 255, 255], [236, 142, 120],
];
const pickRomantic = () => ROMANTIC[(Math.random() * ROMANTIC.length) | 0];

// --- photos ----------------------------------------------------------------
const PHOTO_SRCS = [window.YASHI_IMAGE_DATA, window.YASHI_IMAGE_DATA_2].filter(Boolean);
const photos = [];             // loaded Image objects (by index)
let photoIndex = 0;
let photosLoaded = 0;
const curImg = () => photos[photoIndex];

// --- sprite sheet -----------------------------------------------------------
const SPRITE_PX = 30;
const DOT_SHAPE = 10;
const HEART_SHAPE = 11;
const baseSprites = [];
let dotSprite = null;
let heartSprite = null;
const tintCache = new Map();

let renderMode = "flowers";
try {
  const saved = localStorage.getItem("yashi-mode");
  if (saved === "dots" || saved === "flowers") renderMode = saved;
} catch (_) {}
const _modeFromUrl = location.search.match(/mode=(dots|flowers)/);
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
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  return c;
}

function makeHeartSprite(size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const s = size;
  g.fillStyle = "#fff";
  g.beginPath();
  g.moveTo(0.50 * s, 0.35 * s);
  g.bezierCurveTo(0.50 * s, 0.30 * s, 0.45 * s, 0.17 * s, 0.27 * s, 0.17 * s);
  g.bezierCurveTo(0.05 * s, 0.17 * s, 0.05 * s, 0.43 * s, 0.05 * s, 0.43 * s);
  g.bezierCurveTo(0.05 * s, 0.59 * s, 0.22 * s, 0.74 * s, 0.50 * s, 0.90 * s);
  g.bezierCurveTo(0.78 * s, 0.74 * s, 0.95 * s, 0.59 * s, 0.95 * s, 0.43 * s);
  g.bezierCurveTo(0.95 * s, 0.43 * s, 0.95 * s, 0.17 * s, 0.73 * s, 0.17 * s);
  g.bezierCurveTo(0.55 * s, 0.17 * s, 0.50 * s, 0.30 * s, 0.50 * s, 0.35 * s);
  g.closePath();
  g.fill();
  return c;
}

function buildSprites() {
  baseSprites.length = 0;
  const s = SPRITE_PX;
  baseSprites.push(makeFlowerSprite(s, 5, s * 0.30, s * 0.17));
  baseSprites.push(makeFlowerSprite(s, 6, s * 0.28, s * 0.14));
  baseSprites.push(makeFlowerSprite(s, 4, s * 0.33, s * 0.19));
  dotSprite = makeDotSprite(s);
  heartSprite = makeHeartSprite(s);
}

function baseFor(shape) {
  if (shape === DOT_SHAPE) return dotSprite;
  if (shape === HEART_SHAPE) return heartSprite;
  return baseSprites[shape];
}

function tinted(shape, r, g, b) {
  const key = (shape << 18) | ((r >> 3) << 12) | ((g >> 3) << 6) | (b >> 3);
  let cv = tintCache.get(key);
  if (cv) return cv;
  const base = baseFor(shape);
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

// --- helpers ----------------------------------------------------------------
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp255 = v => v < 0 ? 0 : v > 255 ? 255 : v | 0;

// --- sampling a photo into coloured points ----------------------------------
function layoutRect(img) {
  const availW = W * 0.92;
  const availH = H * 0.82;
  const aspect = img.width / img.height;
  let dh = availH;
  let dw = dh * aspect;
  if (dw > availW) { dw = availW; dh = dw / aspect; }
  const ox = (W - dw) / 2;
  const oy = (H - dh) / 2 - H * 0.015;
  return { ox, oy, dw, dh };
}

const CONTRAST = 1.12, BRIGHT = 0.035, SAT = 1.18;
function enhance(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  r = (r - 0.5) * CONTRAST + 0.5 + BRIGHT;
  g = (g - 0.5) * CONTRAST + 0.5 + BRIGHT;
  b = (b - 0.5) * CONTRAST + 0.5 + BRIGHT;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  r = lum + (r - lum) * SAT;
  g = lum + (g - lum) * SAT;
  b = lum + (b - lum) * SAT;
  return [clamp255(r * 255), clamp255(g * 255), clamp255(b * 255)];
}

// returns { pts: [{x,y,r,g,b}], gap } for an image at the current screen size
function gridSample(img) {
  const { ox, oy, dw, dh } = layoutRect(img);
  const buf = document.createElement("canvas");
  const bw = Math.round(dw), bh = Math.round(dh);
  buf.width = bw;
  buf.height = bh;
  const bg = buf.getContext("2d");
  bg.drawImage(img, 0, 0, bw, bh);
  const data = bg.getImageData(0, 0, bw, bh).data;

  const area = bw * bh;
  const isSmall = Math.min(W, H) < 620;
  const desired = Math.max(2600, Math.min(isSmall ? 4800 : 8600, Math.floor(area / 44)));
  const gap = Math.max(4, Math.round(Math.sqrt(area / desired)));

  const pts = [];
  for (let y = Math.floor(gap / 2); y < bh; y += gap) {
    for (let x = Math.floor(gap / 2); x < bw; x += gap) {
      const i = (y * bw + x) * 4;
      const [r, g, b] = enhance(data[i], data[i + 1], data[i + 2]);
      pts.push({
        x: ox + x + rand(-gap * 0.25, gap * 0.25),
        y: oy + y + rand(-gap * 0.25, gap * 0.25),
        r, g, b,
      });
    }
  }
  return { pts, gap };
}

// stretch/shrink a point list to exactly n entries (keeps spatial spread)
function resampleTo(pts, n) {
  if (pts.length === n) return pts;
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = pts[Math.min(pts.length - 1, (i * pts.length / n) | 0)];
  return out;
}

// build the full particle set from the current photo (initial bloom)
function sampleTargets() {
  const { pts, gap } = gridSample(curImg());
  const diag = Math.hypot(W, H), cx = W / 2, cy = H / 2;
  return pts.map(q => {
    const ang = Math.random() * Math.PI * 2;
    const radius = diag * rand(0.35, 0.72);
    return {
      tx: q.x, ty: q.y, r: q.r, g: q.g, b: q.b,
      photoX: q.x, photoY: q.y, photoR: q.r, photoG: q.g, photoB: q.b,
      heartX: 0, heartY: 0, heartR: 0, heartG: 0, heartB: 0,
      sx: cx + Math.cos(ang) * radius,
      sy: cy + Math.sin(ang) * radius,
      shape: (Math.random() * baseSprites.length) | 0,
      size: gap * rand(1.5, 2.1),
      delay: Math.random() * CONFIG.revealStaggerMs,
      dur: CONFIG.travelBaseMs + Math.random() * CONFIG.travelVarMs,
      launch: 0,
      curlAmp: rand(18, 60),
      curlFreq: rand(1.5, 3.5),
      curlPhase: Math.random() * Math.PI * 2,
      curlDir: Math.random() < 0.5 ? 1 : -1,
      idlePhase: Math.random() * Math.PI * 2,
      idleSpeed: rand(0.6, 1.4),
      x: 0, y: 0, p: 0,
    };
  });
}

function assignHeartTargets(ps) {
  const n = ps.length;
  const cx = W / 2, cy = H * 0.44;
  const scale = Math.min(W, H) * 0.60 / 2.4;
  const pts = [];
  let guard = 0;
  while (pts.length < n && guard < n * 60) {
    guard++;
    const x = rand(-1.4, 1.4), y = rand(-1.3, 1.4);
    const v = Math.pow(x * x + y * y - 1, 3) - x * x * y * y * y;
    if (v > 0) continue;
    const t = (y + 1.3) / 2.7;
    let hr, hg, hb;
    if (Math.random() < 0.06) { hr = 255; hg = 226; hb = 230; }
    else {
      hr = clamp255(224 + rand(-14, 26));
      hg = clamp255(52 + rand(-12, 40) + t * 24);
      hb = clamp255(104 + rand(-16, 40));
    }
    pts.push({ x: cx + x * scale, y: cy - y * scale, r: hr, g: hg, b: hb });
  }
  while (pts.length < n) pts.push(pts[(Math.random() * pts.length) | 0] || { x: cx, y: cy, r: 230, g: 70, b: 110 });
  for (let i = 0; i < n; i++) {
    const h = pts[i];
    ps[i].heartX = h.x; ps[i].heartY = h.y;
    ps[i].heartR = h.r; ps[i].heartG = h.g; ps[i].heartB = h.b;
  }
}

function makeBgDrift() {
  const n = Math.max(12, Math.min(30, Math.floor((W * H) / 60000)));
  const arr = [];
  for (let i = 0; i < n; i++) {
    const isHeart = Math.random() < 0.34;
    arr.push({
      x: Math.random() * W,
      y: Math.random() * H,
      size: isHeart ? rand(12, 22) : rand(10, 26),
      shape: isHeart ? HEART_SHAPE : (Math.random() * baseSprites.length) | 0,
      vy: isHeart ? -rand(6, 14) : rand(6, 16),
      vx: rand(-6, 6),
      drift: Math.random() * Math.PI * 2,
      alpha: isHeart ? rand(0.07, 0.17) : rand(0.05, 0.14),
      tint: isHeart ? pickRomantic() : (Math.random() < 0.5 ? [233, 184, 188] : [217, 138, 147]),
      isHeart,
    });
  }
  return arr;
}

// --- ephemeral effects ------------------------------------------------------
const fx = [];

function spawnTrail(x, y) {
  if (fx.length > 520) return;
  const life = rand(0.8, 1.5);
  fx.push({
    x, y, vx: rand(-10, 10), vy: rand(2, 18), grav: 8,
    size: rand(8, 16), rot: rand(0, 6.28), vr: rand(-1.6, 1.6),
    life, maxLife: life, baseAlpha: rand(0.3, 0.55),
    shape: Math.random() < 0.55 ? HEART_SHAPE : (Math.random() * baseSprites.length) | 0,
    col: pickRomantic(),
  });
}

function spawnBurst(x, y) {
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.25, 0.25);
    const sp = rand(70, 210);
    const life = rand(0.9, 1.8);
    fx.push({
      x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - rand(30, 90), grav: 90,
      size: rand(12, 28), rot: rand(0, 6.28), vr: rand(-3.5, 3.5),
      life, maxLife: life, baseAlpha: rand(0.6, 0.95),
      shape: Math.random() < 0.82 ? HEART_SHAPE : (Math.random() * baseSprites.length) | 0,
      col: pickRomantic(),
    });
  }
}

// --- build / morph ----------------------------------------------------------
function build(withReveal) {
  particles = sampleTargets();
  assignHeartTargets(particles);
  bgDrift = makeBgDrift();
  scene = "photo";
  formed = false;
  const now = performance.now();

  if (withReveal) {
    revealing = true;
    for (const p of particles) { p.x = p.sx; p.y = p.sy; p.p = 0; p.launch = now + p.delay; }
    scheduleMessage(CONFIG.revealStaggerMs + CONFIG.travelBaseMs + CONFIG.travelVarMs + 400);
  } else {
    revealing = false;
    for (const p of particles) { p.x = p.tx; p.y = p.ty; p.p = 1; p.launch = now - 1e7; }
    formed = true;
    showMessage();
  }
}

function morphTo(target) {
  scene = target;
  revealing = false;
  const now = performance.now();
  for (const p of particles) {
    p.sx = p.x; p.sy = p.y;
    if (target === "heart") {
      p.tx = p.heartX; p.ty = p.heartY; p.r = p.heartR; p.g = p.heartG; p.b = p.heartB;
    } else {
      p.tx = p.photoX; p.ty = p.photoY; p.r = p.photoR; p.g = p.photoG; p.b = p.photoB;
    }
    p.p = 0;
    p.launch = now;
    p.dur = CONFIG.travelBaseMs * 0.65 + Math.random() * CONFIG.travelVarMs * 0.6;
    p.curlAmp = rand(10, 42);
    p.curlFreq = rand(1.5, 3.2);
    p.curlPhase = Math.random() * Math.PI * 2;
    p.curlDir = Math.random() < 0.5 ? 1 : -1;
  }
}

// switch which photo the marks form, and morph into it
function switchPhoto() {
  const ready = [];
  for (let i = 0; i < photos.length; i++) if (photos[i]) ready.push(i);
  if (ready.length < 2) return;
  const pos = ready.indexOf(photoIndex);
  photoIndex = ready[(pos + 1) % ready.length];   // cycle only among loaded photos
  const pts = resampleTo(gridSample(curImg()).pts, particles.length);
  if (!pts.length) return;
  for (let i = 0; i < particles.length; i++) {
    const q = pts[i], p = particles[i];
    if (!q) continue;
    p.photoX = q.x; p.photoY = q.y; p.photoR = q.r; p.photoG = q.g; p.photoB = q.b;
  }
  morphTo("photo");
  resetHeartBtn();
}

// --- message / notes --------------------------------------------------------
function scheduleMessage(ms) {
  hideMessage();
  clearTimeout(messageTimer);
  messageTimer = setTimeout(showMessage, ms);
}
function showMessage() {
  formed = true;
  revealing = false;
  messageEl.classList.add("show");
  modeBtn.classList.add("show");
  heartBtn.classList.add("show");
  replayBtn.classList.add("show");
  hintEl.classList.add("show");
  if (photos.filter(Boolean).length > 1) photoBtn.classList.add("show");
  if (!songEl.hidden && !musicBtn.hidden) musicBtn.classList.add("show");
  startNotes();
  clearTimeout(showMessage._h);
  showMessage._h = setTimeout(() => hintEl.classList.add("fade"), 7000);
}
function hideMessage() {
  messageEl.classList.remove("show");
  hintEl.classList.remove("show", "fade");
}

let noteIdx = 0, noteTimer = null;
function startNotes() {
  if (noteTimer || CONFIG.loveNotes.length < 2) return;
  noteTimer = setInterval(() => {
    noteIdx = (noteIdx + 1) % CONFIG.loveNotes.length;
    subEl.style.opacity = "0";
    setTimeout(() => { subEl.textContent = CONFIG.loveNotes[noteIdx]; subEl.style.opacity = ""; }, 650);
  }, CONFIG.noteIntervalMs);
}

// --- the loop ---------------------------------------------------------------
let last = performance.now();

function frame(now) {
  const dt = Math.min(50, now - last) / 1000;
  last = now;

  ctx.clearRect(0, 0, W, H);
  ctx.globalCompositeOperation = "source-over";

  for (const b of bgDrift) {
    b.y += b.vy * dt;
    b.drift += dt * 0.6;
    b.x += (b.vx + Math.sin(b.drift) * 8) * dt;
    if (b.vy > 0 && b.y - b.size > H) { b.y = -b.size; b.x = Math.random() * W; }
    if (b.vy < 0 && b.y + b.size < 0) { b.y = H + b.size; b.x = Math.random() * W; }
    if (b.x < -b.size) b.x = W + b.size;
    if (b.x > W + b.size) b.x = -b.size;
    ctx.globalAlpha = b.alpha;
    const bShape = b.isHeart ? HEART_SHAPE : (renderMode === "dots" ? DOT_SHAPE : b.shape);
    const spr = tinted(bShape, b.tint[0], b.tint[1], b.tint[2]);
    ctx.drawImage(spr, b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
  }

  const haveMouse = mouse.active;
  const effShape = renderMode === "dots" ? DOT_SHAPE : -1;
  const scaleFor = renderMode === "dots" ? CONFIG.dotScale : CONFIG.flowerScale;

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    let px, py, alpha;

    const t = now - p.launch;
    if (t <= 0) {
      if (revealing) continue;
      px = p.x; py = p.y; alpha = 1;
    } else if (p.p < 1) {
      p.p = Math.min(1, t / p.dur);
      const e = easeOutCubic(p.p);
      let bx = p.sx + (p.tx - p.sx) * e;
      let by = p.sy + (p.ty - p.sy) * e;
      const swirl = (1 - e) * p.curlAmp * Math.sin(p.p * p.curlFreq * Math.PI + p.curlPhase);
      const dx = p.tx - p.sx, dy = p.ty - p.sy;
      const len = Math.hypot(dx, dy) || 1;
      bx += (-dy / len) * swirl * p.curlDir;
      by += (dx / len) * swirl * p.curlDir;
      p.x = bx; p.y = by;
      alpha = revealing ? Math.min(1, p.p * 2.2) : 1;
      px = bx; py = by;
    } else {
      const sway = CONFIG.idleAmplitude;
      const homeX = p.tx + Math.sin(now * 0.001 * p.idleSpeed + p.idlePhase) * sway;
      const homeY = p.ty + Math.cos(now * 0.0011 * p.idleSpeed + p.idlePhase) * sway;
      let targetX = homeX, targetY = homeY;
      if (haveMouse) {
        const mdx = p.x - mouse.x, mdy = p.y - mouse.y;
        const md2 = mdx * mdx + mdy * mdy;
        const R = CONFIG.repelRadius;
        if (md2 < R * R) {
          const md = Math.sqrt(md2) || 0.0001;
          const f = 1 - md / R;
          const amt = f * f * R * CONFIG.repelPush;
          targetX = homeX + (mdx / md) * amt;
          targetY = homeY + (mdy / md) * amt;
        }
      }
      p.x += (targetX - p.x) * CONFIG.repelEase;
      p.y += (targetY - p.y) * CONFIG.repelEase;
      px = p.x; py = p.y; alpha = 1;
    }

    ctx.globalAlpha = alpha;
    const spr = tinted(effShape === -1 ? p.shape : effShape, p.r, p.g, p.b);
    const s = p.size * scaleFor;
    ctx.drawImage(spr, px - s / 2, py - s / 2, s, s);
  }

  for (let i = fx.length - 1; i >= 0; i--) {
    const e = fx[i];
    e.life -= dt;
    if (e.life <= 0) { fx.splice(i, 1); continue; }
    e.vy += e.grav * dt;
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.rot += e.vr * dt;
    ctx.globalAlpha = (e.life / e.maxLife) * e.baseAlpha;
    const spr = tinted(e.shape, e.col[0], e.col[1], e.col[2]);
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.rot);
    ctx.drawImage(spr, -e.size / 2, -e.size / 2, e.size, e.size);
    ctx.restore();
  }

  ctx.globalAlpha = 1;
  requestAnimationFrame(frame);
}

// --- sizing -----------------------------------------------------------------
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
  resizeTimer = setTimeout(() => {
    sizeCanvas();
    if (photos[photoIndex]) { build(false); resetHeartBtn(); }
  }, 220);
});

// --- interaction ------------------------------------------------------------
function setMouse(x, y) { mouse.x = x; mouse.y = y; mouse.active = true; }

let lastTrailX = 0, lastTrailY = 0;
window.addEventListener("mousemove", e => {
  setMouse(e.clientX, e.clientY);
  const dx = e.clientX - lastTrailX, dy = e.clientY - lastTrailY;
  if (dx * dx + dy * dy > 20 * 20) { spawnTrail(e.clientX, e.clientY); lastTrailX = e.clientX; lastTrailY = e.clientY; }
});
window.addEventListener("mouseleave", () => { mouse.active = false; });
window.addEventListener("touchmove", e => {
  if (e.touches[0]) {
    setMouse(e.touches[0].clientX, e.touches[0].clientY);
    spawnTrail(e.touches[0].clientX, e.touches[0].clientY);
  }
}, { passive: true });
window.addEventListener("touchend", () => { mouse.active = false; });
window.addEventListener("touchstart", e => {
  if (e.touches[0]) spawnBurst(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: true });

canvas.addEventListener("click", e => { spawnBurst(e.clientX, e.clientY); });

function replay() {
  hintEl.classList.remove("fade");
  noteIdx = 0;
  subEl.textContent = CONFIG.loveNotes[0];
  resetHeartBtn();
  build(true);
}

function updateModeBtn() {
  modeBtn.textContent = renderMode === "flowers" ? "✿ flowers" : "● particles";
}
function resetHeartBtn() {
  heartBtn.textContent = "♡ heart";
  heartBtn.title = "Turn the photo into a heart";
}
updateModeBtn();
resetHeartBtn();

function canMorph() {
  if (performance.now() < morphLockUntil) return false; // still settling from the last morph
  morphLockUntil = performance.now() + 750;
  return true;
}

photoBtn.addEventListener("click", e => {
  e.stopPropagation();
  if (!canMorph()) return;
  switchPhoto();
});

modeBtn.addEventListener("click", e => {
  e.stopPropagation();
  renderMode = renderMode === "flowers" ? "dots" : "flowers";
  try { localStorage.setItem("yashi-mode", renderMode); } catch (_) {}
  updateModeBtn();
});

heartBtn.addEventListener("click", e => {
  e.stopPropagation();
  if (!canMorph()) return;
  if (scene === "photo") { morphTo("heart"); heartBtn.textContent = "✿ photo"; heartBtn.title = "Back to the photo"; }
  else { morphTo("photo"); resetHeartBtn(); }
});

replayBtn.addEventListener("click", e => { e.stopPropagation(); replay(); });

// --- optional music ---------------------------------------------------------
let playing = false;
songEl.addEventListener("canplay", () => { musicBtn.hidden = false; if (formed) musicBtn.classList.add("show"); });
songEl.addEventListener("error", () => { musicBtn.hidden = true; });
musicBtn.addEventListener("click", e => {
  e.stopPropagation();
  if (playing) { songEl.pause(); musicBtn.textContent = "♪"; }
  else { songEl.play().catch(() => {}); musicBtn.textContent = "♪ ❙❙"; }
  playing = !playing;
});
try { songEl.load(); } catch (_) {}

// --- go ---------------------------------------------------------------------
const q = location.search;
const still = q.indexOf("still") >= 0;
const wantPhoto = (q.match(/photo=(\d)/) || [])[1];
const startIndex = Math.min(PHOTO_SRCS.length - 1, Math.max(0, wantPhoto ? parseInt(wantPhoto, 10) - 1 : 0));
let started = false;

function startApp() {
  buildSprites();
  sizeCanvas();
  build(!still);
  if (still && /scene=heart/.test(q)) {
    morphTo("heart");
    for (const p of particles) { p.x = p.tx; p.y = p.ty; p.p = 1; p.launch = performance.now() - 1e7; }
  }
  veil.classList.add("hide");
  requestAnimationFrame(frame);
}

PHOTO_SRCS.forEach((src, i) => {
  const im = new Image();
  im.onload = () => {
    photos[i] = im;
    photosLoaded++;
    if (i === startIndex && !started) { started = true; photoIndex = startIndex; startApp(); }
    if (photosLoaded > 1 && formed) photoBtn.classList.add("show");
  };
  im.onerror = () => {
    if (i === startIndex) veil.querySelector("p").textContent = "couldn't load the photo :(";
  };
  im.src = src;
});
