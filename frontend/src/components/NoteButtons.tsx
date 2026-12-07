import { useState, type ReactNode } from 'react';
import { useAddTouch, useSkipNote, type Account } from '../lib/accounts';
import { copyAndOpen, linkedinSearch, type Draft } from '../lib/outreach';
import type { Prospect } from '../lib/pipeline';
import { AskLookup } from './Lookup';

// Touch 1 in two clicks: copy the note and open their LinkedIn, then log it once it has gone
// out, or say why it couldn't (LinkedIn wants their email, or they don't come up at all).
// Renders two cells of a three-column grid row: the buttons (with any `children` after them),
// then the hint, which spans the whole row so it never widens the buttons' column.
export function NoteButtons({ a, p, note, children }: { a: Account; p: Prospect; note: Draft; children?: ReactNode }) {
  const addTouch = useAddTouch(a.id);
  const skip = useSkipNote(a.id);
  const [opened, setOpened] = useState<{ copied: boolean } | null>(null);
  const error = addTouch.error ?? skip.error;

  async function open() {
    const copied = await copyAndOpen(note.body, p.linkedin_url || linkedinSearch(p.name, a.name));
    setOpened({ copied });
  }

  function markSent() {
    addTouch.mutate({ prospect_id: p.id, channel: 'linkedin_note', direction: 'out', step: 1, body: note.body });
  }

  return (
    <>
      <div className="flex flex-wrap gap-2 md:justify-end">
        {opened ? (
          <>
            <button type="button" className="btn-primary px-3 py-1.5" onClick={markSent} disabled={addTouch.isPending || skip.isPending}>
              Mark note sent
            </button>
            <button
              type="button"
              className="btn-secondary px-3 py-1.5"
              onClick={() => skip.mutate(p)}
              disabled={addTouch.isPending || skip.isPending}
              title="Takes them off the notes list and makes the first email (or an InMail) due today"
            >
              LinkedIn wants their email
            </button>
            <AskLookup p={p} company={a.name} className="btn-secondary px-3 py-1.5">Can't find them</AskLookup>
          </>
        ) : (
          <button
            type="button"
            className="btn-primary px-3 py-1.5"
            onClick={open}
            title={`Copies the ${note.body.length}-character note and opens ${p.linkedin_url ? 'their profile' : 'a LinkedIn search for them'}`}
          >
            Copy note, open LinkedIn
          </button>
        )}
        {children}
      </div>
      {opened && (
        <p className="text-xs text-ink-muted md:col-span-3 md:text-right">
          {opened.copied ? 'Note copied.' : 'The browser blocked the copy; open the note to copy it.'} On LinkedIn: Connect
          (or More → Connect) → Add a note → paste → Send. Then mark it sent here. If LinkedIn asks for their email
          instead, choose “LinkedIn wants their email” and they move to the email step. If they don't come up at all,
          choose “Can't find them”: they come off this list and Claude looks into why.
          {error && <span className="text-brass-deep"> {error.message}</span>}
        </p>
      )}
    </>
  );
}
