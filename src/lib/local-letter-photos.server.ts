import { placementNote, type PhotoSlot } from "./email-photo-plan";
import { shopOrStockPhoto } from "./local-letter-photos";
import { chooseLocalPhotos, freePhotoLicense, mergePhotoSearch, safePhotoUrl, type LocalPhoto } from "./local-letter-photos";

type CommonsPage = {
  title?: string;
  index?: number;
  imageinfo?: { url?: string; thumburl?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[];
};
const plain = (text: string) =>
  text.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();

const FREE_INSTRUCTIONS = (topic: string) =>
  `Use beside the paragraph about ${topic}. Keep the photographer credit, source link and license. Check the source page for any additional restrictions.`;
const WEB_INSTRUCTIONS = (topic: string) =>
  `Suggested photo for ${topic}. Verify it depicts the right place and obtain reuse permission before publishing. Keep the source citation. If permission is unavailable, remove or replace this photo.`;

// Free-to-reuse photos from Wikimedia Commons. `mustName` (the place's own
// words) is required in the file title for automatic picks, so a photo of the
// wrong attraction is never attached without a person choosing it.
type FoundPhoto = LocalPhoto & { named: boolean };
async function commonsPhotos(search: string, topic: string, limit: number, mustName: boolean, thumbWidth = 1200): Promise<FoundPhoto[]> {
  const params = new URLSearchParams({
    action: "query", generator: "search", gsrsearch: `${search} filetype:bitmap`, gsrnamespace: "6",
    gsrlimit: String(limit), prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: String(thumbWidth), format: "json",
  });
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, {
    headers: { "User-Agent": "YourMarketingDude/1.0 (https://app.yourmarketingdude.com)" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`Commons search [${response.status}]: ${await response.text()}`);
  const json = (await response.json()) as { query?: { pages?: Record<string, CommonsPage> } };
  return Object.values(json.query?.pages ?? {})
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .flatMap((page): FoundPhoto[] => {
      const info = page.imageinfo?.[0];
      const meta = info?.extmetadata ?? {};
      const license = plain(meta["LicenseShortName"]?.value ?? "");
      const url = safePhotoUrl(info?.url ?? info?.thumburl);
      const sourceUrl = safePhotoUrl(info?.descriptionurl);
      if (!url || !sourceUrl || !freePhotoLicense(license)) return [];
      const words = topic.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
      const title = (page.title ?? "").toLowerCase();
      const named = words.length > 0 && words.every((w) => title.includes(w));
      if (mustName && !named) return [];
      const thumbUrl = safePhotoUrl(info?.thumburl);
      return [{
        named, ...(thumbUrl ? { thumbUrl } : {}),
        id: crypto.randomUUID(), source: "commons", url, sourceUrl, mediaType: "photo",
        credit: plain(meta["Artist"]?.value ?? "") || "Wikimedia Commons contributor", license,
        licenseUrl: safePhotoUrl(meta["LicenseUrl"]?.value) ?? sourceUrl, rightsVerified: true,
        publishingInstructions: FREE_INSTRUCTIONS(topic),
      }];
    });
}

// Cited web photos: reuse rights are never assumed.
async function webPhotos(query: string, topic: string, limit: number): Promise<LocalPhoto[]> {
  const key = process.env["FIRECRAWL_API_KEY"];
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  if (!key || !gatewayKey) return [];
  const response = await fetch("https://connector-gateway.lovable.dev/firecrawl/v2/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": key },
    body: JSON.stringify({ query, sources: ["images"], limit }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Photo search [${response.status}]: ${await response.text()}`);
  const json = (await response.json()) as { success?: boolean; error?: string; data?: { images?: { imageUrl?: string; url?: string; title?: string }[] } };
  if (json.success === false) throw new Error(json.error ?? "Photo search failed");
  return (json.data?.images ?? []).flatMap((image): LocalPhoto[] => {
    const url = safePhotoUrl(image.imageUrl), sourceUrl = safePhotoUrl(image.url);
    if (!url || !sourceUrl) return [];
    return [{
      id: crypto.randomUUID(), source: "web", url, sourceUrl, mediaType: "photo",
      credit: image.title ?? new URL(sourceUrl).hostname, license: "Reuse rights unverified", licenseUrl: sourceUrl,
      rightsVerified: false, publishingInstructions: WEB_INSTRUCTIONS(topic),
    }];
  });
}

// Automatic picks for a finished email: one photo per named place.
export async function findLocalPhotos(topics: string[], city: string): Promise<LocalPhoto[]> {
  const photos: LocalPhoto[] = [];
  for (const topic of topics.slice(0, 3)) {
    const query = `${topic} ${city}`;
    let free: LocalPhoto[] = [];
    try { free = (await commonsPhotos(query, topic, 5, true)).map(({ named: _named, thumbUrl: _thumb, ...photo }) => photo); } catch (error) { console.error("Local free-photo search failed", error); }
    let web: LocalPhoto[] = [];
    if (!free.length) {
      try { web = await webPhotos(query, topic, 3); } catch (error) { console.error("Local web-photo search failed", error); }
    }
    photos.push(...chooseLocalPhotos(free, web));
  }
  return photos.filter((p, i, all) => all.findIndex((q) => q.url === p.url) === i).slice(0, 3);
}

async function imageLoads(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { headers: { Range: "bytes=0-2047" }, signal: AbortSignal.timeout(8000) });
    const ok = response.ok && (response.headers.get("content-type") ?? "").startsWith("image/");
    await response.body?.cancel();
    return ok;
  } catch { return false; }
}

// Automatic picks for a finished email: one photo per planned spot, free to
// use first, a cited web photo only when no free photo shows the subject.
export async function findPhotosForSlots(slots: PhotoSlot[], city: string): Promise<LocalPhoto[]> {
  const place = city.trim();
  const found = await Promise.all(
    slots.slice(0, 3).map(async (slot): Promise<LocalPhoto | null> => {
      const query = place && !slot.search.toLowerCase().includes(place.toLowerCase()) ? `${slot.search} ${place}` : slot.search;
      let free: LocalPhoto[] = [];
      try { free = (await commonsPhotos(query, slot.subject, 5, true)).map(({ named: _named, thumbUrl: _thumb, ...photo }) => photo); } catch (error) { console.error("Email free-photo search failed", error); }
      let web: LocalPhoto[] = [];
      if (!free.length) {
        try { web = await webPhotos(query, slot.subject, 5); } catch (error) { console.error("Email web-photo search failed", error); }
      }
      let photo = chooseLocalPhotos(free, [])[0];
      // A web photo is only attached when its file actually opens as an image.
      if (!photo) {
        for (const candidate of web) {
          if (!shopOrStockPhoto(candidate) && (await imageLoads(candidate.url))) { photo = candidate; break; }
        }
      }
      if (!photo) return null;
      return { ...photo, placeAfter: slot.after, publishingInstructions: `${placementNote(slot)} ${photo.publishingInstructions}` };
    }),
  );
  return found.filter((p): p is LocalPhoto => p !== null).filter((p, i, all) => all.findIndex((q) => q.url === p.url) === i);
}

// A person searching in the email photo picker: several choices. Free-to-use
// photos that name the place come first; cited web photos fill in only when
// those run short; loosely matching free photos go last.
export async function searchLocalPhotos(query: string, city: string): Promise<LocalPhoto[]> {
  const q = query.trim().slice(0, 120);
  if (!q) return [];
  const place = city.trim();
  const local = place && !q.toLowerCase().includes(place.toLowerCase()) ? `${q} ${place}` : q;
  let free: FoundPhoto[] = [];
  try {
    free = await commonsPhotos(local, q, 12, false, 480);
    if (!free.some((p) => p.named) && local !== q) free = [...(await commonsPhotos(q, q, 12, false, 480)), ...free];
  } catch (error) { console.error("Photo picker free-photo search failed", error); }
  const strip = ({ named: _named, ...photo }: FoundPhoto): LocalPhoto => photo;
  const named = free.filter((p) => p.named).map(strip);
  const loose = free.filter((p) => !p.named).map(strip);
  let web: LocalPhoto[] = [];
  if (named.length < 4) {
    try { web = await webPhotos(local, q, 8); } catch (error) { console.error("Photo picker web-photo search failed", error); }
  }
  return mergePhotoSearch(named, [...web, ...loose]);
}
