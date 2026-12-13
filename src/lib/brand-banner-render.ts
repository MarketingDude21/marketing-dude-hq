// Draws the Facebook cover and YouTube banner in the browser, at exact pixel
// positions. The AI only ever paints the background art; the real headshot,
// logo and every line of text are placed here, so nothing can drift.
//
// Three rules are enforced by arithmetic, not by a prompt:
// 1. EDGE RULE: every photo, logo and line of text stays inside the "content
//    box" — the part of the banner every device shows, pulled in by
//    EDGE_MARGIN_RATIO on all four sides. Drawing is clipped to that box.
// 2. MODE RULE: "light" always ends up light and "dark" always ends up dark,
//    whatever art or photo is underneath (measured, then tinted until true).
// 3. LOGO RULE: when the agent has a logo it is drawn in every layout. It is
//    never put on a box: a logo too dark for a dark banner is drawn in a light
//    version of itself (and the reverse on a light banner), keeping its hues.

export type BannerFormat = "youtube" | "facebook" | "linkedin";
export type BannerLayout = "headshot-left" | "headshot-center";
export type BannerMode = "light" | "dark";

export type BannerRect = { x: number; y: number; w: number; h: number };

// A logo stacked above the name uses at most this share of its column's
// width, so a wide logo never overpowers the name underneath it.
const LOGO_MAX_WIDTH = 0.6;

// Share of the safe area's height kept clear on every side of it.
export const EDGE_MARGIN_RATIO = 0.05;

type FormatSpec = {
  width: number;
  height: number;
  // The area every device shows (before the edge margin is taken off).
  safe: BannerRect;
  fileSuffix: string;
  sizeLabel: string;
  // Largest file the platform accepts, when it has a limit.
  maxBytes?: number;
};

// YouTube: 2560x1440 upload (16:9, 6 MB limit); 1546x423 centered is visible
// on every device, 2560x423 on a computer, the whole image on a TV.
// Facebook: 851x315 (drawn at 2x for sharp text). Phones show the cover at
// 16:9, which trims the sides down to the middle ~560px of 851 — so that
// middle strip is the only part safe on both desktop and mobile.
export const BANNER_FORMATS: Record<BannerFormat, FormatSpec> = {
  youtube: {
    width: 2560,
    height: 1440,
    safe: { x: 507, y: 508, w: 1546, h: 423 },
    fileSuffix: "YouTube-Banner",
    sizeLabel: "2560×1440",
    maxBytes: 6 * 1024 * 1024,
  },
  facebook: {
    width: 1702,
    height: 630,
    safe: { x: 291, y: 0, w: 1120, h: 630 },
    fileSuffix: "Facebook-Cover",
    sizeLabel: "851×315 (saved at 2× so text stays sharp)",
  },
  // LinkedIn profile banner: 1584x396 (drawn at 2x). The profile photo sits
  // over the lower-left of the banner on every device, so the safe area is
  // the stretch to the right of it.
  linkedin: {
    width: 3168,
    height: 792,
    safe: { x: 1130, y: 0, w: 1880, h: 792 },
    fileSuffix: "LinkedIn-Banner",
    sizeLabel: "1584×396 (saved at 2× so text stays sharp)",
  },
};

export const BANNER_FORMAT_KEYS = ["youtube", "facebook", "linkedin"] as const satisfies BannerFormat[];

export function contentBoxFor(format: BannerFormat): BannerRect {
  const { safe } = BANNER_FORMATS[format];
  const m = Math.round(safe.h * EDGE_MARGIN_RATIO);
  return { x: safe.x + m, y: safe.y + m, w: safe.w - m * 2, h: safe.h - m * 2 };
}

export type BannerElement = BannerRect & { kind: string };

export type BannerReport = {
  format: BannerFormat;
  layout: BannerLayout;
  mode: BannerMode;
  canvas: { width: number; height: number };
  contentBox: BannerRect;
  elements: BannerElement[];
  // 0 (black) to 1 (white), measured after the mode tint.
  backgroundLuminance: number;
  logoRequested: boolean;
  logoDrawn: boolean;
  // Whether the logo was drawn in a lighter or darker version of itself.
  logoRetone: LogoRetone;
  headshotDrawn: boolean;
};

export type LogoRetone = "none" | "lightened" | "darkened";

export type RenderBannerOptions = {
  format: BannerFormat;
  backgroundUrl: string;
  layout: BannerLayout;
  mode: BannerMode;
  name: string;
  tagline: string;
  phone: string;
  email: string;
  // Already formatted for display (e.g. "www.example.com").
  website: string;
  licenseNumber: string;
  logoUrl: string | null;
  headshotUrl: string | null;
};

type Drawable = HTMLImageElement | HTMLCanvasElement;
type FontKind = "display" | "body";
type Line = {
  kind: string;
  text: string;
  size: number;
  weight: string;
  color: string;
  gapBefore: number;
  font: FontKind;
};

const FONTS: Record<FontKind, string> = {
  display: '"Space Grotesk", "Helvetica Neue", Arial, sans-serif',
  body: '"Inter", "Helvetica Neue", Arial, sans-serif',
};

function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  return new Promise((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't load one of your brand images."));
    img.src = url;
  });
}

function widthOf(img: Drawable): number {
  return "naturalWidth" in img ? img.naturalWidth : img.width;
}
function heightOf(img: Drawable): number {
  return "naturalHeight" in img ? img.naturalHeight : img.height;
}

// Canvas equivalent of CSS object-fit: cover.
function drawCover(ctx: CanvasRenderingContext2D, img: Drawable, x: number, y: number, w: number, h: number) {
  const iw = widthOf(img);
  const ih = heightOf(img);
  const imgRatio = iw / ih;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;
  if (imgRatio > boxRatio) {
    sw = ih * boxRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / boxRatio;
    sy = (ih - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

// Fits an image inside a box without cropping or stretching it.
function containRect(img: Drawable, box: BannerRect, maxUpscale: number, align: "left" | "center"): BannerRect {
  const iw = widthOf(img);
  const ih = heightOf(img);
  const scale = Math.min(box.w / iw, box.h / ih, maxUpscale);
  const w = iw * scale;
  const h = ih * scale;
  return { x: align === "left" ? box.x : box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

// A logo saved on a flat (usually white) background gets that background
// keyed out, so it doesn't show up as a box. Already-transparent logos and
// photo-like images are returned untouched.
function stripFlatBackground(img: HTMLImageElement): Drawable {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return img;
  const probe = document.createElement("canvas");
  probe.width = w;
  probe.height = h;
  const pctx = probe.getContext("2d");
  if (!pctx) return img;
  pctx.drawImage(img, 0, 0);
  let full: ImageData;
  try {
    full = pctx.getImageData(0, 0, w, h);
  } catch {
    return img;
  }
  const data = full.data;
  const cornerAt = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0, data[i + 3] ?? 0] as const;
  };
  const corners = [cornerAt(0, 0), cornerAt(w - 1, 0), cornerAt(0, h - 1), cornerAt(w - 1, h - 1)];
  if (corners.some((c) => c[3] < 250)) return img;
  const [r0, g0, b0] = corners[0] ?? [0, 0, 0, 0];
  const cornersAgree = corners.every(
    (c) => Math.abs(c[0] - r0) < 12 && Math.abs(c[1] - g0) < 12 && Math.abs(c[2] - b0) < 12,
  );
  if (!cornersAgree) return img;
  const tolerance = 24;
  const feather = 16;
  for (let i = 0; i < data.length; i += 4) {
    const dr = (data[i] ?? 0) - r0;
    const dg = (data[i + 1] ?? 0) - g0;
    const db = (data[i + 2] ?? 0) - b0;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist <= tolerance) {
      data[i + 3] = 0;
    } else if (dist <= tolerance + feather) {
      data[i + 3] = Math.round((data[i + 3] ?? 0) * ((dist - tolerance) / feather));
    }
  }
  pctx.putImageData(full, 0, 0);
  return probe;
}

// Trims fully transparent edges so a logo with lots of empty space around it
// is sized by its artwork, not by its empty canvas.
function trimTransparent(img: Drawable): Drawable {
  const w = widthOf(img);
  const h = heightOf(img);
  if (!w || !h) return img;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const cctx = c.getContext("2d");
  if (!cctx) return img;
  cctx.drawImage(img, 0, 0);
  let data: Uint8ClampedArray;
  try {
    data = cctx.getImageData(0, 0, w, h).data;
  } catch {
    return img;
  }
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if ((data[(y * w + x) * 4 + 3] ?? 0) > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0 || (minX === 0 && minY === 0 && maxX === w - 1 && maxY === h - 1)) return img;
  const out = document.createElement("canvas");
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  const octx = out.getContext("2d");
  if (!octx) return img;
  octx.drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

// A cut-out photo that stops at the chest ends in a hard straight line.
// Fading its last stretch lets the person settle into the banner instead
// of floating above it.
function fadeBottom(img: Drawable, w: number, h: number): Drawable {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const cctx = c.getContext("2d");
  if (!cctx) return img;
  cctx.drawImage(img, 0, 0, c.width, c.height);
  const fade = Math.round(c.height * 0.16);
  const g = cctx.createLinearGradient(0, c.height - fade, 0, c.height);
  g.addColorStop(0, "rgba(0, 0, 0, 0)");
  g.addColorStop(1, "rgba(0, 0, 0, 1)");
  cctx.globalCompositeOperation = "destination-out";
  cctx.fillStyle = g;
  cctx.fillRect(0, c.height - fade, c.width, fade);
  return c;
}

const luma = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

// LOGO RULE: no box behind the logo. The same artwork is re-drawn light for a
// dark banner or dark for a light one. Hue and saturation are kept, so brand
// colors stay recognisable; only the lightness moves, into a band that reads
// against the banner (black ink -> white, mid colors -> pale tints).
export function retoneLogoPixel(
  r: number,
  g: number,
  b: number,
  toward: "light" | "dark",
): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let sat = 0;
  if (d > 0) {
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  // Darkest ink becomes the brightest (or, for a light banner, the lightest
  // ink becomes the darkest), so the logo keeps its internal contrast order.
  const nl = toward === "light" ? 1 - 0.3 * l : 0.3 * (1 - l);
  if (sat === 0) {
    const v = Math.round(nl * 255);
    return [v, v, v];
  }
  const q = nl < 0.5 ? nl * (1 + sat) : nl + sat - nl * sat;
  const p = 2 * nl - q;
  const channel = (t0: number) => {
    let t = t0;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [Math.round(channel(h + 1 / 3) * 255), Math.round(channel(h) * 255), Math.round(channel(h - 1 / 3) * 255)];
}

function retoneLogo(img: Drawable, toward: "light" | "dark"): Drawable {
  const w = widthOf(img);
  const h = heightOf(img);
  if (!w || !h) return img;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const cctx = c.getContext("2d");
  if (!cctx) return img;
  cctx.drawImage(img, 0, 0);
  try {
    const full = cctx.getImageData(0, 0, w, h);
    const d = full.data;
    for (let i = 0; i < d.length; i += 4) {
      if ((d[i + 3] ?? 0) === 0) continue;
      const [nr, ng, nb] = retoneLogoPixel(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0, toward);
      d[i] = nr;
      d[i + 1] = ng;
      d[i + 2] = nb;
    }
    cctx.putImageData(full, 0, 0);
    return c;
  } catch {
    return img;
  }
}

// Share of a logo's own rectangle that is filled in. A logo that fills most
// of it is a badge carrying its own background, and is left exactly as made.
function logoCoverage(img: Drawable): number {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const cctx = c.getContext("2d");
  if (!cctx) return 0;
  cctx.drawImage(img, 0, 0, 64, 64);
  try {
    const d = cctx.getImageData(0, 0, 64, 64).data;
    let filled = 0;
    for (let i = 3; i < d.length; i += 4) if ((d[i] ?? 0) > 128) filled++;
    return filled / (64 * 64);
  } catch {
    return 0;
  }
}

// Average brightness of the visible pixels of a logo, or null if unreadable.
function logoBrightness(img: Drawable): number | null {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const cctx = c.getContext("2d");
  if (!cctx) return null;
  cctx.drawImage(img, 0, 0, 64, 64);
  try {
    const d = cctx.getImageData(0, 0, 64, 64).data;
    let sum = 0;
    let weight = 0;
    for (let i = 0; i < d.length; i += 4) {
      const a = (d[i + 3] ?? 0) / 255;
      if (a < 0.2) continue;
      sum += luma(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0) * a;
      weight += a;
    }
    return weight > 0 ? sum / weight : null;
  } catch {
    return null;
  }
}

function sampleBrightness(ctx: CanvasRenderingContext2D, rect: BannerRect) {
  const s = document.createElement("canvas");
  s.width = 96;
  s.height = Math.max(8, Math.round((96 * rect.h) / rect.w));
  const sctx = s.getContext("2d");
  if (!sctx) return null;
  sctx.drawImage(ctx.canvas, rect.x, rect.y, rect.w, rect.h, 0, 0, s.width, s.height);
  try {
    const d = sctx.getImageData(0, 0, s.width, s.height).data;
    const values: number[] = [];
    for (let i = 0; i < d.length; i += 4) values.push(luma(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0));
    values.sort((a, b) => a - b);
    const at = (p: number) => values[Math.min(values.length - 1, Math.floor(values.length * p))] ?? 0;
    const mean = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
    return { mean, p5: at(0.05), p95: at(0.95) };
  } catch {
    return null;
  }
}

// What "light" and "dark" must measure after tinting.
export const MODE_TARGETS = {
  light: { minMean: 0.86, minDarkest: 0.78 },
  dark: { maxMean: 0.22, maxBrightest: 0.38 },
} as const;

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function renderBrandBanner(
  opts: RenderBannerOptions,
): Promise<{ blob: Blob; report: BannerReport }> {
  const spec = BANNER_FORMATS[opts.format];
  const canvas = document.createElement("canvas");
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx2d = canvas.getContext("2d");
  if (!ctx2d) throw new Error("Couldn't prepare this graphic.");
  const ctx: CanvasRenderingContext2D = ctx2d;
  const W = spec.width;
  const H = spec.height;
  const C = contentBoxFor(opts.format);
  const isDark = opts.mode === "dark";
  const elements: BannerElement[] = [];
  const note = (kind: string, r: BannerRect) =>
    elements.push({ kind, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });

  try {
    await Promise.all([
      document.fonts.load('700 80px "Space Grotesk"'),
      document.fonts.load('600 30px "Inter"'),
      document.fonts.load('500 30px "Inter"'),
      document.fonts.load('400 30px "Inter"'),
    ]);
  } catch {
    // Falls back to system fonts.
  }

  // ---- background + MODE RULE ----
  const background = await loadImage(opts.backgroundUrl);
  drawCover(ctx, background, 0, 0, W, H);
  const whole = sampleBrightness(ctx, { x: 0, y: 0, w: W, h: H });
  const safeArea = sampleBrightness(ctx, spec.safe);
  let alpha = isDark ? 0.6 : 0.75;
  if (whole && safeArea) {
    if (isDark) {
      const tint = 0.05;
      const t = MODE_TARGETS.dark;
      const mean = Math.max(whole.mean, safeArea.mean);
      const needMean = mean > t.maxMean ? (mean - t.maxMean) / (mean - tint) : 0;
      const needPeak = safeArea.p95 > t.maxBrightest ? (safeArea.p95 - t.maxBrightest) / (safeArea.p95 - tint) : 0;
      alpha = Math.max(0.35, needMean, needPeak);
    } else {
      const tint = 0.955;
      const t = MODE_TARGETS.light;
      const mean = Math.min(whole.mean, safeArea.mean);
      const needMean = mean < t.minMean ? (t.minMean - mean) / (tint - mean) : 0;
      const needPeak = safeArea.p5 < t.minDarkest ? (t.minDarkest - safeArea.p5) / (tint - safeArea.p5) : 0;
      alpha = Math.max(0.35, needMean, needPeak);
    }
    alpha = Math.min(0.96, alpha + 0.02);
  }
  ctx.fillStyle = isDark ? `rgba(8, 14, 26, ${alpha})` : `rgba(250, 244, 233, ${alpha})`;
  ctx.fillRect(0, 0, W, H);
  const backgroundLuminance = sampleBrightness(ctx, { x: 0, y: 0, w: W, h: H })?.mean ?? (isDark ? 0.1 : 0.9);

  const [logoRaw, headshot] = await Promise.all([
    opts.logoUrl ? loadImage(opts.logoUrl).catch(() => null) : Promise.resolve(null),
    opts.headshotUrl ? loadImage(opts.headshotUrl).catch(() => null) : Promise.resolve(null),
  ]);
  let logo = logoRaw ? trimTransparent(stripFlatBackground(logoRaw)) : null;
  // LOGO RULE: never a box. A logo whose own tone would sink into the banner
  // is drawn in a light (or dark) version of itself instead.
  let logoRetone: LogoRetone = "none";
  if (logo && logoCoverage(logo) < 0.6) {
    const tone = logoBrightness(logo);
    if (tone !== null) {
      if (isDark && tone < 0.5) logoRetone = "lightened";
      if (!isDark && tone > 0.62) logoRetone = "darkened";
    }
    if (logoRetone !== "none") logo = retoneLogo(logo, logoRetone === "lightened" ? "light" : "dark");
  }

  const palette = isDark
    ? { name: "#ffffff", tagline: "#e9dfcd", contact: "#ffffff", sub: "#e9dfcd", subtle: "#c4b9a7", rule: "rgba(255,255,255,0.28)" }
    : { name: "#1d1915", tagline: "#43392f", contact: "#1d1915", sub: "#43392f", subtle: "#6b6055", rule: "rgba(29,25,21,0.22)" };

  // Sizes are authored for a 400px-tall content box and scale with it.
  const u = C.h / 400;
  const lineHeight = (size: number) => Math.round(size * 1.18);
  const fontOf = (l: Pick<Line, "weight" | "size" | "font">) => `${l.weight} ${l.size}px ${FONTS[l.font]}`;
  const measure = (l: Line) => {
    ctx.font = fontOf(l);
    return ctx.measureText(l.text).width;
  };

  // Scales a group of lines by one shared factor so the widest lands near
  // `target`, never past `maxWidth`. Short text grows (capped), long shrinks.
  function fitWidth(raw: Line[], maxWidth: number, target: number): Line[] {
    if (!raw.length) return raw;
    const widest = Math.max(...raw.map(measure), 1);
    // One very long line (usually an email) must not drag every other line
    // down with it: the shared factor stops at 0.7, and only lines that are
    // still too wide shrink further on their own.
    const scale = Math.max(0.7, Math.min(target / widest, maxWidth / widest, 1.7));
    return raw.map((l) => {
      let size = Math.max(10, Math.floor(l.size * scale));
      while (size > 10 && measure({ ...l, size }) > maxWidth) size -= 1;
      return { ...l, size };
    });
  }
  function wrapTagline(text: string, startSize: number, maxWidth: number, gapBefore: number): Line[] {
    const base = { kind: "tagline", weight: "500", color: palette.tagline, font: "body" as const };
    const wrapAt = (size: number): string[] => {
      ctx.font = fontOf({ ...base, size });
      const out: string[] = [];
      let current = "";
      for (const word of text.split(/\s+/)) {
        const test = current ? `${current} ${word}` : word;
        if (current && ctx.measureText(test).width > maxWidth) {
          out.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      if (current) out.push(current);
      return out;
    };
    const tooWide = (size: number, rows: string[]) => {
      ctx.font = fontOf({ ...base, size });
      return rows.some((r) => ctx.measureText(r).width > maxWidth);
    };
    let size = Math.max(10, Math.round(startSize));
    let rows = wrapAt(size);
    while ((rows.length > 2 || tooWide(size, rows)) && size > 10) {
      size -= 1;
      rows = wrapAt(size);
    }
    return rows.slice(0, 2).map((t, i) => ({ ...base, text: t, size, gapBefore: i === 0 ? gapBefore : Math.round(size * 0.12) }));
  }
  const blockHeight = (lines: Line[]) => lines.reduce((sum, l) => sum + l.gapBefore + lineHeight(l.size), 0);

  function drawLogoIn(box: BannerRect, align: "left" | "center") {
    if (!logo) return;
    const r = containRect(logo, box, 3, align);
    note("logo", r);
    ctx.drawImage(logo, r.x, r.y, r.w, r.h);
  }

  // Height the logo really takes inside a box.
  function logoHeightIn(boxW: number, boxH: number): number {
    if (!logo) return 0;
    const scale = Math.min(boxW / widthOf(logo), boxH / heightOf(logo), 3);
    return Math.ceil(heightOf(logo) * scale);
  }

  // One vertically centered column: optional logo on top, then name,
  // tagline, contact lines. Shrinks as a whole until it fits the zone's
  // height, so nothing is ever cut off.
  function drawColumn(args: {
    zone: BannerRect;
    align: "left" | "center";
    withLogo: boolean;
    // Share of the column height the logo may use (default 0.3).
    logoShare?: number;
    head: Line[];
    tagline: string;
    taglineSize: number;
    tail: Line[];
  }) {
    const { zone, align } = args;
    const wantLogo = args.withLogo && Boolean(logo);
    let shrink = 1;
    let lines: Line[] = [];
    let logoH = 0;
    let logoGap = 0;
    for (let i = 0; i < 6; i++) {
      const fitted = fitWidth([...args.head, ...args.tail], zone.w, zone.w * 0.92).map((l) => ({
        ...l,
        size: Math.max(10, Math.floor(l.size * shrink)),
        gapBefore: Math.round(l.gapBefore * shrink),
      }));
      const head = fitted.slice(0, args.head.length);
      const tail = fitted.slice(args.head.length);
      const tag = args.tagline
        ? wrapTagline(args.tagline, args.taglineSize * shrink, zone.w, Math.round(14 * u * shrink))
        : [];
      lines = [...head, ...tag, ...tail];
      logoH = wantLogo ? logoHeightIn(zone.w * LOGO_MAX_WIDTH, Math.round(zone.h * (args.logoShare ?? 0.3) * shrink)) : 0;
      logoGap = wantLogo && lines.length ? Math.round(18 * u * shrink) : 0;
      const total = logoH + logoGap + blockHeight(lines);
      if (total <= zone.h) break;
      shrink *= (zone.h / total) * 0.98;
    }
    if (lines[0]) lines[0] = { ...lines[0], gapBefore: 0 };
    const total = logoH + logoGap + blockHeight(lines);
    let y = zone.y + Math.max(0, (zone.h - total) / 2);
    if (wantLogo) {
      const logoW = zone.w * LOGO_MAX_WIDTH;
      drawLogoIn({ x: align === "left" ? zone.x : zone.x + (zone.w - logoW) / 2, y, w: logoW, h: logoH }, align);
      y += logoH + logoGap;
    }
    for (const line of lines) {
      y += line.gapBefore;
      ctx.font = fontOf(line);
      ctx.fillStyle = line.color;
      ctx.textBaseline = "alphabetic";
      const w = Math.min(ctx.measureText(line.text).width, zone.w);
      const x = align === "left" ? zone.x : zone.x + (zone.w - w) / 2;
      const lh = lineHeight(line.size);
      ctx.fillText(line.text, x, y + Math.round(line.size * 0.92), zone.w);
      note(line.kind, { x, y, w, h: lh });
      y += lh;
    }
  }

  const name = opts.name.trim() || "Your Name";
  const tagline = opts.tagline.trim();
  const phone = opts.phone.trim();
  const email = opts.email.trim();
  const website = opts.website.trim();
  const license = opts.licenseNumber.trim();

  const nameLine: Line = {
    kind: "name",
    text: name,
    size: Math.round(80 * u),
    weight: "700",
    color: palette.name,
    gapBefore: 0,
    font: "display",
  };
  const contactLines: Line[] = [];
  const firstGap = Math.round(16 * u);
  const nextGap = Math.round(6 * u);
  if (phone)
    contactLines.push({ kind: "phone", text: `CALL/TEXT ${phone}`, size: Math.round(30 * u), weight: "600", color: palette.contact, gapBefore: firstGap, font: "body" });
  if (email)
    contactLines.push({ kind: "email", text: email, size: Math.round(27 * u), weight: "500", color: palette.sub, gapBefore: contactLines.length ? nextGap : firstGap, font: "body" });
  if (website)
    contactLines.push({ kind: "website", text: website, size: Math.round(27 * u), weight: "500", color: palette.sub, gapBefore: contactLines.length ? nextGap : firstGap, font: "body" });
  if (license)
    contactLines.push({ kind: "license", text: `License #${license}`, size: Math.round(21 * u), weight: "400", color: palette.subtle, gapBefore: contactLines.length ? nextGap : firstGap, font: "body" });

  // EDGE RULE: everything below is clipped to the content box.
  ctx.save();
  ctx.beginPath();
  ctx.rect(C.x, C.y, C.w, C.h);
  ctx.clip();

  if (opts.layout === "headshot-left") {
    const wide = C.w / C.h > 3;
    const ringRoom = Math.round(20 * u);
    const gap = Math.round(48 * u);
    let textLeft = C.x;
    if (headshot) {
      const diameter = Math.min(C.h, C.w * 0.36) - ringRoom * 2;
      const cx = C.x + ringRoom + diameter / 2;
      const cy = C.y + C.h / 2;
      ctx.save();
      if (isDark) {
        ctx.shadowColor = "rgba(226, 184, 120, 0.8)";
        ctx.shadowBlur = Math.round(12 * u);
        ctx.beginPath();
        ctx.arc(cx, cy, diameter / 2 + 5 * u, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(226, 184, 120, 0.95)";
        ctx.lineWidth = 5 * u;
        ctx.stroke();
      } else {
        ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
        ctx.shadowBlur = Math.round(12 * u);
        ctx.beginPath();
        ctx.arc(cx, cy, diameter / 2 + 5 * u, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      }
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, diameter / 2, 0, Math.PI * 2);
      ctx.clip();
      drawCover(ctx, headshot, cx - diameter / 2, cy - diameter / 2, diameter, diameter);
      ctx.restore();
      const outer = diameter / 2 + 8 * u;
      note("headshot", { x: cx - outer, y: cy - outer, w: outer * 2, h: outer * 2 });
      textLeft = cx + diameter / 2 + ringRoom + gap;
    }
    let textRight = C.x + C.w;
    if (wide && logo) {
      // Wide banner: the logo gets its own column on the right.
      const logoW = Math.round(C.w * 0.24);
      const logoX = C.x + C.w - logoW;
      ctx.save();
      ctx.strokeStyle = palette.rule;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(logoX - gap / 2, C.y + C.h * 0.12);
      ctx.lineTo(logoX - gap / 2, C.y + C.h * 0.88);
      ctx.stroke();
      ctx.restore();
      drawLogoIn({ x: logoX, y: C.y + C.h * 0.1, w: logoW, h: C.h * 0.8 }, "center");
      textRight = logoX - gap;
    }
    drawColumn({
      zone: { x: textLeft, y: C.y, w: Math.max(80, textRight - textLeft), h: C.h },
      align: "left",
      withLogo: !wide,
      head: [nameLine],
      tagline,
      taglineSize: 32 * u,
      tail: contactLines,
    });
  } else {
    // headshot-center: logo + name + tagline | photo | contact details.
    const middleW = Math.round(C.w * 0.3);
    const gap = Math.round(28 * u);
    const sideW = (C.w - middleW) / 2 - gap;
    const middleX = C.x + (C.w - middleW) / 2;
    const photoH = C.w / C.h > 3 ? C.h : Math.round(C.h * 0.56);
    if (headshot) {
      const r = containRect(headshot, { x: middleX, y: C.y, w: middleW, h: photoH }, 4, "center");
      // Stand the person on the bottom of their area.
      const y = C.y + photoH - r.h;
      ctx.drawImage(fadeBottom(headshot, r.w, r.h), r.x, y, r.w, r.h);
      note("headshot", { x: r.x, y, w: r.w, h: r.h });
    }
    const wide = C.w / C.h > 3;
    if (wide) {
      drawColumn({
        zone: { x: C.x, y: C.y, w: sideW, h: C.h },
        align: "center",
        withLogo: true,
        logoShare: 0.38,
        head: [nameLine],
        tagline,
        taglineSize: 30 * u,
        tail: [],
      });
      const right = contactLines.map((l, i) => (i === 0 ? { ...l, gapBefore: 0 } : l));
      if (right.length) {
        drawColumn({
          zone: { x: middleX + middleW + gap, y: C.y, w: sideW, h: C.h },
          align: "center",
          withLogo: false,
          head: [],
          tagline: "",
          taglineSize: 0,
          tail: right,
        });
      }
    } else {
      // Narrower banner: logo | photo | contact details on top, with the
      // name and tagline centered underneath at full width.
      const topH = Math.round(C.h * 0.56);
      const rowGap = Math.round(14 * u);
      const sideZone = (x: number): BannerRect => ({ x, y: C.y, w: sideW, h: topH });
      const contactColumn = (zone: BannerRect, lines: Line[]) => {
        if (!lines.length) return;
        drawColumn({
          zone,
          align: "center",
          withLogo: false,
          head: [],
          tagline: "",
          taglineSize: 0,
          tail: lines.map((l, i) => (i === 0 ? { ...l, gapBefore: 0 } : l)),
        });
      };
      const rightZone = sideZone(middleX + middleW + gap);
      if (logo) {
        const z = sideZone(C.x);
        drawLogoIn({ x: z.x, y: z.y + z.h * 0.12, w: z.w, h: z.h * 0.76 }, "center");
        contactColumn(rightZone, contactLines);
      } else {
        // No logo on file: balance the contact details across both sides.
        const half = Math.ceil(contactLines.length / 2);
        contactColumn(sideZone(C.x), contactLines.slice(0, half));
        contactColumn(rightZone, contactLines.slice(half));
      }
      drawColumn({
        zone: { x: C.x, y: C.y + topH + rowGap, w: C.w, h: C.h - topH - rowGap },
        align: "center",
        withLogo: false,
        head: [{ ...nameLine, size: Math.round(nameLine.size * 0.5) }],
        tagline,
        taglineSize: 26 * u,
        tail: [],
      });
    }
  }
  ctx.restore();

  // YouTube only: Subscribe callout in the desktop-only band to the right of
  // the all-devices area, kept its own edge margin away from the canvas edge.
  if (opts.format === "youtube") {
    const safeRight = spec.safe.x + spec.safe.w;
    const edge = Math.round(spec.safe.h * EDGE_MARGIN_RATIO) + 3;
    const zoneLeft = safeRight + edge;
    const zoneRight = W - edge;
    const subW = 230;
    const subH = 76;
    const groupGap = 14;
    const captionText = "🔔 AND TURN ON NOTIFICATIONS";
    let captionSize = 17;
    ctx.font = `600 ${captionSize}px ${FONTS.body}`;
    const chipPad = 8;
    while (captionSize > 10 && ctx.measureText(captionText).width + chipPad * 2 > zoneRight - zoneLeft) {
      captionSize -= 1;
      ctx.font = `600 ${captionSize}px ${FONTS.body}`;
    }
    const captionW = ctx.measureText(captionText).width;
    const captionH = Math.round(captionSize * 1.3) + 4;
    const groupH = subH + groupGap + captionH;
    const centerX = (zoneLeft + zoneRight) / 2;
    const subX = centerX - subW / 2;
    const subY = spec.safe.y + (spec.safe.h - groupH) / 2;
    roundedRectPath(ctx, subX, subY, subW, subH, 14);
    ctx.fillStyle = "#e0245e";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    const triX = subX + 22;
    const triY = subY + subH / 2 - 14;
    ctx.beginPath();
    ctx.moveTo(triX, triY);
    ctx.lineTo(triX, triY + 28);
    ctx.lineTo(triX + 24, triY + 14);
    ctx.closePath();
    ctx.fill();
    ctx.font = `700 26px ${FONTS.display}`;
    ctx.textBaseline = "alphabetic";
    ctx.fillText("SUBSCRIBE", triX + 38, subY + subH / 2 + 9, subW - 70);
    const chipX = centerX - captionW / 2 - chipPad;
    const chipY = subY + subH + groupGap;
    roundedRectPath(ctx, chipX, chipY, captionW + chipPad * 2, captionH, 8);
    ctx.fillStyle = "rgba(10, 12, 18, 0.6)";
    ctx.fill();
    ctx.font = `600 ${captionSize}px ${FONTS.body}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(captionText, centerX, chipY + captionH / 2 + 1);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    note("subscribe", {
      x: Math.min(subX, chipX),
      y: subY,
      w: Math.max(subW, captionW + chipPad * 2),
      h: groupH,
    });
  }

  let blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  // A detailed background can push the PNG past the platform's upload limit;
  // a high-quality JPEG of the same pixels always fits.
  if (blob && spec.maxBytes && blob.size > spec.maxBytes * 0.95) {
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (jpeg) blob = jpeg;
  }
  if (!blob) throw new Error("Couldn't render this graphic.");
  return {
    blob,
    report: {
      format: opts.format,
      layout: opts.layout,
      mode: opts.mode,
      canvas: { width: W, height: H },
      contentBox: C,
      elements,
      backgroundLuminance,
      logoRequested: Boolean(opts.logoUrl),
      logoDrawn: elements.some((e) => e.kind === "logo"),
      logoRetone,
      headshotDrawn: elements.some((e) => e.kind === "headshot"),
    },
  };
}

// Every element must sit fully inside the content box (the Subscribe callout
// has its own zone: inside the canvas, outside the all-devices area).
export function findEdgeViolations(report: BannerReport): BannerElement[] {
  const c = report.contentBox;
  const spec = BANNER_FORMATS[report.format];
  const edge = Math.round(spec.safe.h * EDGE_MARGIN_RATIO);
  return report.elements.filter((e) => {
    if (e.kind === "subscribe") {
      return (
        e.x < spec.safe.x + spec.safe.w + edge ||
        e.x + e.w > spec.width - edge ||
        e.y < spec.safe.y ||
        e.y + e.h > spec.safe.y + spec.safe.h
      );
    }
    return e.x < c.x - 1 || e.y < c.y - 1 || e.x + e.w > c.x + c.w + 1 || e.y + e.h > c.y + c.h + 1;
  });
}
