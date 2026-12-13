import { useEffect, useRef, useState } from "react";
import { MAX_SCAN_PICKS, togglePick } from "@/lib/creator-media";

export type CreatorMediaItem = {
  id: string;
  source: "library" | "drive";
  isVideo: boolean;
  /** Still image to show in the tile, when there is one. */
  previewUrl: string | null;
  /** The file itself; a video tile without a still shows its first frame. */
  fileUrl: string | null;
  note?: string | null;
  /** Set when a post or carousel already holds this item. */
  inDraft?: boolean;
};

type Source = "library" | "drive";

// Step one of "Scan my photos" and "Reels" in Content Creator: the agent picks
// which photos or videos to scan. Nothing is ever picked for them.
export function CreatorMediaPicker({
  kind,
  loadLibrary,
  loadDrive,
  onScan,
  busy,
  progress,
}: {
  kind: "photo" | "video";
  loadLibrary: () => Promise<CreatorMediaItem[]>;
  /** Present only when the agent has a Google Drive folder connected. */
  loadDrive?: (() => Promise<CreatorMediaItem[]>) | undefined;
  onScan: (items: CreatorMediaItem[]) => Promise<void>;
  busy: boolean;
  progress?: string | null;
}) {
  const [source, setSource] = useState<Source>("library");
  const [items, setItems] = useState<CreatorMediaItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const ticket = useRef(0);
  const loaders = useRef({ loadLibrary, loadDrive });
  loaders.current = { loadLibrary, loadDrive };

  const noun = kind === "video" ? "video" : "photo";

  async function load(from: Source) {
    const mine = ++ticket.current;
    setItems(null);
    setError(null);
    setPicked([]);
    try {
      const load = from === "drive" ? loaders.current.loadDrive : loaders.current.loadLibrary;
      const rows = load ? await load() : [];
      if (mine === ticket.current) setItems(rows);
    } catch {
      if (mine !== ticket.current) return;
      setItems([]);
      setError(`Couldn't load your ${noun}s. Try again in a moment.`);
    }
  }

  useEffect(() => {
    void load(source);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, kind]);

  async function scan() {
    const chosen = picked
      .map((id) => (items ?? []).find((i) => i.id === id))
      .filter((i): i is CreatorMediaItem => Boolean(i));
    if (!chosen.length) return;
    await onScan(chosen);
    setPicked([]);
  }

  const full = picked.length >= MAX_SCAN_PICKS;

  return (
    <section
      aria-label={`Pick ${noun}s to scan`}
      className="mt-4 rounded-2xl border border-border bg-background/40 p-4"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              1
            </span>
            Pick the {noun} you want to scan
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Tap up to {MAX_SCAN_PICKS}. Your Marketing Dude only looks at the ones you pick and writes one{" "}
            {kind === "video" ? "Reel" : "post"} for each, in your voice.
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${
            picked.length ? "border-primary text-foreground" : "border-border text-muted-foreground"
          }`}
        >
          {picked.length} of {MAX_SCAN_PICKS} picked
        </span>
      </div>

      {loadDrive && (
        <div className="mt-3 inline-flex rounded-full border border-border bg-glass p-1 text-xs font-medium">
          {(["library", "drive"] as Source[]).map((s) => (
            <button
              key={s}
              onClick={() => setSource(s)}
              disabled={busy}
              aria-pressed={source === s}
              className={`rounded-full px-3 py-1 transition-colors ${
                source === s ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {s === "library" ? "Media Library" : "Google Drive"}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3">
        {items === null && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="aspect-square animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}
        {items !== null && !error && items.length === 0 && (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center">
            <p className="text-sm font-medium">No unused {noun}s here yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {source === "drive"
                ? `Add ${noun}s to your Google Drive folder, then come back.`
                : `Upload ${noun}s in the Media tab, then come back and pick the one you want.`}
            </p>
          </div>
        )}
        {items !== null && items.length > 0 && (
          <div className="grid max-h-[340px] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-5">
            {items.map((item) => {
              const order = picked.indexOf(item.id);
              const isPicked = order >= 0;
              const blocked = Boolean(item.inDraft) || (!isPicked && full);
              const cantPreview = broken.has(item.id) || (!item.previewUrl && !(item.isVideo && item.fileUrl));
              return (
                <button
                  key={item.id}
                  onClick={() => setPicked((cur) => togglePick(cur, item.id, MAX_SCAN_PICKS))}
                  disabled={busy || blocked}
                  aria-pressed={isPicked}
                  aria-label={`${isPicked ? "Picked" : "Pick"} ${noun}${item.note ? `: ${item.note}` : ""}`}
                  title={item.inDraft ? "Already in a post" : (item.note ?? undefined)}
                  className={`relative aspect-square overflow-hidden rounded-xl border-2 bg-muted transition-all disabled:cursor-not-allowed ${
                    isPicked ? "border-primary shadow-lg shadow-primary/30" : "border-transparent hover:border-border"
                  } ${blocked ? "opacity-40" : ""}`}
                >
                  {cantPreview ? (
                    <span className="flex h-full w-full items-center justify-center p-2 text-center text-[10px] text-muted-foreground">
                      {item.isVideo ? "Video" : "Photo"} · no preview
                    </span>
                  ) : item.previewUrl ? (
                    <img
                      src={item.previewUrl}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                      onError={() => setBroken((cur) => new Set(cur).add(item.id))}
                    />
                  ) : (
                    <video
                      src={`${item.fileUrl}#t=0.1`}
                      preload="metadata"
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                      onError={() => setBroken((cur) => new Set(cur).add(item.id))}
                    />
                  )}
                  {item.isVideo && (
                    <span className="absolute bottom-1 left-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      ▶ Video
                    </span>
                  )}
                  {item.inDraft && (
                    <span className="absolute inset-x-1 top-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      Already in a post
                    </span>
                  )}
                  {isPicked && (
                    <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      {order + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
          2
        </span>
        <button
          onClick={() => void scan()}
          disabled={busy || picked.length === 0}
          className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-all hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
        >
          {busy
            ? (progress ?? "Scanning…")
            : picked.length === 0
              ? `Pick a ${noun} first`
              : `Scan ${picked.length === 1 ? `this ${noun}` : `${picked.length} ${noun}s`}`}
        </button>
        {picked.length > 0 && !busy && (
          <button
            onClick={() => setPicked([])}
            className="text-xs font-medium text-muted-foreground underline hover:text-foreground"
          >
            Clear picks
          </button>
        )}
        {busy && <span className="text-xs text-muted-foreground">Keep this page open while it works.</span>}
      </div>
    </section>
  );
}
