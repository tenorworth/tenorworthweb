# Tenorworth — tenorworth.com

AI implementation consultancy for regulated, operations-heavy businesses in Southern
California. Practice brand of **TravAlarm, Inc.** (dba). Positioning, voice, palette,
and type live in [BRAND.md](BRAND.md) — read it before touching copy or styling.

**This repo is PUBLIC.** Never commit `.env` files, keys, hostnames-with-credentials,
or anything from the SupremoAgent repo's secrets.

## Layout (mirrors supremoagent_web)

```
marketing/   Astro 5 + Tailwind 4, static → tenorworth.com          (port 4322)
frontend/    React 18 + Vite + TS + TanStack Query + Supabase → app.tenorworth.com (port 3001)
backend/     NOT scaffolded. Runtime undecided (FastAPI like SupremoAgent, or Node). Listens on :8002.
supabase/    migrations + Edge Functions for "Book a call" (lead capture → Google Calendar). See supabase/README.md
scripts/     google-oauth-token.mjs — one-time Google refresh-token helper (prints, never writes)
deploy/      bootstrap-user.sh (once), update.sh (every deploy), nginx/ server blocks
brand/       source logo assets (v2/: circle avatar, circle-safe app icon, business card) — export from here, never edit
.github/     deploy.yml — build-check, then SSH to VPS and run deploy/update.sh
```

## Commands

```bash
cd marketing && npm install && npm run dev    # http://localhost:4322
cd marketing && npm run build                 # astro check + build → marketing/dist
cd frontend  && npm install && npm run dev    # http://localhost:3001
cd frontend  && npm run build                 # tsc + vite build → frontend/dist
```

## Conventions

- **Brand tokens** are defined once in `marketing/src/styles/global.css` (`@theme`) and
  duplicated in `frontend/src/styles.css`. Colours: ink `#141B2D`, cream `#F4F1EA`,
  brass `#B8985A`. Accent is brass only — no teal, no neon, no gradients.
- **Type**: Fraunces for headings/wordmark, Inter for everything else. Both from Google Fonts.
- **Voice**: composed, precise, senior, quietly confident. Short sentences. No hype words
  ("revolutionary", "cutting-edge", "unlock"). Never robots/brains/circuits imagery.
- **Site config** (name, email, booking URL, nav, sitemap routes) is in
  `marketing/src/config/site.ts`. Add a page → add its route to `ROUTES` there.
- **Astro output**: `build.format = 'file'` so `/services` → `services.html`; nginx's
  `try_files $uri $uri.html` depends on this. Don't change one without the other.
- **Analytics**: any element with `data-event="..."` becomes a GA event on click, with its
  other `data-*` attributes as parameters (CTAs use `cta_click` + `data-source`). Scripted
  events go through `track()` in `src/lib/analytics.ts`. The event catalogue, the booking
  funnel and the GA admin steps (key events, custom dimensions) are in `marketing/ANALYTICS.md`;
  a new parameter must be registered there as a custom dimension or it never shows in reports.
- **LinkedIn Insight Tag** (`LinkedInInsight.astro`) loads only when `PUBLIC_LINKEDIN_PARTNER_ID`
  is set, and never for browsers sending Global Privacy Control — `privacy.astro` promises
  that, so change both together. `PUBLIC_LINKEDIN_CONVERSION_BOOKING` (optional) is the
  Campaign Manager conversion id fired when a booking is confirmed on `/book`.
- The logo mark is an inline SVG component (`Mark.astro`) using `currentColor` for ink
  and a fixed brass point. Source of truth is `brand/mark-transparent.svg`.
- **Home page graphics**: the diagrams (engagement arc, human-in-the-loop flow, governance
  timeline) are inline SVG components in `marketing/src/components/diagrams/`, drawn from the
  specs in `brand/image-prompts.md` (B2, B4, B3). Brand tokens only, text set in real type, a
  `<title>` for screen readers, and a `min-w` + `overflow-x-auto` wrapper so they scroll on
  phones instead of shrinking. Photographs are picked up by `import.meta.glob` with a
  graceful fallback: `src/assets/home/hero.{jpg,png}` for the hero, `src/assets/arka-bala.jpg`
  for the principal beside the footer CTA (`<CTA principal />`). "Who we serve" reuses the
  Insights hero photos and the Problem / Deployed / Measure copy from `industries.ts`.
- **Insights (blog)**: one Markdown file per post in `marketing/src/content/blog/`, schema in
  `src/content.config.ts`, sectors in `src/config/industries.ts`. Routes: `/insights`,
  `/insights/<slug>`, `/insights/industry/<sector>`. Sitemap, RSS and `llms.txt` read the
  collection, so a new post needs no route changes. Hero images live in
  `src/assets/blog/` (16:9, no text, no faces; photo or brand-token SVG rendered to PNG).
  Every post carries `summary` (answer-first), `faq`, and `sources`; no invented client results.

## Deployment

Shared Ubuntu VPS with supremoagent.com (IONOS), but under a **dedicated `tenorworth`
user** with its own SSH keys, `/var/www/tenorworth`, and a scoped sudoers file
(`deploy/bootstrap-user.sh` creates all of it). Never deploy as `supremoagent`.
Push to `main` → GitHub Actions → SSH → `git reset --hard origin/main` → `deploy/update.sh`.
The workflow needs repo **variables** `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_REPO_DIR`
(`/home/tenorworth/repo`) and **secrets** `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`.
Full runbook in [README.md](README.md#deploying).

`update.sh` installs the HTTP-only nginx config until the Let's Encrypt cert exists,
then switches to the HTTPS config on the next run. Never edit nginx on the VPS by hand;
the repo owns `/etc/nginx/sites-available/tenorworth`.

## Status

Live on HTTPS since 2026-09-07: tenorworth.com (marketing) and app.tenorworth.com
(frontend shell). Cert auto-renews via certbot.

## Open items

- Contact address is deliberately `hello@tenorworth.com` (an alias of the real `hi@` mailbox,
  kept off the site to limit bot mail). Do not switch the site to `hi@`.
- "Book a call" → `/book` (marketing/src/pages/book.astro): form → `lead` function →
  slot picker from Google free/busy → `book` function puts the event on
  arkajit.bala@gmail.com's calendar (no Google emails), then emails the visitor an
  iCalendar invitation from hi@tenorworth.com over Hostinger SMTP with the Zoom personal
  room link, and a heads-up to `BOOKING_NOTIFY_EMAIL`. Google, SMTP and Zoom values live in
  `supabase secrets`, never in the repo. Setup runbook: `supabase/README.md`.
- **Form abuse controls**: honeypot, Cloudflare Turnstile, and per-IP hourly rate limits
  (`lead` 5, `book` 3, `availability` 30, counted in Postgres by `rate_limit_hit()`). Both
  the challenge and the limiter switch on with their secrets, so local dev needs neither.
  Site key is `PUBLIC_TURNSTILE_SITE_KEY` in `marketing/.env`; the secret key lives in
  `supabase secrets` as `TURNSTILE_SECRET_KEY`. Turnstile guards `lead` only — `book`
  requires a lead id, which exists only after a passed challenge.
- **Med spas** (`/med-spas`, `marketing/src/pages/med-spas.astro`): landing page for the
  two-week Follow-up Sprint in San Diego, and `/med-spas/bay-area` for the Bay Area. Both are
  `components/MedSpaLanding.astro`; only local copy sits in the page files, so change the offer there. The
  Bay Area county counts are `BAY_AREA_COUNT` in `medSpas.ts` (December 2026, from our own list; the page
  says we are in San Diego and work on a shared screen). Behind them `/med-spas/consults` (the lead: consultations that
  never booked), `/med-spas/rebooking` and `/med-spas/replies` serve every area (`?area=bay-area` sends visitors back to the right page), and
  `/med-spas/introductions` (noindex, not in `ROUTES`) to send to people who know owners. **No
  price on any page or in the app's messages** (decided 2026-12-16): it is given on the first call, and the
  figures live in `gtm/med-spas.md`. The free reply-check form posts to `lead` with source
  `med_spa_reply_check`. Rules the copy must keep: a fixed fee only, never per patient or booking
  (B&P Code 650); no AI-made faces, skin or results; patient lists stay in the spa's own software, and
  consult notes reach us with numbers instead of names after the agreements are signed and are deleted at
  the end;
  staff approve every message; say plainly that there is no med spa client yet until there is one.
- **Partner links**: `?source=partner_<slug>` works on any marketing page. `carryPartner()`
  (`marketing/src/lib/partner.ts`, run from `BaseLayout`) adds it to every internal link, so it reaches
  `/book` and the reply-check form; nothing is stored in the browser. Pay terms never go on a page.
- In-person contact card: `/card` (marketing/src/pages/card.astro, noindex, not in `ROUTES`)
  with "Save contact" → `/arka-bala.vcf` (built from `AUTHOR`/`CARD` in site.ts; nginx serves
  `.vcf` as text/vcard) and a "Send me the notes" form → `lead` function with source `card_qr` /
  `card_nfc` / `card`. QR code for `https://tenorworth.com/card?s=qr` lives in `brand/v2/qr-card.{svg,png}`;
  regenerate with `npx qrcode` if the URL changes. Phone is `SITE.phone` / `SITE.phoneDisplay` (Google
  Voice), shown on /card, the vCard, /contact, the footer and the org schema; empty = omitted everywhere.
- **Prospect pipeline** at `app.tenorworth.com/pipeline` (frontend `src/pages/Pipeline.tsx`,
  `Prospect.tsx`, `ProspectNew.tsx`; queries in `src/lib/pipeline.ts`). Stages: new → contacted →
  call booked → discovery → proposal sent → won / lost. `prospects` is one row per person,
  with free-text `met_at` (event or place met), `problems` (what they said is hard) and
  `website` (full https URL);
  photos are `photo_url`, hotlinked with no referrer, found by the `prospect-photo` Edge Function
  (Gravatar, then the company site's team pages; never LinkedIn) when a prospect is first opened
  or via "Find photos" on the board;
  triggers attach each website lead by email and move the prospect to "call booked" on a
  booking, so the Edge Functions know nothing about it. Email + password sign-in, sign-ups
  off (main admin `tenorworth@gmail.com`, created in the dashboard); access is RLS on
  `app_metadata.role = 'admin'` (never `user_metadata`). Sector ids in
  `pipeline.ts` mirror `INDUSTRY_IDS` in `industries.ts` — change both together. Setup:
  `supabase/README.md#prospect-pipeline-apptenorworthcompipeline`.
- **Partners** (second kind of app user): a row in `partners` linked to a sign-in lets someone
  outside Tenorworth use `/pipeline` for the prospects they hold (`prospects.owner_id`) and nothing
  else; `/accounts` and `/events` stay admin-only (`AdminOnly` in `Shell.tsx`). Pages read who is
  looking with `useViewer()` from `src/lib/auth.ts`. A trigger fixes the owner and created date on
  what a partner adds, so logging a contact is the dated record of an introduction. A lead with
  source `partner_<slug>` is born held by that partner. Each partner prospect carries Tenorworth's
  answer (`intro_status` pending → confirmed / declined, dated by the trigger); the five-business-day
  answer window and six-month protection are computed from `created_at` in `pipeline.ts` and must
  match the Client Partner offer. Partners move stages only within New / Contacted / Call booked /
  Lost (`PARTNER_STAGES`, enforced by the same trigger). Any new table or policy must decide what a
  partner sees; the default is nothing. Partner names stay out of this repo. Setup and offboarding:
  `supabase/README.md#partners-a-second-kind-of-user`.
- **Projects and statements** at `app.tenorworth.com/projects` and `/statements` (frontend
  `src/pages/Projects.tsx`, `Project.tsx`, `Statements.tsx`; queries in `src/lib/projects.ts`):
  signed `engagements` with steps (who owes what), notes and hand-entered `invoices`; marking an
  invoice paid creates a `partner_shares` row at the partner's `share_pct`, due 15 days later.
  Handover and exit terms are applied by hand (**Adjust** with a note; a noted share is never
  recalculated). Embeds name their foreign key because `partner_shares` links engagements, invoices
  and partners. Step templates come from the deliverables on `/services`. Schema and rules:
  `supabase/README.md#projects-and-statements-apptenorworthcomprojects-statements`.
- **Accounts** at `app.tenorworth.com/accounts` (frontend `src/pages/Accounts.tsx`, `Account.tsx`;
  queries in `src/lib/accounts.ts`, outreach templates in `src/lib/outreach.ts`): one record per
  credit union or partner firm with its people, a composer that fills the touch templates and opens
  Mail or LinkedIn, and a `touches` log whose database trigger sets each person's next step. The
  "LinkedIn notes to send" list shows only touch 1s with a due date: when anyone at an account
  leaves step 0, a second trigger makes that account's unscheduled "second recipient" colleagues
  due two days later; a new batch of primaries needs its due dates set when it is loaded. People
  attach to accounts by company name. Templates mirror `gtm/outreach-templates.md` (gitignored);
  change both together. Schema: `supabase/README.md#accounts-and-touches-apptenorworthcomaccounts`.
  Med spas (`sector = 'med-spas'`) have their own sequence (`medSpaDraft`, mirrors `gtm/med-spas.md`):
  touch 1 is an Instagram message, the opening line holds their reply-check result, the Instagram
  link is read from the account's notes, and they never join the LinkedIn notes list.
- **List queries page past 1,000 rows** with `fetchAll()` (`frontend/src/lib/fetchAll.ts`): Supabase
  returns at most 1,000 and does not say so. Any new query that reads a whole table needs it.
- **LinkedIn lookups** (`src/lib/lookups.ts`, `src/components/Lookup.tsx`): "Can't find them" after
  opening LinkedIn for a note (or "Can't find on LinkedIn" on a person) queues the contact in
  `prospect_lookups` and holds them off the notes list. The local scheduled task `linkedin-lookups`
  researches each one with web search only (never Chrome, never the LinkedIn account) and writes a
  finding; the app lists findings under "Not found on LinkedIn" on `/accounts` and on the account
  page, and Arka picks the action. The LinkedIn search drops "FCU" / "CU" / "(formerly ...)" from
  account names (`orgCore` in `outreach.ts`) because profiles spell them out. See
  `supabase/README.md#accounts-and-touches-apptenorworthcomaccounts`.
- **Field calendar** at `app.tenorworth.com/events` (frontend `src/pages/Events.tsx`, queries and
  calendar links in `src/lib/events.ts`): San Diego sector events, mixers and speaker calls, with
  price, going/maybe/skip, add-to-calendar links and an "Ask Claude to register" queue. Tables
  `field_events` / `field_event_registrations` / `field_calendar_runs`, admin-only RLS; event
  sectors reuse the pipeline's `SECTORS` ids. Filled by scheduled Claude tasks on the principal's
  Mac, never from the repo. See `supabase/README.md#field-calendar-apptenorworthcomevents`.
- Supabase: project `rpvwacqgwuthmnvzqdgs` in "Tenorworth's Org" (Free plan, us-east-1),
  never SupremoAgent's `lslzrqsiyqrzqwjtycpe`. `.mcp.json` points at it; `frontend/.env`
  (local + VPS) carries the URL and the publishable key. Secret keys stay in the
  dashboard until a backend exists. RLS must be on for every table the app reads.
- Backend runtime decision (see `backend/README.md`).
