import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Avatar from '../components/Avatar';
import ProspectForm from '../components/ProspectForm';
import { useAccountName } from '../lib/accounts';
import { authorLabel, useViewer } from '../lib/auth';
import { KINDS, kindLabel, statusLabel, useCreateEngagement, useProspectEngagements, type Kind } from '../lib/projects';
import {
  MANUAL_SOURCES, PARTNER_STAGE_RULE, STAGES, answerDue, daysSince, formatDate, formatDateTime, formatUsd, introStanding,
  needsPhotoSearch, offerLabel, partnerCanMove, sectorLabel, sourceLabel, stageLabel, todayYmd, useActivity, useAddNote,
  useDeleteNote, useDeleteProspect, useFindPhoto, useProspect, useUpdateProspect, type Lead, type Prospect as P,
  type ProspectEvent,
} from '../lib/pipeline';

export default function Prospect() {
  const { id = '' } = useParams();
  const { data: p, isLoading, error } = useProspect(id);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Link to="/pipeline" className="text-sm text-ink-muted hover:text-brass-deep">← Pipeline</Link>
      {isLoading && <p className="mt-6 text-sm text-ink-muted">Loading…</p>}
      {error && <p className="mt-6 text-sm text-brass-deep">{(error as Error).message}</p>}
      {!isLoading && !error && !p && <p className="mt-6 text-sm text-ink-muted">This prospect no longer exists.</p>}
      {p && <Detail key={p.id} p={p} />}
    </main>
  );
}

function Detail({ p }: { p: P }) {
  const update = useUpdateProspect();
  const remove = useDeleteProspect();
  const navigate = useNavigate();
  const admin = useViewer().role === 'admin';
  const [saved, setSaved] = useState(false);
  const manualSource = !p.source || MANUAL_SOURCES.some((s) => s.id === p.source);

  const facts = [
    sectorLabel(p.sector),
    offerLabel(p.offer),
    p.value_usd ? formatUsd(p.value_usd) : null,
    sourceLabel(p.source),
    p.met_at && `Met at ${p.met_at}`,
  ].filter(Boolean);

  function destroy() {
    const ok = window.confirm(
      `Delete ${p.name}? This also deletes their website form submissions and booking records. It cannot be undone.`,
    );
    if (ok) remove.mutate(p.id, { onSuccess: () => navigate('/pipeline') });
  }

  return (
    <>
      <div className="mt-4 flex items-start gap-4 sm:gap-5">
        <Avatar name={p.name} url={p.photo_url} size={72} />
        <div className="min-w-0">
          <h1 className="text-3xl">{p.name}</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {[p.title, p.company].filter(Boolean).join(', ') || 'No company yet'}
            {admin && <AccountLink id={p.account_id} />}
          </p>
          <p className="mt-2 text-xs text-ink-muted">{facts.join(' · ')}</p>
          <Owner p={p} />
          <Photo p={p} canSearch={admin} />
          <ContactLinks p={p} />
          {p.problems && <p className="mt-4 max-w-2xl whitespace-pre-wrap border-l-2 border-brass pl-3 text-sm">{p.problems}</p>}
        </div>
      </div>

      <section className="mt-6" aria-label="Stage">
        <div className="flex flex-wrap gap-1.5">
          {STAGES.map((s) => {
            const locked = !admin && p.stage !== s.id && !partnerCanMove(p.stage, s.id);
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={p.stage === s.id}
                disabled={locked}
                title={locked ? PARTNER_STAGE_RULE : undefined}
                onClick={() => p.stage !== s.id && update.mutate({ id: p.id, patch: { stage: s.id } })}
                className={`rounded-md border px-3 py-1.5 text-sm transition ${
                  p.stage === s.id
                    ? 'border-ink bg-ink text-cream'
                    : locked
                      ? 'cursor-not-allowed border-cream-line bg-transparent text-ink-muted/50'
                      : 'border-cream-line bg-white/50 text-ink-muted hover:border-brass hover:text-ink'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          {stageLabel(p.stage)} {inStageFor(p.stage_changed_at)}
          {!admin && ` · ${PARTNER_STAGE_RULE}`}
        </p>
        {p.stage === 'lost' && <LostReason p={p} />}
      </section>

      <Engagements p={p} admin={admin} />

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <section aria-labelledby="details">
          <h2 id="details" className="text-xl">Details</h2>
          <div className="mt-4">
            <ProspectForm
              initial={p}
              submitLabel={saved ? 'Saved' : 'Save changes'}
              showSource={manualSource}
              pending={update.isPending}
              error={update.error?.message}
              onSubmit={(input) =>
                update.mutate(
                  { id: p.id, patch: input },
                  { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); } },
                )
              }
            />
          </div>
          {admin && (
            <div className="mt-12 border-t border-cream-line pt-6">
              <button type="button" onClick={destroy} className="text-sm text-ink-muted hover:text-brass-deep">
                Delete prospect
              </button>
              {remove.error && <p className="mt-2 text-sm text-brass-deep">{remove.error.message}</p>}
            </div>
          )}
        </section>

        <Activity p={p} />
      </div>
    </>
  );
}

// Signed work for this client, linked to the project board. Starting one marks the prospect won
// and, when a partner's introduction was confirmed, makes that partner the point of contact.
function Engagements({ p, admin }: { p: P; admin: boolean }) {
  const { data } = useProspectEngagements(p.id);
  const create = useCreateEngagement();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>(p.offer === 'pilot' || p.offer === 'retainer' ? p.offer : 'roadmap');
  const [fee, setFee] = useState(p.value_usd?.toString() ?? '');
  const [starts, setStarts] = useState(todayYmd());

  if (!admin && !data?.length) return null;

  const start = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(
      {
        prospect_id: p.id,
        title: `${kindLabel(kind)} · ${p.company || p.name}`,
        kind,
        fee_usd: fee ? Math.round(Number(fee)) : null,
        starts_on: starts,
      },
      { onSuccess: (id) => navigate(`/projects/${id}`) },
    );
  };

  return (
    <section className="mt-6" aria-label="Engagements">
      {!!data?.length && (
        <ul className="flex flex-wrap gap-2 text-sm">
          {data.map((e) => (
            <li key={e.id}>
              <Link to={`/projects/${e.id}`} className="inline-flex items-baseline gap-2 rounded-md border border-cream-line bg-white/60 px-3 py-1.5 hover:border-brass">
                <span className="font-medium">{kindLabel(e.kind)}</span>
                <span className="text-xs text-ink-muted">{statusLabel(e.status)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {admin && !open && (
        <button type="button" onClick={() => setOpen(true)} className="mt-2 text-sm text-ink-muted hover:text-brass-deep">
          Start engagement…
        </button>
      )}
      {admin && open && (
        <form onSubmit={start} className="mt-3 flex max-w-3xl flex-wrap items-end gap-3 rounded-lg border border-cream-line bg-white/50 p-3 text-sm">
          <div>
            <label className="label" htmlFor="eng-kind">Engagement</label>
            <select id="eng-kind" className="field w-auto" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="eng-fee">{kind === 'retainer' ? 'Monthly fee (USD)' : 'Fee (USD)'}</label>
            <input id="eng-fee" className="field w-36" type="number" min={0} step={100} value={fee} onChange={(e) => setFee(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="eng-starts">Starts</label>
            <input id="eng-starts" className="field w-auto" type="date" value={starts} onChange={(e) => setStarts(e.target.value)} required />
          </div>
          <button type="submit" className="btn-primary" disabled={create.isPending}>{create.isPending ? 'Starting…' : 'Start'}</button>
          <button type="button" onClick={() => setOpen(false)} className="text-ink-muted hover:text-brass-deep">Cancel</button>
          <p className="w-full text-xs text-ink-muted">
            Marks {p.name} won and adds the usual steps, dated from the start.{' '}
            {p.owner_id && p.intro_status === 'confirmed' && 'The partner who introduced them becomes the point of contact.'}
            {p.owner_id && p.intro_status !== 'confirmed' && 'Their introduction is not confirmed, so no partner becomes the point of contact.'}
          </p>
          {create.error && <p className="w-full text-brass-deep">{create.error.message}</p>}
        </form>
      )}
    </section>
  );
}

function AccountLink({ id }: { id: string | null }) {
  const { data } = useAccountName(id);
  if (!data) return null;
  return (
    <>
      {' · '}
      <Link to={`/accounts/${data.id}`} className="text-brass-deep underline-offset-2 hover:underline">Account</Link>
    </>
  );
}

// Who holds the prospect, since when, and Tenorworth's answer to the introduction. The date they
// were added is the date the introduction was registered. The database dates the answer and keeps
// a partner from changing any of it. An admin can hand the prospect to a partner (which confirms
// it), take it back, and confirm or decline what a partner registered.
function Owner({ p }: { p: P }) {
  const viewer = useViewer();
  const update = useUpdateProspect();
  const since = formatDate(p.created_at);
  const standing = introStanding(p);

  if (viewer.role === 'partner') {
    return (
      <div className="mt-1 text-xs text-ink-muted">
        <p>Registered to you on {since}{standing && ` · ${standing}`}</p>
        {p.intro_note && <p className="mt-1 max-w-xl text-ink">Tenorworth: {p.intro_note}</p>}
      </div>
    );
  }
  if (!viewer.partners.length) return null;
  return (
    <div className="mt-1 text-xs text-ink-muted">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <label htmlFor="owner">Held by</label>
        <select
          id="owner"
          className="rounded border border-cream-line bg-white/50 px-1.5 py-0.5 text-xs text-ink"
          value={p.owner_id ?? ''}
          disabled={update.isPending}
          onChange={(e) => update.mutate({ id: p.id, patch: { owner_id: e.target.value || null } })}
        >
          <option value="">Tenorworth</option>
          {viewer.partners.map((x) => <option key={x.id} value={x.id}>{x.name}{x.active ? '' : ' (off)'}</option>)}
        </select>
        <span>· added {since}</span>
        {update.error && <span className="text-brass-deep">{update.error.message}</span>}
      </p>
      {p.owner_id && <Answer p={p} standing={standing} />}
    </div>
  );
}

// Tenorworth's answer to a partner's introduction. A decline needs a reason, because the
// partner reads it.
function Answer({ p, standing }: { p: P; standing: string | null }) {
  const update = useUpdateProspect();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState(p.intro_note ?? '');

  const answer = (intro_status: 'confirmed' | 'declined', intro_note: string | null) =>
    update.mutate({ id: p.id, patch: { intro_status, intro_note } }, { onSuccess: () => setDeclining(false) });

  const action = (label: string, onClick: () => void, primary = false) => (
    <button
      type="button"
      onClick={onClick}
      disabled={update.isPending}
      className={primary ? 'btn-secondary px-3 py-1 text-xs' : 'underline-offset-2 hover:text-brass-deep hover:underline'}
    >
      {label}
    </button>
  );

  if (declining) {
    const submit = (e: FormEvent) => {
      e.preventDefault();
      if (reason.trim()) answer('declined', reason.trim());
    };
    return (
      <form onSubmit={submit} className="mt-2 flex max-w-xl flex-wrap items-center gap-2">
        <input
          className="field min-w-0 flex-1 py-1.5 text-xs"
          maxLength={500}
          required
          autoFocus
          placeholder="Why not. The partner reads this."
          aria-label="Reason for declining"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <button type="submit" className="btn-secondary px-3 py-1.5 text-xs" disabled={update.isPending || !reason.trim()}>Decline</button>
        <button type="button" onClick={() => setDeclining(false)} className="hover:text-brass-deep">Cancel</button>
      </form>
    );
  }

  const pending = p.intro_status === 'pending';
  const overdue = pending && answerDue(p.created_at) < new Date();
  return (
    <>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={overdue ? 'font-medium text-brass-deep' : undefined}>{standing}</span>
        {pending && action('Confirm', () => answer('confirmed', null), true)}
        {pending && action('Decline…', () => setDeclining(true))}
        {p.intro_status === 'confirmed' && action('Decline instead…', () => setDeclining(true))}
        {p.intro_status === 'declined' && action('Confirm instead', () => answer('confirmed', null))}
      </p>
      {p.intro_note && p.intro_status === 'declined' && <p className="mt-1 max-w-xl text-ink">Reason given: {p.intro_note}</p>}
    </>
  );
}

// Where the photo came from, with a search the first time the prospect is
// opened ("Find photos" on the pipeline does everyone at once), and a way to
// paste an image link instead. Kept out of the details form, whose values are
// read once and would put back an empty photo after a search fills one.
// The search runs as an admin only (the Edge Function refuses anyone else), so
// a partner pastes a link, or waits for an admin's "Find photos" to reach it.
function Photo({ p, canSearch }: { p: P; canSearch: boolean }) {
  const find = useFindPhoto();
  const update = useUpdateProspect();
  const searched = useRef(false);
  const [link, setLink] = useState<string | null>(null);

  useEffect(() => {
    if (!canSearch || searched.current || !needsPhotoSearch(p)) return;
    searched.current = true;
    find.mutate(p.id);
  }, [p, find, canSearch]);

  const action = (label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} className="underline-offset-2 hover:text-brass-deep hover:underline">{label}</button>
  );
  const sourceHost = p.photo_source && /^https?:\/\//.test(p.photo_source)
    ? new URL(p.photo_source).hostname.replace(/^www\./, '')
    : null;

  let status: ReactNode;
  if (find.isPending) status = 'Looking for a photo…';
  else if (p.photo_url) {
    status = p.photo_source === 'gravatar' ? 'Photo from Gravatar'
      : sourceHost ? <>Photo from <a href={p.photo_source!} target="_blank" rel="noreferrer" className="text-brass-deep underline-offset-2 hover:underline">{sourceHost}</a></>
      : 'Photo added by hand';
  } else status = p.photo_checked_at ? 'No photo found' : 'No photo';

  if (link !== null) {
    const save = (e: FormEvent) => {
      e.preventDefault();
      update.mutate(
        { id: p.id, patch: { photo_url: link.trim() || null, photo_source: null } },
        { onSuccess: () => setLink(null) },
      );
    };
    return (
      <form onSubmit={save} className="mt-2 flex max-w-xl flex-wrap items-center gap-2 text-xs">
        <input
          className="field min-w-0 flex-1 py-1.5 text-xs"
          type="url"
          pattern="https://.*"
          maxLength={2000}
          placeholder="https://… link to an image of them"
          aria-label="Photo link"
          autoFocus
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
        <button type="submit" className="btn-secondary px-3 py-1.5 text-xs" disabled={update.isPending}>Save</button>
        <button type="button" onClick={() => setLink(null)} className="text-ink-muted hover:text-brass-deep">Cancel</button>
        {update.error && <span className="w-full text-brass-deep">{update.error.message}</span>}
      </form>
    );
  }

  const idle = !find.isPending;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
      <span>{status}</span>
      {idle && canSearch && (p.website || p.email) && action(p.photo_checked_at || p.photo_url ? 'Search again' : 'Find photo', () => find.mutate(p.id))}
      {idle && action('Use a link', () => setLink(p.photo_url ?? ''))}
      {idle && p.photo_url && action('Remove', () => update.mutate({ id: p.id, patch: { photo_url: null, photo_source: null } }))}
      {find.error && <span className="text-brass-deep">{find.error.message}</span>}
    </p>
  );
}

function inStageFor(iso: string): string {
  const d = daysSince(iso);
  return d === 0 ? 'since today' : `for ${d} ${d === 1 ? 'day' : 'days'}`;
}

function ContactLinks({ p }: { p: P }) {
  const links = [
    p.email && { href: `mailto:${p.email}`, label: p.email },
    p.phone && { href: `tel:${p.phone.replace(/[^+0-9]/g, '')}`, label: p.phone },
    p.website && /^https?:\/\//.test(p.website) && { href: p.website, label: p.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') },
    p.linkedin_url && /^https:\/\//.test(p.linkedin_url) && { href: p.linkedin_url, label: 'LinkedIn' },
  ].filter(Boolean) as { href: string; label: string }[];
  if (!links.length) return null;
  return (
    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {links.map((l) => (
        <a key={l.href} href={l.href} className="text-brass-deep underline-offset-2 hover:underline" target={l.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
          {l.label}
        </a>
      ))}
    </p>
  );
}

function LostReason({ p }: { p: P }) {
  const update = useUpdateProspect();
  const [reason, setReason] = useState(p.lost_reason ?? '');
  const save = () => {
    const next = reason.trim() || null;
    if (next !== p.lost_reason) update.mutate({ id: p.id, patch: { lost_reason: next } });
  };
  return (
    <div className="mt-3 max-w-md">
      <label className="label" htmlFor="lost_reason">Why lost</label>
      <input
        id="lost_reason"
        className="field"
        maxLength={200}
        placeholder="Budget, timing, chose another firm…"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        onBlur={save}
      />
    </div>
  );
}

type Item =
  | { at: string; kind: 'lead'; lead: Lead }
  | { at: string; kind: 'booking'; lead: Lead; booking: Lead['bookings'][number] }
  | { at: string; kind: 'event'; event: ProspectEvent }
  | { at: string; kind: 'answer' }
  | { at: string; kind: 'added' };

function Activity({ p }: { p: P }) {
  const viewer = useViewer();
  const { data, isLoading, error } = useActivity(p.id);
  const addNote = useAddNote(p.id);
  const deleteNote = useDeleteNote(p.id);
  const [note, setNote] = useState('');

  function submit(e: { preventDefault(): void }) {
    e.preventDefault();
    const body = note.trim();
    if (body) addNote.mutate(body, { onSuccess: () => setNote('') });
  }

  const items: Item[] = [];
  for (const lead of data?.leads ?? []) {
    items.push({ at: lead.created_at, kind: 'lead', lead });
    for (const booking of lead.bookings) items.push({ at: booking.created_at, kind: 'booking', lead, booking });
  }
  for (const event of data?.events ?? []) items.push({ at: event.created_at, kind: 'event', event });
  // Prospects added by hand have no form submission to mark their start.
  if (data && !data.leads.length) items.push({ at: p.created_at, kind: 'added' });
  // Only the latest answer is kept; taking it back to pending clears it.
  if (p.intro_decided_at) items.push({ at: p.intro_decided_at, kind: 'answer' });
  items.sort((a, b) => b.at.localeCompare(a.at));

  return (
    <section aria-labelledby="activity">
      <h2 id="activity" className="text-xl">Activity</h2>

      <form onSubmit={submit} className="mt-4">
        <label className="label" htmlFor="note">Add a note</label>
        <textarea
          id="note"
          className="field"
          rows={3}
          maxLength={5000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e); }}
        />
        <div className="mt-2 flex items-center gap-3">
          <button type="submit" className="btn-secondary" disabled={addNote.isPending || !note.trim()}>Add note</button>
          {addNote.error && <span className="text-sm text-brass-deep">{addNote.error.message}</span>}
        </div>
      </form>

      {isLoading && <p className="mt-6 text-sm text-ink-muted">Loading…</p>}
      {error && <p className="mt-6 text-sm text-brass-deep">{(error as Error).message}</p>}

      <ol className="mt-6 space-y-5 border-l border-cream-line pl-5">
        {items.map((item) => {
          switch (item.kind) {
            case 'lead':
              return (
                <Entry key={`l${item.lead.id}`} at={item.at} title={`Website form · ${sourceLabel(item.lead.source)}`}>
                  {item.lead.company && <p className="text-ink-muted">{item.lead.company}</p>}
                  {item.lead.message && <p className="mt-1 whitespace-pre-wrap">{item.lead.message}</p>}
                  {item.lead.timezone && <p className="mt-1 text-xs text-ink-muted">Time zone: {item.lead.timezone}</p>}
                </Entry>
              );
            case 'booking':
              return (
                <Entry key={`b${item.booking.id}`} at={item.at} title="Intro call booked" accent>
                  <p>
                    {formatDateTime(item.booking.start_at)}
                    {item.booking.status === 'cancelled' && <span className="text-ink-muted"> · cancelled</span>}
                  </p>
                  {item.booking.html_link && (
                    <a href={item.booking.html_link} target="_blank" rel="noreferrer" className="text-xs text-brass-deep hover:underline">
                      Open in Google Calendar
                    </a>
                  )}
                </Entry>
              );
            case 'event':
              return item.event.kind === 'stage' ? (
                <Entry key={item.event.id} at={item.at} title={`${item.event.from_stage ? stageLabel(item.event.from_stage) : '—'} → ${stageLabel(item.event.to_stage!)}`}>
                  <p className="text-xs text-ink-muted">{authorLabel(viewer, item.event.author) ?? 'Automatic'}</p>
                </Entry>
              ) : (
                <Entry key={item.event.id} at={item.at} title={['Note', authorLabel(viewer, item.event.author)].filter(Boolean).join(' · ')}>
                  <p className="whitespace-pre-wrap">{item.event.body}</p>
                  {/* A partner removes only their own notes; the database enforces the same. */}
                  {(viewer.role === 'admin' || item.event.author === viewer.userId) && (
                    <button
                      type="button"
                      className="mt-1 text-xs text-ink-muted hover:text-brass-deep"
                      onClick={() => window.confirm('Delete this note?') && deleteNote.mutate(item.event.id)}
                    >
                      Delete
                    </button>
                  )}
                </Entry>
              );
            case 'answer':
              return (
                <Entry key="answer" at={item.at} title={`Introduction ${p.intro_status === 'declined' ? 'declined' : 'confirmed'}`} accent>
                  {p.intro_note && <p className="whitespace-pre-wrap">{p.intro_note}</p>}
                </Entry>
              );
            case 'added':
              return (
                <Entry
                  key="added"
                  at={item.at}
                  title={p.owner_id && viewer.role === 'partner' ? 'Registered to you' : `Added · ${sourceLabel(p.source)}`}
                />
              );
          }
        })}
      </ol>
    </section>
  );
}

function Entry({ at, title, accent = false, children }: { at: string; title: string; accent?: boolean; children?: ReactNode }) {
  return (
    <li className="relative text-sm">
      <span className={`absolute -left-[1.53rem] top-1.5 h-2 w-2 rounded-full ${accent ? 'bg-brass' : 'bg-cream-line'}`} aria-hidden />
      <p className="font-medium">{title}</p>
      <p className="text-xs text-ink-muted">{formatDateTime(at)}</p>
      {children && <div className="mt-1.5">{children}</div>}
    </li>
  );
}
