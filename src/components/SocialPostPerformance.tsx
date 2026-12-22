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
    <div className="w-full rounded-xl border border-border bg-background/60 p-3" aria-live="polite" data-testid="social-post-performance">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <BarChart3 className="size-3.5" /> Post results
        </p>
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
                <p className="text-xs font-semibold">{socialPlatformLabel(name)}</p>
                {result.postUrl && (
                  <a href={result.postUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                    View post <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
              {metrics.length > 0 ? (
                <dl className="flex flex-wrap gap-1.5">
                  {metrics.map((metric) => (
                    <div key={metric.key} className="rounded-lg bg-muted px-2 py-1.5">
                      <dt className="text-[10px] leading-tight text-muted-foreground">{metric.label}</dt>
                      <dd className="text-sm font-semibold leading-tight">{formatSocialMetric(metric)}</dd>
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
        <p className="mt-2 text-[10px] text-muted-foreground">
          Results saved {new Date(performance.checkedAt).toLocaleString()}
        </p>
      )}
      {error && <p className="mt-1 text-xs text-muted-foreground">{error}</p>}
    </div>
  );
}
