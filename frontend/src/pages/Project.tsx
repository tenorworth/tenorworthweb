import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import Avatar from '../components/Avatar';
import { authorLabel, useViewer } from '../lib/auth';
import { formatDateTime, formatDay, formatUsd, isOverdue, todayYmd } from '../lib/pipeline';
import {
  KINDS, STATUSES, kindLabel, statusLabel, useAddUpdate, useDeleteInvoice, useDeleteStep, useDeleteUpdate,
  useEngagement, useEngagementUpdates, useSaveInvoice, useSaveShare, useSaveStep, useUpdateEngagement,
  type Engagement, type Invoice, type Kind, type Share, type Step, type StepOwner,
} from '../lib/projects';

export default function Project() {
  const { id = '' } = useParams();
  const { data: e, isLoading, error } = useEngagement(id);
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Link to="/projects" className="text-sm text-ink-muted hover:text-brass-deep">← Projects</Link>
      {isLoading && <p className="mt-6 text-sm text-ink-muted">Loading…</p>}
      {error && <p className="mt-6 text-sm text-brass-deep">{(error as Error).message}</p>}
      {!isLoading && !error && !e && <p className="mt-6 text-sm text-ink-muted">This engagement no longer exists.</p>}
      {e && <Detail key={e.id} e={e} />}
    </main>
  );
}

function Detail({ e }: { e: Engagement }) {
  const viewer = useViewer();
  const admin = viewer.role === 'admin';
  const update = useUpdateEngagement(e.id);
  const looksAfter = !admin && e.partner_id === viewer.partner?.id;

  const facts = [
    kindLabel(e.kind),
    e.fee_usd ? `${formatUsd(e.fee_usd)}${e.kind === 'retainer' ? ' a month' : ''}` : null,
    `Signed ${formatDay(e.signed_on)}`,
    e.starts_on && `Starts ${formatDay(e.starts_on)}`,
    e.ends_on && `Ends ${formatDay(e.ends_on)}`,
  ].filter(Boolean);

  return (
    <>
      <div className="mt-4 flex items-start gap-4 sm:gap-5">
        <Avatar name={e.client?.company || e.client?.name || e.title} url={e.client?.photo_url ?? null} size={72} />
        <div className="min-w-0">
          <h1 className="text-3xl">{e.title}</h1>
          {e.client && (
            <p className="mt-1 text-sm text-ink-muted">
              <Link to={`/pipeline/${e.client.id}`} className="text-brass-deep underline-offset-2 hover:underline">{e.client.name}</Link>
              {e.client.company && `, ${e.client.company}`}
            </p>
          )}
          <p className="mt-2 text-xs text-ink-muted">{facts.join(' · ')}</p>
          {admin ? (
            <Contact e={e} />
          ) : (
            <p className="mt-1 text-xs text-ink-muted">
              {looksAfter ? 'You are the client’s point of contact.' : 'You earn a share on this engagement; Tenorworth now looks after the client.'}
            </p>
          )}
        </div>
      </div>

      <section className="mt-6" aria-label="Status">
        {admin ? (
          <div className="flex flex-wrap gap-1.5">
            {STATUSES.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={e.status === s.id}
                onClick={() => e.status !== s.id && update.mutate({ status: s.id })}
                className={`rounded-md border px-3 py-1.5 text-sm transition ${
                  e.status === s.id ? 'border-ink bg-ink text-cream' : 'border-cream-line bg-white/50 text-ink-muted hover:border-brass hover:text-ink'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm"><span className="rounded-md bg-ink px-3 py-1.5 text-cream">{statusLabel(e.status)}</span></p>
        )}
        <StandingNote e={e} editable={admin} />
        {update.error && <p className="mt-2 text-sm text-brass-deep">{update.error.message}</p>}
      </section>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="space-y-12">
          <Steps e={e} editable={admin} />
          <Invoices e={e} admin={admin} />
          {admin && <Details e={e} />}
        </div>
        <Notes e={e} canWrite={admin || looksAfter} />
      </div>
    </>
  );
}

// An admin picks who looks after the client. Moving it does not move shares already earned.
function Contact({ e }: { e: Engagement }) {
  const viewer = useViewer();
  const update = useUpdateEngagement(e.id);
  if (!viewer.partners.length) return null;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
      <label htmlFor="contact">Point of contact</label>
      <select
        id="contact"
        className="rounded border border-cream-line bg-white/50 px-1.5 py-0.5 text-xs text-ink"
        value={e.partner_id ?? ''}
        disabled={update.isPending}
        onChange={(ev) => update.mutate({ partner_id: ev.target.value || null })}
      >
        <option value="">Tenorworth</option>
        {viewer.partners.map((p) => <option key={p.id} value={p.id}>{p.name}{p.active ? '' : ' (off)'}</option>)}
      </select>
      <span>· new payments are shared with whoever is chosen here</span>
    </p>
  );
}

// "Where it stands": one or two sentences Tenorworth keeps current, which a partner can repeat to
// the client. Dated by the database whenever it changes.
function StandingNote({ e, editable }: { e: Engagement; editable: boolean }) {
  const update = useUpdateEngagement(e.id);
  const [text, setText] = useState(e.status_note ?? '');
  const dated = e.status_note_at && `Updated ${formatDateTime(e.status_note_at)}`;

  if (!editable) {
    return e.status_note ? (
      <div className="mt-4 max-w-2xl border-l-2 border-brass pl-3 text-sm">
        <p className="whitespace-pre-wrap">{e.status_note}</p>
        <p className="mt-1 text-xs text-ink-muted">{dated}</p>
      </div>
    ) : (
      <p className="mt-3 text-xs text-ink-muted">No status note yet.</p>
    );
  }
  const save = () => {
    const next = text.trim() || null;
    if (next !== e.status_note) update.mutate({ status_note: next });
  };
  return (
    <div className="mt-4 max-w-2xl">
      <label className="label" htmlFor="status_note">Where it stands</label>
      <textarea
        id="status_note"
        className="field"
        rows={2}
        maxLength={500}
        placeholder="Interviews done; draft roadmap goes to the COO on Friday."
        value={text}
        onChange={(ev) => setText(ev.target.value)}
        onBlur={save}
      />
      <p className="mt-1 text-xs text-ink-muted">{dated ? `${dated}. ` : ''}The partner reads this and may repeat it to the client.</p>
    </div>
  );
}

// ── Steps ───────────────────────────────────────────────────────────────────

const OWNER_LABEL: Record<StepOwner, string> = { tenorworth: 'Tenorworth', client: 'Client' };

function Steps({ e, editable }: { e: Engagement; editable: boolean }) {
  const save = useSaveStep(e.id);
  const remove = useDeleteStep(e.id);
  const [editing, setEditing] = useState<string | null>(null);
  const done = e.steps.filter((s) => s.done_on).length;

  return (
    <section aria-labelledby="steps">
      <h2 id="steps" className="text-xl">
        Steps <span className="font-sans text-sm font-normal text-ink-muted">{done} of {e.steps.length} done</span>
      </h2>
      <p className="mt-1 text-xs text-ink-muted">“Client” steps are what the work is waiting on from them.</p>
      <ol className="mt-4 divide-y divide-cream-line border-y border-cream-line">
        {e.steps.map((s) =>
          editing === s.id ? (
            <li key={s.id} className="py-2">
              <StepForm
                initial={s}
                submitLabel="Save"
                pending={save.isPending}
                onCancel={() => setEditing(null)}
                onSubmit={(v) => save.mutate({ id: s.id, ...v }, { onSuccess: () => setEditing(null) })}
              />
            </li>
          ) : (
            <StepRow
              key={s.id}
              s={s}
              editable={editable}
              onToggle={() => save.mutate({ id: s.id, done_on: s.done_on ? null : todayYmd() })}
              onEdit={() => setEditing(s.id)}
              onDelete={() => window.confirm(`Delete "${s.title}"?`) && remove.mutate(s.id)}
            />
          ),
        )}
        {!e.steps.length && <li className="py-3 text-sm text-ink-muted">No steps yet.</li>}
      </ol>
      {(save.error || remove.error) && <p className="mt-2 text-sm text-brass-deep">{(save.error || remove.error)!.message}</p>}
      {editable && (
        <div className="mt-4">
          <StepForm
            key={e.steps.length}
            submitLabel="Add step"
            pending={save.isPending}
            onSubmit={(v) => save.mutate({ ...v, position: e.steps.length })}
          />
        </div>
      )}
    </section>
  );
}

function StepRow({ s, editable, onToggle, onEdit, onDelete }: {
  s: Step; editable: boolean; onToggle: () => void; onEdit: () => void; onDelete: () => void;
}) {
  const late = !s.done_on && isOverdue(s.due_on);
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm">
      {editable ? (
        <input type="checkbox" checked={!!s.done_on} onChange={onToggle} aria-label={`Done: ${s.title}`} className="translate-y-0.5 accent-ink" />
      ) : (
        <span aria-hidden className={`inline-block w-3.5 text-center ${s.done_on ? 'text-ink' : 'text-ink-muted'}`}>{s.done_on ? '✓' : '·'}</span>
      )}
      <span className={`min-w-0 flex-1 ${s.done_on ? 'text-ink-muted line-through' : ''}`}>{s.title}</span>
      <span className={`rounded px-1.5 py-0.5 text-[11px] ${s.owner === 'client' ? 'bg-brass/15 text-brass-deep' : 'bg-cream-deep text-ink-muted'}`}>
        {OWNER_LABEL[s.owner]}
      </span>
      <span className={`w-28 text-right text-xs ${late ? 'font-medium text-brass-deep' : 'text-ink-muted'}`}>
        {s.done_on ? `Done ${formatDay(s.done_on)}` : s.due_on ? `${late ? 'Was due' : 'Due'} ${formatDay(s.due_on)}` : 'No date'}
      </span>
      {editable && (
        <span className="flex gap-2 text-xs text-ink-muted">
          <button type="button" onClick={onEdit} className="hover:text-brass-deep">Edit</button>
          <button type="button" onClick={onDelete} className="hover:text-brass-deep">Delete</button>
        </span>
      )}
    </li>
  );
}

function StepForm({ initial, submitLabel, pending, onSubmit, onCancel }: {
  initial?: Step; submitLabel: string; pending: boolean;
  onSubmit: (v: { title: string; owner: StepOwner; due_on: string | null }) => void; onCancel?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [owner, setOwner] = useState<StepOwner>(initial?.owner ?? 'tenorworth');
  const [due, setDue] = useState(initial?.due_on ?? '');
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (title.trim()) onSubmit({ title: title.trim(), owner, due_on: due || null });
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 text-sm">
      <input className="field min-w-0 flex-1 py-1.5" maxLength={200} placeholder="What, in a few words" aria-label="Step" value={title} onChange={(ev) => setTitle(ev.target.value)} required />
      <select className="field w-auto py-1.5" value={owner} onChange={(ev) => setOwner(ev.target.value as StepOwner)} aria-label="Who owes it">
        <option value="tenorworth">Tenorworth</option>
        <option value="client">Client</option>
      </select>
      <input className="field w-auto py-1.5" type="date" value={due} onChange={(ev) => setDue(ev.target.value)} aria-label="Due" />
      <button type="submit" className="btn-secondary px-3 py-1.5" disabled={pending || !title.trim()}>{submitLabel}</button>
      {onCancel && <button type="button" onClick={onCancel} className="text-ink-muted hover:text-brass-deep">Cancel</button>}
    </form>
  );
}

// ── Invoices ────────────────────────────────────────────────────────────────

// What was billed and whether it was paid. A partner follows up unpaid invoices with the client, and
// sees their own share of each payment. An admin records invoices and payments; marking one paid
// creates the partner's share, due fifteen days later.
function Invoices({ e, admin }: { e: Engagement; admin: boolean }) {
  const viewer = useViewer();
  const save = useSaveInvoice(e.id);
  const remove = useDeleteInvoice(e.id);
  const showShare = admin || e.invoices.some((i) => i.share);
  const billed = e.invoices.reduce((n, i) => n + i.amount_usd, 0);
  const paid = e.invoices.filter((i) => i.paid_on).reduce((n, i) => n + i.amount_usd, 0);

  return (
    <section aria-labelledby="invoices">
      <h2 id="invoices" className="text-xl">
        Invoices{' '}
        {e.invoices.length > 0 && (
          <span className="font-sans text-sm font-normal text-ink-muted">{formatUsd(paid)} paid of {formatUsd(billed)}</span>
        )}
      </h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <thead className="text-xs text-ink-muted">
            <tr className="border-b border-cream-line">
              <th className="py-2 pr-3 font-normal">Invoice</th>
              <th className="py-2 pr-3 text-right font-normal">Amount</th>
              <th className="py-2 pr-3 font-normal">Issued</th>
              <th className="py-2 pr-3 font-normal">Client paid</th>
              {showShare && <th className="py-2 pr-3 font-normal">{admin ? 'Partner share' : 'Your share'}</th>}
              {admin && <th className="py-2 font-normal"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-cream-line">
            {e.invoices.map((i) => (
              <InvoiceRow
                key={i.id}
                i={i}
                admin={admin}
                showShare={showShare}
                partnerName={i.share ? viewer.partners.find((p) => p.id === i.share!.partner_id)?.name : undefined}
                onPaid={(paid_on) => save.mutate({ id: i.id, paid_on })}
                onDelete={() => window.confirm(`Delete invoice ${i.number}?`) && remove.mutate(i.id)}
              />
            ))}
            {!e.invoices.length && (
              <tr><td colSpan={6} className="py-3 text-ink-muted">No invoices yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {(save.error || remove.error) && <p className="mt-2 text-sm text-brass-deep">{(save.error || remove.error)!.message}</p>}
      {admin && <InvoiceForm key={e.invoices.length} pending={save.isPending} onSubmit={(v) => save.mutate(v)} />}
    </section>
  );
}

function InvoiceRow({ i, admin, showShare, partnerName, onPaid, onDelete }: {
  i: Invoice; admin: boolean; showShare: boolean; partnerName?: string;
  onPaid: (paid_on: string | null) => void; onDelete: () => void;
}) {
  const [paying, setPaying] = useState<string | null>(null);
  const late = !i.paid_on && isOverdue(i.due_on);
  return (
    <tr className="align-top">
      <td className="py-2 pr-3 font-medium">{i.number}</td>
      <td className="py-2 pr-3 text-right tabular-nums">{formatUsd(i.amount_usd)}</td>
      <td className="py-2 pr-3 text-ink-muted">{formatDay(i.issued_on)}</td>
      <td className="py-2 pr-3">
        {paying !== null ? (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(ev) => { ev.preventDefault(); if (paying) { onPaid(paying); setPaying(null); } }}
          >
            <input type="date" className="field w-auto px-2 py-1 text-xs" value={paying} max={todayYmd()} onChange={(ev) => setPaying(ev.target.value)} aria-label="Date paid" required />
            <button type="submit" className="btn-secondary px-2 py-1 text-xs">Save</button>
            <button type="button" className="text-xs text-ink-muted hover:text-brass-deep" onClick={() => setPaying(null)}>Cancel</button>
          </form>
        ) : i.paid_on ? (
          <span>{formatDay(i.paid_on)}</span>
        ) : (
          <span className={late ? 'font-medium text-brass-deep' : 'text-ink-muted'}>
            {late ? `Past due since ${formatDay(i.due_on!)}` : i.due_on ? `Due ${formatDay(i.due_on)}` : 'Unpaid'}
          </span>
        )}
      </td>
      {showShare && (
        <td className="py-2 pr-3">
          {i.share ? <ShareCell s={i.share} admin={admin} partnerName={partnerName} /> : <span className="text-ink-muted">{i.paid_on ? 'None' : '—'}</span>}
        </td>
      )}
      {admin && (
        <td className="whitespace-nowrap py-2 text-right text-xs text-ink-muted">
          {paying === null && !i.paid_on && <button type="button" className="hover:text-brass-deep" onClick={() => setPaying(todayYmd())}>Mark paid</button>}
          {paying === null && i.paid_on && !i.share?.paid_on && (
            <button type="button" className="hover:text-brass-deep" onClick={() => window.confirm('Mark this invoice unpaid? Its unpaid partner share is removed.') && onPaid(null)}>
              Unpaid
            </button>
          )}
          {!i.share?.paid_on && <button type="button" className="ml-3 hover:text-brass-deep" onClick={onDelete}>Delete</button>}
        </td>
      )}
    </tr>
  );
}

// A partner's share of one payment. An admin pays it out, or sets it by hand with a reason (the
// handover and exit terms), after which it is never recalculated.
function ShareCell({ s, admin, partnerName }: { s: Share; admin: boolean; partnerName?: string }) {
  const save = useSaveShare(s.engagement_id);
  const [adjusting, setAdjusting] = useState(false);
  const [amount, setAmount] = useState(String(s.amount_usd));
  const [note, setNote] = useState(s.note ?? '');

  if (adjusting) {
    const submit = (ev: FormEvent) => {
      ev.preventDefault();
      const n = Number(amount);
      if (!Number.isFinite(n) || n < 0 || !note.trim()) return;
      save.mutate({ id: s.id, amount_usd: n, note: note.trim() }, { onSuccess: () => setAdjusting(false) });
    };
    return (
      <form onSubmit={submit} className="flex min-w-[14rem] flex-col gap-1.5 text-xs">
        <input className="field px-2 py-1 text-xs" type="number" min={0} step="0.01" value={amount} onChange={(ev) => setAmount(ev.target.value)} aria-label="Share amount" required />
        <input className="field px-2 py-1 text-xs" maxLength={500} placeholder="Why (the partner reads this)" value={note} onChange={(ev) => setNote(ev.target.value)} aria-label="Reason" required />
        <span className="flex gap-2">
          <button type="submit" className="btn-secondary px-2 py-1 text-xs" disabled={save.isPending}>Save</button>
          <button type="button" className="text-ink-muted hover:text-brass-deep" onClick={() => setAdjusting(false)}>Cancel</button>
        </span>
        {save.error && <span className="text-brass-deep">{save.error.message}</span>}
      </form>
    );
  }

  return (
    <div className="text-xs">
      <p className="text-sm tabular-nums">{formatUsd(s.amount_usd)} <span className="text-xs text-ink-muted">({s.pct}%)</span></p>
      {admin && partnerName && <p className="text-ink-muted">{partnerName}</p>}
      <p className={s.paid_on ? 'text-ink-muted' : isOverdue(s.due_on) ? 'font-medium text-brass-deep' : 'text-ink-muted'}>
        {s.paid_on ? `Paid out ${formatDay(s.paid_on)}` : `${isOverdue(s.due_on) ? 'Was due' : 'Due'} ${formatDay(s.due_on)}`}
      </p>
      {s.note && <p className="mt-0.5 max-w-[16rem] text-ink">{s.note}</p>}
      {admin && (
        <p className="mt-1 flex gap-3 text-ink-muted">
          {!s.paid_on && <button type="button" className="hover:text-brass-deep" onClick={() => save.mutate({ id: s.id, paid_on: todayYmd() })}>Paid out today</button>}
          {s.paid_on && <button type="button" className="hover:text-brass-deep" onClick={() => window.confirm('Mark this share not yet paid out?') && save.mutate({ id: s.id, paid_on: null })}>Not paid out</button>}
          {!s.paid_on && <button type="button" className="hover:text-brass-deep" onClick={() => setAdjusting(true)}>Adjust</button>}
        </p>
      )}
    </div>
  );
}

function InvoiceForm({ pending, onSubmit }: {
  pending: boolean; onSubmit: (v: { number: string; amount_usd: number; issued_on: string; due_on: string | null }) => void;
}) {
  const [number, setNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [issued, setIssued] = useState(todayYmd());
  const [due, setDue] = useState('');
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const n = Number(amount);
    if (number.trim() && n > 0) onSubmit({ number: number.trim(), amount_usd: n, issued_on: issued, due_on: due || null });
  };
  return (
    <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-2 text-sm">
      <Field label="Invoice no." id="inv-number">
        <input id="inv-number" className="field w-32 py-1.5" maxLength={40} value={number} onChange={(ev) => setNumber(ev.target.value)} required />
      </Field>
      <Field label="Amount (USD)" id="inv-amount">
        <input id="inv-amount" className="field w-32 py-1.5" type="number" min={0.01} step="0.01" value={amount} onChange={(ev) => setAmount(ev.target.value)} required />
      </Field>
      <Field label="Issued" id="inv-issued">
        <input id="inv-issued" className="field w-auto py-1.5" type="date" value={issued} onChange={(ev) => setIssued(ev.target.value)} required />
      </Field>
      <Field label="Due" id="inv-due">
        <input id="inv-due" className="field w-auto py-1.5" type="date" min={issued} value={due} onChange={(ev) => setDue(ev.target.value)} />
      </Field>
      <button type="submit" className="btn-secondary px-3 py-1.5" disabled={pending}>Add invoice</button>
    </form>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

// ── Details (admin) ─────────────────────────────────────────────────────────

function Details({ e }: { e: Engagement }) {
  const update = useUpdateEngagement(e.id);
  const [v, setV] = useState({
    title: e.title, kind: e.kind, fee: e.fee_usd?.toString() ?? '', signed_on: e.signed_on,
    starts_on: e.starts_on ?? '', ends_on: e.ends_on ?? '',
  });
  const [saved, setSaved] = useState(false);
  const set = (k: keyof typeof v) => (ev: { target: { value: string } }) => setV({ ...v, [k]: ev.target.value });
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    update.mutate(
      {
        title: v.title.trim(), kind: v.kind, fee_usd: v.fee ? Math.round(Number(v.fee)) : null, signed_on: v.signed_on,
        starts_on: v.starts_on || null, ends_on: v.ends_on || null,
      },
      { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); } },
    );
  };
  return (
    <section aria-labelledby="details">
      <h2 id="details" className="text-xl">Details</h2>
      <form onSubmit={submit} className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Title" id="title">
            <input id="title" className="field" maxLength={160} value={v.title} onChange={set('title')} required />
          </Field>
        </div>
        <Field label="Engagement" id="kind">
          <select id="kind" className="field" value={v.kind} onChange={(ev) => setV({ ...v, kind: ev.target.value as Kind })}>
            {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </Field>
        <Field label={v.kind === 'retainer' ? 'Monthly fee (USD)' : 'Fee (USD)'} id="fee">
          <input id="fee" className="field" type="number" min={0} step={100} value={v.fee} onChange={set('fee')} />
        </Field>
        <Field label="Signed" id="signed_on">
          <input id="signed_on" className="field" type="date" value={v.signed_on} onChange={set('signed_on')} required />
        </Field>
        <Field label="Starts" id="starts_on">
          <input id="starts_on" className="field" type="date" value={v.starts_on} onChange={set('starts_on')} />
        </Field>
        <Field label="Ends" id="ends_on">
          <input id="ends_on" className="field" type="date" min={v.starts_on || undefined} value={v.ends_on} onChange={set('ends_on')} />
        </Field>
        <div className="flex items-center gap-3 sm:col-span-2">
          <button type="submit" className="btn-primary" disabled={update.isPending}>{saved ? 'Saved' : 'Save details'}</button>
          {update.error && <span className="text-brass-deep">{update.error.message}</span>}
        </div>
      </form>
    </section>
  );
}

// ── Notes ───────────────────────────────────────────────────────────────────

// Client conversations and delivery notes, shared between Tenorworth and the partner who looks
// after the client. Each removes only what they wrote; an admin can remove any.
function Notes({ e, canWrite }: { e: Engagement; canWrite: boolean }) {
  const viewer = useViewer();
  const { data, isLoading, error } = useEngagementUpdates(e.id);
  const add = useAddUpdate(e.id);
  const remove = useDeleteUpdate(e.id);
  const [body, setBody] = useState('');

  function submit(ev: { preventDefault(): void }) {
    ev.preventDefault();
    const text = body.trim();
    if (text) add.mutate(text, { onSuccess: () => setBody('') });
  }

  return (
    <section aria-labelledby="notes">
      <h2 id="notes" className="text-xl">Notes</h2>
      {canWrite && (
        <form onSubmit={submit} className="mt-4">
          <label className="label" htmlFor="note">Add a note</label>
          <textarea
            id="note"
            className="field"
            rows={3}
            maxLength={5000}
            placeholder="A check-in, a question the client asked, what they are waiting on."
            value={body}
            onChange={(ev) => setBody(ev.target.value)}
            onKeyDown={(ev) => { if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) submit(ev); }}
          />
          <div className="mt-2 flex items-center gap-3">
            <button type="submit" className="btn-secondary" disabled={add.isPending || !body.trim()}>Add note</button>
            {add.error && <span className="text-sm text-brass-deep">{add.error.message}</span>}
          </div>
        </form>
      )}
      {isLoading && <p className="mt-6 text-sm text-ink-muted">Loading…</p>}
      {error && <p className="mt-6 text-sm text-brass-deep">{(error as Error).message}</p>}
      <ol className="mt-6 space-y-5 border-l border-cream-line pl-5">
        {(data ?? []).map((u) => (
          <li key={u.id} className="relative text-sm">
            <span className="absolute -left-[1.53rem] top-1.5 h-2 w-2 rounded-full bg-cream-line" aria-hidden />
            <p className="font-medium">{authorLabel(viewer, u.author) ?? 'Tenorworth'}</p>
            <p className="text-xs text-ink-muted">{formatDateTime(u.created_at)}</p>
            <p className="mt-1.5 whitespace-pre-wrap">{u.body}</p>
            {(viewer.role === 'admin' || u.author === viewer.userId) && (
              <button
                type="button"
                className="mt-1 text-xs text-ink-muted hover:text-brass-deep"
                onClick={() => window.confirm('Delete this note?') && remove.mutate(u.id)}
              >
                Delete
              </button>
            )}
          </li>
        ))}
        {data && !data.length && <li className="text-sm text-ink-muted">No notes yet.</li>}
      </ol>
    </section>
  );
}
