# Roadmap

- [x] Build unified auth + dashboard shell for Your Marketing Dude (login/signup, Home, Build My Database, My Voice DNA, Monthly Marketing, Account)
- [x] Auth: email/password with Lovable Cloud
- [x] yourmarketingdude.com forwards here — login is the entry point; no marketing site needed
- [x] Modules: embed all 3 live tools in the same window
- [x] SOI Builder native integration at src/lib/soi-builder.ts (email identity bridge, team/client access, uploads, process, review flags, export)
- [x] Sweet Assist SSO endpoint POST /api/public/sso/exchange (HMAC, nonce, rate limits, magic link) — test on preview only with test accounts, do not publish
- [x] Banners: enforce edge margin, light/dark and logo-on-every-banner rules for YouTube + Facebook; verify by generating and downloading each as a user
- [x] Banners: add LinkedIn banner (same rules)
- [x] Reset the QA test account (qaqctest@mailinator.com) after banner testing
- [x] Monthly run: always build 2 carousels (pick the 2 best photos), per Mike 2026-12-13
- [x] Monthly run: send the Market Update email every month (was quarterly), per Mike 2026-12-13
- [x] Editor: music moods play a ready-made sample instantly (was ~18s per preview), per Mike 2026-12-13
- [x] Deleting content frees the photos it used, even when it had been approved, per Mike 2026-12-13

- [x] Editor 1: one-tap "Make it for me"
- [x] Editor 2: stop text blocks overlapping (stack + snap guides)
- [x] Editor 3: keep apostrophes in on-screen text
- [x] Editor 4: finished video uses the same track as the sample
- [x] Editor 5: clear progress with steps and time estimate while finishing
- [x] Editor 6: phone-first layout
- [x] Editor 7: undo + apply style to every clip
- [x] Editor 8: save a look per agent
- [x] Editor: Outline style shows in the finished video (was plain white)
- [x] Editor: Black text style, picked automatically on very light photos
- [x] Editor: a finishing video is saved and put on its post even when the page is closed

- [x] Carousel: slide text stays inside the slide (slides built at 4:5), and slide edits work, per Mike 2026-12-13
- [x] Email cards: make the edit button visible (was hidden under "Feedback"); original: add a way to edit the email text, per Mike 2026-12-13
- [x] Carousel slide editor: live preview when the style or text changes, per Mike 2026-12-13

- [x] Emails: gratitude sign-off, festive holiday emails, varied subject lines (Mike 2026-12-13)
- [x] Emails: monthly emails for realtors and lenders only
- [x] Rename "Individual Content" to "Content Creator" everywhere
- [x] Content Creator: email offers the 4 templates + Custom (type or talk)
- [x] Local newsletter: free-to-use photos first, cited web-photo backup; preserve credits and flag unverified reuse rights
- [x] Check every generator reads the whole My Brand profile and learned feedback; report gaps + suggestions
- [x] Rescan on a post or reel keeps the same photo or video and only writes a new concept (caption and on-screen text); it must never swap the media
- [x] Email photo picker: Stock Photos (Unsplash) replaced by Local Photos search, free first, web as backup
- [x] Email Local Photos: select several photos and add them in one go (Mike 2026-12-13)
- [x] Emails pull up to 3 photos automatically, placed where an email copywriter would put them; all four monthly emails and Content Creator emails (Mike 2026-12-13)
- [x] Content Creator > Email must list the four email types plus "choose your own"; Mike doesn't see them (2026-12-13). Everything the monthly run makes must also be creatable one at a time in Content Creator under its category.
- [x] Review link: draw email photos inside the email text where they belong; keep photo management below the email (checked with three test attachments in the browser).
- [x] Content Creator: Scan my photos and Reels start by picking the photo or video from the Media Library (no random scans); Idea Factory moved to the last tab (Mike 2026-12-13)

- [x] Public client photo library: main-library card controls for notes, used/active, downloads and confirmed delete; browser checked upload, persistence, phone layout and invalid links; ownership rules tested.

- [x] Monthly video scripts: add Local Development Update as template #2.
- [x] Monthly video scripts: 2 educational (#1), 1 local community (#2), 1 national news (#3); preserve manual extras; 8 rule tests and full 122-test suite passed. Full live generation not retested.

- [x] Check Alex Tuccio’s monthly categories against the 8/4/2 baseline: found 1 photo post, 4 baseline photo Reels, 2 carousels and shared-calendar extras; only 7 photos and no videos. Show baseline separately. His saved month was cleared during checks, not by this work.
- [x] Audit monthly generator quota/classification paths; fix repeat Reel overfill and incomplete photo top-ups, with regression tests and desktop/phone baseline checks. A full AI generation run was not performed.

- [x] Small libraries: cut posts, Reels and carousels in proportion (7 photos = 4/2/1) instead of Reels and carousels taking everything (Mike 2026-12-15). Rule tests pass; live run on Alex pending his answer.
- [x] Alex Tuccio December: rebalanced from 1 post / 4 Reels / 2 carousels to 4/2/1 (Mike approved 2026-12-15); converted two existing photo Reels and one carousel without replacing their photos or writing. Signed-in browser and saved-row checks passed.
- [x] Monthly generator: traced Alex's missing posts to the old run building 2 carousels and 4 photo Reels first, leaving only 1 of 7 photos for a regular post. The proportional-target fix now reserves 4/2/1; four pre-written Canva Reels remain separate shared-calendar extras.
- [ ] Should emails and video scripts also be cut for a small library? (no decision yet; kept at 4 and 4 for now)
- [x] Database review: obvious ordered buttons; Non-qualified before Final Combined List; auxiliary lists only on Export; Append unchanged.
- [x] Final export: all kept review buckets included; Incomplete/Non-qualified in Marketable; Pamala’s 347-contact CSV matches preview, includes 4 kept Incomplete and 33 kept Non-qualified; phone layout and 146 tests pass.
- [x] Append Data: three-step missing-mailing-address round trip; appended lists merged into the final database (Mike 2026-12-15)
- [ ] Append Data: test a real returned data-company file end to end (needs a returned file from Mike)
- [x] Carousel: chosen main-photo replacement wired through whole-carousel generation/save; selection browser-tested and metadata rules tested. Full AI rebuild/save not exercised on client content.
- [x] Photo Reels: five-second default/minimum shared with render service; browser verified extending to seven seconds, new clips and apply-all. Finished video not rendered during checks.
- [x] Start Here: three content steps plus separate day-one Build Your Database; removed page/home onboarding locks. Desktop/phone navigation and day-one rule tests passed.
- [x] Restore Sweet Assist draft action on saved monthly and Content Creator email cards; browser verified visibility and safe failure feedback. Signed payload/status tests pass; live Sweet Assist draft creation not exercised.
- [x] Diagnose Pamala’s Sweet Assist draft failure; confirmed Sweet Assist reports account not found. Show the matched email and distinguish connection failures from missing accounts.
- [x] Complete Pamala’s Sweet Assist draft handoff: updated saved destination to app.sweetassist.com with Mike’s approval; existing signing key worked. Browser sent one saved December email and Sweet Assist returned 201 confirming draft creation, not a campaign send. Publish YMD to deploy the updated connection.
- [x] Add manual 30-day challenge access control: new challenge accounts expire after 30 days; all 36 existing clients remain complimentary active; active plans and Sweet Assist stay unlocked. Exact-boundary tests pass.
- [x] Add Account controls for client plan/start-date management plus expired-client lock screen; browser verified new challenge, expiry, DIY reactivation, Sweet Assist and admin paths. Direct server actions refuse expired clients and clients cannot edit billing fields; all 195 tests pass.

- [x] Connected existing Stripe; live customer/subscription reads verified. New clients checked on sign-in/protected actions; existing clients and Sweet Assist exempt.
- [x] Verified live new-client challenge and expired-client lockout, protected-action refusal and self-exemption denial; 220 tests pass, including payment failure/reactivation and outage handling. Publish to deploy; no real customer subscription canceled during testing.

- [x] Writing moves from Claude to ChatGPT: captions, Reel text, carousels, feedback rewrites, emails and video scripts, per Mike 2026-12-18 (Voice DNA profile, bios and database clean-up still use Claude)
- [x] Whole saved interview, word for word, goes into every writing request; edits remembered with the draft they replaced; caption length follows the person (Mike 2026-12-22). Tested on one client's real interview; no full month run.
- [ ] 19 of 37 profiles have no saved interview answers (12 of them have a profile only): Mike to decide whether they redo the interview.

- [x] Remove fixed caption sentence limits across writing and rewrites; preserve real storytelling and saved content.
- [x] Apply clean, humble, client-respectful writing and inclusive holiday defaults; all 249 tests and three synthetic ChatGPT samples passed, no client records changed.

- [x] One rulebook in a clear order (owner rules, their own words, purpose, light style); duplicate and conflicting instructions removed (Mike 2026-12-22)
- [x] Removed the old "1-3 sentences max" line from 13 saved voice profiles; originals kept as backup
- [x] Monthly photo posts get their purpose before writing: 1 thank-you, 2 local when photos support it, rest work/personal; confirmed place names allowed
- [x] Before-and-after test on 8 of Mike's own photos saved to Files. A full monthly run through the app was not exercised.
- [ ] Later: story bank and best openings (from Mike's memory-systems document)
- [x] Verified Upload-Post's per-post Instagram/Facebook metrics; saved them on published posts and added them to admin and client calendar cards. Live client and signed-in admin checks passed with real Instagram and Facebook results; automatic refresh is daily plus manual on demand.

- [x] Monthly strategy (Mike's prompt, 2026-12-22): 8 photo posts planned together (2 expertise, 2 gratitude, 1 personal, 1 community, 1 referral, 1 creative), 4 Reels and 2 carousels with their own jobs, shared month plan and three months of history shown to every writer. Extra scans, rescans and Content Creator let the AI decide. Saved content untouched. Sampled on Mike's photos; a full month through the app not run.
- [ ] Strategy prompt, not built yet: recommended publishing order across the 14 pieces; turning post performance into writing guidance; suggested Voice DNA updates from repeated edits; category label on each card.

- [x] Make post stats prominent directly beneath published post titles on both calendars; real metrics checked on admin/client views and phone layout, with seven performance tests passing.

- [x] Upload screen: separate social media uploads and Long-form Production — Video Editing; prominent admin Drive-folder link setup, same folder on calendar. Desktop/phone checked on Steve Ray’s existing folder; invalid-link protection and four tests pass. No client folders or content changed; saving a new real folder was not exercised.

- [x] Database review wizard: prominent remove/keep instructions, mandatory switch explanation before opt-in lists, and next/back controls. Signed-in desktop/phone flow checked without changing any contact selections.
- [x] Cost and usage audit for Mike: plan price, monthly credit burn, client counts, and 30-day traffic pulled from the plan record, credit ledger, database, and app analytics.

- [x] Incomplete rule (Mike 2026-12-29): real first + last name with a phone and/or email goes to Incomplete instead of Non-qualified; labels like "buyer"/"seller" are not names. Firas Goryoka re-sorted (784 moved). Other clients' existing lists not re-sorted; label detection is a word list, so one-word business names can slip through.

- [x] Upload column reader (Mike 2026-12-29): any header naming is read into the standard columns, several columns can feed one field, unlabelled columns are recognized by contents or AI, leftovers go to Notes, and a "How we read this file" panel lets a column be re-assigned. Looked-up addresses fill only when the name matches. Checked with a made-up file on Test Client; the AI backup reader was not exercised.
- [ ] Open, Mike to decide: on the Goryoka matched file only 42 of 697 looked-up addresses pass the name check (110 contacts have no last name); whether first-name-only matches or an address alone should count.

- [x] Database list rules (Mike 2026-12-29): Most Complete / Email List / Incomplete (phone only) / Non-qualified rules applied after every sort, junk check on every list, notes cleaned out of names, Email list and Direct mail list downloads on the finish screen. Firas Goryoka re-sorted (backup saved in Files' private folder); finish screen and direct mail download checked on his database. Other clients not re-sorted; a full upload-and-sort through the app was not run.

- [x] Realtor/lender idea bank: 12 reviewed archive ideas stored privately and connected to new captions, professional Reels and carousels. Explicit subject phrases checked against recent captions; personal/community/gratitude pieces and saved client content untouched. Initial reviewed bank only, not a full archive import or live Drive sync.
- [x] Pair the monthly baseline with each client’s verbatim interview, not the archive’s writing voice. Selection/prompt tests and three unsaved synthetic ChatGPT captions checked; signed-in content page opens. A full client month was not generated during testing.

- [x] Full archive import (Mike 2026-12-30): all 265 documents in both Drive folders read; 469 pieces found, 83 prompt/instruction sheets left out, duplicates merged into 165 new ideas (177 with the first 12). Each idea carries its months, source and a lender version. Expertise, referral and community posts and professional Reels draw from it; seasonal ideas only in their months; ideas needing local or current facts (12) are stored but never offered. Gratitude, personal and holiday ideas (43) are stored, not used by the writer. Selection checked on the real bank for three sample clients; no client month was generated.

- [x] Monthly run must produce for every account: shared library reading, second tries and stand-ins, a top-up round, a run record (Mike 2026-12-29)
- [x] Full month end to end on synthetic lender, realtor and attorney profiles; existing clients unchanged.

## Trial-critical review (December 30)
- [x] New trial account: landing, interview, brand uploads, media upload, database day-one access.
- [x] Monthly account-type consistency and seasonal month reading; regression tests.
- [x] Lender whole-month run: 8 posts / 4 Reels / 2 carousels / 4 emails / 4 scripts.
- [x] Attorney and realtor full 8/4/2 runs; realtor top-up preserves earlier emails/scripts; test-only content.
- [x] Saved edit/approve/delete, text/Word exports and mobile anonymous review verified; 332 tests passed. No live social publishing, billing changes or Sweet Assist draft sent.
- [x] Production upload: folder-only destination, clear Drive storage instructions; Steve Ray's unchanged folder link verified on desktop/phone. No Drive upload or permissions changes performed.
- [x] Steve Ray production page (Dec 31): confirm no old images show, only a button to his "Videos" Drive folder; tell Mike which link to share.

## Video Dude (draft: phone teleprompter)
- [x] Teleprompter record, resumable upload, order, team Orders page and "Your videos" on the review link (checked in the browser)
- [x] "Video Creator" menu item on desktop and phone tiles, opening "Video Dude" at /video
- [x] Video Dude: scripts with Record, new script writer, orders with status, approved finished videos
- [x] Video script tab moved out of Content Creator; Video Scripts list moved out of the monthly content list
- [ ] Editor notification email: waits on an email service being chosen (hook: notifyEditorOfNewOrder)
- [ ] Automatic deletion of raw takes after 90 days: not built, by request
- [ ] Check the teleprompter on a real iPhone and Android phone (only desktop Chromium with a simulated camera was tested)
