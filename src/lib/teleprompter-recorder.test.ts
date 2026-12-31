import { describe, expect, it } from "vitest";
import {
  BLANK_TAKE_MESSAGE,
  baseMime,
  cameraConstraints,
  cleanSettings,
  framingFor,
  inAppBrowserName,
  isTypingTarget,
  pickRecordingMime,
  realBrowserLink,
  takeIsBlank,
} from "./teleprompter-recorder";

const UA = {
  chromeMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  chromeWin: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  safariMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  chromeIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
};
// A browser that says yes to every format, as desktop Chrome does for MP4.
const all = () => true;

describe("recording format", () => {
  it("records WebM on Chrome, Edge, Firefox and Android even when MP4 is offered", () => {
    for (const ua of [UA.chromeMac, UA.chromeWin, UA.edge, UA.firefox, UA.android]) {
      expect(pickRecordingMime(ua, all)).toBe("video/webm;codecs=vp9,opus");
    }
  });
  it("steps down to VP8, then plain WebM", () => {
    expect(pickRecordingMime(UA.firefox, (m) => !m.includes("vp9"))).toBe("video/webm;codecs=vp8,opus");
    expect(pickRecordingMime(UA.chromeWin, (m) => m === "video/webm")).toBe("video/webm");
  });
  it("records MP4 on Safari and on every iPhone or iPad browser", () => {
    for (const ua of [UA.safariMac, UA.iphone, UA.chromeIphone]) {
      expect(pickRecordingMime(ua, all)).toMatch(/^video\/mp4/);
    }
    // An iPad asking for desktop sites looks like a Mac with a touch screen.
    expect(pickRecordingMime(UA.safariMac, all, 5)).toMatch(/^video\/mp4/);
  });
  it("falls back to whatever the browser can record", () => {
    expect(pickRecordingMime(UA.chromeMac, (m) => m.startsWith("video/mp4"))).toBe("video/mp4");
    expect(pickRecordingMime(UA.iphone, (m) => m.startsWith("video/webm"))).toMatch(/^video\/webm/);
    expect(pickRecordingMime(UA.chromeMac, () => false)).toBeNull();
  });
  it("stores the plain type without codec details", () => {
    expect(baseMime("video/webm;codecs=vp9,opus")).toBe("video/webm");
    expect(baseMime("")).toBe("video/mp4");
  });
});

describe("blank take check", () => {
  const good = { sizeBytes: 2_000_000, hadLiveVideoTrack: true, probe: { videoWidth: 1280, videoHeight: 720, brightest: 180 } };
  it("keeps a take that plays with a picture", () => {
    expect(takeIsBlank(good)).toBe(false);
    // Some phones won't hand over a frame to look at; the picture size is enough.
    expect(takeIsBlank({ ...good, probe: { videoWidth: 1080, videoHeight: 1920, brightest: null } })).toBe(false);
  });
  it("rejects an empty file", () => {
    expect(takeIsBlank({ ...good, sizeBytes: 0 })).toBe(true);
  });
  it("rejects a take recorded without a live camera picture", () => {
    expect(takeIsBlank({ ...good, hadLiveVideoTrack: false })).toBe(true);
  });
  it("rejects a file that will not play or has no picture size", () => {
    expect(takeIsBlank({ ...good, probe: null })).toBe(true);
    expect(takeIsBlank({ ...good, probe: { videoWidth: 0, videoHeight: 0, brightest: null } })).toBe(true);
    expect(takeIsBlank({ ...good, probe: { videoWidth: 1280, videoHeight: 0, brightest: 200 } })).toBe(true);
  });
  it("rejects a take whose frames are black", () => {
    expect(takeIsBlank({ ...good, probe: { videoWidth: 1920, videoHeight: 1080, brightest: 0 } })).toBe(true);
  });
  it("uses the agreed sentence", () => {
    expect(BLANK_TAKE_MESSAGE).toBe("That recording came out blank. Please try again.");
  });
});

describe("camera choice and remembered settings", () => {
  it("only prefers the front camera, so a desktop webcam still opens", () => {
    expect(cameraConstraints("1080p").video.facingMode).toBe("user");
    expect(cameraConstraints("any").video).toEqual({ facingMode: "user" });
  });
  it("uses the camera and microphone the person picked", () => {
    const c = cameraConstraints("720p", { cameraId: "cam-2", micId: "mic-3" });
    expect(c.video.deviceId).toEqual({ exact: "cam-2" });
    expect(c.video.facingMode).toBeUndefined();
    expect(c.audio.deviceId).toEqual({ exact: "mic-3" });
  });
  it("defaults to vertical on phones and landscape on desktop, until the person chooses", () => {
    expect(framingFor(null, true)).toBe("vertical");
    expect(framingFor(null, false)).toBe("horizontal");
    expect(framingFor("vertical", false)).toBe("vertical");
  });
  it("ignores damaged saved settings", () => {
    expect(cleanSettings("nope")).toEqual({ speed: 5, sizeIndex: null, framing: null, long: false, cameraId: null, micId: null });
    expect(cleanSettings({ speed: 99, sizeIndex: -4, framing: "sideways", long: true, cameraId: "abc" })).toEqual({
      speed: 12,
      sizeIndex: 0,
      framing: null,
      long: true,
      cameraId: "abc",
      micId: null,
    });
  });
  it("ignores the spacebar while typing", () => {
    expect(isTypingTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isTypingTarget({ tagName: "INPUT" })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV" })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe("in-app browsers", () => {
  it("spots Instagram and Facebook", () => {
    expect(inAppBrowserName("Mozilla/5.0 (iPhone) AppleWebKit Mobile/15E148 Instagram 300.0")).toBe("Instagram");
    expect(inAppBrowserName("Mozilla/5.0 (iPhone) AppleWebKit [FBAN/FBIOS;FBAV/400.0]")).toBe("Facebook");
  });
  it("leaves Safari and Chrome alone", () => {
    expect(inAppBrowserName(UA.iphone)).toBeNull();
    expect(inAppBrowserName(UA.android)).toBeNull();
  });
  it("points iPhones to Safari and Android to Chrome", () => {
    expect(realBrowserLink(UA.iphone, "https://app.example.com/record?post=1")).toEqual({
      name: "Safari",
      url: "x-safari-https://app.example.com/record?post=1",
    });
    expect(realBrowserLink(UA.android, "https://app.example.com/record").name).toBe("Chrome");
  });
});
