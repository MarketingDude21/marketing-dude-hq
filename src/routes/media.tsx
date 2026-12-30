// New top-level route added 2026-11-13 per Mike: "Media Needs to be its own
// items as well so it's very easy to see where they can load pictures into."
// This used to be one tab inside /marketing's "What Do You Want To Do?" row;
// it's now its own page, reusing MediaTab and the AgentScopedPage
// access/agent-picker flow that /marketing already exports — see the
// comment on AgentScopedPage in marketing.tsx for why this isn't just
// reusing MarketingPage wholesale.
import { createFileRoute, Link } from "@tanstack/react-router";
import { AgentScopedPage, DriveTab, MediaTab } from "@/routes/marketing";

export const Route = createFileRoute("/media")({
  validateSearch: (search: Record<string, unknown>): { library?: string } => ({
    ...(typeof search["library"] === "string" ? { library: search["library"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Upload Photos/Videos — Your Marketing Dude" },
      {
        name: "description",
        content: "Upload photos and short videos for social posts, or send long-form footage to your video editing team through Google Drive.",
      },
      { property: "og:title", content: "Upload Photos/Videos — Your Marketing Dude" },
      {
        property: "og:description",
        content: "Upload photos and short videos for social posts, or send long-form footage to your video editing team through Google Drive.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MediaPage,
});

// Renamed 2026-11-15 per Mike: "Call 'Media' Upload Photos/Videos." Tagline
// also dropped "tag" the same round the tag chips came out of the grid
// itself (see MediaTab in marketing.tsx) in favor of free-text notes.
function MediaPage() {
  const { library } = Route.useSearch();
  const production = library === "production";
  return (
    <AgentScopedPage
      title="Upload Photos/Videos"
      tagline="Choose where to upload: social media content or long-form video editing."
      // Step 2 of Start Here: opens once My Brand is done. It must never wait
      // on photos, since this is the page where photos get uploaded.
      needs="brand"
    >
      {({ agentId, agentEmail, isAdmin }) => (
        <div className="mt-5 space-y-5">
          <h2 className="font-display text-lg font-semibold">Where would you like to upload?</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { value: "social", title: "Social Media — Photos & Short Videos", description: "Upload to the app library for social posts, Reels and carousels." },
              { value: "production", title: "Long-form Production — Video Editing", description: "Upload longer videos to Google Drive for our team to edit and put into production." },
            ].map((choice) => {
              const selected = production === (choice.value === "production");
              return (
                <Link key={choice.value} to="/media" search={{ library: choice.value }} aria-current={selected ? "page" : undefined}
                  className={`min-w-0 rounded-2xl border p-5 transition-colors ${selected ? "border-primary bg-primary/10" : "border-border bg-glass hover:bg-secondary"}`}>
                  <span className="block font-display text-base font-semibold">{choice.title}</span>
                  <span className="mt-2 block text-sm text-muted-foreground">{choice.description}</span>
                  <span className="mt-3 block text-sm font-semibold text-primary">{selected ? "Selected" : choice.value === "production" && isAdmin ? "Open / set Google Drive folder →" : "Open library →"}</span>
                </Link>
              );
            })}
          </div>
          {production ? (
            <DriveTab key={agentId} agentId={agentId} agentEmail={agentEmail} isAdmin={isAdmin} folderOnlyView onFolderChanged={() => {}} />
          ) : <MediaTab key={agentId} agentId={agentId} isAdmin={isAdmin} />}
        </div>
      )}
    </AgentScopedPage>
  );
}
