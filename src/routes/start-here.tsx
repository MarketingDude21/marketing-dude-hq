import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Circle, Database, Lock } from "lucide-react";
import { AgentScopedPage } from "@/routes/marketing";
import { useOnboardingProgressContext } from "@/components/AppShell";
import { getOnboardingProgress, MIN_ONBOARDING_PHOTOS, type OnboardingProgress } from "@/lib/marketing";

export const Route = createFileRoute("/start-here")({
  head: () => ({
    meta: [
      { title: "Start Here — Your Marketing Dude" },
      {
        name: "description",
        content: "Three steps to start creating content, plus a database you can build from day one.",
      },
      { property: "og:title", content: "Start Here — Your Marketing Dude" },
      { property: "og:description", content: "Set up your brand, upload photos, and create content. Build your database any time." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StartHerePage,
});

function Card({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={`rounded-3xl border border-border bg-glass p-6 backdrop-blur-2xl ${className}`}>{children}</div>
  );
}

function StepRow({
  stepNumber,
  title,
  description,
  done,
  locked,
  lockedNote,
  linkTo,
  linkLabel,
}: {
  stepNumber: number;
  title: string;
  description: string;
  done: boolean;
  locked: boolean;
  lockedNote?: string | undefined;
  linkTo?: string | undefined;
  linkLabel?: string | undefined;
}) {
  return (
    <div
      className={`flex flex-col gap-3 rounded-2xl border px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
        done
          ? "border-primary/40 bg-primary/5"
          : locked
            ? "border-border bg-background/30 opacity-60"
            : "border-border bg-glass"
      }`}
    >
      <div className="flex items-start gap-3">
        {done ? (
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" />
        ) : locked ? (
          <Lock className="mt-0.5 size-5 shrink-0 text-muted-foreground/50" />
        ) : (
          <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        )}
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Step {stepNumber}</div>
          <h3 className="font-display text-base font-semibold">{title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          {locked && lockedNote && <p className="mt-1 text-xs text-muted-foreground/70">{lockedNote}</p>}
        </div>
      </div>
      {linkTo && !locked && (
        <Link
          to={linkTo}
          className="shrink-0 rounded-full bg-primary px-5 py-2 text-center text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-transform hover:-translate-y-0.5"
        >
          {done ? "Review" : linkLabel}
        </Link>
      )}
    </div>
  );
}

function StepsChecklist({ agentId }: { agentId: string }) {
  // Added 2026-11-25 (same-day hotfix, see AppShell.tsx's
  // useOnboardingProgressContext) — reuse AppShell's own fetch when it's for
  // this same agentId (true for every ordinary agent looking at their own
  // Start Here page) instead of firing a second identical round trip. Admin
  // viewing a different agent's Start Here still gets a real, independent
  // fetch below — shared.agentId won't match theirs, so this intentionally
  // falls through, keeping the "no fail-open for admin" guarantee this page
  // is built on.
  const shared = useOnboardingProgressContext();
  const [progress, setProgress] = useState<OnboardingProgress | null>(
    shared.agentId === agentId ? shared.progress : null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (shared.agentId === agentId) {
      setProgress(shared.progress);
      setError(null);
      return;
    }
    setProgress(null);
    setError(null);
    getOnboardingProgress({ data: { agentId } })
      .then((p) => {
        if (!cancelled) setProgress(p);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [agentId, shared.agentId, shared.progress]);

  if (error) return <Card className="mt-5 text-sm text-destructive">{error}</Card>;
  if (!progress) return <Card className="mt-5 text-sm text-muted-foreground">Loading…</Card>;

  return (
    <div className="mt-5 space-y-5">
      {progress.legacy && (
        <Card className="border-primary/40 bg-primary/5">
          <p className="text-sm font-semibold text-foreground">You're all set.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Your account was already set up before these steps existed, so everything below is unlocked — nothing to do
            here.
          </p>
        </Card>
      )}
      <Card>
        <h2 className="font-display text-lg font-semibold">Your content process</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Follow these 3 steps in order to create your first month of content. Your database is separate — you can start it any time.
        </p>
        <div className="mt-5 space-y-3">
          <StepRow
            stepNumber={1}
            title="My Brand"
            description="Your Voice DNA interview, headshot, and logo. Come back here any time you need to update them."
            done={progress.step1Brand}
            locked={false}
            linkTo="/voice"
            linkLabel="Start"
          />
          <StepRow
            stepNumber={2}
            title="Upload Photos"
            description={`Upload at least ${MIN_ONBOARDING_PHOTOS} photos — business and personal, anything you're comfortable sharing on social media. (${progress.photoCount} of ${MIN_ONBOARDING_PHOTOS} so far.)`}
            done={progress.step2Photos}
            locked={!progress.step1Brand}
            lockedNote="Finish My Brand first."
            linkTo="/media"
            linkLabel="Upload"
          />
          <StepRow
            stepNumber={3}
            title="Create your first month's content"
            description="Once your photos are uploaded, your team generates your first month's content, and Create My Monthly Content + Content Creator both unlock."
            done={progress.contentCreated}
            locked={!progress.step2Photos}
            lockedNote="Upload your photos first."
            linkTo={progress.step2Photos ? "/marketing" : undefined}
            linkLabel="Open"
          />
        </div>
      </Card>
      <Card className="border-accent/40">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent">
              <Database className="size-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">Available from day one</p>
              <h2 className="mt-1 font-display text-lg font-semibold">Build Your Database</h2>
              <p className="mt-2 max-w-xl text-sm text-muted-foreground">Work on your contacts alongside the challenge. Upload what you have now, then come back to add more, review, and fill in missing details.</p>
              <p className="mt-2 text-xs text-muted-foreground">Separate from the content steps. No waiting or prerequisites.</p>
            </div>
          </div>
          <Link to="/database" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
            Build Your Database <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </Card>
    </div>
  );
}

function StartHerePage() {
  return (
    <AgentScopedPage
      title="Start Here"
      tagline="Three steps to start creating content, plus a database you can build from day one."
      skipOnboardingGate
    >
      {({ agentId }) => <StepsChecklist agentId={agentId} />}
    </AgentScopedPage>
  );
}
