// The editor's music moods. Each mood has one ready-made 60 second track in
// the public "media" storage bucket (music-library/). The editor plays that
// track the moment a mood is tapped, and the finished video uses the very
// same file, so what is heard is what is delivered and nothing has to be
// composed while the user waits. To add a mood: make its track, upload it to
// music-library/, and list it here. A style the user types in has no track
// and is still composed on demand (about 20 seconds).

export const MUSIC_TRACK_SECONDS = 60;

export const MUSIC_MOODS: readonly { label: string; trackPath: string }[] = [
  { label: "Upbeat & modern", trackPath: "music-library/upbeat-modern.mp3" },
  { label: "Warm & inspiring", trackPath: "music-library/warm-inspiring.mp3" },
  { label: "Fun & playful", trackPath: "music-library/fun-playful.mp3" },
  { label: "Calm & elegant", trackPath: "music-library/calm-elegant.mp3" },
  { label: "Chill & lo-fi", trackPath: "music-library/chill-lo-fi.mp3" },
  { label: "Epic & cinematic", trackPath: "music-library/epic-cinematic.mp3" },
  { label: "Cozy & acoustic", trackPath: "music-library/cozy-acoustic.mp3" },
  { label: "High energy & hype", trackPath: "music-library/high-energy-hype.mp3" },
  { label: "Moody & dramatic", trackPath: "music-library/moody-dramatic.mp3" },
  { label: "Nostalgic & sentimental", trackPath: "music-library/nostalgic-sentimental.mp3" },
  { label: "Corporate & clean", trackPath: "music-library/corporate-clean.mp3" },
  { label: "Holiday & festive", trackPath: "music-library/holiday-festive.mp3" },
];

/** Storage path of the ready-made track for a mood, or null for a typed style. */
export function musicTrackPath(prompt: string): string | null {
  const wanted = prompt.trim().toLowerCase();
  if (!wanted) return null;
  return MUSIC_MOODS.find((m) => m.label.toLowerCase() === wanted)?.trackPath ?? null;
}

/**
 * Where the track plays on the video's timeline. A video longer than the
 * track repeats it so the music never stops early.
 */
export function musicTrackClips(totalSec: number, trackSec = MUSIC_TRACK_SECONDS): { start: number; length: number }[] {
  const total = Math.max(0, totalSec);
  const out: { start: number; length: number }[] = [];
  for (let start = 0; start < total - 0.05; start += trackSec) {
    out.push({ start, length: Math.round(Math.min(trackSec, total - start) * 100) / 100 });
  }
  return out;
}

const MOOD_HINTS: [RegExp, string][] = [
  [/\b(christmas|holiday|holidays|santa|new year|thanksgiving|halloween|festive|hanukkah|easter)\b/i, "Holiday & festive"],
  [/\b(sold|closed|closing day|keys|congrat\w*|celebrat\w*|just listed|new listing|record)\b/i, "Upbeat & modern"],
  [/\b(kids?|dog|puppy|funny|lol|oops|dance|danc\w+|birthday|party|roller coaster)\b/i, "Fun & playful"],
  [/\b(family|memor\w+|grateful|thankful|years ago|remember|mom|dad|grandm\w+|grandp\w+)\b/i, "Nostalgic & sentimental"],
  [/\b(luxury|estate|elegant|view|sunset|ocean|beach|rainbow|quiet|peace\w*)\b/i, "Calm & elegant"],
  [/\b(market|rates?|interest|prices?|inventory|numbers|update|percent|equity)\b/i, "Corporate & clean"],
  [/\b(gym|workout|hustle|grind|game day|let's go|lets go|win|winning)\b/i, "High energy & hype"],
  [/\b(coffee|morning|cozy|porch|home sweet|fireplace|sunday)\b/i, "Cozy & acoustic"],
];

/** Picks a mood from the on-screen lines for the one-tap setup. */
export function pickMusicMood(lines: string[]): string {
  const text = lines.join(" ");
  for (const [pattern, mood] of MOOD_HINTS) if (pattern.test(text)) return mood;
  return "Warm & inspiring";
}
