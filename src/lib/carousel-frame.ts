// Every carousel slide is built at one shape, so the slide strip, the
// full-size image and the posted carousel all show the same picture and
// the text can never sit outside what is shown.
export const CAROUSEL_ASPECT = 4 / 5;

export type CoverCrop = { sx: number; sy: number; sw: number; sh: number };

// The centered part of a w x h photo that fills a frame of the given
// width / height ratio.
export function coverCrop(w: number, h: number, aspect: number): CoverCrop {
  if (!(w > 0) || !(h > 0) || !(aspect > 0)) return { sx: 0, sy: 0, sw: Math.max(1, w), sh: Math.max(1, h) };
  if (w / h > aspect) {
    const sw = h * aspect;
    return { sx: (w - sw) / 2, sy: 0, sw, sh: h };
  }
  const sh = w / aspect;
  return { sx: 0, sy: (h - sh) / 2, sw: w, sh };
}
