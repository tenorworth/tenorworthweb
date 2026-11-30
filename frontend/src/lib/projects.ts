// Projects (signed engagements) and partner statements: types, labels and the Supabase queries
// behind /projects and /statements. Schema and access rules:
// supabase/migrations/20261130082052_projects_statements.sql.
//
// Embeds name their foreign key (`table!constraint`) because partner_shares links engagements,
// invoices and partners to each other, which PostgREST could otherwise read as many-to-many.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';

export const KINDS = [
  { id: 'roadmap', label: 'AI Readiness Roadmap' },
  { id: 'pilot', label: 'Pilot' },
  { id: 'rollout', label: 'Rollout' },
  { id: 'retainer', label: 'Fractional AI Architect' },
] as const;
export type Kind = (typeof KINDS)[number]['id'];
export const kindLabel = (k: string) => KINDS.find((x) => x.id === k)?.label ?? k;

export const STATUSES = [
  { id: 'planned', label: 'Signed' },
  { id: 'active', label: 'In progress' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'closed', label: 'Closed' },
] as const;
export type Status = (typeof STATUSES)[number]['id'];
export const statusLabel = (s: string) => STATUSES.find((x) => x.id === s)?.label ?? s;

export type StepOwner = 'tenorworth' | 'client';

export interface Step {
  id: string;
  engagement_id: string;
  title: string;
  owner: StepOwner;
  due_on: string | null;
  done_on: string | null;
  position: number;
}

export interface Share {
  id: string;
  invoice_id: string;
  engagement_id: string;
  partner_id: string;
  pct: number;
  amount_usd: number;
  due_on: string;           // fifteen days after the client paid
  paid_on: string | null;   // when Tenorworth paid the partner
  note: string | null;      // why the amount was set by hand; such a share is never recalculated
}

export interface Invoice {
  id: string;
  engagement_id: string;
  number: string;
  amount_usd: number;
  issued_on: string;
  due_on: string | null;
  paid_on: string | null;
  share: Share | null;      // only for an admin, or the partner it belongs to
}

export interface ClientRef {
  id: string;
  name: string;
  company: string | null;
  photo_url: string | null;
}

export interface Engagement {
  id: string;
  prospect_id: string;
  partner_id: string | null;   // the partner who is the client's point of contact
  title: string;
  kind: Kind;
  status: Status;
  status_changed_at: string;
  status_note: string | null;
  status_note_at: string | null;
  fee_usd: number | null;
  signed_on: string;
  starts_on: string | null;
  ends_on: string | null;
  created_at: string;
  client: ClientRef | null;    // null when the viewer cannot see the prospect
  steps: Step[];
  invoices: Invoice[];
}

export interface EngagementUpdate {
  id: string;
  engagement_id: string;
  body: string;
  author: string | null;
  created_at: string;
}

export type EngagementInput = Partial<Pick<Engagement,
  'title' | 'kind' | 'status' | 'status_note' | 'fee_usd' | 'signed_on' | 'starts_on' | 'ends_on' | 'partner_id'>>;

// Starting checklists, from what tenorworth.com/services says each engagement delivers. Days count
// from the start date. They are a first draft for each new engagement; edit them there.
const TEMPLATES: Record<Kind, { title: string; owner: StepOwner; day: number }[]> = {
  roadmap: [
    { title: 'Kickoff call', owner: 'tenorworth', day: 0 },
    { title: 'Interview list and calendar slots', owner: 'client', day: 2 },
    { title: 'Policies and system inventory shared', owner: 'client', day: 3 },
    { title: 'Interviews with operations, compliance and staff', owner: 'tenorworth', day: 7 },
    { title: 'Draft roadmap review', owner: 'tenorworth', day: 11 },
    { title: 'Final readout and written pilot plan', owner: 'tenorworth', day: 14 },
  ],
  pilot: [
    { title: 'Kickoff call', owner: 'tenorworth', day: 0 },
    { title: 'Scope, success metric and data boundary signed off', owner: 'client', day: 5 },
    { title: 'Environment and data access', owner: 'client', day: 7 },
    { title: 'Working system in the client environment', owner: 'tenorworth', day: 25 },
    { title: 'Staff training and runbook', owner: 'tenorworth', day: 32 },
    { title: 'Measured result reported', owner: 'tenorworth', day: 38 },
  ],
  rollout: [
    { title: 'Kickoff call', owner: 'tenorworth', day: 0 },
    { title: 'Rollout plan agreed: workflows, sites and order', owner: 'client', day: 10 },
    { title: 'First monthly progress review', owner: 'tenorworth', day: 30 },
  ],
  retainer: [
    { title: 'Kickoff call', owner: 'tenorworth', day: 0 },
    { title: 'Access to vendors, contracts and current tools', owner: 'client', day: 7 },
    { title: 'First monthly program review', owner: 'tenorworth', day: 30 },
  ],
};

function db() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

function fail(error: { message: string; code?: string } | null): void {
  if (!error) return;
  if (error.code === '23505') throw new Error('An invoice with that number already exists.');
  if (error.code === '23503') throw new Error('This is still referenced elsewhere: a share already paid out keeps its invoice.');
  throw new Error(error.message);
}

// PostgREST returns a one-to-one embed as an object, or as a list on older versions.
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

const ENGAGEMENT_SELECT = `*,
  client:prospects!engagements_prospect_id_fkey (id, name, company, photo_url),
  steps:engagement_steps!engagement_steps_engagement_id_fkey (*),
  invoices:invoices!invoices_engagement_id_fkey (*, share:partner_shares!partner_shares_invoice_id_fkey (*))`;

type RawEngagement = Omit<Engagement, 'invoices'> & { invoices: (Omit<Invoice, 'share'> & { share: Share | Share[] | null })[] };

function shape(raw: RawEngagement): Engagement {
  return {
    ...raw,
    steps: [...raw.steps].sort((a, b) => a.position - b.position || (a.due_on ?? '9').localeCompare(b.due_on ?? '9')),
    invoices: raw.invoices
      .map((i) => ({ ...i, amount_usd: Number(i.amount_usd), share: normShare(one(i.share)) }))
      .sort((a, b) => a.issued_on.localeCompare(b.issued_on)),
  };
}

const normShare = (s: Share | null) => (s ? { ...s, pct: Number(s.pct), amount_usd: Number(s.amount_usd) } : null);

export function useEngagements() {
  return useQuery({
    queryKey: ['engagements'],
    queryFn: async () => {
      const { data, error } = await db().from('engagements').select(ENGAGEMENT_SELECT).order('status_changed_at', { ascending: false });
      fail(error);
      return (data as unknown as RawEngagement[]).map(shape);
    },
  });
}

export function useEngagement(id: string) {
  return useQuery({
    queryKey: ['engagement', id],
    queryFn: async () => {
      const { data, error } = await db().from('engagements').select(ENGAGEMENT_SELECT).eq('id', id).maybeSingle();
      fail(error);
      return data ? shape(data as unknown as RawEngagement) : null;
    },
  });
}

/** Engagements for one prospect, for the prospect page. */
export function useProspectEngagements(prospectId: string) {
  return useQuery({
    queryKey: ['engagements', 'prospect', prospectId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('engagements')
        .select('id, title, kind, status, signed_on')
        .eq('prospect_id', prospectId)
        .order('signed_on', { ascending: false });
      fail(error);
      return data as Pick<Engagement, 'id' | 'title' | 'kind' | 'status' | 'signed_on'>[];
    },
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return (id?: string) => {
    qc.invalidateQueries({ queryKey: ['engagements'] });
    qc.invalidateQueries({ queryKey: ['shares'] });
    if (id) qc.invalidateQueries({ queryKey: ['engagement', id] });
  };
}

const addDays = (ymd: string, days: number) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

/**
 * Starts an engagement for a prospect, with the kind's starting checklist dated from today. The
 * database gives it the prospect's partner as point of contact (when their introduction was
 * confirmed) and marks the prospect won.
 */
export function useCreateEngagement() {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: { prospect_id: string; title: string; kind: Kind; fee_usd: number | null; starts_on: string }) => {
      const { data, error } = await db().from('engagements').insert(input).select('id').single();
      fail(error);
      const id = (data as { id: string }).id;
      const steps = TEMPLATES[input.kind].map((s, i) => ({
        engagement_id: id, title: s.title, owner: s.owner, due_on: addDays(input.starts_on, s.day), position: i,
      }));
      const { error: stepsErr } = await db().from('engagement_steps').insert(steps);
      fail(stepsErr);
      return id;
    },
    onSuccess: (_id, input) => {
      invalidate();
      qc.invalidateQueries({ queryKey: ['prospect', input.prospect_id] });
      qc.invalidateQueries({ queryKey: ['prospects'] });
      qc.invalidateQueries({ queryKey: ['activity', input.prospect_id] });
    },
  });
}

export function useUpdateEngagement(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (patch: EngagementInput) => {
      const { error } = await db().from('engagements').update(patch).eq('id', id);
      fail(error);
    },
    onSettled: () => invalidate(id),
  });
}

/** Moves a card on the board; the list updates at once and the refetch settles it. */
export function useMoveEngagement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Status }) => {
      const { error } = await db().from('engagements').update({ status }).eq('id', id);
      fail(error);
    },
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ['engagements'] });
      const before = qc.getQueryData<Engagement[]>(['engagements']);
      qc.setQueryData<Engagement[]>(['engagements'], (list) => list?.map((e) => (e.id === id ? { ...e, status } : e)));
      return { before };
    },
    onError: (_e, _v, ctx) => { if (ctx?.before) qc.setQueryData(['engagements'], ctx.before); },
    onSettled: (_d, _e, { id }) => {
      qc.invalidateQueries({ queryKey: ['engagements'] });
      qc.invalidateQueries({ queryKey: ['engagement', id] });
    },
  });
}

// ── Steps ───────────────────────────────────────────────────────────────────

export function useSaveStep(engagementId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (step: Partial<Step> & { id?: string }) => {
      const { id, ...patch } = step;
      const { error } = id
        ? await db().from('engagement_steps').update(patch).eq('id', id)
        : await db().from('engagement_steps').insert({ ...patch, engagement_id: engagementId });
      fail(error);
    },
    onSettled: () => invalidate(engagementId),
  });
}

export function useDeleteStep(engagementId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().from('engagement_steps').delete().eq('id', id);
      fail(error);
    },
    onSettled: () => invalidate(engagementId),
  });
}

// ── Notes ───────────────────────────────────────────────────────────────────

export function useEngagementUpdates(engagementId: string) {
  return useQuery({
    queryKey: ['engagement-updates', engagementId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('engagement_updates')
        .select('*')
        .eq('engagement_id', engagementId)
        .order('created_at', { ascending: false });
      fail(error);
      return data as EngagementUpdate[];
    },
  });
}

export function useAddUpdate(engagementId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => {
      const { error } = await db().from('engagement_updates').insert({ engagement_id: engagementId, body });
      fail(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['engagement-updates', engagementId] }),
  });
}

export function useDeleteUpdate(engagementId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().from('engagement_updates').delete().eq('id', id);
      fail(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['engagement-updates', engagementId] }),
  });
}

// ── Invoices and shares ─────────────────────────────────────────────────────

export type InvoiceInput = Partial<Pick<Invoice, 'number' | 'amount_usd' | 'issued_on' | 'due_on' | 'paid_on'>>;

export function useSaveInvoice(engagementId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, ...patch }: InvoiceInput & { id?: string }) => {
      const { error } = id
        ? await db().from('invoices').update(patch).eq('id', id)
        : await db().from('invoices').insert({ ...patch, engagement_id: engagementId });
      fail(error);
    },
    onSettled: () => invalidate(engagementId),
  });
}

export function useDeleteInvoice(engagementId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().from('invoices').delete().eq('id', id);
      fail(error);
    },
    onSettled: () => invalidate(engagementId),
  });
}

export type ShareInput = Partial<Pick<Share, 'amount_usd' | 'paid_on' | 'note' | 'partner_id'>>;

export function useSaveShare(engagementId?: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, ...patch }: ShareInput & { id: string }) => {
      const { error } = await db().from('partner_shares').update(patch).eq('id', id);
      fail(error);
    },
    onSettled: () => invalidate(engagementId),
  });
}

export interface StatementLine extends Share {
  invoice: Pick<Invoice, 'number' | 'amount_usd' | 'issued_on' | 'paid_on'> | null;
  engagement: { id: string; title: string; client: Pick<ClientRef, 'name' | 'company'> | null } | null;
}

/** The statement: every share the viewer can see (an admin: everyone's), newest client payment first. */
export function useShares() {
  return useQuery({
    queryKey: ['shares'],
    queryFn: async () => {
      const { data, error } = await db()
        .from('partner_shares')
        .select(`*,
          invoice:invoices!partner_shares_invoice_id_fkey (number, amount_usd, issued_on, paid_on),
          engagement:engagements!partner_shares_engagement_id_fkey (id, title, client:prospects!engagements_prospect_id_fkey (name, company))`)
        .order('due_on', { ascending: false });
      fail(error);
      return (data as unknown as StatementLine[]).map((l) => ({
        ...l,
        pct: Number(l.pct),
        amount_usd: Number(l.amount_usd),
        invoice: l.invoice ? { ...l.invoice, amount_usd: Number(l.invoice.amount_usd) } : null,
      }));
    },
  });
}

// ── Reading a project at a glance ───────────────────────────────────────────

/** Steps still open, in order. */
export const openSteps = (e: Engagement) => e.steps.filter((s) => !s.done_on);

/** What the client owes and has not yet done: the list a partner chases. */
export const waitingOnClient = (e: Engagement) => openSteps(e).filter((s) => s.owner === 'client');

/** Sent and unpaid; past due when the due date has gone. */
export const unpaidInvoices = (e: Engagement) => e.invoices.filter((i) => !i.paid_on);
