# Ethio One Service Readiness

This checklist reflects the current repository and the production `platform_modules` registry. The live registry contains **20 service modules**, all with status `planned`. The public homepage currently shows **21 service concepts**; `Ethio Service` is an additional concept tile and is not yet a registered production module. A visible service tile or a mounted API router does not by itself mean a service is production-ready.

## Shared platform foundation

| Area | Current state | Remaining work |
|---|---|---|
| Ethio ID account | Email-or-phone registration, channel OTP, sign-in, refresh sessions, sign-out, email/SMS recovery, and authenticated secondary-contact verification are implemented; web/mobile clients are wired | Full end-to-end production tests, provider delivery validation, recovery abuse monitoring, and a controlled auth enablement review |
| User profile | Profile, roles and notifications APIs exist | Complete profile editing, avatar workflow and multilingual validation |
| Identity verification | Ethio ID account identifiers are generated; a privacy-safe verification request/review flow is available | Complete operational review workflow; never treat contact OTP as identity verification or imply government recognition |
| Subscription foundation | Free, Premium and Pro plan records and subscription/payment tables exist; read-only plans and current-account endpoints exist | Configure entitlements, payment-provider verification, subscription lifecycle and UI; Premium/Pro remain drafts |
| Service access | Registry contains 20 modules; all are still `planned` | Define explicit module release status and server-side access checks before enabling a service |
| Wallet and payments | Read-only `/api/v1/wallet/summary` bridge and protected read-only `finance.html` dashboard are implemented on the feature branch; production wallet and withdrawal flows remain disabled | Review and test the read-only bridge and finance dashboard; then implement a dedicated immutable wallet ledger, safe withdrawal reservation, provider callbacks, reconciliation, refunds and finance audit controls |

## Service registry

The production registry currently reports all 20 services as `planned`. API router status below is descriptive only; it is not a release approval.

| # | Service | Module key | API / implementation note | Registry status |
|---:|---|---|---|---|
| 1 | Ethio Social | `social` | Feed, posts, comments, reactions, follows, stories, community membership/moderation and community-scoped posts are implemented. Community post composer supports account-owned image/video uploads. Private messaging and call entry points lead to Ethio Chat. Channel publishing remains planned. | Planned until end-to-end release checks pass |
| 2 | Ethio Tube | `tube` | Dedicated authenticated API and web page added on PR #26: channel creation, feed, account-owned video publishing, likes, views, comments and subscriptions. Media upload uses the shared account media service. | Planned until staging upload/playback and moderation checks pass |
| 3 | Ethio Live | `live` | Dedicated authenticated LiveKit room API, migration 031 now applied, short-lived room-scoped tokens, host speaker management (maximum eight publishers including host), and mobile-first OM/AM/EN room UI. Activation still depends on server-side LiveKit credentials and real-device streaming QA. | Setup / device QA pending |
| 4 | Ethio Chat | `chat` | Dedicated authenticated API and web page added on PR #26. Reuses existing private one-to-one conversation/message records; adds isolated chat-group tables and endpoints. Supports text and account-owned media attachments. Calls, voice notes, typing/presence and read-state UX still require implementation/verification. | Planned until end-to-end release checks pass |
| 5 | Ethio Market | `market` | No dedicated service API router verified | Planned |
| 6 | Ethio News | `news` | No dedicated service API router verified | Planned |
| 7 | Ethio Learning | `learning` | No dedicated service API router verified | Planned |
| 8 | Ethio Technology | `technology` | No dedicated service API router verified | Planned |
| 9 | Ethio Wallet | `wallet` | Payment and wallet release not enabled | Planned |
| 10 | Ethio Travel | `travel` | No dedicated service API router verified | Planned |
| 11 | Ethio Assistant | `assistant` | No dedicated service API router verified | Planned |
| 12 | Ethio Jobs | `jobs` | No dedicated service API router verified | Planned |
| 13 | Ethio Access | `access` | No dedicated service API router verified | Planned |
| 14 | Ethio Studio | `studio` | No dedicated service API router verified | Planned |
| 15 | Ethio Religio | `religio` | No dedicated service API router verified | Planned |
| 16 | Ethio Earn | `earn` | Web page and API router exist; task catalog and review/funding flows exist. Live database currently has zero campaigns. Withdrawals remain disabled. | Planned |
| 17 | Ethio Email | `email` | No dedicated service API router verified | Planned |
| 18 | Ethio Sport | `sport` | No dedicated service API router verified | Planned |
| 19 | Ethio Cafe | `cafe` | No dedicated service API router verified | Planned |
| 20 | Ethio Lottery | `lottery` | API router exists; public ticket sales, payments, draws and payouts remain release-locked pending required approvals | Planned |

## Ethio Earn task catalog

Ethio Earn supports these task categories in its database and API contract:

- Data labeling / AI, transcription, translation, surveys and research
- Data entry, content review, QA testing, design and audio/video work
- Local data collection, business listings and map verification
- Product photography and product descriptions
- Social media tasks, document digitization and voice recording
- Customer support, app testing and other approved task types

Only genuine, clearly described work may be published. Tasks must not require workers to pay an unlock fee, provide passwords/OTPs, create fake engagement, leave fabricated reviews, or disclose sensitive identity or financial information as task proof.

Current production database check: Earn campaign count is zero. This means there are no live Ethio Earn tasks to complete at this time; do not create fake/demo campaigns to make the marketplace look populated. Sponsor funding and moderation must both be verified before a campaign is published. The existing 10% platform fee remains disclosed in the sponsor budget calculation. Payouts stay disabled until the payment route, security configuration, reconciliation and operational controls are tested.

External work-platform links are informational only. Their availability, eligibility and payment methods in Ethiopia must not be guaranteed by Ethio One.

## Release order

1. Finish and verify the shared account and Ethio ID foundation.
2. Define the Free/Premium/Pro entitlement matrix without changing current service availability.
3. Implement each service end-to-end: database model, API, authorization, mobile/web experience, localization, moderation/safety where relevant, and automated tests.
4. Implement wallet/payment only after the provider and compliance requirements are confirmed.
5. Enable a module in the production registry only after its backend, client experience, security checks and tests pass.
6. Run full regression tests across website, Android and API before each production release.

## Release rule

Do not change a module from `planned` to `active` merely because its UI tile exists or its API router is mounted. Do not grant Premium/Pro access from a client-side flag. A paid entitlement must be backed by a provider-verified successful payment and an active subscription.


## Ethio Wallet implementation note

The feature branch currently adds a read-only summary endpoint that derives the display balance from existing Earn task and sponsor credit ledgers and subtracts paid and reserved payout amounts. It also adds a Finance Manager/Admin/Super Admin-only dashboard using the existing protected Earn finance summary and payout-list endpoints. It does not persist a duplicate wallet balance and does not enable withdrawal requests or Chapa transfers. The wallet module must remain `planned` until the complete security, provider, legal, operational and regression gates are passed.

## Payo Premium checkout implementation note

The Payo integration is implemented on the review branch only. It creates a pending subscription and payment transaction before requesting a hosted checkout URL, verifies the callback HMAC against the exact raw request body, matches the provider order ID, account ID and ETB amount, and activates a paid plan only after an approved callback. The checkout route is feature-flagged and requires a non-zero active ETB plan price. The webhook route is mounted before the JSON parser. Premium transactions do not write to Ethio Earn reward or payout ledgers.

Checkout concurrency is serialized by locking the member account row. A second checkout attempt is rejected while a recent pending order exists; abandoned pending Payo orders are marked failed after 15 minutes (the provider's documented checkout expiry is 10 minutes). This reduces duplicate orders and accidental double charges. It does not replace provider-side reconciliation or sandbox tests.

Release gates still required: run the latest CI after all commits, verify the exact callback/signature contract with Payo sandbox, test approved/rejected/duplicate/mismatched callbacks, confirm plan price and entitlement policy, review the PR, merge only with approval, deploy, verify the webhook endpoint, and only then register the callback URL with Payo. Do not enable PAYO_ENABLED or activate Premium pricing before those gates pass.


## Ethio Social data saver

- A shared `/social-data-saver.js` controller now applies the saved Data Saver and Autoplay preferences across the main feed, Clips, post detail, public profiles, saved posts, story viewer, story archive, and story highlight pages.
- When Data Saver is enabled, images are lazy-loaded with low fetch priority; videos use `preload=none`, autoplay is blocked, and currently playing videos are paused. When disabled, autoplay is restored only when the user's Autoplay preference allows it.
- This is client-side bandwidth control; it does not resize uploaded originals or replace server-side media optimization. Android network-usage and playback QA remains a release check.


## Ethio Social / Ethio Chat boundary

Ethio Social is the public-content and community layer: feed, posts, comments, reactions, sharing, follows, stories and community membership/moderation. Private conversations, group messages and audio/video call signaling belong only to Ethio Chat. The Social API returns HTTP 410 for legacy conversation, call and community-message endpoints and identifies Ethio Chat as the owning service. PR #26 adds the separate Ethio Chat API and page; Social navigation and message actions now open `/chat.html`, with person-to-person message shortcuts handing the selected account to Ethio Chat. Retired direct-message and call handlers have been removed from the Social API router; only the 410 service-boundary response remains. The retired inbox, private/group chat composer, call dialogs, WebRTC handlers, and direct-message shortcuts have been removed from `social.html`; the top-level Ethio Chat link remains. Live Rooms are not a Social feature and belong exclusively to Ethio Live. The stale Live Rooms teaser and translation entry have also been removed from staging/social.html, with a regression test covering both Social pages. Social no longer polls Chat call endpoints. The community UI uses the canonical API contract. Existing communities remain public by default. Private/invite-only communities use additive migration 030, public-only discovery, membership-only detail and post access, high-entropy invite codes stored as SHA-256 hashes, admin-only invite rotation, and transactional row locking to serialize visibility changes and joins. The production migration has been applied and verified; real two-account Android end-to-end testing remains pending. Existing database tables remain unchanged. Existing stored records are not deleted. Community membership and moderation remain in Social, but community chat is not part of Social. Broadcast Channels are implemented in Ethio Social (PR #102) with channel creation, follows, announcements, reactions, owner/admin roles, and archive controls.


### Ethio Social community content (PR #26)
- Added additive schema migration `022_ethio_social_community_posts.sql` for community-scoped posts and comments. Existing global `social_posts` and community membership data are unchanged.
- Added member-only API routes: `GET/POST /api/v1/social/communities/:id/posts`, `GET/POST /api/v1/social/communities/:communityId/posts/:postId/comments`, and author/admin/moderator removal.
- Community feed and discussion reads require active membership; posting requires membership; attachments must be previously registered to the signed-in account in `media_assets`.
- Community detail UI supports text, photo and video posts with account-owned uploads, plus member management and moderation controls. Community detail and posting labels are localized in Afaan Oromoo, Amharic and English; OM/AM/EN localization is implemented across the primary Social feed, profile, post, saved-post, clips, analytics, story, archive, draft and moderation pages; automated dictionary and inline-script checks are in place. Manual language review and Android device testing remain release checks.
- Added a privacy-aware trending hashtag endpoint and a Social sidebar widget. Trends aggregate only published public posts from public profiles, exclude accounts blocked by the signed-in viewer, and are limited to a 7-day default window.
- The For You feed now ranks eligible public/followed posts using freshness, followed-author relevance and engagement signals (likes, comments, shares and saves), with score-aware cursor pagination; Following remains chronological. Ranking weights require product tuning against real usage and abuse signals.
- Private/invite-only communities are implemented and deployed with public-only discovery, hashed high-entropy invite codes, admin rotation, private join checks and invite-link handoff. Migration `030_ethio_social_private_communities` is applied in production and verified: all three columns exist, the migration ledger entry is present, and all pre-existing communities remain public. Transactional row locking for visibility changes, invite rotation and joins is covered by PR #81 automated tests. Two-account Android end-to-end verification remains a release check.
- These are source-level implementation notes; production release still depends on CI, deployment, and real-account end-to-end verification.


## Ethio Live rooms (implementation branch)
- Live Rooms are an Ethio Live capability only; they are not surfaced as a Social feature and do not use Social APIs.
- The implementation adds authenticated room creation/discovery/join/leave/end, scoped short-lived LiveKit JWTs, host-only speaker management, and a maximum of eight active publishers (host included) plus listeners.
- The Ethio Live web page provides room discovery, host controls, participant role controls, microphone and camera toggles, and OM/AM/EN copy.
- Migration 031 (`live_rooms`, `live_room_members`) was applied and verified on the production Neon database on 2026-12-04. Ethio Live still requires LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET on the API service; credentials must never be placed in browser code. The current Render environment could not be independently confirmed from this audit.
- Real multi-device audio/video, browser permission, mobile network and LiveKit deployment QA remain release checks. The page explicitly reports when LiveKit is not configured.


## Polls & Quizzes implementation (PR #100)
- Social now has a dedicated Polls & Quizzes page linked from the Social navigation, replacing the Coming soon teaser.
- Authenticated users can create polls with 2–8 unique answer choices, single-choice or multi-choice voting, and quizzes with one correct answer.
- Voting is transactionally serialized per poll, duplicate choices are prevented, quiz answers stay hidden until the user votes or the quiz closes, and creators can close their own polls.
- Poll discovery respects profile visibility, blocked-user relationships, and active account status. OM/AM/EN page copy is included.
- Migration 032 was applied and verified on production Neon on 2026-12-04. Real two-account voting, quiz scoring, privacy and moderation checks remain release QA items.


## Events & Meetups implementation (PR #101)
- Social now links to a functional Events & Meetups page instead of the Coming soon teaser.
- Members can create online or in-person events, set start/end times and IANA time zones, optionally limit capacity, and choose public or follower-only visibility.
- Members can RSVP as going or interested and withdraw their RSVP. Capacity is checked under a row lock; organizers can cancel upcoming events.
- Discovery respects profile privacy, follower visibility and blocked-user relationships. The page is localized in OM/AM/EN.
- Migration 033 was applied and verified on production Neon on 2026-12-04. Real multi-account RSVP, capacity race, cancellation and time-zone QA remain release checks.


## Broadcast Channels implementation (PR #102)
- Social now links to a functional one-way Broadcast Channels area rather than the Coming soon teaser.
- Members can create public channels, follow/unfollow, read announcements, and react with like/love/support/insightful.
- Owners and admins can publish, pin and remove announcements; authors can edit their own posts within 15 minutes; owners can promote/demote admins and archive channels.
- Channel discovery respects profile visibility and blocked-user relationships. The page is localized in OM/AM/EN.
- Migration 034 was applied and verified on production Neon on 2026-12-04. Multi-account follow, admin permissions, post editing, reaction and archive QA remain release checks.


## Scheduled Posts implementation (PR #103)
- Social navigation now opens a working Scheduled Posts page rather than a Coming soon dialog.
- Signed-in members can schedule text posts with public or followers-only visibility, review upcoming schedules, edit the text/time/audience, publish now, or cancel.
- API validates the session, account status, schedule window (1 minute to 90 days), and ownership of any Cloudinary media assets passed to the API.
- A database-backed publisher uses row locks with SKIP LOCKED and transactions so multiple API instances do not publish the same scheduled post twice. The worker waits quietly until additive migration 035 exists.
- Migration 035 was applied and verified on production Neon on 2026-12-04. Scheduled Posts now support up to four verified Cloudinary photo/video attachments (PR #112), previews/removal, text-only or media-only posts, and public/followers-only scheduling. The worker publishes the verified media array. Timezone, worker, cancellation race and actual scheduled publishing QA remain release checks.


## Community Marketplace implementation (PR #104)
- Social now links to a working local listings directory instead of the Coming soon teaser.
- Signed-in members can create, search and filter listings for goods or services with ETB prices, condition and location; sellers can edit, mark sold/available or remove their own listings.
- Marketplace discovery respects account status, profile visibility and block relationships. Cloudinary attachments are accepted only when registered to the seller.
- Members can report listings; moderators can review, dismiss or remove reported listings using the marketplace moderation queue.
- This is a discovery and listing service, not checkout, escrow or payment processing. PAYO/DEBO remain separate official payment services.
- Migration 036 was applied and verified on production Neon on 2026-12-04. The page composer now supports up to four verified Cloudinary photos per listing, with previews, removal and lazy-loaded galleries (PR #110). Two-account listing, privacy, report, moderation and sold-state QA remain release checks. Marketplace remains a listing/discovery service, not checkout or escrow.


## Creator Verification implementation (PR #105)
- Social now links to a working creator verification application rather than the Coming soon teaser.
- Creators apply with a public portfolio, up to three HTTPS social links and a short description of their work. No national ID numbers, ID document photos, passwords or bank details are collected.
- Moderator, Content Manager, Admin and Super Admin roles can review applications and approve or reject them with private reviewer notes. Approval sets the creator_verified profile flag; public profile pages display the verified creator badge.
- Duplicate pending applications are blocked, rejected applications have a 30-day reapply window, and users can withdraw pending applications.
- Migration 037 was applied and verified on production Neon on 2026-12-04. Moderator review, applicant withdrawal, cooldown and public badge QA remain release checks.


## Creator Memberships implementation (PR #106)
- Social now links to a working Creator Memberships page instead of the Coming soon item.
- Creators can create/update one free membership tier, publish text-only member-exclusive updates, and view their member list. Members can join/leave, view exclusive updates, and see their joined creator memberships.
- Membership access respects active account, creator profile visibility and block relationships.
- Paid creator subscriptions remain disabled. The existing Payo integration collects platform Premium payments only; the repository does not yet have an approved creator-settlement/split-payment flow. Debo payout eligibility and merchant settlement must be confirmed before charging members or promising creator earnings.
- Migration 038 was applied and verified on production Neon on 2026-12-04. Two-account membership, access control, member-only post and leave/rejoin QA remain release checks.


## Social service-boundary cleanup (PR #107)
- Removed the dormant Messenger/WebRTC call CSS from the Social page; no corresponding chat/call DOM or client call implementation was active there.
- Social keeps a direct Ethio Chat handoff. Live Rooms remain in Ethio Live and are not exposed as a Social entry point.
- Added regression checks for these UI boundaries.


## Production schema audit (2026-12-04)
- Verified the production `ethio_one` Neon database migration ledger for versions 031–038.
- Applied and verified 031 (Ethio Live rooms), 032 (Social polls/quizzes), 033 (Social events), 034 (Social broadcast channels), 035 (Social scheduled posts), 036 (Social marketplace), 037 (creator verification), and 038 (creator memberships).
- These are additive tables/indexes and one additive profile flag; no existing user content was deleted or rewritten.
- Ethio Live remains a separate service boundary. Its database schema is ready, but LiveKit credentials and physical-device streaming QA must still be confirmed.
- The latest production website and API deployments are live on commit `e6654769de3c8de362c3c13b091f862cbc0907ac`; API CI, Social regression, and Pages deployment passed.


## ETHIO MEET private meetings — feature branch only

- The feature branch adds a dedicated `/meet.html` client and authenticated `/api/v1/meet` API. It does not reuse public ETHIO LIVE room discovery or its `e1-` room namespace; private meetings use the separate `m1-` namespace and separate membership tables.
- New invite codes are generated with cryptographic randomness; only SHA-256 hashes are stored. New participants must present the invite code, existing members can rejoin, meeting capacity is capped at 50, and rooms expire after eight hours.
- LiveKit credentials remain server-side. The API issues short-lived room-scoped tokens; clients do not receive the API secret. Host-only meeting termination is enforced by the API.
- Migration `040_ethio_meet_private_rooms.sql` has **not** been applied to production. This feature branch is not merged or deployed. Run staging migration, CI, two-device Android/browser tests, invite-link abuse checks and room lifecycle tests before enabling it in production.
- The homepage's four highlighted services (ETHIO MEET, ETHIO SOCIAL, ETHIO CHAT and ETHIO LIVE) are the selected first-release set. Homepage labels are presentation only and do not change the production `platform_modules` registry or prove end-to-end release readiness.
- Waiting rooms, meeting passwords, recording, end-to-end encryption claims and advanced host controls are not part of this first implementation; do not advertise them as available until separately built and tested.
