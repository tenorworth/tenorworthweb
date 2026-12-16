import { useMemo, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import Avatar from '../components/Avatar';
import { partnerBookingLink, useViewer } from '../lib/auth';
import {
  OPEN_STAGES, PARTNER_STAGE_RULE, SECTORS, STAGES, answerDue, daysSince, formatDate, formatDue, formatUsd, isOverdue,
  partnerCanMove, sectorLabel, sourceLabel, useFindPhotos, useProspects, useUpdateProspect, type Prospect, type Stage,
} from '../lib/pipeline';

// Cards drawn per column before "Show more". A list can put several hundred in New at once.
const COLUMN_PAGE = 50;

export default function Pipeline() {
  const { data: prospects, isLoading, error } = useProspects();
  const update = useUpdateProspect();
  const photos = useFindPhotos(prospects);
  const viewer = useViewer();
  const admin = viewer.role === 'admin';
  const [search, setSearch] = useState('');
  const [owner, setOwner] = useState('');   // '' everyone, 'house' Tenorworth's own, or a partner id
  const [sector, setSector] = useState('');
  const [source, setSource] = useState('');
  const [metAt, setMetAt] = useState('');
  const [dragOver, setDragOver] = useState<Stage | null>(null);
  const [limits, setLimits] = useState<Partial<Record<Stage, number>>>({});
  const [refused, setRefused] = useState(false);   // a partner dropped a card on one of Tenorworth's stages

  const sources = useMemo(
    () => [...new Set((prospects ?? []).map((p) => p.source ?? ''))].sort(),
    [prospects],
  );

  const metAts = useMemo(
    () => [...new Set((prospects ?? []).map((p) => p.met_at).filter((m): m is string => !!m))].sort(),
    [prospects],
  );

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (prospects ?? []).filter((p) =>
      (!sector || p.sector === sector) &&
      (!source || (p.source ?? '') === source) &&
      (!metAt || p.met_at === metAt) &&
      (!owner || (owner === 'house' ? !p.owner_id : p.owner_id === owner)) &&
      (!needle || [p.name, p.company, p.email, p.met_at, p.problems].some((v) => v?.toLowerCase().includes(needle))),
    );
  }, [prospects, search, sector, source, metAt, owner]);

  // First names on the cards, for an admin looking at everyone's prospects at once.
  const ownerNames = useMemo(
    () => new Map(viewer.partners.map((p) => [p.id, p.name.split(' ')[0]])),
    [viewer.partners],
  );

  const open = (prospects ?? []).filter((p) => OPEN_STAGES.includes(p.stage));
  const openValue = open.reduce((sum, p) => sum + (p.value_usd ?? 0), 0);
  const overdue = open.filter((p) => isOverdue(p.next_step_due)).length;
  const awaiting = (prospects ?? []).filter((p) => p.intro_status === 'pending');

  function onDrop(e: DragEvent, stage: Stage) {
    e.preventDefault();
    setDragOver(null);
    const id = e.dataTransfer.getData('text/plain');
    const p = prospects?.find((x) => x.id === id);
    if (!p || p.stage === stage) return;
    const allowed = admin || partnerCanMove(p.stage, stage);
    setRefused(!allowed);
    if (allowed) update.mutate({ id, patch: { stage } });
  }

  return (
    <main className="mx-auto max-w-[96rem] px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">Pipeline</h1>
          {!admin && (
            <p className="mt-2 max-w-xl text-sm text-ink-muted">
              The people you have introduced to Tenorworth. Each one is registered to you from the day you add them,
              or the day they book a call through your link. Tenorworth answers each introduction within five business days.
            </p>
          )}
          {viewer.partner && <BookingLink slug={viewer.partner.slug} />}
          <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <Stat label="Open" value={String(open.length)} />
            <Stat label="Open value" value={formatUsd(openValue)} />
            <Stat label="Overdue next steps" value={String(overdue)} accent={overdue > 0} />
            {!admin && <Stat label="Awaiting an answer" value={String(awaiting.length)} />}
          </dl>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {admin && <PhotoSearch photos={photos} />}
          <Link to="/pipeline/new" className="btn-primary">Add prospect</Link>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <input
          className="field max-w-xs"
          type="search"
          placeholder="Search name, company, problems"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search prospects"
        />
        <select className="field w-auto" value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Sector">
          <option value="">All sectors</option>
          {SECTORS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <select className="field w-auto" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {sources.map((s) => <option key={s} value={s}>{sourceLabel(s || null)}</option>)}
        </select>
        {metAts.length > 0 && (
          <select className="field w-auto max-w-xs" value={metAt} onChange={(e) => setMetAt(e.target.value)} aria-label="Met at">
            <option value="">Met anywhere</option>
            {metAts.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        )}
        {admin && viewer.partners.length > 0 && (
          <select className="field w-auto" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Held by">
            <option value="">Held by anyone</option>
            <option value="house">Tenorworth</option>
            {viewer.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
      </div>

      {admin && <IntroductionsToAnswer pending={awaiting} names={viewer.partners} />}

      {error && <p className="mt-6 text-sm text-brass-deep">{(error as Error).message}</p>}
      {update.error && <p className="mt-6 text-sm text-brass-deep">Could not move that card: {update.error.message}</p>}
      {refused && <p className="mt-6 text-sm text-brass-deep">{PARTNER_STAGE_RULE}</p>}

      <div className="-mx-4 mt-6 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
        <div className="flex min-w-max gap-3">
          {STAGES.map(({ id, label }) => {
            const cards = shown.filter((p) => p.stage === id);
            const limit = limits[id] ?? COLUMN_PAGE;
            const value = cards.reduce((sum, p) => sum + (p.value_usd ?? 0), 0);
            return (
              <section
                key={id}
                aria-label={label}
                onDragOver={(e) => { e.preventDefault(); setDragOver(id); }}
                onDragLeave={() => setDragOver((s) => (s === id ? null : s))}
                onDrop={(e) => onDrop(e, id)}
                className={`flex w-64 shrink-0 flex-col rounded-lg border p-2 transition ${
                  dragOver === id ? 'border-brass bg-cream-deep' : 'border-cream-line bg-cream-deep/50'
                }`}
              >
                <header className="flex items-baseline justify-between px-1.5 pb-2 pt-1">
                  <h2 className="font-sans text-sm font-semibold tracking-normal">
                    {label} <span className="font-normal text-ink-muted">{cards.length}</span>
                  </h2>
                  {value > 0 && <span className="text-xs text-ink-muted">{formatUsd(value)}</span>}
                </header>
                <ol className="flex min-h-24 flex-col gap-2">
                  {cards.slice(0, limit).map((p) => (
                    <Card key={p.id} p={p} owner={admin && p.owner_id ? ownerNames.get(p.owner_id) : undefined} />
                  ))}
                </ol>
                {cards.length > limit && (
                  <button
                    type="button"
                    className="mt-2 py-1 text-xs text-brass-deep hover:underline"
                    onClick={() => setLimits((l) => ({ ...l, [id]: limit + COLUMN_PAGE }))}
                  >
                    Show {Math.min(COLUMN_PAGE, cards.length - limit)} more of {cards.length - limit}
                  </button>
                )}
              </section>
            );
          })}
        </div>
      </div>

      {isLoading && <p className="text-sm text-ink-muted">Loading…</p>}
      {!isLoading && prospects?.length === 0 && (
        <p className="text-sm text-ink-muted">
          {admin
            ? 'No prospects yet. Website enquiries appear here on their own; add anyone else by hand.'
            : 'Nobody yet. Add the first person you want to introduce with "Add prospect".'}
        </p>
      )}
    </main>
  );
}

function Card({ p, owner }: { p: Prospect; owner?: string }) {
  const overdue = isOverdue(p.next_step_due);
  const closed = p.stage === 'won' || p.stage === 'lost';
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', p.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className="cursor-grab rounded-md border border-cream-line bg-white/70 shadow-sm transition hover:border-brass active:cursor-grabbing"
    >
      <Link to={`/pipeline/${p.id}`} className="block p-3" draggable={false}>
        <div className="flex items-start gap-2.5">
          <Avatar name={p.name} url={p.photo_url} size={36} />
          <div className="min-w-0">
            <p className="font-medium leading-snug">
              {p.name}
              {owner && <span className="ml-1.5 align-middle text-[11px] font-normal text-brass-deep" title={`Held by ${owner}`}>{owner}</span>}
            </p>
            {(p.company || p.sector) && (
              <p className="mt-0.5 truncate text-xs text-ink-muted">
                {[p.company, sectorLabel(p.sector)].filter(Boolean).join(' · ')}
              </p>
            )}
            {p.intro_status === 'pending' && (
              <p className="mt-0.5 text-[11px] text-brass-deep">{owner ? 'Introduction to answer' : 'Awaiting Tenorworth’s answer'}</p>
            )}
            {p.intro_status === 'declined' && <p className="mt-0.5 text-[11px] text-ink-muted">Introduction declined</p>}
          </div>
        </div>
        {p.problems && <p className="mt-1.5 line-clamp-2 text-xs text-ink-muted" title={p.problems}>{p.problems}</p>}
        {p.next_step && !closed && (
          <p className={`mt-2 text-xs ${overdue ? 'font-medium text-brass-deep' : 'text-ink'}`}>
            {overdue ? 'Overdue: ' : ''}{p.next_step}
            {p.next_step_due && <span className="text-ink-muted"> · {formatDue(p.next_step_due)}</span>}
          </p>
        )}
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span className="truncate" title={p.met_at ?? undefined}>{p.met_at ?? sourceLabel(p.source)}</span>
          <span className="shrink-0">
            {p.value_usd ? `${formatUsd(p.value_usd)} · ` : ''}{daysSince(p.stage_changed_at)}d
          </span>
        </div>
      </Link>
    </li>
  );
}

// For an admin: what partners registered and Tenorworth has not yet answered, oldest first, with
// the day each answer is due. The answer itself is given on the prospect's page.
function IntroductionsToAnswer({ pending, names }: { pending: Prospect[]; names: { id: string; name: string }[] }) {
  if (!pending.length) return null;
  const byName = new Map(names.map((n) => [n.id, n.name]));
  const now = new Date();
  const rows = [...pending].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return (
    <section aria-labelledby="to-answer" className="mt-6 max-w-3xl rounded-lg border border-brass/50 bg-white/60 px-4 py-3">
      <h2 id="to-answer" className="font-sans text-sm font-semibold tracking-normal">
        Introductions to answer <span className="font-normal text-ink-muted">{rows.length}</span>
      </h2>
      <p className="mt-0.5 text-xs text-ink-muted">Partners hear yes or no within five business days of registering someone.</p>
      <ul className="mt-2 divide-y divide-cream-line text-sm">
        {rows.map((p) => {
          const due = answerDue(p.created_at);
          const late = due < now;
          return (
            <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
              <span className="min-w-0">
                <Link to={`/pipeline/${p.id}`} className="font-medium hover:text-brass-deep">{p.name}</Link>
                {p.company && <span className="text-ink-muted"> · {p.company}</span>}
              </span>
              <span className="text-xs text-ink-muted">
                {byName.get(p.owner_id ?? '') ?? 'Partner'} · registered {formatDate(p.created_at)} ·{' '}
                <span className={late ? 'font-medium text-brass-deep' : undefined}>
                  {late ? 'was due' : 'answer by'} {formatDate(due)}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// A partner's own booking link. Anyone who books through it is registered to them.
function BookingLink({ slug }: { slug: string }) {
  const url = partnerBookingLink(slug);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy your booking link', url);
    }
  };
  return (
    <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
      <span className="text-ink-muted">Your booking link</span>
      <a href={url} target="_blank" rel="noreferrer" className="break-all text-brass-deep underline-offset-2 hover:underline">
        {url.replace(/^https:\/\//, '')}
      </a>
      <button type="button" onClick={copy} className="text-ink-muted hover:text-brass-deep">{copied ? 'Copied' : 'Copy'}</button>
    </p>
  );
}

function PhotoSearch({ photos }: { photos: ReturnType<typeof useFindPhotos> }) {
  const { run, remaining, start, stop } = photos;
  if (run?.active) {
    return (
      <p className="flex items-center gap-3 text-sm text-ink-muted" aria-live="polite">
        <span>
          Finding photos {run.done} of {run.total} · {run.found} found{run.failed > 0 && ` · ${run.failed} skipped`}
        </span>
        <button type="button" onClick={stop} className="hover:text-brass-deep">Stop</button>
      </p>
    );
  }
  return (
    <>
      {run && (
        <p className={`text-sm ${run.error ? 'text-brass-deep' : 'text-ink-muted'}`} aria-live="polite">
          {run.error
            ? `Stopped: ${run.error}`
            : `Found ${run.found} of ${run.done}${run.failed > 0 ? ` · ${run.failed} skipped, run again to retry` : ''}`}
        </p>
      )}
      {remaining > 0 && (
        <button
          type="button"
          onClick={start}
          className="btn-secondary"
          title="Looks for each person's headshot on Gravatar and their company website"
        >
          Find photos <span className="ml-1.5 font-normal text-ink-muted">{remaining}</span>
        </button>
      )}
    </>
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
