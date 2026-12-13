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
- [ ] Editor UX improvements — waiting on Mike to pick from the suggested list
