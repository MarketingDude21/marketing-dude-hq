// Latest per-post results from Upload-Post. This module is client-safe: the
// API calls and database writes live in social-post-performance.server.ts.

export const SOCIAL_PERFORMANCE_AUTO_REFRESH_MS = 24 * 60 * 60 * 1000;
export const SOCIAL_RESULT_PLATFORMS = ["instagram", "facebook"] as const;
export type SocialResultPlatform = (typeof SOCIAL_RESULT_PLATFORMS)[number];

export type SocialPlatformResults = {
  metrics: Record<string, number>;
  platformPostId: string | null;
  postUrl: string | null;
  // Generic availability note only; raw provider errors are not saved or
  // returned to public review-link visitors.
  error: string | null;
};

export type SocialPostPerformance = {
  requestId: string | null;
  checkedAt: string;
  publishedAt: string | null;
  platforms: Partial<Record<SocialResultPlatform, SocialPlatformResults>>;
};

export type SocialPerformanceMetadata = {
  upload_post_status?: string | null | undefined;
  upload_post_scheduled_for?: string | null | undefined;
  upload_post_performance?: SocialPostPerformance | null | undefined;
  upload_post_performance_attempted_at?: string | null | undefined;
};

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function timestamp(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  // Upload-Post sometimes returns a naive SQL-style timestamp. Treat it as
  // UTC and store an unambiguous ISO value for the calendar and browser.
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw)
    ? `${raw.replace(" ", "T")}Z`
    : raw;
  const time = Date.parse(normalized);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function httpUrl(value: unknown): string | null {
  const candidate = text(value);
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function platform(value: unknown): SocialResultPlatform | null {
  return value === "instagram" || value === "facebook" ? value : null;
}

function platformPostId(value: unknown): string | null {
  if (Array.isArray(value)) return text(value[0]);
  return text(value);
}

function finiteMetrics(value: unknown): Record<string, number> {
  const metrics: Record<string, number> = {};
  for (const [key, raw] of Object.entries(record(value))) {
    // Missing and null metrics mean "not reported", never zero.
    if (typeof raw === "number" && Number.isFinite(raw)) metrics[key] = raw;
  }
  return metrics;
}

export type UploadPostHistorySeed = {
  requestId: string | null;
  publishedAt: string | null;
  hasSuccessfulPost: boolean;
  platforms: Partial<Record<SocialResultPlatform, { platformPostId: string | null; postUrl: string | null }>>;
};

/** Pick the latest successful publishing request for this app's own post ID. */
export function parseUploadPostHistory(value: unknown, postId: string): UploadPostHistorySeed {
  const rows = Array.isArray(record(value)["history"]) ? (record(value)["history"] as unknown[]) : [];
  const successful = rows.filter((row) => {
    const item = record(row);
    return item["success"] === true &&
      platform(item["platform"]) !== null &&
      (item["external_id"] === undefined || item["external_id"] === null || item["external_id"] === postId);
  }).sort((a, b) => {
    const aTime = Date.parse(text(record(a)["upload_timestamp"]) ?? "") || 0;
    const bTime = Date.parse(text(record(b)["upload_timestamp"]) ?? "") || 0;
    return bTime - aTime;
  });
  const requestId = successful.map((row) => text(record(row)["request_id"])).find((id) => id !== null) ?? null;
  // If several attempts share an external ID, analytics must belong to the
  // latest request rather than mixing numbers from an earlier publication.
  const relevant = requestId
    ? successful.filter((row) => record(row)["request_id"] === requestId)
    : successful;
  const timestamps = relevant
    .map((row) => text(record(row)["upload_timestamp"]))
    .filter((stamp): stamp is string => stamp !== null && Number.isFinite(Date.parse(stamp)))
    .sort();
  const platforms: UploadPostHistorySeed["platforms"] = {};
  for (const row of relevant) {
    const item = record(row);
    const name = platform(item["platform"]);
    if (!name) continue;
    platforms[name] = {
      platformPostId: platformPostId(item["platform_post_id"]),
      postUrl: httpUrl(item["post_url"]),
    };
  }
  return {
    requestId,
    publishedAt: timestamp(timestamps.at(-1)),
    hasSuccessfulPost: successful.length > 0,
    platforms,
  };
}

export function parseUploadPostAnalytics(
  value: unknown,
  options: {
    requestId: string | null;
    publishedAt: string | null;
    checkedAt: string;
    seed?: UploadPostHistorySeed | null;
    previous?: SocialPostPerformance | null;
  },
): SocialPostPerformance {
  const post = record(record(value)["post"]);
  // Both documented analytics endpoints put platform results at the top
  // level; `post` holds the publishing identity, not the metrics.
  const rawPlatforms = record(record(value)["platforms"]);
  const platforms: SocialPostPerformance["platforms"] = {};

  for (const name of SOCIAL_RESULT_PLATFORMS) {
    const item = record(rawPlatforms[name]);
    const prior = options.previous?.platforms[name];
    const seed = options.seed?.platforms[name];
    const freshMetrics = finiteMetrics(item["post_metrics"]);
    const hasFreshMetrics = Object.keys(freshMetrics).length > 0;
    const error = text(item["post_metrics_error"]);
    if (Object.keys(item).length === 0 && !prior && !seed) continue;
    platforms[name] = {
      // A temporary provider error must not erase numbers already saved.
      metrics: hasFreshMetrics ? freshMetrics : (prior?.metrics ?? {}),
      platformPostId: platformPostId(item["platform_post_id"]) ?? prior?.platformPostId ?? seed?.platformPostId ?? null,
      postUrl: httpUrl(item["post_url"]) ?? prior?.postUrl ?? seed?.postUrl ?? null,
      error: error
        ? "The platform did not report metrics for this post."
        : (hasFreshMetrics || Object.keys(prior?.metrics ?? {}).length > 0 ? null : "No metrics reported yet."),
    };
  }

  return {
    requestId: text(post["request_id"]) ?? options.requestId,
    checkedAt: options.checkedAt,
    publishedAt: timestamp(post["upload_timestamp"]) ?? options.publishedAt,
    platforms,
  };
}

export function socialPerformanceNeedsRefresh(
  metadata: SocialPerformanceMetadata | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!metadata) return false;
  const status = metadata.upload_post_status;
  if (status === "scheduled") {
    const publishTime = Date.parse(metadata.upload_post_scheduled_for ?? "");
    if (!Number.isFinite(publishTime) || publishTime > nowMs) return false;
  } else if (status !== "posted") {
    return false;
  }
  const lastAttempt = metadata.upload_post_performance_attempted_at ?? metadata.upload_post_performance?.checkedAt;
  if (!lastAttempt) return true;
  const time = Date.parse(lastAttempt);
  return !Number.isFinite(time) || nowMs - time >= SOCIAL_PERFORMANCE_AUTO_REFRESH_MS;
}

export type SocialMetricEntry = { key: string; label: string; value: number; percent?: boolean };

type MetricSpec = { key: string; label: string; sources: string[]; percent?: boolean };

const METRIC_SPECS: MetricSpec[] = [
  { key: "views", label: "Views", sources: ["views", "total_views_count", "total_views"] },
  { key: "reach", label: "Reach", sources: ["reach"] },
  { key: "impressions", label: "Impressions", sources: ["impressions"] },
  { key: "total-interactions", label: "Total interactions", sources: ["total_interactions"] },
  { key: "reactions", label: "Reactions", sources: ["reactions"] },
  { key: "likes", label: "Likes", sources: ["likes", "total_like_count", "likes_insight"] },
  { key: "comments", label: "Comments", sources: ["comments", "total_comments_count", "comments_insight"] },
  { key: "shares", label: "Shares", sources: ["shares", "shares_count"] },
  { key: "saves", label: "Saves", sources: ["saves", "saved_count"] },
  { key: "reposts", label: "Reposts", sources: ["reposts_count"] },
  { key: "follows", label: "Follows", sources: ["follows"] },
  { key: "profile-visits", label: "Profile visits", sources: ["profile_visits"] },
  { key: "profile-activity", label: "Profile actions", sources: ["profile_activity"] },
  { key: "crossposted-views", label: "Instagram + Facebook views", sources: ["crossposted_views"] },
  { key: "facebook-views", label: "Facebook views", sources: ["facebook_views"] },
  { key: "link-clicks", label: "Link clicks", sources: ["link_clicks"] },
  { key: "skip-rate", label: "Reel skip rate", sources: ["reels_skip_rate"], percent: true },
];

/** One display row per concept; Upload-Post's alias fields are not double-counted. */
export function socialMetricEntries(metrics: Record<string, number>): SocialMetricEntry[] {
  return METRIC_SPECS.flatMap((spec) => {
    const source = spec.sources.find((key) => typeof metrics[key] === "number");
    if (!source) return [];
    const value = metrics[source]!;
    return [{ key: spec.key, label: spec.label, value, ...(spec.percent ? { percent: true } : {}) }];
  });
}

export function formatSocialMetric(entry: SocialMetricEntry): string {
  if (entry.percent) return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(entry.value)}%`;
  return new Intl.NumberFormat("en-US").format(entry.value);
}

export function socialPlatformLabel(platform: string): string {
  return platform === "instagram" ? "Instagram" : platform === "facebook" ? "Facebook" : platform;
}
