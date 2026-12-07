-- LinkedIn lookups.
--
-- When the touch 1 search on LinkedIn does not turn a contact up, "Can't find them" on
-- /accounts queues a lookup here. A scheduled Claude task on the principal's Mac works the
-- queue with web search only (never the signed-in LinkedIn account) and writes back what it
-- found: a matching profile, no public profile, gone from the organisation, or unclear. The
-- app shows the finding with the actions that fit it, and a person decides. Nothing here
-- changes a contact's LinkedIn link, name or title on its own.
--
-- While a lookup is open the contact's next step is a hold ("Hold: LinkedIn lookup ..."),
-- which takes them off the notes list. The step they had is kept on the lookup and put back
-- when the lookup is resolved, unless something else (a logged touch) has set a new step in
-- the meantime. A finding moves the hold's due date to today, so it shows as due.
--
-- One open lookup per contact; resolved ones stay as the record.
--
-- Access: admins only. Partners see nothing.

create type public.lookup_state as enum (
  'queued',      -- asked from the app
  'working',     -- the research task has it
  'found',       -- a profile that matches; linkedin_url holds it
  'no_profile',  -- no public LinkedIn profile; finding says what there is instead
  'left',        -- no longer at the organisation; finding says where, and who replaced them
  'unclear'      -- could not tell
);

create table public.prospect_lookups (
  id                  uuid primary key default gen_random_uuid(),
  prospect_id         uuid not null references public.prospects (id) on delete cascade,
  state               public.lookup_state not null default 'queued',
  tried               text,          -- what was searched on LinkedIn before asking
  finding             text,          -- the research task's summary
  linkedin_url        text,          -- the profile it found
  sources             text,          -- the URLs it relied on, one per line
  prior_next_step     text,          -- the contact's step before the hold
  prior_next_step_due date,
  researched_at       timestamptz,
  resolved_at         timestamptz,   -- null while open
  resolution          text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint prospect_lookups_text_len check (
    (tried is null or char_length(tried) <= 500) and
    (finding is null or char_length(finding) <= 4000) and
    (sources is null or char_length(sources) <= 4000)
  ),
  constraint prospect_lookups_linkedin_ok check (
    linkedin_url is null or (char_length(linkedin_url) <= 300 and linkedin_url ~* '^https://([a-z]{2,3}\.)?linkedin\.com/in/')
  ),
  constraint prospect_lookups_resolution_ok check (
    (resolved_at is null and resolution is null) or
    (resolved_at is not null and resolution in ('used_profile', 'email_instead', 'lost', 'dismissed'))
  )
);

create unique index prospect_lookups_open_uq on public.prospect_lookups (prospect_id) where resolved_at is null;
create index prospect_lookups_state_idx on public.prospect_lookups (state) where resolved_at is null;

comment on table public.prospect_lookups is
  'Contacts the LinkedIn search did not turn up, researched by a scheduled Claude task; admins only';

-- ── Triggers ────────────────────────────────────────────────────────────────

-- Asking: keep the contact's step, then hold them off the notes list.
create or replace function public.prospect_lookups_hold()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  select next_step, next_step_due
    into new.prior_next_step, new.prior_next_step_due
    from public.prospects
   where id = new.prospect_id;
  update public.prospects
     set next_step = 'Hold: LinkedIn lookup queued for Claude', next_step_due = null
   where id = new.prospect_id;
  return new;
end;
$$;

create trigger prospect_lookups_hold
  before insert on public.prospect_lookups
  for each row execute function public.prospect_lookups_hold();

create or replace function public.prospect_lookups_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  if new.state not in ('queued', 'working') and old.state in ('queued', 'working') then
    new.researched_at := coalesce(new.researched_at, now());
  end if;
  return new;
end;
$$;

create trigger prospect_lookups_touch
  before update on public.prospect_lookups
  for each row execute function public.prospect_lookups_touch();

-- A finding makes the hold due today; resolving (or deleting an open lookup) puts the step
-- back, if the hold is still there.
create or replace function public.prospect_lookups_follow()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.resolved_at is null then
      update public.prospects
         set next_step = old.prior_next_step, next_step_due = old.prior_next_step_due
       where id = old.prospect_id and next_step like 'Hold: LinkedIn lookup%';
    end if;
    return null;
  end if;

  if old.resolved_at is null and new.resolved_at is not null then
    update public.prospects
       set next_step = new.prior_next_step, next_step_due = new.prior_next_step_due
     where id = new.prospect_id and next_step like 'Hold: LinkedIn lookup%';
  elsif new.resolved_at is null and new.state is distinct from old.state
        and new.state not in ('queued', 'working') then
    update public.prospects
       set next_step = 'Hold: LinkedIn lookup ready to review',
           next_step_due = (now() at time zone 'America/Los_Angeles')::date
     where id = new.prospect_id and next_step like 'Hold: LinkedIn lookup%';
  end if;
  return null;
end;
$$;

create trigger prospect_lookups_follow
  after update or delete on public.prospect_lookups
  for each row execute function public.prospect_lookups_follow();

revoke all on function public.prospect_lookups_hold()   from public, anon, authenticated;
revoke all on function public.prospect_lookups_touch()  from public, anon, authenticated;
revoke all on function public.prospect_lookups_follow() from public, anon, authenticated;

-- ── Access ──────────────────────────────────────────────────────────────────

alter table public.prospect_lookups enable row level security;

revoke all on table public.prospect_lookups from anon, authenticated;
grant select, insert, update on table public.prospect_lookups to authenticated;

create policy prospect_lookups_admin on public.prospect_lookups
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
