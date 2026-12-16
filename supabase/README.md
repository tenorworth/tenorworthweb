# supabase/ — lead capture and call booking

The "Book a call" flow on tenorworth.com (`marketing/src/pages/book.astro`) is
served by three public Edge Functions and two tables. No app backend is
involved; the static site calls the functions directly.

```
migrations/20260907000000_leads_bookings.sql   leads, bookings (RLS on, service role writes)
migrations/20260910000000_rate_limits.sql      rate_limits + rate_limit_hit()
migrations/20261007000000_pipeline.sql         prospects, prospect_events, admin read on leads/bookings
migrations/20261013201542_field_calendar.sql   field_events, field_event_registrations, field_calendar_runs
migrations/20261015181302_prospect_met_at_problems.sql   prospects.met_at, prospects.problems
migrations/20261015183656_prospect_website.sql           prospects.website (full http(s) URL)
migrations/20261026120000_accounts_touches.sql          accounts, touches, prospects.account_id + sequence_step + last_touch_at
functions/lead           POST  save name/email/company/message → { id }
functions/availability   GET   open 30-min slots = business hours − Google busy
functions/book           POST  calendar event, booking row, invitation email from hi@, heads-up email
functions/_shared/       cors, service-role client, Google Calendar, SMTP + iCalendar, slot maths,
                         Turnstile verification, per-IP rate limiting
```

Flow: form → `lead` (row in `leads`) → `availability` → visitor picks a slot →
`book` re-checks free/busy, puts the event on the principal's Google Calendar
(no attendees, so Google emails nobody), inserts a `bookings` row, then emails
the visitor from **hi@tenorworth.com** (Hostinger SMTP) with a `METHOD:REQUEST`
invitation carrying the Zoom link, and emails `BOOKING_NOTIFY_EMAIL` a heads-up.
When the visitor accepts or declines, their mail client replies to the
organizer, i.e. the hi@ mailbox; forward hi@ to the Gmail account in Hostinger
so those land where they are read.

Why not let Google send the invite: Google Calendar only sends from the account
that owns the calendar, which is a personal Gmail address. Sending from hi@
would otherwise need Google Workspace for the domain.

Only the service role writes these tables (pipeline admins can read them, see
below). A visitor never holds a Supabase session, so `verify_jwt = false` in
`config.toml` and the functions validate input themselves (honeypot on the
form, strict field checks, slot membership check, unique index on confirmed
start times).

## Abuse controls

The endpoints are public and unauthenticated, and a successful `book` writes to
a real calendar and sends real mail, so three things stand in front of them.

- **Honeypot.** A hidden `website` field on both forms. Filled in means a bot:
  the function answers 201 and stores nothing.
- **Turnstile.** Cloudflare's challenge, on the booking form and the /card notes
  form. The widget sits in `marketing/src/components/Turnstile.astro` and posts
  its token as `turnstileToken`; `lead` verifies it with Cloudflare before
  writing a row. `/book` needs a lead id, which now only exists on the far side
  of a passed challenge, so it carries no widget of its own.
- **Rate limits, per IP per hour.** Counted in Postgres via `rate_limit_hit()`
  so the count holds across Edge Function instances: `lead` 5, `book` 3,
  `availability` 30. Over the cap gets a 429 and a `Retry-After` header.

Both checks are off by default and switch on with their secrets, so a local
`supabase functions serve` needs no Cloudflare account. Without
`TURNSTILE_SECRET_KEY` the token is not checked; with it, verification fails
closed. The rate limiter fails open on a database error and does not limit a
request that arrives with no forwarded IP. The table stores a salted SHA-256 of
the IP, never the address, and sweeps rows after a day.

## One-time setup

### 1. Google Cloud: OAuth client for the calendar owner

The calendar is the personal Gmail account **arkajit.bala@gmail.com**. A
service account will not do: Google blocks service accounts from adding
attendees unless a Workspace domain delegates to them, so the visitor would
never get an invite. We use OAuth as the account owner instead, with a
refresh token stored as a function secret.

1. https://console.cloud.google.com → create project "Tenorworth".
2. **APIs & Services → Library** → enable **Google Calendar API**.
3. **APIs & Services → OAuth consent screen** → External. Add the scopes
   `.../auth/calendar.events` and `.../auth/calendar.freebusy`. Then set the
   **publishing status to "In production"** (Testing-mode refresh tokens expire
   after 7 days). Google shows an "unverified app" warning once, only to you.
4. **Credentials → Create credentials → OAuth client ID → Desktop app.** Note
   the client id and secret.
5. Get the refresh token, signed in to Google as arkajit.bala@gmail.com:

   ```bash
   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... node scripts/google-oauth-token.mjs
   ```

   Open the printed URL, approve, and copy the `supabase secrets set` command
   it prints. Nothing is written to disk.

### 2. Supabase: link, migrate, secrets, deploy

```bash
npm i -g supabase                      # or: brew install supabase/tap/supabase
supabase login
supabase link --project-ref rpvwacqgwuthmnvzqdgs
supabase db push                       # applies migrations/
supabase secrets set \
  GOOGLE_CLIENT_ID='...' GOOGLE_CLIENT_SECRET='...' GOOGLE_REFRESH_TOKEN='...'
supabase functions deploy lead availability book
```

### 2b. Email and Zoom secrets

The invitation goes out over Hostinger SMTP as hi@tenorworth.com. Set the
mailbox password yourself; never paste it anywhere else.

```bash
supabase secrets set \
  SMTP_HOST='smtp.hostinger.com' SMTP_PORT='465' SMTP_USER='hi@tenorworth.com' \
  SMTP_PASS='<mailbox password>' \
  BOOKING_NOTIFY_EMAIL='arkajit.bala@gmail.com' \
  ZOOM_JOIN_URL='https://us02web.zoom.us/j/...?pwd=...'
```

`ZOOM_JOIN_URL` is the personal meeting room link, passcode included, which is
why it is a secret and not in the repo. Turn on the waiting room for that room
in Zoom settings, since every lead gets the same link.

### 2c. Turnstile

1. Cloudflare dashboard → **Turnstile** → **Add widget**. Domains:
   `tenorworth.com`, `www.tenorworth.com`, `localhost`. Mode **Managed**.
2. Put the **site key** in `marketing/.env` (and in the VPS copy) as
   `PUBLIC_TURNSTILE_SITE_KEY`. It is public and ends up in the built HTML.
3. Put the **secret key** in the functions, never in the repo:

   ```bash
   supabase secrets set TURNSTILE_SECRET_KEY='...'
   supabase functions deploy lead
   ```

Cloudflare's always-passing test keys are handy while wiring this up: site key
`1x00000000000000000000AA`, secret key `1x0000000000000000000000000000000AA`.

Optional secrets (defaults in brackets): `GOOGLE_CALENDAR_ID` [primary],
`BOOKING_TIMEZONE` [America/Los_Angeles], `BOOKING_START_HOUR` [9],
`BOOKING_END_HOUR` [17], `BOOKING_WINDOW_DAYS` [14],
`BOOKING_MIN_NOTICE_HOURS` [4], `ALLOWED_ORIGINS`
[tenorworth.com, www, localhost:4322], `TURNSTILE_SECRET_KEY` [checks skipped],
`RATE_LIMIT_SALT` [the service role key].

### 3. Smoke test

```bash
curl -s https://rpvwacqgwuthmnvzqdgs.supabase.co/functions/v1/availability | head -c 300
```

Then open https://tenorworth.com/book, book a slot with your own email, and
check: invitation from hi@ arrives with Accept/Decline and the Zoom link, the
heads-up lands at `BOOKING_NOTIFY_EMAIL`, the event is on the calendar, and
rows exist in `leads` and `bookings` (Table Editor).

## Prospect pipeline (app.tenorworth.com/pipeline)

`migrations/20261007000000_pipeline.sql` adds `prospects` (one per person,
with a stage) and `prospect_events` (notes and stage changes). Each website
lead is attached to a prospect by email, and a booking moves the prospect to
"call booked". Both happen in database triggers, so the Edge Functions are
unchanged and need no redeploy. The migration backfills a prospect for every
existing lead.

`migrations/20261015181302_prospect_met_at_problems.sql` adds two free-text
columns: `met_at` (the event or place we met; the form suggests earlier values
and field calendar events from the last 90 days) and `problems` (what the
prospect said is hard for them). The pipeline filters by `met_at` and searches both.
`migrations/20261015183656_prospect_website.sql` adds `website`, checked to be an
http(s) URL; the form adds `https://` when it is typed without one.

`migrations/20261027083142_prospect_photo.sql` adds `photo_url`, `photo_source`
and `photo_checked_at`, filled by the `prospect-photo` Edge Function: Gravatar
for the email, then the leadership, team and bio pages of the website (from its
links and sitemap, at most nine pages). It keeps an image only when its alt text
or file name names the person, or it is the one image beside their name, and
only if it loads over https and is portrait-shaped, so logos, badges and group
shots drop out. It never touches LinkedIn, and sites that block bots are a
miss, not something to work around. The image stays where it was found; the app
loads it with no referrer and falls back to initials. A prospect page searches
the first time it is opened; **Find photos** on the pipeline searches everyone
never searched, three at a time. A link can also be pasted on the prospect page.
Deploy with `supabase functions deploy prospect-photo`; JWT verification is off
in `config.toml` because the function checks the caller's admin role itself.

A signed-in user whose `app_metadata.role` is `admin` can read all of it,
enforced by RLS. Admins can read `leads` and `bookings` but never write
them; those stay service-role only. A partner (below) reads only what belongs
to the prospects they hold.

One-time setup, in this order:

1. `supabase db push` (or paste the migration into the SQL editor).
2. **Authentication → Sign In / Providers**: Email on, **"Allow new users to
   sign up" off**. The login form signs in with email and password and never
   creates accounts.
3. **Authentication → Users → Add user → Create new user**: the main admin is
   `tenorworth@gmail.com`. Set the password there, with "Auto confirm" on.
   Passwords never go in this repo. To reset one, use the same screen.
4. Make that user an admin (SQL editor):

   ```sql
   update auth.users
   set raw_app_meta_data = raw_app_meta_data || '{"role": "admin"}'
   where email = 'tenorworth@gmail.com';
   ```

   The role lives in the session token, so sign out and back in after
   changing it.
5. Sign in at https://app.tenorworth.com/login.

Anyone signed in can replace their password at `/password` (the email address
in the header links to it), so the first password set in the dashboard is
temporary.

### Partners: a second kind of user

`migrations/20261130081946_partners.sql` lets someone outside Tenorworth sign
in to the same app and keep a pipeline of their own. A partner sees, adds and
edits the prospects they hold, and nothing else: no accounts, touches or field
calendar, and nobody else's people. An admin still sees everything, with a
"Held by" filter on the board and a "Held by" picker on each prospect.

- `partners`: one row per partner, linked to their sign-in by `user_id`. The
  row is what grants access, not a token claim, so switching `active` off takes
  effect on the next request. Only admins can write the table.
- `prospects.owner_id`: the partner who holds the prospect; null is
  Tenorworth's own. A trigger sets it, and the created date, on anything a
  partner adds, and keeps a partner from changing either afterwards. Adding a
  contact is therefore also the dated record of the introduction.
- Emails stay unique across everyone. A partner adding an address that is
  already in the pipeline is told so, without seeing the record. That is how
  an overlap with an existing prospect comes to light.
- A website lead whose source is `partner_<slug>`
  (`https://tenorworth.com/book?source=partner_<slug>`) creates a prospect
  already held by that partner. A prospect that exists keeps whoever holds it.
- Notes on a partner's prospect are shared: the partner reads an admin's notes
  there and the admin reads theirs. A partner deletes only their own notes and
  cannot delete a prospect; a dead end is marked lost.
- The photo search stays admin-only. **Find photos** covers partners' prospects
  when an admin runs it; a partner can paste a link.

`migrations/20261130082006_partner_introductions.sql` adds Tenorworth's answer
to each introduction, as the Client Partner offer promises it:

- `intro_status` on a partner's prospect is `pending` until an admin answers
  `confirmed` or `declined` on the prospect page; `intro_decided_at` is dated
  by the database and `intro_note` is the reason the partner reads. Taking an
  answer back returns it to pending and clears both. Tenorworth's own
  prospects carry none of the three.
- Anything a partner adds, and any lead through a partner's booking link,
  starts pending. An admin handing a prospect to a partner with the "Held by"
  picker has confirmed it by doing so.
- The app works out the rest from `created_at`, the registration date: the
  answer is due five business days later (public holidays not counted out),
  listed for admins under **Introductions to answer** on `/pipeline`, and a
  confirmed introduction is protected for six months from registration and
  while the prospect is at Proposal sent. Both numbers live in
  `frontend/src/lib/pipeline.ts`.
- A partner moves a prospect only between New, Contacted, Call booked and
  Lost. Discovery, Proposal sent and Won are Tenorworth's, because a proposal
  extends the protection and a win starts an account. The trigger refuses
  anything else.
- A partner's `/pipeline` shows their booking link with a Copy button. The same tag works on any
  page of the site (`https://tenorworth.com/med-spas?source=partner_<slug>`) and follows the visitor
  to the booking form.

Adding a partner:

1. **Authentication → Users → Add user → Create new user**, "Auto confirm" on,
   with a temporary password. Do not give them a role in `app_metadata`.
2. SQL editor, with their sign-in email, display name and a short tag:

   ```sql
   insert into public.partners (user_id, name, slug)
   select id, 'Partner Name', 'partnername' from auth.users where email = 'partner@example.com';
   ```

3. Send them the sign-in address and the temporary password by separate
   channels, and ask them to change it at `/password` on first sign-in.

Ending a partner's access: `update public.partners set active = false where
slug = '…';`. Their prospects keep `owner_id`, so the record of who introduced
whom survives; hand them on with the picker on each prospect. A partner who
holds prospects cannot be deleted, only switched off. Switching a partner off
also stops new shares for them (below); shares already earned stay on their
statement.

## Projects and statements (app.tenorworth.com/projects, /statements)

`migrations/20261130082052_projects_statements.sql` covers what happens after
a prospect signs: the project board a partner reads to answer a client's simple
question, and the statement of their share of each client payment.

- `engagements`: one per signed piece of work (Roadmap, Pilot, Rollout,
  retainer) for a prospect. Start one from the prospect page ("Start
  engagement…"); the prospect moves to Won, and the partner who holds them
  becomes the point of contact (`partner_id`) if their introduction was
  confirmed. It opens with the usual steps for its kind, dated from the start
  (`TEMPLATES` in `frontend/src/lib/projects.ts`). "Where it stands" is a
  dated sentence or two the partner may repeat to the client.
- `engagement_steps`: who owes what, by when. Client-owned steps are what the
  work is waiting on, which the partner chases.
- `engagement_updates`: notes, shared between Tenorworth and the partner who
  looks after the client. Each deletes only their own.
- `invoices`: entered by hand on the project page; the books stay where they
  are. Marking one paid creates the partner's share.
- `partner_shares`: one per paid invoice on a partner's engagement, at their
  `partners.share_pct` (10 by default), due fifteen days after the client paid.
  "Paid out today" on `/statements` or the project page records the payout. A
  change to the invoice follows through to a share not yet paid out; an invoice
  marked unpaid again drops it. A share already paid out keeps its invoice from
  being deleted.

The handover and exit terms are not automated. When an account changes hands,
change the point of contact on the project page: payments from then on are
shared with the new contact. Where the agreement says otherwise (a tail after
a no-fault handover, nothing after a partner quits), edit the share with
**Adjust** and say why. A share with a note is never recalculated, and the
partner reads the note on their statement.

A partner sees the engagements they look after, and those they still earn on
after a handover (read-only), with their steps, notes and invoices, and their
own shares. They change nothing but their own notes. An admin sees and edits
everything.

## Accounts and touches (app.tenorworth.com/accounts)

`migrations/20261026120000_accounts_touches.sql` adds the organisation layer over the
pipeline:

- `accounts`: one row per credit union, broker or referral-partner firm (`kind` buyer or
  partner), with the NCUA facts (charter, assets, members, staff, branches), the research
  `trigger`, the `opening_line` the templates insert verbatim, notes, and a `status`
  (untouched → working → replied → meeting → client, or paused / lost).
- `prospects.account_id`, filled by company name the way leads attach by email: creating
  an account picks up every prospect carrying that company name, and a prospect saved with
  a matching company gets its account filled in. `prospects.sequence_step` and
  `last_touch_at` summarise the outreach.
- `touches`: every contact with a person, outbound or inbound, with channel, optional
  sequence step, subject and body. Inserting an outbound touch with a step sets the
  prospect's next step and due date (note → email in 3 days → founding-client email 8 days
  later → close 10 days after that), moves a "new" prospect to "contacted" and the account
  to "working". A reply sets the next step to answering it today and the account to
  "replied". Prospect stage changes carry the account to "meeting" and "client".
- `migrations/20261207204915_second_recipients_schedule.sql`: when a prospect leaves step 0
  (a logged touch 1, or "LinkedIn wants their email" in the app), every colleague at the same
  account still at step 0 whose next step says "second recipient" and who has no due date yet
  becomes due two days later. Holds and "Optional second recipient" are left alone, and a due
  date already set is never moved. Security invoker, so a partner's touch schedules nobody the
  partner cannot see.
- `migrations/20261215220338_med_spas.sql`: adds the `med-spas` sector to the checks on `accounts`
  and `field_events`, and `instagram_dm` to the touch channels.
- `migrations/20261207211240_prospect_lookups.sql`: `prospect_lookups`, the "Can't find them"
  queue for contacts the LinkedIn search does not show. Asking (insert) keeps the contact's
  next step on the row and replaces it with "Hold: LinkedIn lookup queued for Claude", which
  takes them off the notes list. The scheduled Claude task "LinkedIn lookups" (weekdays at noon
  and 5 pm, on the principal's Mac, web search only, never through his LinkedIn account) writes
  `state` (found / no_profile / left / unclear), `finding`, `linkedin_url` and `sources`; a
  finding makes the hold "ready to review", due today. Resolving (`resolved_at` + `resolution`)
  puts the old step back if the hold is still there, so the app makes its own change first:
  the profile link, touch 2 due today, or Lost. One open lookup per contact; admins only.

Admin-only RLS, like the pipeline. The lists themselves (credit unions from the NCUA call
reports, partner firms) are loaded with ad-hoc inserts and are not in the repo.

## Field calendar (app.tenorworth.com/events)

`migrations/20261013201542_field_calendar.sql` adds the San Diego events
worth attending to meet buyers:

- `field_events`: one row per event, keyed on `slug`. Times are San Diego
  wall-clock (`timestamp`, no zone). `price_usd` is the non-member ticket
  (0 = free, null = no public price), `price_label` the short display text,
  and `plan` the going / maybe / skip choice made on the page.
- `field_event_registrations`: the "Ask Claude to register" queue, one row per
  event, with a `state` the registration task writes back. A row reaching
  `registered` sets the event's plan to going (trigger).
- `field_calendar_runs`: one row per weekly research run, for "Last search".

Admins only, through the same `public.is_admin()` RLS as the pipeline. Two
scheduled Claude tasks on the principal's Mac write to these tables through the
Supabase MCP server: a weekly search that adds events (never touching `plan`),
and a weekday task that works the registration queue in his Chrome, asking
before it submits, sends or pays anything. The event data is not in this
repo; it lives only in the database.

Setup: `supabase db push` (or paste the migration into the SQL editor).

## Changing things

- Edit a function → `supabase functions deploy <name>`.
- Schema change → new file in `migrations/` → `supabase db push`.
- Rotate the Google token → rerun the script, `supabase secrets set`, done
  (functions pick up new secrets on the next invocation).
- If Google ever revokes the refresh token (password change, "remove access"),
  `availability` returns 502 and the page tells visitors to email instead.
