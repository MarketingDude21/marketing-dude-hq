export type LocalPhoto = {
  id: string;
  source: "commons" | "web";
  url: string;
  mediaType: "photo";
  publishingInstructions: string;
  sourceUrl: string;
  credit: string;
  license: string;
  licenseUrl: string;
  rightsVerified: boolean;
  // First words of the paragraph this photo sits under, for automatic picks.
  placeAfter?: string;
  // Small preview for the photo picker only; never saved with the email.
  thumbUrl?: string;
};

export function safePhotoUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

export function freePhotoLicense(license: string): boolean {
  return /^(CC0|Public domain|CC BY(?:-SA)? \d(?:\.\d)?)/i.test(license.trim()) && !/NC|ND/i.test(license);
}

export function photoCreditText(photo: Pick<LocalPhoto, "credit" | "license" | "rightsVerified">): string {
  return `${photo.credit} · ${photo.license}${photo.rightsVerified ? "" : " · Check reuse permission before publishing; citation is not permission."}`;
}

export function chooseLocalPhotos(free: LocalPhoto[], web: LocalPhoto[]): LocalPhoto[] {
  return (free.length ? free : web).filter((p, i, all) => all.findIndex((q) => q.url === p.url) === i).slice(0, 1);
}

// Results for a person choosing a photo: every free-to-use photo first, then
// cited web photos, without repeats.
export function mergePhotoSearch(free: LocalPhoto[], web: LocalPhoto[], limit = 12): LocalPhoto[] {
  return [...free, ...web].filter((p, i, all) => all.findIndex((q) => q.url === p.url) === i).slice(0, limit);
}

export type PickedPhotoInput = { url: string; sourceUrl: string; credit: string; license: string; licenseUrl: string };

// The picker sends back the photo a person chose. The browser never decides
// whether reuse rights are verified: only a Wikimedia Commons file with a free
// license counts, everything else is saved as a web photo to check.
export function normalizePickedPhoto(input: PickedPhotoInput, id: string): LocalPhoto | null {
  const url = safePhotoUrl(input.url);
  const sourceUrl = safePhotoUrl(input.sourceUrl);
  if (!url || !sourceUrl) return null;
  const credit = String(input.credit ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || new URL(sourceUrl).hostname;
  const license = String(input.license ?? "").trim().slice(0, 80);
  const free =
    new URL(url).hostname === "upload.wikimedia.org" &&
    new URL(sourceUrl).hostname === "commons.wikimedia.org" &&
    freePhotoLicense(license);
  if (free) {
    return {
      id, source: "commons", url, sourceUrl, mediaType: "photo", credit, license,
      licenseUrl: safePhotoUrl(input.licenseUrl) ?? sourceUrl, rightsVerified: true,
      publishingInstructions: "Keep the photographer credit, source link and license with this photo.",
    };
  }
  return {
    id, source: "web", url, sourceUrl, mediaType: "photo", credit, license: "Reuse rights unverified",
    licenseUrl: sourceUrl, rightsVerified: false,
    publishingInstructions: "Get permission to reuse this photo before sending, and keep the source citation. If permission is unavailable, remove or replace it.",
  };
}

// Web photos from shops and paid stock libraries are never attached
// automatically: they show products or watermarked images, not the place.
const SHOP_OR_STOCK =
  /(^|\.)(amazon|walmart|etsy|ebay|target|wayfair|homedepot|lowes|costco|michaels|temu|aliexpress|shutterstock|gettyimages|istockphoto|alamy|dreamstime|123rf|depositphotos|stock\.adobe|pinterest)\./i;
export function shopOrStockPhoto(photo: Pick<LocalPhoto, "url" | "sourceUrl">): boolean {
  return [photo.url, photo.sourceUrl].some((value) => {
    try {
      return SHOP_OR_STOCK.test(`${new URL(value).hostname}.`) || /\/(products?|shop|store|cart)\//i.test(new URL(value).pathname);
    } catch {
      return true;
    }
  });
}
