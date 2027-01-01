// New top-level route added 2026-11-13 per Mike: "Media Needs to be its own
// items as well so it's very easy to see where they can load pictures into."
// This used to be one tab inside /marketing's "What Do You Want To Do?" row;
// it's now its own page, reusing MediaTab and the AgentScopedPage
// access/agent-picker flow that /marketing already exports — see the
// comment on AgentScopedPage in marketing.tsx for why this isn't just
// reusing MarketingPage wholesale.
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { listAgentDriveMedia } from "@/lib/marketing";
import { driveFolderUrl, hasProductionFolder } from "@/lib/drive-folder-link";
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
      tagline="Upload photos and short videos to your Photo Library."
      // Step 2 of Start Here: opens once My Brand is done. It must never wait
      // on photos, since this is the page where photos get uploaded.
      needs="brand"
    >
      {({ agentId, agentEmail, isAdmin }) => (
        <MediaDestinations key={agentId} agentId={agentId} agentEmail={agentEmail} isAdmin={isAdmin} production={production} />
      )}
    </AgentScopedPage>
  );
}

function MediaDestinations({ agentId, agentEmail, isAdmin, production }: {
  agentId: string; agentEmail: string | null; isAdmin: boolean; production: boolean;
}) {
  const [folderId, setFolderId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    listAgentDriveMedia({ data: { agentId, folderOnly: true } })
      .then((result) => { if (!cancelled) { setFolderId(result.folderId); setLoaded(true); } })
      .catch(() => { if (!cancelled) { setError("Could not check your production folder. Please reload to try again."); setLoaded(true); } });
    return () => { cancelled = true; };
  }, [agentId]);

  const hasFolder = hasProductionFolder(folderId);
  return (
    <div className="mt-5 space-y-5">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {production && !loaded ? <p className="text-sm text-muted-foreground">Loading upload options…</p> :
        production && (hasFolder || isAdmin) ? (
          <DriveTab agentId={agentId} agentEmail={agentEmail} isAdmin={isAdmin} onFolderChanged={setFolderId} />
        ) : (
          <>
            {hasFolder && folderId && (
              <a href={driveFolderUrl(folderId) ?? undefined} target="_blank" rel="noopener noreferrer"
                className="inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">
                Long-form Production — Open Google Drive ↗
              </a>
            )}
            <MediaTab agentId={agentId} isAdmin={isAdmin} />
          </>
        )}
    </div>
  );
}
