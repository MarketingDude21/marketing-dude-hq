// Ready-made 10 second samples for the editor's music moods, so tapping a
// mood plays at once instead of waiting ~20s for a render. Made once with the
// same request the editor sends for a preview (same model, the mood label as
// the prompt). To add a mood: make its sample, add a pointer under
// src/assets/music, and list it here; a mood without a sample falls back to
// the slower made-on-demand preview.
import s0 from "@/assets/music/upbeat-modern.mp3.asset.json";
import s1 from "@/assets/music/warm-inspiring.mp3.asset.json";
import s2 from "@/assets/music/fun-playful.mp3.asset.json";
import s3 from "@/assets/music/calm-elegant.mp3.asset.json";
import s4 from "@/assets/music/chill-lo-fi.mp3.asset.json";
import s5 from "@/assets/music/epic-cinematic.mp3.asset.json";
import s6 from "@/assets/music/cozy-acoustic.mp3.asset.json";
import s7 from "@/assets/music/high-energy-hype.mp3.asset.json";
import s8 from "@/assets/music/moody-dramatic.mp3.asset.json";
import s9 from "@/assets/music/nostalgic-sentimental.mp3.asset.json";
import s10 from "@/assets/music/corporate-clean.mp3.asset.json";
import s11 from "@/assets/music/holiday-festive.mp3.asset.json";

export const MUSIC_MOODS: readonly { label: string; url: string }[] = [
  { label: "Upbeat & modern", url: s0.url },
  { label: "Warm & inspiring", url: s1.url },
  { label: "Fun & playful", url: s2.url },
  { label: "Calm & elegant", url: s3.url },
  { label: "Chill & lo-fi", url: s4.url },
  { label: "Epic & cinematic", url: s5.url },
  { label: "Cozy & acoustic", url: s6.url },
  { label: "High energy & hype", url: s7.url },
  { label: "Moody & dramatic", url: s8.url },
  { label: "Nostalgic & sentimental", url: s9.url },
  { label: "Corporate & clean", url: s10.url },
  { label: "Holiday & festive", url: s11.url },
];

/** The ready-made sample for a mood, or null when the text is a custom description. */
export function musicSampleUrl(prompt: string): string | null {
  const wanted = prompt.trim().toLowerCase();
  if (!wanted) return null;
  return MUSIC_MOODS.find((m) => m.label.toLowerCase() === wanted)?.url ?? null;
}
