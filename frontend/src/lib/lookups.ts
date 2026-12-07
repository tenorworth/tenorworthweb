// LinkedIn lookups: contacts the touch 1 search did not turn up, queued for a scheduled Claude
// task that researches them on the open web and writes back what it found. Asking puts the
// contact on hold (off the notes list); resolving puts their step back, and each action below
// first does what it is named for. Schema and triggers:
// supabase/migrations/20261207211240_prospect_lookups.sql.
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { todayYmd, type Prospect } from './pipeline';

export type LookupState = 'queued' | 'working' | 'found' | 'no_profile' | 'left' | 'unclear';
export type LookupAction = 'use_profile' | 'email_instead' | 'lost' | 'dismiss';

export interface Lookup {
  id: string;
  prospect_id: string;
  state: LookupState;
  tried: string | null;
  finding: string | null;
  linkedin_url: string | null;
  sources: string | null;
  prior_next_step: string | null;
  prior_next_step_due: string | null;
  researched_at: string | null;
  resolved_at: string | null;
  resolution: string | null;
  created_at: string;
  updated_at: string;
}

// An open lookup with the contact and their account, for the review list on /accounts.
export interface LookupRow extends Lookup {
  prospects: (Prospect & { accounts: { id: string; name: string } | null }) | null;
}

export const LOOKUP_LABELS: Record<LookupState, string> = {
  queued: 'Waiting for Claude',
  working: 'Claude is looking',
  found: 'Profile found',
  no_profile: 'Not on LinkedIn',
  left: 'No longer there',
  unclear: 'Could not tell',
};

export const hasFinding = (l: Pick<Lookup, 'state'>) => l.state !== 'queued' && l.state !== 'working';

function db() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

function fail(error: { message: string; code?: string } | null): void {
  if (!error) return;
  if (error.code === '23505') throw new Error('Claude is already looking for this person.');
  throw new Error(error.message);
}

function refresh(qc: QueryClient, prospectId: string) {
  qc.invalidateQueries({ queryKey: ['lookups'] });
  qc.invalidateQueries({ queryKey: ['accounts'] });
  qc.invalidateQueries({ queryKey: ['account'] });
  qc.invalidateQueries({ queryKey: ['prospects'] });
  qc.invalidateQueries({ queryKey: ['prospect', prospectId] });
  qc.invalidateQueries({ queryKey: ['activity', prospectId] });
}

// Every open lookup. Few at a time, so both account pages read the whole list.
export function useOpenLookups() {
  return useQuery({
    queryKey: ['lookups'],
    queryFn: async () => {
      const { data, error } = await db()
        .from('prospect_lookups')
        .select('*, prospects (*, accounts (id, name))')
        .is('resolved_at', null)
        .order('created_at');
      fail(error);
      return data as LookupRow[];
    },
  });
}

// "Can't find them": `tried` records what was searched, for the research task to do better.
export function useRequestLookup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ p, tried }: { p: Prospect; tried: string }) => {
      const { error } = await db().from('prospect_lookups').insert({ prospect_id: p.id, tried });
      fail(error);
    },
    onSuccess: (_data, { p }) => refresh(qc, p.id),
  });
}

// The contact's change goes first and the lookup is closed second: closing puts the old step
// back only while the hold is still there, so a new step set by the action stays.
export function useResolveLookup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ lookup, p, action }: { lookup: Lookup; p: Prospect; action: LookupAction }) => {
      let patch: Partial<Prospect> | null = null;
      if (action === 'use_profile' && lookup.linkedin_url) {
        patch = { linkedin_url: lookup.linkedin_url };
      } else if (action === 'email_instead' && (p.sequence_step ?? 0) === 0) {
        // As "LinkedIn wants their email": touch 2 due today, with nothing logged as sent.
        patch = {
          sequence_step: 1,
          next_step: `Touch 2: email. Not on LinkedIn as far as we can tell, so no note went out${p.email ? '' : '; find their address first'}`,
          next_step_due: todayYmd(),
        };
      } else if (action === 'lost') {
        patch = { stage: 'lost' };
      }
      if (patch) {
        const { error } = await db().from('prospects').update(patch).eq('id', p.id);
        fail(error);
      }
      const resolution = { use_profile: 'used_profile', email_instead: 'email_instead', lost: 'lost', dismiss: 'dismissed' }[action];
      const { error } = await db()
        .from('prospect_lookups')
        .update({ resolved_at: new Date().toISOString(), resolution })
        .eq('id', lookup.id);
      fail(error);
    },
    onSuccess: (_data, { p }) => refresh(qc, p.id),
  });
}
