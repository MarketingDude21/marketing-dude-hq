import { describe, expect, it } from "vitest";
import { driveFolderUrl, hasProductionFolder, normalizeDriveFolderInput } from "./drive-folder-link";

describe("production Drive folder links", () => {
  it("shows long-form editing only after a folder is assigned", () => {
    expect(hasProductionFolder(null)).toBe(false);
    expect(hasProductionFolder(undefined)).toBe(false);
    expect(hasProductionFolder(" ")).toBe(false);
    expect(hasProductionFolder("https://example.com/folders/client")).toBe(false);
    expect(hasProductionFolder("client-folder_123")).toBe(true);
    expect(hasProductionFolder("https://drive.google.com/drive/folders/client-folder_123")).toBe(true);
  });
  it("accepts a pasted folder link with sharing parameters", () => {
    expect(normalizeDriveFolderInput(" https://drive.google.com/drive/folders/client-folder_123?usp=sharing ")).toBe("client-folder_123");
  });
  it("keeps existing folder IDs and accepts account-specific folder links", () => {
    expect(normalizeDriveFolderInput("client-folder_123")).toBe("client-folder_123");
    expect(normalizeDriveFolderInput("https://drive.google.com/drive/u/0/folders/client-folder_123")).toBe("client-folder_123");
  });
  it("does not turn video links or unrelated links into upload destinations", () => {
    expect(() => normalizeDriveFolderInput("https://drive.google.com/file/d/video-id/view")).toThrow("folder link");
    expect(driveFolderUrl("https://example.com/folders/client-folder_123")).toBeNull();
    expect(driveFolderUrl("javascript:alert(1)")).toBeNull();
  });
  it("opens the same folder whether saved as a link or ID", () => {
    expect(driveFolderUrl("client-folder_123")).toBe("https://drive.google.com/drive/folders/client-folder_123");
    expect(driveFolderUrl("https://drive.google.com/drive/folders/client-folder_123?usp=sharing")).toBe(driveFolderUrl("client-folder_123"));
  });
});