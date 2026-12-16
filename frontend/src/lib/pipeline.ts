// Prospect pipeline: types, labels and the Supabase queries behind /pipeline.
// Schema and access rules: supabase/migrations/20261007000000_pipeline.sql,
// 20261130081946_partners.sql for who sees which prospects, and
// 20261130082006_partner_introductions.sql for Tenorworth's answer to a partner's introduction.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { fetchAll } from './fetchAll';

export const STAGES = [
  { id: 'new', label: 'New' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'call_booked', label: 'Call booked' },
  { id: 'discovery', label: 'Discovery' },
  { id: 'proposal', label: 'Proposal sent' },
  { id: 'won', label: 'Won' },
  { id: 'lost', label: 'Lost' },
] as const;

export type Stage = (typeof STAGES)[number]['id'];
export const OPEN_STAGES: Stage[] = ['new', 'contacted', 'call_booked', 'discovery', 'proposal'];
export const stageLabel = (s: Stage) => STAGES.find((x) => x.id === s)?.label ?? s;

// A partner moves a prospect only between these. Discovery, Proposal sent and Won are Tenorworth's,
// because a proposal extends an introduction's protection and a win starts an account. The database
// refuses anything else; this keeps the screens from offering it.
export const PARTNER_STAGES: Stage[] = ['new', 'contacted', 'call_booked', 'lost'];
export const partnerCanMove = (from: Stage, to: Stage) => PARTNER_STAGES.includes(from) && PARTNER_STAGES.includes(to);
export const PARTNER_STAGE_RULE = 'Tenorworth moves a prospect into and out of Discovery, Proposal sent and Won.';

export const OFFERS = [
  { id: 'roadmap', label: 'AI Readiness Roadmap' },
  { id: 'pilot', label: 'Pilot' },
  { id: 'retainer', label: 'Fractional AI Architect' },
] as const;

// Same ids as INDUSTRY_IDS in marketing/src/config/industries.ts.
export const SECTORS = [
  { id: 'community-healthcare', label: 'Healthcare' },
  { id: 'credit-unions', label: 'Credit unions and RIAs' },
  { id: 'law-firms', label: 'Law firms' },
  { id: 'life-sciences', label: 'Life sciences' },
  { id: 'hospitality', label: 'Hospitality' },
  { id: 'insurance', label: 'Insurance' },
  { id: 'med-spas', label: 'Med spas' },
] as const;

// Sources for prospects added by hand. Website leads carry the CTA's source.
export const MANUAL_SOURCES = [
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'event', label: 'Event' },
  { id: 'referral', label: 'Referral' },
  { id: 'other', label: 'Other' },
] as const;

const SOURCE_LABELS: Record<string, string> = {
  ...Object.fromEntries(MANUAL_SOURCES.map((s) => [s.id, s.label])),
  card: 'Card',
  card_qr: 'Card (QR)',
  card_nfc: 'Card (NFC)',
  book_page: 'Website',
};

export function sourceLabel(source: string | null): string {
  if (!source) return 'Unknown';
  if (source.startsWith('partner_')) return 'Partner booking link';
  return SOURCE_LABELS[source] ?? `Website · ${source.replace(/_/g, ' ')}`;
}

export const sectorLabel = (id: string | null) => SECTORS.find((s) => s.id === id)?.label ?? null;
export const offerLabel = (id: string | null) => OFFERS.find((o) => o.id === id)?.label ?? null;

export interface Prospect {
  id: string;
  name: string;
  email: string | null;
  company: string | null;
  title: string | null;
  phone: string | null;
  linkedin_url: string | null;
  website: string | null;
  sector: string | null;
  offer: string | null;
  value_usd: number | null;
  source: string | null;
  met_at: string | null;
  problems: string | null;
  stage: Stage;
  stage_changed_at: string;
  next_step: string | null;
  next_step_due: string | null;
  lost_reason: string | null;
  owner_id: string | null;        // the partner who holds them; null = Tenorworth. Partners cannot change it
  intro_status: IntroStatus | null;  // Tenorworth's answer to the partner's introduction; null when owner_id is
  intro_decided_at: string | null;   // when it answered, dated by the database
  intro_note: string | null;         // its reason, which the partner reads
  account_id: string | null;      // the organisation on /accounts; filled by company name
  sequence_step: number;          // highest outbound touch logged (0 = none); 1 also when LinkedIn blocked the note
  last_touch_at: string | null;
  photo_url: string | null;          // headshot, hotlinked from where it was found
  photo_source: string | null;       // page it came from, or 'gravatar'; null if pasted
  photo_checked_at: string | null;   // last photo search; null = never
  created_at: string;
  updated_at: string;
}

export type ProspectInput = Partial<Omit<Prospect, 'id' | 'created_at' | 'updated_at' | 'stage_changed_at' | 'intro_decided_at'>>;

export type IntroStatus = 'pending' | 'confirmed' | 'declined';

export interface Lead {
  id: string;
  name: string;
  email: string;
  company: string | null;
  message: string | null;
  source: string | null;
  timezone: string | null;
  created_at: string;
  bookings: Booking[];
}

export interface Booking {
  id: string;
  start_at: string;
  end_at: string;
  status: 'confirmed' | 'cancelled';
  html_link: string | null;
  created_at: string;
}

export interface ProspectEvent {
  id: string;
  kind: 'note' | 'stage';
  body: string | null;
  from_stage: Stage | null;
  to_stage: Stage | null;
  author: string | null;
  created_at: string;
}

function db() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

function fail(error: { message: string; code?: string } | null): void {
  if (!error) return;
  // One prospect per email across everyone, so this can be a person the viewer cannot see.
  if (error.code === '23505') {
    throw new Error('That email is already in the pipeline. If you cannot find them, they are held by Tenorworth or another partner. Write to Tenorworth if you think they should be yours.');
  }
  throw new Error(error.message);
}

export function useProspects() {
  return useQuery({
    queryKey: ['prospects'],
    queryFn: () => fetchAll<Prospect>((from, to) =>
      db().from('prospects').select('*').order('stage_changed_at', { ascending: false }).order('id').range(from, to)),
  });
}

// Suggestions for "Met at": places already used, plus field calendar events
// from the last 90 days, so a prospect met at a listed event gets its exact title.
export function useMetAtOptions() {
  return useQuery({
    queryKey: ['met-at-options'],
    queryFn: async () => {
      const today = new Date();
      const since = new Date(today.getTime() - 90 * 86_400_000);
      const ymd = (d: Date) => d.toISOString().slice(0, 10);
      const [used, events] = await Promise.all([
        fetchAll<{ met_at: string }>((from, to) =>
          db().from('prospects').select('met_at').not('met_at', 'is', null).order('id').range(from, to)),
        db()
          .from('field_events')
          .select('title, starts_at')
          .gte('starts_at', ymd(since))
          .lte('starts_at', `${ymd(today)}T23:59:59`)
          .eq('cancelled', false)
          .order('starts_at', { ascending: false }),
      ]);
      fail(events.error);
      const names = [
        ...used.map((r) => r.met_at),
        ...(events.data as { title: string }[]).map((r) => r.title),
      ];
      return [...new Set(names)];
    },
    staleTime: 5 * 60_000,
  });
}

export function useProspect(id: string) {
  return useQuery({
    queryKey: ['prospect', id],
    queryFn: async () => {
      const { data, error } = await db().from('prospects').select('*').eq('id', id).maybeSingle();
      fail(error);
      return data as Prospect | null;
    },
  });
}

export function useActivity(id: string) {
  return useQuery({
    queryKey: ['activity', id],
    queryFn: async () => {
      const [leads, events] = await Promise.all([
        db()
          .from('leads')
          .select('id, name, email, company, message, source, timezone, created_at, bookings (id, start_at, end_at, status, html_link, created_at)')
          .eq('prospect_id', id)
          .order('created_at', { ascending: false }),
        db().from('prospect_events').select('*').eq('prospect_id', id).order('created_at', { ascending: false }),
      ]);
      fail(leads.error);
      fail(events.error);
      return { leads: leads.data as Lead[], events: events.data as ProspectEvent[] };
    },
  });
}

export function useUpdateProspect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: ProspectInput }) => {
      const { data, error } = await db().from('prospects').update(patch).eq('id', id).select('*').single();
      fail(error);
      return data as Prospect;
    },
    // Move the card straight away; the refetch settles it.
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: ['prospects'] });
      const before = qc.getQueryData<Prospect[]>(['prospects']);
      qc.setQueryData<Prospect[]>(['prospects'], (list) =>
        list?.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      );
      return { before };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.before) qc.setQueryData(['prospects'], ctx.before);
    },
    onSettled: (_data, _err, { id }) => {
      qc.invalidateQueries({ queryKey: ['prospects'] });
      qc.invalidateQueries({ queryKey: ['prospect', id] });
      qc.invalidateQueries({ queryKey: ['activity', id] });
    },
  });
}

export function useCreateProspect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ prospect, note }: { prospect: ProspectInput & { name: string }; note?: string }) => {
      const { data, error } = await db().from('prospects').insert(prospect).select('*').single();
      fail(error);
      const created = data as Prospect;
      if (note) {
        const { error: noteErr } = await db()
          .from('prospect_events')
          .insert({ prospect_id: created.id, kind: 'note', body: note });
        fail(noteErr);
      }
      return created;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['prospects'] }),
  });
}

export function useDeleteProspect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().from('prospects').delete().eq('id', id);
      fail(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['prospects'] }),
  });
}

export function useAddNote(prospectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => {
      const { error } = await db()
        .from('prospect_events')
        .insert({ prospect_id: prospectId, kind: 'note', body });
      fail(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activity', prospectId] }),
  });
}

export function useDeleteNote(prospectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().from('prospect_events').delete().eq('id', id);
      fail(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activity', prospectId] }),
  });
}

// ── Photos ──────────────────────────────────────────────────────────────────
// The prospect-photo Edge Function searches Gravatar and the prospect's
// website and saves what it finds on the row (supabase/functions/prospect-photo).

type PhotoFields = Pick<Prospect, 'photo_url' | 'photo_source' | 'photo_checked_at'>;

async function lookUpPhoto(id: string): Promise<PhotoFields & { found: boolean }> {
  const { data, error } = await db().functions.invoke('prospect-photo', { body: { id } });
  if (error) {
    const res = (error as { context?: Response }).context;
    const detail = await res?.json?.().catch(() => null);
    throw new Error(detail?.error ?? (res?.status ? `${error.message} (${res.status})` : error.message));
  }
  return data;
}

function patchCached(qc: QueryClient, id: string, patch: Partial<Prospect>) {
  qc.setQueryData<Prospect[]>(['prospects'], (list) => list?.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  qc.setQueryData<Prospect | null>(['prospect', id], (p) => (p ? { ...p, ...patch } : p));
}

/** Never searched, and something to search with. */
export const needsPhotoSearch = (p: Prospect) => !p.photo_url && !p.photo_checked_at && !!(p.website || p.email);

export function useFindPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: lookUpPhoto,
    onSuccess: ({ found: _found, ...photo }, id) => patchCached(qc, id, photo),
  });
}

/**
 * "Find photos": searches every prospect never searched, three at a time. One
 * failed request (a site that ran the function out of time) is skipped and
 * left for the next run; three in a row means the function or the session is
 * down, so the run stops.
 */
export function useFindPhotos(prospects: Prospect[] | undefined) {
  const qc = useQueryClient();
  const todo = useMemo(() => (prospects ?? []).filter(needsPhotoSearch), [prospects]);
  const [run, setRun] = useState<{
    total: number; done: number; found: number; failed: number; active: boolean; error?: string;
  } | null>(null);
  const stopped = useRef(false);
  useEffect(() => () => { stopped.current = true; }, []);

  async function start() {
    const queue = [...todo];
    let failedInARow = 0;
    stopped.current = false;
    setRun({ total: queue.length, done: 0, found: 0, failed: 0, active: true });
    const worker = async () => {
      for (let p = queue.shift(); p && !stopped.current; p = queue.shift()) {
        try {
          const { found, ...photo } = await lookUpPhoto(p.id);
          failedInARow = 0;
          patchCached(qc, p.id, photo);
          setRun((r) => r && { ...r, done: r.done + 1, found: r.found + (found ? 1 : 0) });
        } catch (e) {
          const fatal = ++failedInARow >= 3;
          if (fatal) stopped.current = true;
          setRun((r) => r && {
            ...r, done: r.done + 1, failed: r.failed + 1, error: fatal ? (e as Error).message : r.error,
          });
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setRun((r) => r && { ...r, active: false });
  }

  return { remaining: todo.length, run, start, stop: () => { stopped.current = true; } };
}

// ── Formatting ──────────────────────────────────────────────────────────────

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const formatUsd = (n: number) => usd.format(n);

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

export const formatDate = (d: string | Date) =>
  new Date(d).toLocaleDateString('en-US', { dateStyle: 'medium' });

// next_step_due is a plain date; parse it as local midnight, not UTC.
const localDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const formatDue = (ymd: string) =>
  localDate(ymd).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** A plain date (YYYY-MM-DD) with its year, read as a local date. */
export const formatDay = (ymd: string) => localDate(ymd).toLocaleDateString('en-US', { dateStyle: 'medium' });

export function isOverdue(ymd: string | null): boolean {
  if (!ymd) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return localDate(ymd) < today;
}

// Today as YYYY-MM-DD in local time, to compare with next_step_due.
export function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function daysSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

// ── Introductions ───────────────────────────────────────────────────────────
// The Client Partner offer: Tenorworth answers an introduction within five business days of its
// registration, and a confirmed one is protected for six months from that day, and for as long as
// a proposal is out. Registration is the prospect's created_at, which a partner cannot change.
// Public holidays are not counted out.

export const CONFIRM_BUSINESS_DAYS = 5;
export const PROTECTION_MONTHS = 6;

/** The day Tenorworth's answer is due. */
export function answerDue(registered: string): Date {
  const d = new Date(registered);
  for (let left = CONFIRM_BUSINESS_DAYS; left > 0;) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) left--;
  }
  return d;
}

/** The last day of the six months; a 31st with no match falls back to the month's end. */
export function protectedUntil(registered: string): Date {
  const from = new Date(registered);
  const d = new Date(from);
  d.setMonth(d.getMonth() + PROTECTION_MONTHS);
  if (d.getDate() !== from.getDate()) d.setDate(0);
  return d;
}

/** Where the introduction stands, in one line, for the partner and for Tenorworth alike. */
export function introStanding(p: Prospect): string | null {
  if (p.intro_status === 'pending') {
    const due = answerDue(p.created_at);
    return due < new Date()
      ? `Waiting for Tenorworth's answer, which was due ${formatDate(due)}`
      : `Waiting for Tenorworth's answer, due by ${formatDate(due)}`;
  }
  if (p.intro_status === 'declined') return `Declined on ${formatDate(p.intro_decided_at!)}`;
  if (p.intro_status !== 'confirmed') return null;

  const confirmed = `Confirmed on ${formatDate(p.intro_decided_at!)}`;
  if (p.stage === 'won' || p.stage === 'lost') return confirmed;
  if (p.stage === 'proposal') return `${confirmed} · protected while the proposal is out`;
  const until = protectedUntil(p.created_at);
  return until < new Date()
    ? `${confirmed} · protection ended ${formatDate(until)}`
    : `${confirmed} · protected to ${formatDate(until)}`;
}
