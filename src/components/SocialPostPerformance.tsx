import { BarChart3, ExternalLink, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatSocialMetric,
  SOCIAL_RESULT_PLATFORMS,
  socialMetricEntries,
  socialPlatformLabel,
  type SocialPostPerformance,
} from "@/lib/social-post-performance";

export function SocialPostPerformancePanel({
  performance,
  refreshing,
  error,
  onRefresh,
}: {
  performance: SocialPostPerformance | null | undefined;
  refreshing: boolean;
  error?: string | null;
  onRefresh: () => void;
}) {
  const platforms = SOCIAL_RESULT_PLATFORMS.filter((name) => performance?.platforms[name] !== undefined);
  return (
    <section className="w-full rounded-xl border border-primary/40 bg-primary/5 p-4" aria-label="Post stats" aria-live="polite" data-testid="social-post-performance">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <BarChart3 className="size-5 text-primary" /> Post stats
        </h4>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onRefresh} disabled={refreshing}>
          <RefreshCw className={refreshing ? "animate-spin" : undefined} />
          {refreshing ? "Refreshing…" : "Refresh results"}
        </Button>
      </div>

      {platforms.length === 0 && !refreshing && (
        <p className="mt-2 text-xs text-muted-foreground">No per-post results have been reported yet.</p>
      )}

      <div className="mt-2 space-y-3">
        {platforms.map((name) => {
          const result = performance!.platforms[name]!;
          const metrics = socialMetricEntries(result.metrics);
          return (
            <div key={name}>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{socialPlatformLabel(name)}</p>
                {result.postUrl && (
                  <a href={result.postUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                    View post <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
              {metrics.length > 0 ? (
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {metrics.map((metric) => (
                    <div key={metric.key} className="min-w-0 rounded-lg border border-border bg-background/80 px-3 py-2">
                      <dt className="text-xs leading-tight text-muted-foreground">{metric.label}</dt>
                      <dd className="mt-1 text-xl font-bold leading-tight tabular-nums">{formatSocialMetric(metric)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-xs text-muted-foreground">No metrics reported for this platform yet.</p>
              )}
              {result.error && metrics.length > 0 && (
                <p className="mt-1 text-[11px] text-muted-foreground">The latest numbers may not be complete.</p>
              )}
            </div>
          );
        })}
      </div>

      {performance?.checkedAt && (
        <p className="mt-3 text-xs text-muted-foreground">
          Results saved {new Date(performance.checkedAt).toLocaleString()}
        </p>
      )}
      {error && <p className="mt-1 text-xs text-muted-foreground">{error}</p>}
    </section>
  );
}
