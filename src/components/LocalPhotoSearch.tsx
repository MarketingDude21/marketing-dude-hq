import { useEffect, useRef, useState } from "react";
import type { LocalPhoto } from "@/lib/local-letter-photos";

type SearchResult = { results: LocalPhoto[]; topics: string[] };

// The "Local Photos" tab of the email photo picker, shared by the workspace
// and the review link. Free-to-use photos come first; web photos are marked
// "Check rights" because citing a source is not permission to reuse it.
export function LocalPhotoSearch({
  search,
  onPick,
  slotsLeft,
  addedUrls,
  busy,
}: {
  search: (query: string) => Promise<SearchResult>;
  onPick: (photos: LocalPhoto[]) => void;
  /** How many more photos this email can take. */
  slotsLeft: number;
  addedUrls: string[];
  busy: boolean;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LocalPhoto[] | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  const [searched, setSearched] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const [chosen, setChosen] = useState<LocalPhoto[]>([]);
  const latest = useRef(0);
  const searchRef = useRef(search);
  searchRef.current = search;

  async function run(q: string) {
    const ticket = ++latest.current;
    setLoading(true);
    setError(null);
    setResults(null);
    setChosen([]);
    try {
      const res = await searchRef.current(q.trim());
      if (ticket !== latest.current) return;
      setResults(res.results);
      setTopics(res.topics);
      setSearched(q.trim());
    } catch {
      if (ticket !== latest.current) return;
      setResults([]);
      setError("The photo search didn't answer. Try again in a moment.");
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }

  // Opening the tab suggests photos for the places this email mentions.
  useEffect(() => {
    void run("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = (results ?? []).filter((p) => !broken.has(p.id));
  const picks = chosen.filter((c) => !addedUrls.includes(c.url) && !broken.has(c.id));
  const full = picks.length >= slotsLeft;

  function toggle(p: LocalPhoto) {
    setChosen((cur) => (cur.some((c) => c.id === p.id) ? cur.filter((c) => c.id !== p.id) : [...cur, p]));
  }

  return (
    <div className="mt-3">
      <div className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && query.trim() && run(query)}
          placeholder="Search a local place, event or landmark"
          aria-label="Search local photos"
          className="min-w-0 flex-1 rounded-xl border border-border bg-glass px-3 py-1.5 text-sm outline-none"
        />
        <button
          type="button"
          onClick={() => run(query)}
          disabled={loading || !query.trim()}
          className="shrink-0 rounded-xl border border-border bg-muted px-4 py-1.5 text-sm font-semibold disabled:opacity-50"
        >
          {loading ? "Searching…" : "Search"}
        </button>
      </div>

      {loading && (
        <p className="mt-2 text-xs text-muted-foreground">
          {query.trim() ? "Looking for free-to-use photos first…" : "Finding photos for the places in this email…"}
        </p>
      )}
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      {!loading && !error && results !== null && !searched && topics.length > 0 && shown.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">Suggested for this email: {topics.join(", ")}</p>
      )}
      {!loading && !error && results !== null && shown.length === 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {searched
            ? "No photos found. Try the place's exact name."
            : "Type a local place, event or landmark above to find photos for this email."}
        </p>
      )}

      {shown.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {shown.map((p) => {
            const added = addedUrls.includes(p.url);
            const picked = picks.some((c) => c.id === p.id);
            return (
              <div
                key={p.id}
                className={`overflow-hidden rounded-xl border ${picked ? "border-primary ring-2 ring-primary" : added ? "border-primary" : "border-border"}`}
              >
                <button
                  type="button"
                  onClick={() => toggle(p)}
                  disabled={busy || added || (!picked && full)}
                  aria-pressed={picked}
                  aria-label={`${picked ? "Unselect" : "Select"} photo: ${p.credit}`}
                  className="relative block w-full transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  <img
                    src={p.thumbUrl ?? p.url}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="aspect-square w-full object-cover"
                    onError={() => setBroken((s) => new Set(s).add(p.id))}
                  />
                  <span
                    className={`absolute left-1 top-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                      p.rightsVerified ? "bg-emerald-600 text-white" : "bg-amber-400 text-black"
                    }`}
                  >
                    {p.rightsVerified ? "Free to use" : "Check rights"}
                  </span>
                  {picked && (
                    <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                      ✓
                    </span>
                  )}
                  {added && (
                    <span className="absolute bottom-1 left-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-foreground">
                      Added
                    </span>
                  )}
                </button>
                <a
                  href={p.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate px-1.5 py-1 text-[10px] text-muted-foreground underline"
                  title={`${p.credit} · ${p.license}`}
                >
                  {p.credit}
                </a>
              </div>
            );
          })}
        </div>
      )}

      {shown.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onPick(picks)}
            disabled={busy || picks.length === 0}
            className="rounded-xl bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {busy ? "Adding…" : picks.length > 1 ? `Add ${picks.length} photos` : "Add photo"}
          </button>
          <span className="text-xs text-muted-foreground">
            {slotsLeft <= 0
              ? "This email already has all its photos. Remove one to add another."
              : picks.length === 0
                ? `Tap photos to select them. This email has room for ${slotsLeft} more.`
                : `${picks.length} of ${slotsLeft} selected`}
          </span>
        </div>
      )}

      <p className="mt-2 text-[11px] text-muted-foreground">
        Free-to-use photos come first and keep their credit and license. "Check rights" photos come from the web: the
        source is cited, but get permission before sending.
      </p>
    </div>
  );
}
