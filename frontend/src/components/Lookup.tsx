import { Fragment } from 'react';
import {
  LOOKUP_LABELS, hasFinding, useRequestLookup, useResolveLookup, type Lookup, type LookupAction,
} from '../lib/lookups';
import { linkedinKeywords } from '../lib/outreach';
import { daysSince, type Prospect } from '../lib/pipeline';

const siteOf = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
};

const when = (iso: string) => {
  const d = daysSince(iso);
  return d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

// What was tried before asking, so the research task does not repeat it.
export const triedFor = (p: Prospect, company: string | null) =>
  p.linkedin_url ? `Opened the saved profile link ${p.linkedin_url}` : `LinkedIn people search: ${linkedinKeywords(p.name, company)}`;

// "Can't find them": queues a lookup, which holds the person off the notes list.
export function AskLookup({ p, company, className, children }: {
  p: Prospect; company: string | null; className: string; children: string;
}) {
  const ask = useRequestLookup();
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={ask.isPending}
        onClick={() => ask.mutate({ p, tried: triedFor(p, company) })}
        title="Takes them off the notes list and asks Claude to find out why LinkedIn doesn't show them"
      >
        {children}
      </button>
      {ask.error && <span className="text-xs text-brass-deep">{ask.error.message}</span>}
    </>
  );
}

// An open lookup: a line while Claude has it, then the finding with the actions that fit.
export function LookupPanel({ lookup, p }: { lookup: Lookup; p: Prospect }) {
  const resolve = useResolveLookup();
  const busy = resolve.isPending;
  const act = (action: LookupAction) => resolve.mutate({ lookup, p, action });
  const error = resolve.error && <span className="text-brass-deep"> {resolve.error.message}</span>;

  if (!hasFinding(lookup)) {
    return (
      <p className="text-xs text-ink-muted">
        {LOOKUP_LABELS[lookup.state]} to find them on LinkedIn (asked {when(lookup.created_at)}), so they are off the notes
        list.{' '}
        <button type="button" className="text-brass-deep hover:underline" disabled={busy} onClick={() => act('dismiss')}>
          Cancel
        </button>
        {error}
      </p>
    );
  }

  const sources = (lookup.sources ?? '').split('\n').map((s) => s.trim()).filter((s) => /^https?:\/\//i.test(s));
  const canEmail = (p.sequence_step ?? 0) === 0 && lookup.state !== 'left';
  const primary = 'btn-primary px-3 py-1.5';
  const secondary = 'btn-secondary px-3 py-1.5';

  return (
    <div className="rounded-md border border-brass/50 bg-brass/5 px-3 py-2 text-xs">
      <p>
        <span className="font-medium text-brass-deep">LinkedIn lookup: {LOOKUP_LABELS[lookup.state]}</span>
        {lookup.researched_at && <span className="text-ink-muted"> · {when(lookup.researched_at)}</span>}
      </p>
      {lookup.finding && <p className="mt-1 whitespace-pre-line">{lookup.finding}</p>}
      {lookup.linkedin_url && (
        <p className="mt-1">
          <a href={lookup.linkedin_url} target="_blank" rel="noreferrer" className="text-brass-deep underline-offset-2 hover:underline">
            {lookup.linkedin_url.replace(/^https:\/\/(www\.)?/, '')}
          </a>
        </p>
      )}
      {sources.length > 0 && (
        <p className="mt-1 text-ink-muted">
          Sources:{' '}
          {sources.map((s, i) => (
            <Fragment key={s}>
              {i > 0 && ' · '}
              <a href={s} target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-brass-deep hover:underline">{siteOf(s)}</a>
            </Fragment>
          ))}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {lookup.state === 'found' && lookup.linkedin_url && (
          <button type="button" className={primary} disabled={busy} onClick={() => act('use_profile')}
            title="Saves this profile on them and puts them back on the notes list">
            Use this profile
          </button>
        )}
        {lookup.state === 'left' && (
          <button type="button" className={primary} disabled={busy} onClick={() => act('lost')}>Mark lost</button>
        )}
        {canEmail && (
          <button type="button" className={lookup.state === 'found' ? secondary : primary} disabled={busy} onClick={() => act('email_instead')}
            title="Skips the LinkedIn note: the first email is due today">
            Email instead
          </button>
        )}
        <button type="button" className={secondary} disabled={busy} onClick={() => act('dismiss')}
          title="Closes the lookup and puts back the next step they had">
          Close
        </button>
      </div>
      {error && <p className="mt-1">{error}</p>}
    </div>
  );
}
