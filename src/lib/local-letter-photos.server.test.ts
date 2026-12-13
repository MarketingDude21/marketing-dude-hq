import { afterEach, describe, expect, it, vi } from "vitest";
import { findLocalPhotos } from "./local-letter-photos.server";
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const commons = (license: string) => ({ query: { pages: { "1": { title: "File:Flower Fields Carlsbad.jpg", index: 1, imageinfo: [{ thumburl: "https://upload.wikimedia.org/flower.jpg", descriptionurl: "https://commons.wikimedia.org/wiki/File:Flower.jpg", extmetadata: { LicenseShortName: { value: license }, Artist: { value: "<a>Local Photographer</a>" }, LicenseUrl: { value: "https://creativecommons.org/licenses/by/4.0/" } } }] } } } });
describe("live local photo search path", () => {
  it("keeps credit and license and never calls web search when a free local photo fits", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(commons("CC BY 4.0")));
    vi.stubGlobal("fetch", fetcher);
    const result = await findLocalPhotos(["Flower Fields"], "Carlsbad");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result[0]).toMatchObject({ source: "commons", credit: "Local Photographer", license: "CC BY 4.0", rightsVerified: true });
  });
  it("falls back to cited web photos when the available photo is not free to reuse", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", "test-connection"); vi.stubEnv("LOVABLE_API_KEY", "test-gateway");
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(commons("CC BY-NC 4.0"))).mockResolvedValueOnce(Response.json({ success: true, data: { images: [{ title: "Flower Fields", imageUrl: "https://venue.example/photo.jpg", url: "https://venue.example/flowers" }] } }));
    vi.stubGlobal("fetch", fetcher);
    const result = await findLocalPhotos(["Flower Fields"], "Carlsbad");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result[0]).toMatchObject({ source: "web", sourceUrl: "https://venue.example/flowers", rightsVerified: false });
    expect(result[0]?.publishingInstructions).toContain("obtain reuse permission");
  });
  it("does not attach a free photo of the wrong attraction", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", ""); vi.stubEnv("LOVABLE_API_KEY", "");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(commons("CC BY 4.0"))));
    expect(await findLocalPhotos(["Camp Store"], "Carlsbad")).toEqual([]);
  });
});
