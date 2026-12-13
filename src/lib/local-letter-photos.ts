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
