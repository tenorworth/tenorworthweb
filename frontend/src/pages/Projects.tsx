import { useMemo, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import Avatar from '../components/Avatar';
import { useViewer } from '../lib/auth';
import { daysSince, formatDue, formatUsd, isOverdue } from '../lib/pipeline';
import {
  STATUSES, kindLabel, openSteps, unpaidInvoices, useEngagements, useMoveEngagement, waitingOnClient,
  type Engagement, type Status,
} from '../lib/projects';

// The project board: every signed engagement by where it stands. A partner sees the ones for
// clients they look after, so they can answer a simple question on the status of the work.
export default function Projects() {
  const { data, isLoading, error } = useEngagements();
  const move = useMoveEngagement();
  const viewer = useViewer();
  const admin = viewer.role === 'admin';
  const [contact, setContact] = useState('');   // '' everyone, 'house' Tenorworth's own, or a partner id
  const [dragOver, setDragOver] = useState<Status | null>(null);

  const shown = useMemo(
    () => (data ?? []).filter((e) => !contact || (contact === 'house' ? !e.partner_id : e.partner_id === contact)),
    [data, contact],
  );
  const names = useMemo(() => new Map(viewer.partners.map((p) => [p.id, p.name.split(' ')[0]])), [viewer.partners]);

  // Partners also see engagements they earn on after a handover; the board is for the ones they look after.
  const mine = admin ? shown : shown.filter((e) => e.partner_id === viewer.partner?.id);
  const live = mine.filter((e) => e.status === 'planned' || e.status === 'active');
  const waiting = live.reduce((n, e) => n + waitingOnClient(e).filter((s) => isOverdue(s.due_on)).length, 0);
  const chase = mine.reduce((n, e) => n + unpaidInvoices(e).filter((i) => isOverdue(i.due_on)).length, 0);

  function onDrop(e: DragEvent, status: Status) {
    e.preventDefault();
    setDragOver(null);
    if (!admin) return;
    const id = e.dataTransfer.getData('text/plain');
    const eng = data?.find((x) => x.id === id);
    if (eng && eng.status !== status) move.mutate({ id, status });
  }

  return (
    <main className="mx-auto max-w-[96rem] px-4 py-8 sm:px-6">
      <h1 className="text-3xl">Projects</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink-muted">
        {admin
          ? 'Signed work, by where it stands. Start an engagement from the client’s page in the pipeline.'
          : 'The work Tenorworth is doing for the clients you look after. Where the answer is plain from here, you can answer a simple question yourself. Anything on scope, price, data or technology goes to Tenorworth.'}
      </p>
      <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <Stat label="Under way" value={String(live.length)} />
        <Stat label="Overdue from clients" value={String(waiting)} accent={waiting > 0} />
        <Stat label="Invoices past due" value={String(chase)} accent={chase > 0} />
      </dl>

      {admin && viewer.partners.length > 0 && (
        <div className="mt-6">
          <select className="field w-auto" value={contact} onChange={(e) => setContact(e.target.value)} aria-label="Point of contact">
            <option value="">Any point of contact</option>
            <option value="house">Tenorworth</option>
            {viewer.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}

      {error && <p className="mt-6 text-sm text-brass-deep">{(error as Error).message}</p>}
      {move.error && <p className="mt-6 text-sm text-brass-deep">Could not move that card: {move.error.message}</p>}

      <div className="-mx-4 mt-6 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
        <div className="flex min-w-max gap-3">
          {STATUSES.map(({ id, label }) => {
            const cards = mine.filter((e) => e.status === id);
            return (
              <section
                key={id}
                aria-label={label}
                onDragOver={admin ? (e) => { e.preventDefault(); setDragOver(id); } : undefined}
                onDragLeave={() => setDragOver((s) => (s === id ? null : s))}
                onDrop={(e) => onDrop(e, id)}
                className={`flex w-72 shrink-0 flex-col rounded-lg border p-2 transition ${
                  dragOver === id ? 'border-brass bg-cream-deep' : 'border-cream-line bg-cream-deep/50'
                }`}
              >
                <header className="px-1.5 pb-2 pt-1">
                  <h2 className="font-sans text-sm font-semibold tracking-normal">
                    {label} <span className="font-normal text-ink-muted">{cards.length}</span>
                  </h2>
                </header>
                <ol className="flex min-h-24 flex-col gap-2">
                  {cards.map((e) => (
                    <Card key={e.id} e={e} draggable={admin} contact={admin && e.partner_id ? names.get(e.partner_id) : undefined} />
                  ))}
                </ol>
              </section>
            );
          })}
        </div>
      </div>

      {isLoading && <p className="text-sm text-ink-muted">Loading…</p>}
      {!isLoading && mine.length === 0 && (
        <p className="text-sm text-ink-muted">
          {admin
            ? 'No engagements yet. Open a prospect who has signed and choose "Start engagement".'
            : 'Nothing yet. When a client you introduced signs, their work shows here.'}
        </p>
      )}
    </main>
  );
}

function Card({ e, draggable, contact }: { e: Engagement; draggable: boolean; contact?: string }) {
  const next = openSteps(e)[0];
  const waiting = waitingOnClient(e);
  const late = waiting.filter((s) => isOverdue(s.due_on));
  const unpaid = unpaidInvoices(e);
  const pastDue = unpaid.filter((i) => isOverdue(i.due_on));
  const closed = e.status === 'closed';
  return (
    <li
      draggable={draggable}
      onDragStart={(ev) => {
        ev.dataTransfer.setData('text/plain', e.id);
        ev.dataTransfer.effectAllowed = 'move';
      }}
      className={`rounded-md border border-cream-line bg-white/70 shadow-sm transition hover:border-brass ${draggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      <Link to={`/projects/${e.id}`} className="block p-3" draggable={false}>
        <div className="flex items-start gap-2.5">
          <Avatar name={e.client?.company || e.client?.name || e.title} url={e.client?.photo_url ?? null} size={36} />
          <div className="min-w-0">
            <p className="font-medium leading-snug">
              {e.client?.company || e.client?.name || e.title}
              {contact && <span className="ml-1.5 align-middle text-[11px] font-normal text-brass-deep" title={`Point of contact: ${contact}`}>{contact}</span>}
            </p>
            <p className="mt-0.5 truncate text-xs text-ink-muted">{kindLabel(e.kind)}{e.fee_usd ? ` · ${formatUsd(e.fee_usd)}${e.kind === 'retainer' ? '/mo' : ''}` : ''}</p>
          </div>
        </div>
        {e.status_note && <p className="mt-2 line-clamp-2 text-xs" title={e.status_note}>{e.status_note}</p>}
        {!closed && next && (
          <p className={`mt-2 text-xs ${isOverdue(next.due_on) ? 'font-medium text-brass-deep' : 'text-ink-muted'}`}>
            Next: {next.title}{next.due_on && ` · ${formatDue(next.due_on)}`}
          </p>
        )}
        {!closed && waiting.length > 0 && (
          <p className={`mt-1 text-xs ${late.length ? 'font-medium text-brass-deep' : 'text-ink-muted'}`}>
            Waiting on the client: {waiting.length}{late.length ? `, ${late.length} overdue` : ''}
          </p>
        )}
        {unpaid.length > 0 && (
          <p className={`mt-1 text-xs ${pastDue.length ? 'font-medium text-brass-deep' : 'text-ink-muted'}`}>
            {unpaid.length} {unpaid.length === 1 ? 'invoice' : 'invoices'} unpaid{pastDue.length ? `, ${pastDue.length} past due` : ''}
          </p>
        )}
        <p className="mt-2 text-right text-[11px] text-ink-muted">{daysSince(e.status_changed_at)}d</p>
      </Link>
    </li>
  );
}

function Stat({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="text-ink-muted">{label}</dt>
      <dd className={`font-medium ${accent ? 'text-brass-deep' : ''}`}>{value}</dd>
    </div>
  );
}
