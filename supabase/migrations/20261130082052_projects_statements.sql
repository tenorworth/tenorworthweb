-- Projects and partner statements: what happens after a prospect signs.
--
-- The Client Partner offer promises a partner two things here:
--
--   * A project board. "Where the answer is plain from the status of the
--     work, which you can see on the Tenorworth project board, you may answer
--     a simple question yourself." The partner is the client's first point of
--     contact (check-ins, scheduling, invoice follow-up), so they see each
--     engagement's status, its steps (who owes what, by when) and its
--     invoices. They do not change them; they add notes.
--   * A statement. "Payment goes out within fifteen days of each client
--     payment, with a statement showing the invoice and the amount."
--
-- Tables:
--
--   engagements         one per signed piece of work (Roadmap, Pilot, Rollout,
--                       retainer), for a client prospect. `partner_id` is the
--                       partner who is the client's point of contact.
--   engagement_steps    the checklist: what Tenorworth or the client owes, and when.
--   engagement_updates  notes on the work, from Tenorworth or the partner.
--   invoices            what Tenorworth billed and when it was paid. Entered by
--                       hand; the books stay where they are.
--   partner_shares      one per paid invoice on a partner's engagement: the
--                       partner's share, due fifteen days after the client paid,
--                       and when it was paid out. This is the statement.
--
-- A share is created when an invoice is marked paid, for the engagement's
-- partner at their `share_pct`, if their access is on. The exit and handover
-- terms (what continues after an account changes hands) are applied by an
-- admin editing or adding the share, with a note saying why. A share with a
-- note is never recalculated.

-- ---------------------------------------------------------------------------
-- Partner rate
-- ---------------------------------------------------------------------------

alter table public.partners
  add column share_pct numeric(5,2) not null default 10,
  add constraint partners_share_pct_ok check (share_pct between 0 and 100);

comment on column public.partners.share_pct is 'Percent of each client payment shared with the partner; 10 in the Client Partner offer';

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.engagements (
  id                uuid primary key default gen_random_uuid(),
  prospect_id       uuid not null references public.prospects (id) on delete restrict,
  partner_id        uuid references public.partners (id) on delete restrict,
  title             text not null,
  kind              text not null,
  status            text not null default 'planned',
  status_changed_at timestamptz not null default now(),
  status_note       text,             -- where it stands, in a sentence; what a partner can repeat to the client
  status_note_at    timestamptz,
  fee_usd           integer,          -- fixed fee, or the monthly fee of a retainer
  signed_on         date not null default current_date,
  starts_on         date,
  ends_on           date,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint engagements_title_len check (char_length(title) between 1 and 160),
  constraint engagements_kind_ok   check (kind in ('roadmap', 'pilot', 'rollout', 'retainer')),
  constraint engagements_status_ok check (status in ('planned', 'active', 'delivered', 'closed')),
  constraint engagements_note_len  check (status_note is null or char_length(status_note) <= 500),
  constraint engagements_fee_pos   check (fee_usd is null or fee_usd >= 0),
  constraint engagements_dates_ok  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create index engagements_prospect_idx on public.engagements (prospect_id);
create index engagements_partner_idx  on public.engagements (partner_id) where partner_id is not null;

comment on table  public.engagements            is 'Signed work for a client; the project board';
comment on column public.engagements.partner_id is 'Partner who is the client''s point of contact; null = Tenorworth. Defaults to the prospect''s holder when their introduction was confirmed';
comment on column public.engagements.status     is 'planned (signed, not started), active, delivered, closed';

create table public.engagement_steps (
  id            uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references public.engagements (id) on delete cascade,
  title         text not null,
  owner         text not null default 'tenorworth',   -- who owes it: tenorworth | client
  due_on        date,
  done_on       date,
  position      integer not null default 0,
  created_at    timestamptz not null default now(),
  constraint engagement_steps_title_len check (char_length(title) between 1 and 200),
  constraint engagement_steps_owner_ok  check (owner in ('tenorworth', 'client'))
);

create index engagement_steps_engagement_idx on public.engagement_steps (engagement_id, position);

create table public.engagement_updates (
  id            uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references public.engagements (id) on delete cascade,
  body          text not null,
  author        uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  constraint engagement_updates_body_len check (char_length(body) between 1 and 5000)
);

create index engagement_updates_engagement_idx on public.engagement_updates (engagement_id, created_at desc);

create table public.invoices (
  id            uuid primary key default gen_random_uuid(),
  engagement_id uuid not null references public.engagements (id) on delete restrict,
  number        text not null,
  amount_usd    numeric(12,2) not null,
  issued_on     date not null default current_date,
  due_on        date,
  paid_on       date,                 -- when the client's payment arrived
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint invoices_number_len check (char_length(number) between 1 and 40),
  constraint invoices_amount_pos check (amount_usd > 0),
  constraint invoices_dates_ok   check (due_on is null or due_on >= issued_on)
);

create unique index invoices_number_uq on public.invoices (lower(number));
create index invoices_engagement_idx on public.invoices (engagement_id);

-- Restrict on the invoice: one whose share was paid out cannot be deleted, so
-- the record of a payment to a partner survives. An unpaid share goes with it.
create table public.partner_shares (
  id            uuid primary key default gen_random_uuid(),
  invoice_id    uuid not null unique references public.invoices (id) on delete restrict,
  engagement_id uuid not null references public.engagements (id) on delete restrict,
  partner_id    uuid not null references public.partners (id) on delete restrict,
  pct           numeric(5,2) not null,
  amount_usd    numeric(12,2) not null,
  due_on        date not null,        -- fifteen days after the client paid
  paid_on       date,                 -- when Tenorworth paid the partner
  note          text,                 -- why the amount differs; set = never recalculated
  created_at    timestamptz not null default now(),
  constraint partner_shares_pct_ok    check (pct between 0 and 100),
  constraint partner_shares_amount_ok check (amount_usd >= 0),
  constraint partner_shares_note_len  check (note is null or char_length(note) <= 500)
);

create index partner_shares_partner_idx    on public.partner_shares (partner_id, due_on desc);
create index partner_shares_engagement_idx on public.partner_shares (engagement_id);

comment on table public.partner_shares is 'A partner''s share of one client payment: the lines of their statement';

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Dates the status and the note, and gives a new engagement its point of
-- contact: whoever holds the prospect, once Tenorworth confirmed the
-- introduction. Security definer so the lookup reads the prospect whoever
-- inserts; only admins can insert.
create or replace function public.engagements_touch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.partner_id is null then
      select owner_id into new.partner_id
      from public.prospects
      where id = new.prospect_id and intro_status = 'confirmed';
    end if;
    new.status_changed_at := now();
    new.status_note_at    := case when new.status_note is not null then now() end;
    return new;
  end if;

  new.updated_at := now();
  if new.status is distinct from old.status then
    new.status_changed_at := now();
  end if;
  if new.status_note is distinct from old.status_note then
    new.status_note_at := case when new.status_note is not null then now() end;
  end if;
  return new;
end;
$$;

create trigger engagements_touch
  before insert or update on public.engagements
  for each row execute function public.engagements_touch();

-- A signed engagement means the prospect is won.
create or replace function public.engagements_win_prospect()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.prospects set stage = 'won' where id = new.prospect_id and stage <> 'won';
  return null;
end;
$$;

create trigger engagements_win_prospect
  after insert on public.engagements
  for each row execute function public.engagements_win_prospect();

create or replace function public.invoices_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger invoices_touch
  before update on public.invoices
  for each row execute function public.invoices_touch();

-- The statement line. When an invoice is paid, the engagement's partner (if
-- their access is on) gets their share, due fifteen days later. A change to
-- the payment date or amount follows through to a share not yet paid out,
-- unless an admin has set it by hand (it has a note). An invoice marked
-- unpaid again loses a share not yet paid out.
create or replace function public.invoices_share()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_share   public.partner_shares;
  v_partner uuid;
  v_pct     numeric;
begin
  select * into v_share from public.partner_shares where invoice_id = new.id;

  if new.paid_on is null then
    delete from public.partner_shares where invoice_id = new.id and paid_on is null;
    return null;
  end if;

  if v_share.id is not null then
    if v_share.paid_on is null then
      update public.partner_shares
      set due_on     = new.paid_on + 15,
          amount_usd = case when note is null then round(new.amount_usd * pct / 100, 2) else amount_usd end
      where id = v_share.id;
    end if;
    return null;
  end if;

  select p.id, p.share_pct into v_partner, v_pct
  from public.engagements e
  join public.partners p on p.id = e.partner_id
  where e.id = new.engagement_id and p.active;

  if v_partner is not null then
    insert into public.partner_shares (invoice_id, engagement_id, partner_id, pct, amount_usd, due_on)
    values (new.id, new.engagement_id, v_partner, v_pct, round(new.amount_usd * v_pct / 100, 2), new.paid_on + 15);
  end if;
  return null;
end;
$$;

create trigger invoices_share
  after insert or update of paid_on, amount_usd on public.invoices
  for each row execute function public.invoices_share();

create or replace function public.invoices_drop_share()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.partner_shares where invoice_id = old.id and paid_on is null;
  return old;
end;
$$;

create trigger invoices_drop_share
  before delete on public.invoices
  for each row execute function public.invoices_drop_share();

revoke all on function public.engagements_touch()        from public, anon, authenticated;
revoke all on function public.engagements_win_prospect() from public, anon, authenticated;
revoke all on function public.invoices_share()           from public, anon, authenticated;
revoke all on function public.invoices_drop_share()      from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
-- Admins: everything. A partner: the engagements they are the point of
-- contact for, or earn a share on, with their steps, notes and invoices; their
-- own shares; notes they write on engagements they look after. Nothing for
-- anyone else.
--
-- The partner policies on steps, notes and invoices ask whether the
-- engagement is visible, and that subquery is itself filtered by the
-- engagements policies, so the rule lives in one place. The engagements policy
-- reads partner_shares, whose own policy reads nothing else, so there is no
-- loop.

alter table public.engagements        enable row level security;
alter table public.engagement_steps   enable row level security;
alter table public.engagement_updates enable row level security;
alter table public.invoices           enable row level security;
alter table public.partner_shares     enable row level security;

revoke all on table public.engagements, public.engagement_steps, public.engagement_updates,
                    public.invoices, public.partner_shares from anon, authenticated;
grant select, insert, update, delete on table public.engagements, public.engagement_steps,
                    public.engagement_updates, public.invoices, public.partner_shares to authenticated;

create policy engagements_admin on public.engagements
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy engagement_steps_admin on public.engagement_steps
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy invoices_admin on public.invoices
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy partner_shares_admin on public.partner_shares
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy engagement_updates_admin_read on public.engagement_updates
  for select to authenticated using (public.is_admin());
create policy engagement_updates_admin_write on public.engagement_updates
  for insert to authenticated with check (public.is_admin() and author = (select auth.uid()));
create policy engagement_updates_admin_delete on public.engagement_updates
  for delete to authenticated using (public.is_admin());

create policy partner_shares_partner_read on public.partner_shares
  for select to authenticated
  using (partner_id = (select public.partner_id()));

create policy engagements_partner_read on public.engagements
  for select to authenticated
  using (
    partner_id = (select public.partner_id())
    or exists (
      select 1 from public.partner_shares s
      where s.engagement_id = engagements.id and s.partner_id = (select public.partner_id())
    )
  );

create policy engagement_steps_partner_read on public.engagement_steps
  for select to authenticated
  using (exists (select 1 from public.engagements e where e.id = engagement_steps.engagement_id));

create policy invoices_partner_read on public.invoices
  for select to authenticated
  using (exists (select 1 from public.engagements e where e.id = invoices.engagement_id));

create policy engagement_updates_partner_read on public.engagement_updates
  for select to authenticated
  using (exists (select 1 from public.engagements e where e.id = engagement_updates.engagement_id));

-- Notes only on the engagements they currently look after.
create policy engagement_updates_partner_write on public.engagement_updates
  for insert to authenticated
  with check (
    author = (select auth.uid()) and exists (
      select 1 from public.engagements e
      where e.id = engagement_updates.engagement_id and e.partner_id = (select public.partner_id())
    )
  );

create policy engagement_updates_partner_delete on public.engagement_updates
  for delete to authenticated
  using (
    author = (select auth.uid())
    and exists (select 1 from public.engagements e where e.id = engagement_updates.engagement_id)
  );
