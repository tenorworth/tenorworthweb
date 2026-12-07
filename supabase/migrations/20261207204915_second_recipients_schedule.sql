-- Second recipients follow the first touch at their account.
--
-- A credit union's first recipient gets the LinkedIn note; the people loaded with a next step
-- of "Second recipient, two days after the primary" were meant to follow two days later, but
-- nothing ever gave them a due date, so they never reached the notes queue. When anyone at an
-- account leaves step 0 (a logged touch 1, or "LinkedIn wants their email"), each colleague
-- still at step 0 whose next step names them a second recipient, with no due date yet, is due
-- two days later. "Optional" second recipients and holds stay where they are, and a due date
-- already set is never moved.
--
-- Security invoker: it updates only the colleagues the caller can update, so a partner's own
-- contact never schedules prospects the partner cannot see.

create or replace function public.prospects_schedule_second_recipients()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update public.prospects
     set next_step_due = (now() at time zone 'America/Los_Angeles')::date + 2
   where account_id = new.account_id
     and id <> new.id
     and coalesce(sequence_step, 0) = 0
     and stage not in ('won', 'lost')
     and next_step_due is null
     and next_step ~* 'second recipient'
     and next_step !~* '^\s*(hold|optional)';
  return null;
end;
$$;

create trigger prospects_schedule_second_recipients
  after update of sequence_step on public.prospects
  for each row
  when (coalesce(old.sequence_step, 0) = 0 and new.sequence_step >= 1 and new.account_id is not null)
  execute function public.prospects_schedule_second_recipients();
