
- Editor music moods come from src/lib/music-samples.ts; each mood has one full-length track in the public media bucket under music-library/, played by the editor and used as-is by the final render (the server resolves the track from the mood name, never from a browser-supplied URL). A mood needs both the entry and the file. Why: composing music on demand takes about 20 seconds and the preview must be the delivered track.
- On-screen text position: the editor stores each block's center in percent; the render converts it only through src/lib/overlay-render-position.ts (center anchor, up is positive). Preview, saved photo and render all use Montserrat ExtraBold at 6.5% of frame width. Why: any other mapping or font makes the finished video differ from the preview.
- New or auto-placed text blocks go through src/lib/overlay-layout.ts (stackBlocks, placeNewBlock); never give a block a fixed default spot. Why: blocks must never start on top of each other.
- On-screen text lines are cleaned by cleanOverlayLine, which keeps apostrophes via src/lib/overlay-text.ts. Why: stripping every quote mark produced "theyve" and "Im" on finished videos.
- An agent's editor look lives in agents.metadata.editor_look, validated by src/lib/editor-look.ts.
- On-screen text styles (colors, box, outline) come only from src/lib/overlay-styles.ts; preview, saved photo and render all read it. An outline or halo is drawn as shifted flat copies of the text, never a CSS stroke or shadow. Why: the video renderer's HTML text ignores text-shadow and text-stroke, so those showed in the preview but not in the video.
- A video render is a row in reel_render_jobs (RLS on, no policies); only settleRenderJob in src/lib/reel-render.server.ts saves the file and attaches it to its post, reading the result from the render service itself. It is called by the editor's progress check, the page watcher and /api/public/shotstack/callback (per-render token). Why: the browser used to do the saving, so leaving the page lost the video; a browser-supplied output URL must never be fetched.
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
- Carousel slides are composed through compositeTextOnPhoto with `{ aspect: CAROUSEL_ASPECT }` from src/lib/carousel-frame.ts at every build, edit and rescan site. Why: a slide in the photo's own shape was cropped by the 4:5 tile, so its text looked cut off.
- Which professions get the four monthly emails, and the craft and gratitude sign-off rules every email prompt appends, live in src/lib/monthly-emails.ts (monthlyEmailAudience, emailCraftRules); the monthly run and Content Creator both read them. Why: the owner sets these rules once and every email writer must follow the same ones.
- Every email writer gets its photos from emailPhotos in src/lib/marketing.ts (plan in src/lib/email-photo-plan.ts, previews place them with photosByLine; web picks must pass shopOrStockPhoto). Why: one planner keeps photos and placement consistent and keeps shop or stock images out.
- Content Creator offers all four email types to every profession (contentCreatorEmailRole); only the monthly run uses monthlyEmailAudience.
- Local Letter photos use local-letter-photos.server.ts for Commons-first, Firecrawl web fallback searches; retain source, author, license and unverified-rights warnings in previews, review links and exports. Monthly and one-off emails share the helper so their sourcing rules cannot drift.
- The email photo picker's "Local Photos" tab (src/components/LocalPhotoSearch.tsx, used by the workspace and the review link) searches through searchLocalPhotos and saves through normalizePickedPhoto; the server, never the browser, decides whether a picked photo's reuse rights are verified. Why: it replaced the Unsplash stock search, and a browser-supplied "free to use" flag must not be trusted.
- Rescan on a post or reel writes words only, through rescanPostUpdate and rescanAvoidNote in src/lib/rescan-concept.ts; it never changes the attached photo or video, and it passes the rejected caption and on-screen text to the writer. Why: rescan means "same media, different concept".

- Review emails use photosByLine + EmailInlinePhoto. Why: match workspace placement and credits.
- Content Creator scans go through CreatorMediaPicker (src/components) and pass the picks as onlyFileIds, narrowed on the server by chosenOnly in src/lib/creator-media.ts. Why: a one-off scan must use exactly what the agent picked, never an automatic batch.
