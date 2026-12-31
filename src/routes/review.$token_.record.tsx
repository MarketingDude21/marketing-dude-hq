// The teleprompter for clients on their review link. Nobody is signed in
// here: the review token in the address is what names the client, exactly as
// on the review page itself.
import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { RecordFlow } from "@/components/teleprompter/RecordFlow";
import { reviewLinkRecordApi } from "@/components/teleprompter/record-api";

export const Route = createFileRoute("/review/$token_/record")({
  validateSearch: (search: Record<string, unknown>): { post?: string } => ({
    ...(typeof search["post"] === "string" ? { post: search["post"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Record a Video — Your Marketing Dude" },
      { name: "description", content: "Read your script from a phone teleprompter and send it to our video editor." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Record a Video — Your Marketing Dude" },
      { property: "og:description", content: "Read your script from a phone teleprompter and send it to our video editor." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PublicRecordPage,
});

function PublicRecordPage() {
  const { token } = Route.useParams();
  const { post } = Route.useSearch();
  const navigate = Route.useNavigate();
  const api = useMemo(() => reviewLinkRecordApi(token), [token]);
  return (
    <div className="min-h-screen w-full bg-background px-4 py-6 text-foreground sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <h1 className="font-display text-xl font-semibold">Record a video</h1>
        <p className="mt-1 text-sm text-muted-foreground">Pick a script, record it, and send it to our editor.</p>
        <RecordFlow
          api={api}
          postId={post ?? null}
          onPick={(id) => void navigate({ to: ".", search: id ? { post: id } : {} })}
          onDone={() => void navigate({ to: "/review/$token", params: { token } })}
          exit={
            <Link to="/review/$token" params={{ token }} className="text-sm font-semibold text-primary hover:underline">
              ← Back to your content
            </Link>
          }
        />
      </div>
    </div>
  );
}
