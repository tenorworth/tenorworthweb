-- Partner introductions: Tenorworth's answer, dated.
--
-- A partner registers an introduction by adding the person to their pipeline
-- (or the person books through the partner's link). The Client Partner offer
-- then promises three things the app has to show:
--
--   1. Tenorworth confirms the introduction, or says why not, within five
--      business days.
--   2. A confirmed introduction is protected for six months from the day it
--      was registered, and for as long as a proposal is out.
--   3. The partner can see the date of the answer, including a "no".
--
-- The answer lives on the prospect: `intro_status` (pending, confirmed,
-- declined), `intro_decided_at` and `intro_note`, the reason the partner reads.
-- The database dates the answer, so the record is the evidence. Five business
-- days and six months are computed in the app (frontend/src/lib/pipeline.ts)
-- from `created_at`, which a partner already cannot change.
--
-- It also reserves the stages from Discovery on for Tenorworth. "Proposal
-- sent" extends the protection and "Won" starts an account, so a partner moves
-- a prospect only between New, Contacted, Call booked and Lost.

alter table public.prospects
  add column intro_status     text,
  add column intro_decided_at timestamptz,
  add column intro_note       text;

alter table public.prospects
  add constraint prospects_intro_note_len check (intro_note is null or char_length(intro_note) <= 500),
  -- Tenorworth's own prospects have no introduction; a partner's always has
  -- one, and only an answer carries a date.
  add constraint prospects_intro_shape check (
       (owner_id is null     and intro_status is null      and intro_decided_at is null)
    or (owner_id is not null and intro_status = 'pending'  and intro_decided_at is null)
    or (owner_id is not null and intro_status in ('confirmed', 'declined') and intro_decided_at is not null)
  );

comment on column public.prospects.intro_status     is 'A partner''s introduction: pending, confirmed or declined. Null = Tenorworth''s own prospect';
comment on column public.prospects.intro_decided_at is 'When Tenorworth answered; set by trigger. The partner sees it';
comment on column public.prospects.intro_note       is 'Tenorworth''s reason, shown to the partner (mainly for a decline)';

-- Replaces the guard from 20261130081946_partners.sql.
create or replace function public.prospects_partner_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin   boolean := public.is_admin();
  v_partner uuid;
begin
  if not v_admin then
    v_partner := public.partner_id();
  end if;

  -- A partner. What they add is theirs, dated now, and waits for Tenorworth's
  -- answer. Afterwards the holder, the date and the answer are not theirs to
  -- change, and the stages from Discovery on are Tenorworth's.
  if v_partner is not null then
    if tg_op = 'INSERT' then
      new.owner_id         := v_partner;
      new.created_at       := now();
      new.intro_status     := 'pending';
      new.intro_decided_at := null;
      new.intro_note       := null;
      if new.stage not in ('new', 'contacted', 'call_booked', 'lost') then
        raise exception 'A new prospect starts at New, Contacted, Call booked or Lost.';
      end if;
    else
      new.owner_id         := old.owner_id;
      new.created_at       := old.created_at;
      new.intro_status     := old.intro_status;
      new.intro_decided_at := old.intro_decided_at;
      new.intro_note       := old.intro_note;
      if new.stage is distinct from old.stage and not (
           old.stage in ('new', 'contacted', 'call_booked', 'lost')
       and new.stage in ('new', 'contacted', 'call_booked', 'lost')
      ) then
        raise exception 'Tenorworth moves a prospect into and out of Discovery, Proposal sent and Won.';
      end if;
    end if;
    return new;
  end if;

  -- Everyone else: admins, the lead trigger, the service role.
  if new.owner_id is null then
    new.intro_status     := null;
    new.intro_decided_at := null;
    new.intro_note       := null;
  elsif tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id then
    -- A new holder. An admin handing a prospect to a partner has answered by
    -- doing so; one arriving through a partner's booking link waits for an
    -- answer like any other introduction.
    new.intro_status     := case when v_admin then 'confirmed' else 'pending' end;
    new.intro_decided_at := case when v_admin then now() end;
    new.intro_note       := null;
  elsif new.intro_status is distinct from old.intro_status then
    -- Tenorworth's answer, or taking it back. The database dates it.
    if new.intro_status = 'pending' then
      new.intro_decided_at := null;
      new.intro_note       := null;
    else
      new.intro_decided_at := now();
    end if;
  else
    new.intro_decided_at := old.intro_decided_at;
  end if;
  return new;
end;
$$;

revoke all on function public.prospects_partner_guard() from public, anon, authenticated;
