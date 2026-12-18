
- Music moods use music-samples.ts and a full-length music-library/ track. Render resolves mood names server-side, not browser URLs. Why: preview and delivered music must match.
- Text centers use percent and overlay-render-position.ts (up positive); preview/photo/render use Montserrat ExtraBold at 6.5% frame width. Why: consistent output.
- New or auto-placed text blocks go through src/lib/overlay-layout.ts (stackBlocks, placeNewBlock); never give a block a fixed default spot. Why: blocks must never start on top of each other.
- On-screen text lines are cleaned by cleanOverlayLine, which keeps apostrophes via src/lib/overlay-text.ts. Why: stripping every quote mark produced "theyve" and "Im" on finished videos.
- An agent's editor look lives in agents.metadata.editor_look, validated by src/lib/editor-look.ts.
- Text styles use overlay-styles.ts everywhere; outlines use shifted flat text copies, never CSS stroke/shadow. Why: renderer ignores those CSS effects.
- reel_render_jobs is RLS-locked. Only settleRenderJob saves/attaches outputs read from the render service, via progress/watch/callback (per-render token). Never fetch browser output URLs. Why: safe saving after leaving the page.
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
- /api/public/sso/exchange verifies raw-body HMAC, locked nonce/rate tables, and service-only sso_find_auth_user(); returns generateLink, never creates users. Why: public caller authentication.
- Sweet Assist draft sender: src/lib/sweet-assist-draft.functions.ts takes only a post id; owner email, subject and body are derived server-side and signed with HMAC. Why: browser input must never pick the recipient or content. Saved email cards share SendToSweetAssistButton, with success only on confirmed creation and no automatic retries to avoid duplicate drafts.
- Carousel rescan reuses the underlying generation helper, never another server function; replacements update the existing post and preserve its metadata so edits do not consume a new quota slot or lose calendar placement.
- Banners are drawn in the browser by src/lib/brand-banner-render.ts (one format entry per size); the image model paints background art only. Why: pixel math guarantees margins, light/dark and logo placement.
- Client-facing writing (captions, rewrites, emails, scripts) uses writeText in caption-writer.server.ts (ChatGPT); Claude only for Voice DNA, bios, database clean-up.
- Direct Claude calls use CLAUDE_NO_PRETHINKING (claude-options.ts); callClaude never resumes with assistant prefill. Why: avoids empty output and rejected prefill.
- Carousel slides are composed through compositeTextOnPhoto with `{ aspect: CAROUSEL_ASPECT }` from src/lib/carousel-frame.ts at every build, edit and rescan site. Why: a slide in the photo's own shape was cropped by the 4:5 tile, so its text looked cut off.
- Monthly email audience and the craft and sign-off rules every email prompt appends live in src/lib/monthly-emails.ts (monthlyEmailAudience, emailCraftRules). Why: every email writer must follow the same owner rules.
- Email photos use emailPhotos in marketing.ts, email-photo-plan.ts and photosByLine; web picks pass shopOrStockPhoto. Why: consistent placement, no shop/stock images.
- Content Creator offers all four email types to every profession (contentCreatorEmailRole); only the monthly run uses monthlyEmailAudience.
- Local Letter photos: local-letter-photos.server.ts (Commons first, Firecrawl fallback); keep credit, license and rights warnings everywhere they show.
- The email "Local Photos" picker (src/components/LocalPhotoSearch.tsx) searches through searchLocalPhotos and saves through normalizePickedPhoto; the server decides whether reuse rights are verified. Why: a browser-supplied "free to use" flag must not be trusted.
- Rescan on a post or reel writes words only, through rescanPostUpdate and rescanAvoidNote in src/lib/rescan-concept.ts; it never changes the attached photo or video, and it passes the rejected caption and on-screen text to the writer. Why: rescan means "same media, different concept".

- Review emails use photosByLine + EmailInlinePhoto.
- Content Creator scans pass the picks from CreatorMediaPicker as onlyFileIds (server narrows with chosenOnly, src/lib/creator-media.ts). Why: scan exactly what the agent picked.
- Start Here content locks use stepsStillNeeded (src/lib/onboarding-steps.ts); database access is always independent, including home shortcuts. Why: clients work on contacts from day one while completing the three content steps.

- Scope public media by token to prevent leaks.

- Monthly post/Reel/carousel counts: scaledMonthlyTargets (monthly-media-plan.ts).

- SOI review membership uses PRIMARY_REVIEW_LISTS/isPrimaryReviewSurvivor; Full Contact preview/export share fetchReviewedContacts, and combined preview/export share fetchFinalMarketableContacts. Why: kept contacts and counts must agree across every path.
- Missing-mailing-address count, download and Append Data matching use hasMailingAddress, buildMissingAddressCsv, phoneMatchKey and emailMatchKey (src/lib/soi-review.ts) over fetchFinalMarketableContacts. Why: the list sent out, the count shown and the merge back must agree.
- Photo Reel timing uses reel-photo-timing.ts everywhere. Why: preview and delivered video must match.
- Carousel replacement uses carouselConceptInput/carouselReplacementInput and replaceCarouselMetadata; selected source IDs are agent-owned photos and all slides change in one save. Why: whole-carousel rescans preserve calendar placement and cannot silently overwrite a changed slide count.
- Reel frames use reelOutputSize (reel-output-size.ts): video service caps at 1080p.
- Reel vs post: isReelPost (reel-kind.ts), by how it was made, never its current media.
- Caption work reminders come from src/lib/real-estate-tie-ins.ts (angle list, per-client rotation, recent captions via loadTieInPlan); never write an open-ended "work in a nod" prompt. Why: unguided, every post lands on the same tie-in.
