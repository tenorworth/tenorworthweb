// Links shared by someone who introduces clients carry ?source=partner_<slug>.
// A lead with that source is credited to them in the pipeline (migration
// 20261130081946_partners.sql), so the tag has to survive the visitor clicking
// around before they book. It travels in the address only: nothing is stored on
// the visitor's device, and it is gone as soon as they type a new address.
import { track } from './analytics';

const TAG = /^partner_[a-z0-9_]{2,40}$/;

export function partnerSource(): string | null {
  const s = new URLSearchParams(location.search).get('source') ?? '';
  return TAG.test(s) ? s : null;
}

export function carryPartner(): void {
  const source = partnerSource();
  if (!source) return;
  track('partner_visit', { source });
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const href = a.getAttribute('href') ?? '';
    if (!href.startsWith('/') || /\.[a-z]+$/i.test(href.split(/[?#]/)[0])) continue;
    const url = new URL(href, location.origin);
    url.searchParams.set('source', source);
    a.setAttribute('href', url.pathname + url.search + url.hash);
  }
}
