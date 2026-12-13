
- Editor music moods come from src/lib/music-samples.ts, each with a ready-made sample under src/assets/music; a mood needs both. Samples are made at full volume and the player applies the Volume slider. Why: an on-demand preview is a full render and takes about 20 seconds.
- Deleting generated content releases its media through releaseMediaOfDeletedPosts (rule in src/lib/media-release.ts); any new delete path must call it. Why: a deleted run must never leave photos locked as used.

<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Admin-only data tables (agent_chat_messages, content_calendar_months, content_calendar_items, agent_drive_used_files) have RLS enabled with no policies (deny-by-default); all access goes through the service-role client in src/lib/marketing.ts. Do not add anon/authenticated policies or browser-side queries without revisiting this.
- Sweet Assist SSO lives at /api/public/sso/exchange: it verifies HMAC on the raw body, then checks nonce and rate limits in RLS-locked tables (sso_nonces, sso_rate_limits), looks up users through the service-role-only sso_find_auth_user() and returns a generateLink magic link. Why: it is a public route, so it must authenticate the caller itself and must never create users.
- Sweet Assist draft sender: src/lib/sweet-assist-draft.functions.ts takes only a post id; owner email, subject and body are derived server-side and signed with HMAC. Why: browser input must never pick the recipient or content.
- Carousel rescan reuses the underlying generation helper, never another server function; replacements update the existing post and preserve its metadata so edits do not consume a new quota slot or lose calendar placement.
- Banners (YouTube, Facebook, LinkedIn) are drawn in the browser by src/lib/brand-banner-render.ts; the image model paints background art only and never text, logos or people. Add a size by adding a format entry there. Why: a prompt cannot guarantee edge margins, light/dark or logo placement; pixel math can.
- Every direct Claude request sends `thinking: CLAUDE_NO_PRETHINKING` from src/lib/claude-options.ts, and callClaude never resumes a cut-off reply with an assistant turn. Why: the model spends max_tokens on thinking first and rejects assistant prefill, which silently emptied posts, emails, captions and carousels.
