import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useViewer } from '../lib/auth';
import { formatDay, formatUsd, isOverdue, todayYmd } from '../lib/pipeline';
import { useSaveShare, useShares, type StatementLine } from '../lib/projects';

// The partner's statement: one line per client payment on the accounts they look after, with
// their share, when it is due (fifteen days after the client paid) and when it was paid out. An
// admin sees every partner's lines and marks them paid out.
export default function Statements() {
  const viewer = useViewer();
  const admin = viewer.role === 'admin';
  const { data, isLoading, error } = useShares();
  const save = useSaveShare();
  const [partner, setPartner] = useState('');
  const [year, setYear] = useState('');

  const years = useMemo(
    () => [...new Set((data ?? []).map((l) => (l.invoice?.paid_on ?? l.due_on).slice(0, 4)))].sort().reverse(),
    [data],
  );
  const lines = (data ?? []).filter((l) =>
    (!partner || l.partner_id === partner) && (!year || (l.invoice?.paid_on ?? l.due_on).startsWith(year)),
  );
  const paidOut = lines.filter((l) => l.paid_on).reduce((n, l) => n + l.amount_usd, 0);
  const owed = lines.filter((l) => !l.paid_on);
  const owedTotal = owed.reduce((n, l) => n + l.amount_usd, 0);
  const nextDue = [...owed].sort((a, b) => a.due_on.localeCompare(b.due_on))[0];
  const names = new Map(viewer.partners.map((p) => [p.id, p.name]));
  const pct = viewer.partner?.share_pct;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 print:max-w-none print:px-0 print:py-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">{admin ? 'Partner statements' : 'Statement'}</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted">
            {admin
              ? 'Each partner’s share of every client payment, due fifteen days after the client pays. Shares are created when an invoice is marked paid on its project; adjust one there, with a reason, for a handover or exit.'
              : `${viewer.partner?.name ?? 'Your'} · ${pct}% of each payment from the clients you look after, paid within fifteen days of the client’s payment.`}
          </p>
          <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <Stat label={admin ? 'Paid out' : 'Paid to you'} value={formatUsd(paidOut)} />
            <Stat label={admin ? 'Owed' : 'Owed to you'} value={formatUsd(owedTotal)} accent={owed.some((l) => isOverdue(l.due_on))} />
            {nextDue && <Stat label="Next due" value={formatDay(nextDue.due_on)} />}
          </dl>
        </div>
        <button type="button" onClick={() => window.print()} className="btn-secondary print:hidden">Print</button>
      </div>

      <div className="mt-6 flex flex-wrap gap-3 print:hidden">
        {admin && viewer.partners.length > 0 && (
          <select className="field w-auto" value={partner} onChange={(e) => setPartner(e.target.value)} aria-label="Partner">
            <option value="">All partners</option>
            {viewer.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        {years.length > 1 && (
          <select className="field w-auto" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Year">
            <option value="">All years</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        )}
      </div>

      {error && <p className="mt-6 text-sm text-brass-deep">{(error as Error).message}</p>}
      {save.error && <p className="mt-6 text-sm text-brass-deep">{save.error.message}</p>}

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead className="text-xs text-ink-muted">
            <tr className="border-b border-cream-line">
              <th className="py-2 pr-3 font-normal">Client paid</th>
              <th className="py-2 pr-3 font-normal">Client and engagement</th>
              <th className="py-2 pr-3 font-normal">Invoice</th>
              <th className="py-2 pr-3 text-right font-normal">Amount paid</th>
              <th className="py-2 pr-3 text-right font-normal">Share</th>
              {admin && <th className="py-2 pr-3 font-normal">Partner</th>}
              <th className="py-2 font-normal">Paid out</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cream-line">
            {lines.map((l) => (
              <Line key={l.id} l={l} admin={admin} partnerName={names.get(l.partner_id)} onPaid={() => save.mutate({ id: l.id, paid_on: todayYmd() })} />
            ))}
            {!isLoading && !lines.length && (
              <tr>
                <td colSpan={7} className="py-3 text-ink-muted">
                  {admin ? 'No shares yet. They appear when an invoice on a partner’s engagement is marked paid.' : 'Nothing yet. A line appears here each time a client you look after pays an invoice.'}
                </td>
              </tr>
            )}
          </tbody>
          {lines.length > 0 && (
            <tfoot>
              <tr className="border-t border-ink/40 font-medium">
                <td className="py-2 pr-3" colSpan={4}>Total</td>
                <td className="py-2 pr-3 text-right tabular-nums">{formatUsd(lines.reduce((n, l) => n + l.amount_usd, 0))}</td>
                <td colSpan={admin ? 2 : 1} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {isLoading && <p className="mt-4 text-sm text-ink-muted">Loading…</p>}
      <p className="mt-6 hidden text-xs text-ink-muted print:block">Tenorworth · statement printed {formatDay(todayYmd())}</p>
    </main>
  );
}

function Line({ l, admin, partnerName, onPaid }: { l: StatementLine; admin: boolean; partnerName?: string; onPaid: () => void }) {
  const late = !l.paid_on && isOverdue(l.due_on);
  const client = l.engagement?.client;
  return (
    <tr className="align-top">
      <td className="py-2 pr-3">{l.invoice?.paid_on ? formatDay(l.invoice.paid_on) : '—'}</td>
      <td className="py-2 pr-3">
        <p>{client ? client.company || client.name : 'Client'}</p>
        {l.engagement && (
          <Link to={`/projects/${l.engagement.id}`} className="text-xs text-ink-muted hover:text-brass-deep print:no-underline">{l.engagement.title}</Link>
        )}
        {l.note && <p className="mt-0.5 max-w-sm text-xs text-ink">{l.note}</p>}
      </td>
      <td className="py-2 pr-3">{l.invoice?.number ?? '—'}</td>
      <td className="py-2 pr-3 text-right tabular-nums">{l.invoice ? formatUsd(l.invoice.amount_usd) : '—'}</td>
      <td className="py-2 pr-3 text-right tabular-nums">
        {formatUsd(l.amount_usd)} <span className="text-xs text-ink-muted">({l.pct}%)</span>
      </td>
      {admin && <td className="py-2 pr-3 text-ink-muted">{partnerName ?? 'Partner'}</td>}
      <td className="py-2">
        {l.paid_on ? (
          formatDay(l.paid_on)
        ) : (
          <span className={late ? 'font-medium text-brass-deep' : 'text-ink-muted'}>
            {late ? 'Was due' : 'Due'} {formatDay(l.due_on)}
            {admin && (
              <button type="button" onClick={onPaid} className="ml-3 font-normal text-ink-muted hover:text-brass-deep print:hidden">
                Paid out today
              </button>
            )}
          </span>
        )}
      </td>
    </tr>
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
