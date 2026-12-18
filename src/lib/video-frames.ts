// A video the browser can play the sound of but not decode the picture of
// (an iPhone HDR/HEVC .MOV in Chrome, for one) gives frames that are fully
// transparent or solid black. Those must never reach the caption writer:
// it answered with "I can't see anything in these frames" and that reply
// was saved as a Reel caption.

export const UNREADABLE_VIDEO_MESSAGE =
  "This browser can't show this video's picture (common with iPhone HDR videos), so there's nothing to write from. Open the app in Safari or on an iPhone to scan it, or re-upload the video as an MP4.";

// rgba: canvas ImageData bytes for a (small) sample of the frame.
export function isBlankFrame(rgba: ArrayLike<number>): boolean {
  const pixels = Math.floor(rgba.length / 4);
  if (pixels === 0) return true;
  let visible = 0;
  let lumaSum = 0;
  let lumaMax = 0;
  for (let i = 0; i < pixels; i++) {
    const a = rgba[i * 4 + 3] ?? 0;
    if (a < 8) continue;
    visible++;
    const luma = 0.299 * (rgba[i * 4] ?? 0) + 0.587 * (rgba[i * 4 + 1] ?? 0) + 0.114 * (rgba[i * 4 + 2] ?? 0);
    lumaSum += luma;
    if (luma > lumaMax) lumaMax = luma;
  }
  if (visible === 0) return true;
  return lumaSum / visible < 10 && lumaMax < 28;
}

// The writer is told to answer UNREADABLE when it can't see the clip. This
// also catches it apologising in the caption itself instead.
export function isUnreadableVideoReply(raw: string, description: string, post: string): boolean {
  if (/^\s*UNREADABLE\b/i.test(raw) || /^\s*UNREADABLE\b/i.test(post)) return true;
  const saysBlank = /\b(frames?|images?|screen|clip|video)\b[^.\n]{0,80}\b(black|blank|empty)\b/i;
  const refuses =
    /\b(can[’']?t|cannot|can not|couldn[’']?t|unable to)\s+(see|view|make out|write)\b|\bre-?upload\b|\bcame through (black|blank)\b/i;
  return (saysBlank.test(description) || saysBlank.test(post)) && refuses.test(post);
}
