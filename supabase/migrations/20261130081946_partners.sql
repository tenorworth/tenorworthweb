-- Partners: a second kind of user for app.tenorworth.com.
--
-- Until now the app had one kind of user, an admin, who sees everything. A
-- partner is someone outside Tenorworth who brings in clients. They sign in to
-- the same app and get a pipeline of their own: the contacts they logged, and
-- nothing else. No accounts, no touches, no field calendar, nobody else's people.
--
-- `partners` is one row per partner, linked to their sign-in. A prospect's
-- `owner_id` says which partner holds it; null means it is Tenorworth's own.
-- Logging a contact is also how a partner registers an introduction, so the
-- owner and the created date of a row cannot be changed by the partner.
--
-- A partner row, not a JWT claim, grants the access: only admins can write the
-- table, and switching `active` off takes effect on the next request instead
-- of when the session token expires. Admins stay on app_metadata.role.
--
-- A website lead whose source is `partner_<slug>` (tenorworth.com/book?source=
-- partner_<slug>) creates a prospect already owned by that partner.

-- ---------------------------------------------------------------------------
-- Partners
-- ---------------------------------------------------------------------------

create table public.partners (
  id          uuid primary key default gen_random_uuid(),
  -- The sign-in. Null once the login is removed; the row and its prospects stay.
  user_id     uuid unique references auth.users (id) on delete set null,
  name        text not null,
  slug        text not null,          -- booking links carry source=partner_<slug>
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint partners_name_len check (char_length(name) between 1 and 120),
  constraint partners_slug_ok  check (slug ~ '^[a-z0-9_]{2,40}$')
);

create unique index partners_slug_uq on public.partners (slug);

comment on table  public.partners        is 'People outside Tenorworth who bring in clients; each sees only the prospects they own';
comment on column public.partners.slug   is 'Lower-case tag; a website lead with source partner_<slug> is owned by this partner';
comment on column public.partners.active is 'Off = no access, effective immediately; their prospects keep their owner';

-- The partner the caller is signed in as, or null. Security invoker: a partner
-- can read their own row (policy below), which is all this needs.
create or replace function public.partner_id()
returns uuid
language sql
stable
set search_path = public
as $$
  select id from public.partners where user_id = auth.uid() and active;
$$;

revoke all on function public.partner_id() from public, anon;
grant execute on function public.partner_id() to authenticated;

-- ---------------------------------------------------------------------------
-- Ownership
-- ---------------------------------------------------------------------------

-- Restrict, not set null: a partner with prospects is switched off, never
-- deleted, so the record of who introduced whom survives.
alter table public.prospects
  add column owner_id uuid references public.partners (id) on delete restrict;

create index prospects_owner_idx on public.prospects (owner_id) where owner_id is not null;

comment on column public.prospects.owner_id is 'Partner who holds this prospect; null = Tenorworth. Set by trigger for partners, by hand for admins';

-- What a partner writes is theirs and dated now. Admins, the service role and
-- the lead trigger pass through untouched. Security definer because the
-- service role updates prospects too (prospect-photo) and must not need
-- EXECUTE on the helper functions; auth.uid() still reads the caller's token.
create or replace function public.prospects_partner_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_partner uuid;
begin
  if public.is_admin() then
    return new;
  end if;
  v_partner := public.partner_id();
  if v_partner is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.owner_id   := v_partner;
    new.created_at := now();
  else
    new.owner_id   := old.owner_id;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger prospects_partner_guard
  before insert or update on public.prospects
  for each row execute function public.prospects_partner_guard();

revoke all on function public.prospects_partner_guard() from public, anon, authenticated;

-- A partner cannot read `accounts`, so as security invoker this lookup found
-- nothing for them. As definer, a partner's contact at a company Tenorworth
-- already works is attached to that account, where an admin will see the
-- overlap. The partner still cannot read the account itself.
alter function public.prospects_attach_account() security definer;
revoke all on function public.prospects_attach_account() from public, anon, authenticated;

-- Every new lead belongs to a prospect: the one with that email, or a new one.
-- A new one arriving through a partner's booking link starts out theirs; an
-- existing prospect keeps whoever holds it.
create or replace function public.leads_attach_prospect()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if new.prospect_id is not null then
    return new;
  end if;

  -- Insert first so two submissions racing on a new email cannot both create
  -- a prospect; the loser falls through to the existing row.
  insert into public.prospects (name, email, company, source, owner_id)
  values (
    new.name, lower(new.email), new.company, new.source,
    (select id from public.partners where active and new.source = 'partner_' || slug)
  )
  on conflict (lower(email)) where email is not null do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.prospects where lower(email) = lower(new.email);

    update public.prospects
    set company = coalesce(company, new.company),
        stage   = case when stage = 'lost' then 'new'::public.prospect_stage else stage end
    where id = v_id;
  end if;

  new.prospect_id := v_id;
  return new;
end;
$$;

revoke all on function public.leads_attach_prospect() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.partners enable row level security;

revoke all on table public.partners from anon, authenticated;
grant select, insert, update, delete on table public.partners to authenticated;

create policy partners_admin on public.partners
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- A partner reads their own row: the app uses it to decide what to show.
create policy partners_self_read on public.partners
  for select to authenticated
  using (user_id = (select auth.uid()) and active);

-- Prospects: read, add and edit your own. No delete; a dead end is marked lost.
create policy prospects_partner_read on public.prospects
  for select to authenticated
  using (owner_id = (select public.partner_id()));

create policy prospects_partner_insert on public.prospects
  for insert to authenticated
  with check (owner_id = (select public.partner_id()));

create policy prospects_partner_update on public.prospects
  for update to authenticated
  using (owner_id = (select public.partner_id()))
  with check (owner_id = (select public.partner_id()));

-- Activity on your own prospects. Notes are shared between the partner and
-- Tenorworth; a partner removes only the notes they wrote.
create policy prospect_events_partner_read on public.prospect_events
  for select to authenticated
  using (exists (
    select 1 from public.prospects p
    where p.id = prospect_events.prospect_id and p.owner_id = (select public.partner_id())
  ));

create policy prospect_events_partner_note on public.prospect_events
  for insert to authenticated
  with check (
    kind = 'note' and author = (select auth.uid()) and exists (
      select 1 from public.prospects p
      where p.id = prospect_events.prospect_id and p.owner_id = (select public.partner_id())
    )
  );

create policy prospect_events_partner_delete_note on public.prospect_events
  for delete to authenticated
  using (
    kind = 'note' and author = (select auth.uid()) and exists (
      select 1 from public.prospects p
      where p.id = prospect_events.prospect_id and p.owner_id = (select public.partner_id())
    )
  );

-- So a partner sees that their contact wrote in or booked a call.
create policy leads_partner_read on public.leads
  for select to authenticated
  using (exists (
    select 1 from public.prospects p
    where p.id = leads.prospect_id and p.owner_id = (select public.partner_id())
  ));

create policy bookings_partner_read on public.bookings
  for select to authenticated
  using (exists (
    select 1 from public.leads l
    join public.prospects p on p.id = l.prospect_id
    where l.id = bookings.lead_id and p.owner_id = (select public.partner_id())
  ));
