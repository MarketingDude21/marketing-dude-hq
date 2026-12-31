// Signed-in entry to the phone teleprompter: pick one of the client's video
// scripts, record it, and send the takes to the editor.
import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { RecordFlow } from "@/components/teleprompter/RecordFlow";
import { signedInRecordApi } from "@/components/teleprompter/record-api";
import { AgentScopedPage } from "@/routes/marketing";

export const Route = createFileRoute("/record")({
  validateSearch: (search: Record<string, unknown>): { post?: string } => ({
    ...(typeof search["post"] === "string" ? { post: search["post"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Record a Video — Your Marketing Dude" },
      { name: "description", content: "Read your script from a phone teleprompter, record it, and send it to our video editor." },
      { property: "og:title", content: "Record a Video — Your Marketing Dude" },
      { property: "og:description", content: "Read your script from a phone teleprompter, record it, and send it to our video editor." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RecordPage,
});

function Flow({ agentId }: { agentId: string }) {
  const { post } = Route.useSearch();
  const navigate = Route.useNavigate();
  const api = useMemo(() => signedInRecordApi(agentId), [agentId]);
  return (
    <RecordFlow
      api={api}
      postId={post ?? null}
      onPick={(id) => void navigate({ to: ".", search: id ? { post: id } : {} })}
      onDone={() => void navigate({ to: "/video" })}
      exit={
        <Link to="/video" className="text-sm font-semibold text-primary hover:underline">
          ← Back to Video Dude
        </Link>
      }
    />
  );
}

function RecordPage() {
  return (
    <AgentScopedPage title="Record a Video" tagline="Pick a script, record it, and send it to our editor." needs="brand">
      {({ agentId }) => <Flow key={agentId} agentId={agentId} />}
    </AgentScopedPage>
  );
}
