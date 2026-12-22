import { describe, expect, it } from "vitest";
import {
  parseUploadPostAnalytics,
  parseUploadPostHistory,
  socialMetricEntries,
  socialPerformanceNeedsRefresh,
} from "./social-post-performance";

const POST_ID = "11111111-1111-4111-8111-111111111111";

describe("matching publishing records to a saved post", () => {
  it("uses the latest successful request and keeps both platform IDs", () => {
    const result = parseUploadPostHistory({
      history: [
        {
          external_id: POST_ID,
          request_id: "req-old",
          platform: "instagram",
          success: true,
          upload_timestamp: "2026-12-01T00:00:00.000Z",
        },
        {
          external_id: POST_ID,
          request_id: "req-new",
          platform: "facebook",
          success: true,
          platform_post_id: "fb-2",
          post_url: "https://facebook.com/2",
          upload_timestamp: "2026-12-02T00:00:00.000Z",
        },
        {
          external_id: POST_ID,
          request_id: "req-new",
          platform: "instagram",
          success: true,
          platform_post_id: "ig-2",
          post_url: "https://instagram.com/p/2",
          upload_timestamp: "2026-12-02T00:00:01.000Z",
        },
      ],
    }, POST_ID);
    expect(result).toMatchObject({ requestId: "req-new", hasSuccessfulPost: true });
    expect(result.platforms.instagram?.platformPostId).toBe("ig-2");
    expect(result.platforms.facebook?.platformPostId).toBe("fb-2");
    expect(result.publishedAt).toBe("2026-12-02T00:00:01.000Z");
  });

  it("does not treat a failed upload or another post as published", () => {
    const result = parseUploadPostHistory({
      history: [
        { external_id: POST_ID, request_id: "bad", platform: "instagram", success: false },
        { external_id: "another", request_id: "other", platform: "facebook", success: true },
      ],
    }, POST_ID);
    expect(result.hasSuccessfulPost).toBe(false);
    expect(result.requestId).toBeNull();
  });
});

describe("saving analytics without inventing zeros", () => {
  it("keeps reported numbers and leaves missing metrics absent", () => {
    const result = parseUploadPostAnalytics({
      success: true,
      post: {
        request_id: "req-1",
        upload_timestamp: "2026-12-02T00:00:00.000Z",
      },
      platforms: {
        instagram: {
          platform_post_id: "ig-1",
          post_url: "https://instagram.com/p/1",
          post_metrics: { likes: 12, comments: 3, reach: 100, shares: null, media_product_type: "REELS" },
        },
        facebook: { post_metrics_error: "Insights not ready" },
      },
    }, { requestId: null, publishedAt: null, checkedAt: "2026-12-03T00:00:00.000Z" });
    expect(result.requestId).toBe("req-1");
    expect(result.platforms.instagram?.metrics).toEqual({ likes: 12, comments: 3, reach: 100 });
    expect(result.platforms.instagram?.metrics).not.toHaveProperty("shares");
    expect(result.platforms.facebook?.error).toBe("The platform did not report metrics for this post.");
  });

  it("does not erase earlier results when a refresh temporarily fails", () => {
    const result = parseUploadPostAnalytics({
      post: {},
      platforms: { instagram: { post_metrics_error: "Temporary provider error" } },
    }, {
      requestId: "req-1",
      publishedAt: null,
      checkedAt: "2026-12-03T00:00:00.000Z",
      previous: {
        requestId: "req-1",
        publishedAt: null,
        checkedAt: "2026-12-02T00:00:00.000Z",
        platforms: {
          instagram: { metrics: { likes: 9 }, platformPostId: "ig-1", postUrl: null, error: null },
        },
      },
    });
    expect(result.platforms.instagram?.metrics).toEqual({ likes: 9 });
    expect(result.platforms.instagram?.platformPostId).toBe("ig-1");
    expect(result.platforms.instagram?.error).toBe("The platform did not report metrics for this post.");
  });
});

describe("showing results on a calendar card", () => {
  it("deduplicates provider aliases and keeps platform-specific metrics", () => {
    expect(socialMetricEntries({
      views: 50,
      total_views_count: 50,
      likes: 8,
      shares_count: 2,
      saves: 4,
      reposts_count: 1,
      reels_skip_rate: 12.5,
    })).toEqual([
      { key: "views", label: "Views", value: 50 },
      { key: "likes", label: "Likes", value: 8 },
      { key: "shares", label: "Shares", value: 2 },
      { key: "saves", label: "Saves", value: 4 },
      { key: "reposts", label: "Reposts", value: 1 },
      { key: "skip-rate", label: "Reel skip rate", value: 12.5, percent: true },
    ]);
  });

  it("shows the additional Instagram results returned by the live API", () => {
    expect(socialMetricEntries({ follows: 2, profile_visits: 7, total_interactions: 14 })).toEqual([
      { key: "total-interactions", label: "Total interactions", value: 14 },
      { key: "follows", label: "Follows", value: 2 },
      { key: "profile-visits", label: "Profile visits", value: 7 },
    ]);
  });

  it("automatically refreshes a posted card at most once a day", () => {
    const now = Date.parse("2026-12-03T00:00:00.000Z");
    expect(socialPerformanceNeedsRefresh({ upload_post_status: "posted" }, now)).toBe(true);
    expect(socialPerformanceNeedsRefresh({
      upload_post_status: "posted",
      upload_post_performance_attempted_at: "2026-12-02T12:00:00.000Z",
    }, now)).toBe(false);
    expect(socialPerformanceNeedsRefresh({
      upload_post_status: "posted",
      upload_post_performance_attempted_at: "2026-12-01T23:59:59.000Z",
    }, now)).toBe(true);
    expect(socialPerformanceNeedsRefresh({ upload_post_status: "scheduled" }, now)).toBe(false);
    expect(socialPerformanceNeedsRefresh({
      upload_post_status: "scheduled",
      upload_post_scheduled_for: "2026-12-04T00:00:00.000Z",
    }, now)).toBe(false);
    expect(socialPerformanceNeedsRefresh({
      upload_post_status: "scheduled",
      upload_post_scheduled_for: "2026-12-02T00:00:00.000Z",
    }, now)).toBe(true);
  });
});
