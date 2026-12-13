import { describe, expect, it } from "vitest";
import { chooseLocalPhotos, freePhotoLicense, photoCreditText, safePhotoUrl, type LocalPhoto } from "./local-letter-photos";
const photo = (source: "commons" | "web"): LocalPhoto => ({ id: source, source, url: `https://example.com/${source}.jpg`, sourceUrl: "https://example.com", mediaType: "photo", publishingInstructions: "", credit: "Photographer", license: source === "commons" ? "CC BY-SA 4.0" : "Reuse rights unverified", licenseUrl: "https://example.com/license", rightsVerified: source === "commons" });
describe("Local Letter photo policy", () => {
  it("uses a free photo before a web backup", () => expect(chooseLocalPhotos([photo("commons")], [photo("web")])).toEqual([photo("commons")]));
  it("uses a cited web backup only when no free photo fits", () => expect(chooseLocalPhotos([], [photo("web")])).toEqual([photo("web")]));
  it("does not call restricted or unknown licenses free", () => {
    for (const l of ["CC BY-NC 4.0", "CC BY-ND 4.0", "Copyrighted", ""]) expect(freePhotoLicense(l)).toBe(false);
    for (const l of ["CC0", "Public domain", "CC BY 4.0", "CC BY-SA 4.0"]) expect(freePhotoLicense(l)).toBe(true);
  });
  it("flags web citations as needing reuse permission", () => expect(photoCreditText(photo("web"))).toContain("citation is not permission"));
  it("rejects unsafe source links", () => { expect(safePhotoUrl("javascript:alert(1)")).toBeNull(); expect(safePhotoUrl("https://example.com/photo")).toBe("https://example.com/photo"); });
});

import { mergePhotoSearch, normalizePickedPhoto } from "./local-letter-photos";
describe("photo picker rules", () => {
  const free = { url: "https://upload.wikimedia.org/a.jpg", sourceUrl: "https://commons.wikimedia.org/wiki/File:A.jpg", credit: "Ann", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" };
  it("lists free-to-use photos before web photos", () => {
    const f: LocalPhoto = { ...photo("commons"), url: "https://example.com/f.jpg" };
    const w: LocalPhoto = { ...photo("web"), url: "https://example.com/w.jpg" };
    expect(mergePhotoSearch([f], [w, w]).map((p) => p.source)).toEqual(["commons", "web"]);
  });
  it("keeps credit and license for a free Commons photo", () => {
    expect(normalizePickedPhoto(free, "x")).toMatchObject({ source: "commons", rightsVerified: true, credit: "Ann", license: "CC BY-SA 4.0" });
  });
  it("never trusts the browser that a web photo is free to reuse", () => {
    const picked = normalizePickedPhoto({ ...free, url: "https://venue.example/a.jpg" }, "x");
    expect(picked).toMatchObject({ source: "web", rightsVerified: false, license: "Reuse rights unverified" });
    expect(picked?.publishingInstructions).toContain("permission");
  });
  it("treats a non-commercial Commons license as unverified", () => {
    expect(normalizePickedPhoto({ ...free, license: "CC BY-NC 4.0" }, "x")?.rightsVerified).toBe(false);
  });
  it("rejects links that are not https", () => {
    expect(normalizePickedPhoto({ ...free, url: "http://upload.wikimedia.org/a.jpg" }, "x")).toBeNull();
    expect(normalizePickedPhoto({ ...free, sourceUrl: "javascript:alert(1)" }, "x")).toBeNull();
  });
});

import { shopOrStockPhoto } from "./local-letter-photos";
describe("shopOrStockPhoto", () => {
  it("keeps shop and paid stock photos out of automatic picks", () => {
    expect(shopOrStockPhoto({ url: "https://m.media-amazon.com/x.jpg", sourceUrl: "https://www.amazon.com/dp/1" })).toBe(true);
    expect(shopOrStockPhoto({ url: "https://cdn.example.com/a.jpg", sourceUrl: "https://example.com/products/pine-tree" })).toBe(true);
    expect(shopOrStockPhoto({ url: "https://www.shutterstock.com/a.jpg", sourceUrl: "https://www.shutterstock.com/a" })).toBe(true);
    expect(shopOrStockPhoto({ url: "https://sandiego.org/a.jpg", sourceUrl: "https://www.sandiego.org/explore/balboa-park" })).toBe(false);
  });
});
