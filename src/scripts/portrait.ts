// Hair motion adapted from https://github.com/yusen-dev/living-ascii
// Copyright (c) 2026 Yusen. See public/living-ascii.LICENSE.txt (MIT).
import art from "@/assets/portrait.json";

// The original 106 × 76 print has 7 × 10 glyphs. The hair (premultiplied
// RGBA) and stationary ground (RGB) have 3 × 4 samples per character.
const columns = 106,
  rows = 76,
  pitch = columns + 1;
const width = 7,
  height = 10,
  area = width * height;
const stride = columns * 3;
// Atlas indices ordered by ink coverage: space . : - * + = % # @
const ramp = [0, 1, 2, 3, 6, 5, 4, 8, 7, 9];
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (a: number, b: number) => mix(a, b, Math.random());
function ease(x: number) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

async function unpack(data: string) {
  const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const layers = Promise.all(
  [art.print, art.letters, art.hair, art.ground, art.blink, art.rig].map(unpack)
);

// The shaft, tip, curl and lift respond at different speeds. Sample each
// gust once at a fixed time step, then let it reach each lock in turn.
function gust() {
  const hz = 120;
  const direction = Math.random() < 0.5 ? 1 : -1;
  const strength = direction * between(0.45, 1);
  const rise = between(0.65, 1.3),
    fall = rise * between(1.12, 1.65);
  const lift = between(-0.31, 0.86);
  const echo = Math.random() < 0.58 ? between(-0.52, 0.8) : 0;
  const across = between(0.28, 0.48),
    down = between(0.14, 0.26);
  const duration = rise + fall + 2.2;
  const pulse = (t: number) => ease(t / rise) * ease((rise + fall - t) / fall);
  const push = (t: number) =>
    strength * (pulse(t) + echo * pulse(t - rise * 1.45));
  function spring(speed: number, damping: number) {
    let x = 0,
      v = 0;
    return (target: number) => {
      v += (speed * speed * (target - x) - 2 * damping * speed * v) / hz;
      x += v / hz;
      return x;
    };
  }
  const shaft = spring(6.8, 0.82),
    tip = spring(5.35, 0.55);
  const curl = spring(5.9, 0.55),
    up = spring(5.7, 0.68);
  const history = new Float32Array((Math.ceil(duration * hz) + 1) * 9);
  let lastTip = 0,
    lastLift = 0;
  for (let i = 0; i < history.length; i += 9) {
    const t = i / 9 / hz;
    const m = shaft(push(t)),
      f = tip(0.4 * m + 0.6 * push(t - 0.24));
    const u = up(lift * pulse((t + 0.11) / 0.84));
    const r = curl(
      1.33 * (m - f) + hz * (0.07 * (u - lastLift) - 0.19 * (f - lastTip))
    );
    lastTip = f;
    lastLift = u;
    const twist = 0.4 * m + 0.6 * f - 0.48 * u - 0.17 * r;
    const fold =
      1.16 * Math.tanh(0.57 * twist * twist + 0.8 * f * f + 0.23 * u * u);
    const turn = ease((-f - 0.09) / 0.79);
    history.set([m, m * m, f, f * f, u, r, fold, turn, turn * turn], i);
  }
  return { duration, history, hz, direction, across, down };
}

// Each grid vertex has nine pairs of horizontal/vertical responses in
// fifths of an illustration pixel, stored as deltas along the row.
function hairMotion(data: Uint8Array) {
  const rig = new Int8Array(data.slice().buffer);
  const nodes: { i: number; offset: number; u: number; v: number }[] = [];
  for (let i = 0; i < rig.length / 18; i++) {
    const x = i % pitch,
      y = Math.floor(i / pitch);
    const offset = i * 18;
    if (x) for (let j = offset; j < offset + 18; j++) rig[j] += rig[j - 18];
    if (rig.subarray(offset, offset + 18).some(Boolean)) {
      nodes.push({
        i,
        offset,
        u: clamp((x - 13.4) / 79.2),
        v: ease((y - 17) / 49),
      });
    }
  }
  const dx = new Float32Array(rig.length / 18),
    dy = dx.slice();
  const inverseX = dx.slice(),
    inverseY = dx.slice();
  function bend(wind: ReturnType<typeof gust>, time: number) {
    const { duration, history, hz, direction, across, down } = wind;
    const gain = (ease(time / 0.22) * ease((duration - time) / 0.75)) / 5 / 760;
    for (const { i, offset, u, v } of nodes) {
      const delay = across * (direction < 0 ? 1 - u : u) + down * v;
      const at = Math.round(Math.max(0, time - delay) * hz) * 9;
      let x = 0,
        y = 0;
      for (let j = 0; j < 9; j++) {
        const d = history[at + j];
        x += rig[offset + j * 2] * d;
        y += rig[offset + j * 2 + 1] * d;
      }
      dx[i] = x * gain * columns;
      dy[i] = y * gain * rows;
    }
    // Inverse sampling keeps adjacent locks continuous as they separate.
    for (const { i } of nodes) {
      let x = dx[i],
        y = dy[i];
      for (let k = 0; k < 3; k++) {
        const a = Math.floor(-x),
          b = Math.floor(-y);
        const p = i + a + b * pitch,
          s = -x - a,
          t = -y - b;
        x = mix(
          mix(dx[p], dx[p + 1], s),
          mix(dx[p + pitch], dx[p + pitch + 1], s),
          t
        );
        y = mix(
          mix(dy[p], dy[p + 1], s),
          mix(dy[p + pitch], dy[p + pitch + 1], s),
          t
        );
      }
      inverseX[i] = x * 3;
      inverseY[i] = y * 4;
    }
  }
  return { bend, inverseX, inverseY };
}

export async function animatePortrait(canvas: HTMLCanvasElement) {
  const [source, letters, hair, ground, eyes, rig] = await layers;
  if (!canvas.isConnected) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const image = ctx.createImageData(canvas.width, canvas.height);
  const left = (columns - canvas.width / width) / 2;
  const top = (rows - canvas.height / height) / 2;
  const { bend, inverseX, inverseY } = hairMotion(rig);
  const lidDelta = new Float32Array(source.length);
  const rgb = new Float32Array(3);
  // At 1× each 10px glyph shrinks to 4.29px. Filter vertically within
  // each glyph before downsampling so the rows don't form moiré bands.
  function soften(value: number, i: number, atlas: Uint8Array) {
    const start = i - (i % area);
    const above = start + ((i + area - width) % area);
    const below = start + ((i + width) % area);
    return (atlas[above] + 2 * value + atlas[below]) / 4;
  }
  const smooth = letters.map(soften).map(soften);
  let glyphs = letters;
  const root = document.documentElement;
  let dark = false;

  // Each eyelid has four painted positions. Interpolate from the original
  // print so that only the eyes change during a blink.
  function eyelids(phase: number) {
    const n = Math.min(3, Math.floor(phase));
    // Each record holds a 16-bit cell index and four RGB triples.
    for (let i = 0; i < eyes.length; i += 14) {
      const cell = (eyes[i] + 256 * eyes[i + 1]) * 3;
      for (let j = 0; j < 3; j++) {
        const p = i + 2 + 3 * n + j;
        const open = n ? eyes[p - 3] : source[cell + j];
        lidDelta[cell + j] = mix(open, eyes[p], phase - n) - source[cell + j];
      }
    }
  }

  // The orange square is part of the illustration. Use a single # for
  // its exposed outline, and only the moving hair's alpha outside it.
  function paint(x: number, y: number) {
    const outside = x < 18 || x > 88 || y < 13 || y > 64;
    const edge = !outside && (x === 18 || x === 88 || y === 13 || y === 64);
    const p = y * pitch + x;
    let cover = 0;
    rgb.fill(0);
    for (let j = 0; j < 4; j++) {
      const t = (j + 0.5) / 4;
      const x0 = mix(inverseX[p], inverseX[p + pitch], t),
        x1 = mix(inverseX[p + 1], inverseX[p + pitch + 1], t);
      const y0 = mix(inverseY[p], inverseY[p + pitch], t),
        y1 = mix(inverseY[p + 1], inverseY[p + pitch + 1], t);
      for (let k = 0; k < 3; k++) {
        const s = (k + 0.5) / 3;
        const u = x * 3 + k - mix(x0, x1, s),
          v = y * 4 + j - mix(y0, y1, s);
        const ix = Math.floor(u),
          iy = Math.floor(v);
        const a = u - ix,
          b = v - iy;
        const q = (iy * stride + ix) * 4,
          h = q + stride * 4;
        const w0 = (1 - a) * (1 - b),
          w1 = a * (1 - b),
          w2 = (1 - a) * b,
          w3 = a * b;
        const sample = (c: number) =>
          hair[q + c] * w0 +
          hair[q + c + 4] * w1 +
          hair[h + c] * w2 +
          hair[h + c + 4] * w3;
        const alpha = sample(3) / 255;
        cover += alpha;
        const orig = (y * 4 + j) * stride + x * 3 + k;
        const reveal = hair[orig * 4 + 3] / 255 - alpha;
        for (let c = 0; c < 3; c++) {
          rgb[c] += sample(c);
          if (!outside && !edge) {
            // Preserve the print by adding only the change from rest.
            rgb[c] += reveal * ground[orig * 3 + c] - hair[orig * 4 + c];
          }
        }
      }
    }
    const alpha = cover / 12;
    for (let c = 0; c < 3; c++) {
      const i = (y * columns + x) * 3 + c;
      if (outside) rgb[c] /= cover || 1;
      else if (edge) rgb[c] = rgb[c] / 12 + (dark ? 72 : 47) * (1 - alpha);
      else rgb[c] = source[i] + rgb[c] / 12 + (1 - alpha) * lidDelta[i];
    }
    // Fade sparse strands without boosting highlights or clipping moving tips.
    const opacity = outside ? alpha * ease((alpha - 0.2) / 0.4) : 1;
    draw(x - left, y - top, opacity, edge && alpha < 0.5);
  }

  function draw(x: number, y: number, opacity: number, outline: boolean) {
    let r = rgb[0],
      g = rgb[1],
      b = rgb[2];
    const lum = clamp((0.299 * r + 0.587 * g + 0.114 * b) / 255);
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    // On dark paper both black hair and light skin contrast with the
    // background (#212737, luma ≈ 0.15). Give both enough ink.
    const contrast = Math.max(1 - lum / 0.15, (lum - 0.15) / 0.85);
    const density = dark
      ? Math.pow(clamp(contrast + sat / 425), 0.4)
      : Math.pow(1 - lum, 0.66) + sat * 0.0007;
    const letter = outline ? 7 : ramp[Math.min(9, Math.floor(10 * density))];
    const gain = outline
      ? 1
      : dark
        ? 1.75 - 0.71 * ease((lum - 0.26) / 0.56)
        : lum > 175 / 255 && sat > 16
          ? 0.688
          : 0.86;
    r *= gain;
    g *= gain * (dark ? 0.985 : 1);
    b *= gain * (dark ? 0.96 : 1);
    for (let j = 0; j < height; j++) {
      let p = 4 * ((y * height + j) * canvas.width + x * width);
      for (let k = 0; k < width; k++, p += 4) {
        const mask = glyphs[letter * area + j * width + k];
        image.data[p] = r;
        image.data[p + 1] = g;
        image.data[p + 2] = b;
        image.data[p + 3] = mask * opacity;
      }
    }
  }

  const render = () => {
    dark = root.dataset.theme === "dark";
    glyphs = window.devicePixelRatio < 2 ? smooth : letters;
    for (let y = top; y < rows - top; y++) {
      for (let x = left; x < columns - left; x++) paint(x, y);
    }
    ctx.putImageData(image, 0, 0);
  };

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let visible = false,
    request = 0,
    last = 0,
    time = 0;
  let wind = gust(),
    arrival = between(0.26, 0.72),
    blink = between(1.8, 4.7);
  function tick(now: number) {
    request = requestAnimationFrame(tick);
    if (now - last < 1000 / 36) return;
    time += Math.min(now - last, 100) / 1000;
    last = now;
    if (time < arrival && time < blink) return;
    if (time >= arrival) {
      bend(wind, Math.min(wind.duration, time - arrival));
      if (time >= arrival + wind.duration) {
        arrival = time + between(0.55, 4.15);
        wind = gust();
      }
    }
    if (time >= blink) {
      const t = time - blink;
      eyelids(4 * ease(t / 0.1) * ease((0.31 - t) / 0.17));
      if (t >= 0.31) blink = time + between(2.3, 7.4);
    }
    render();
  }
  function sync() {
    cancelAnimationFrame(request);
    if (motion.matches) {
      inverseX.fill(0);
      inverseY.fill(0);
      eyelids(0);
      render();
    } else if (visible && !document.hidden) {
      last = performance.now();
      request = requestAnimationFrame(tick);
    }
  }
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  viewport.observe(canvas);
  const theme = new MutationObserver(render);
  theme.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  document.addEventListener("visibilitychange", sync);
  motion.addEventListener("change", sync);
  document.addEventListener(
    "astro:before-swap",
    () => {
      cancelAnimationFrame(request);
      viewport.disconnect();
      theme.disconnect();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    },
    { once: true }
  );
  render();
}
