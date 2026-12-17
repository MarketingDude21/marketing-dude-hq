import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { sendEmailToSweetAssist } from "@/lib/sweet-assist-draft.functions";

const messages = {
  ok: "Draft created in Sweet Assist. Open Video Email → Drafts. This has not been sent to your contacts.",
  not_enabled: "Video Email is not enabled on this Sweet Assist account.",
  not_found: "No Sweet Assist account was found for this agent’s email.",
  failed: "Sweet Assist did not confirm a draft. Check Video Email → Drafts before trying again. Your email is still saved here.",
} as const;

export function SendToSweetAssistButton({ postId }: { postId: string }) {
  const send = useServerFn(sendEmailToSweetAssist);
  const mutation = useMutation({ mutationFn: () => send({ data: { postId } }), retry: false });
  const result = mutation.data?.result;
  return (
    <div className="mt-3 rounded-2xl border border-primary/30 bg-primary/5 p-3">
      <button
        type="button"
        onClick={() => mutation.mutate()}
        disabled={mutation.isPending || result === "ok"}
        className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {mutation.isPending ? "Creating Sweet Assist draft…" : result === "ok" ? "Draft created in Sweet Assist" : "Send to Sweet Assist"}
      </button>
      <p className="mt-2 text-xs text-muted-foreground">Copies the saved subject and email text to Sweet Assist as a draft. Save any edits first; nothing is emailed to your contacts.</p>
      {!mutation.isPending && (result || mutation.isError) && (
        <p role="status" className={`mt-2 text-sm ${result === "ok" ? "text-primary" : "text-destructive"}`}>
          {result ? mutation.data?.message ?? messages[result] : messages.failed}
        </p>
      )}
    </div>
  );
}