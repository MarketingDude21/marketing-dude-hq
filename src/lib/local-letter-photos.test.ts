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
