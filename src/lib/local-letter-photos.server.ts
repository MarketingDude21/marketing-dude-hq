import { chooseLocalPhotos, freePhotoLicense, safePhotoUrl, type LocalPhoto } from "./local-letter-photos";

type CommonsPage = { title?: string; index?: number; imageinfo?: { url?: string; thumburl?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] };
const plain = (text: string) => text.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();

export async function findLocalPhotos(topics: string[], city: string): Promise<LocalPhoto[]> {
  const photos: LocalPhoto[] = [];
  for (const topic of topics.slice(0, 3)) {
    const query = `${topic} ${city}`;
    let free: LocalPhoto[] = [];
    try {
      const params = new URLSearchParams({ action: "query", generator: "search", gsrsearch: `${query} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "5", prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "1200", format: "json" });
      const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { "User-Agent": "YourMarketingDude/1.0 (https://app.yourmarketingdude.com)" }, signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error(`Commons search [${response.status}]: ${await response.text()}`);
      const json = await response.json() as { query?: { pages?: Record<string, CommonsPage> } };
      free = Object.values(json.query?.pages ?? {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99)).flatMap((page): LocalPhoto[] => {
        const info = page.imageinfo?.[0];
        const meta = info?.extmetadata ?? {};
        const license = plain(meta["LicenseShortName"]?.value ?? "");
        const url = safePhotoUrl(info?.url ?? info?.thumburl);
        const sourceUrl = safePhotoUrl(info?.descriptionurl);
        if (!url || !sourceUrl || !freePhotoLicense(license)) return [];
        // Require the actual attraction name, not merely a city match.
        const words = topic.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
        const title = (page.title ?? "").toLowerCase();
        if (!words.length || !words.every((w) => title.includes(w))) return [];
        return [{ id: crypto.randomUUID(), source: "commons", url, sourceUrl, mediaType: "photo", credit: plain(meta["Artist"]?.value ?? "Wikimedia Commons contributor"), license, licenseUrl: safePhotoUrl(meta["LicenseUrl"]?.value) ?? sourceUrl, rightsVerified: true, publishingInstructions: `Use beside the paragraph about ${topic}. Keep the photographer credit, source link and license. Check the source page for any additional restrictions.` }];
      });
    } catch (error) { console.error("Local free-photo search failed", error); }
    let web: LocalPhoto[] = [];
    if (!free.length) {
      const key = process.env["FIRECRAWL_API_KEY"];
      const gatewayKey = process.env["LOVABLE_API_KEY"];
      if (key && gatewayKey) {
        try {
          const response = await fetch("https://connector-gateway.lovable.dev/firecrawl/v2/search", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": key }, body: JSON.stringify({ query, sources: ["images"], limit: 3 }), signal: AbortSignal.timeout(20000) });
          if (!response.ok) throw new Error(`Photo search [${response.status}]: ${await response.text()}`);
          const json = await response.json() as { success?: boolean; error?: string; data?: { images?: { imageUrl?: string; url?: string; title?: string }[] } };
          if (json.success === false) throw new Error(json.error ?? "Photo search failed");
          web = (json.data?.images ?? []).flatMap((image): LocalPhoto[] => {
            const url = safePhotoUrl(image.imageUrl), sourceUrl = safePhotoUrl(image.url);
            if (!url || !sourceUrl) return [];
            return [{ id: crypto.randomUUID(), source: "web", url, sourceUrl, mediaType: "photo", credit: image.title ?? new URL(sourceUrl).hostname, license: "Reuse rights unverified", licenseUrl: sourceUrl, rightsVerified: false, publishingInstructions: `Suggested photo for ${topic}. Verify it depicts the right place and obtain reuse permission before publishing. Keep the source citation. If permission is unavailable, remove or replace this photo.` }];
          });
        } catch (error) { console.error("Local web-photo search failed", error); }
      }
    }
    photos.push(...chooseLocalPhotos(free, web));
  }
  return photos.filter((p, i, all) => all.findIndex((q) => q.url === p.url) === i).slice(0, 3);
}
