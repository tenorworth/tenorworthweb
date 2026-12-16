// Outreach templates for the account pages: the credit-union three-touch sequence, the med spa
// sequence and the referral-partner sequence, as functions of the person and the account. The
// wording mirrors gtm/outreach-templates.md and, for med spas, gtm/med-spas.md (both kept out of
// the repo); change both together.
//
// Every message needs a specific line about the organisation. The account's `opening_line`
// supplies it; when it is empty the template leaves a visible placeholder so a generic note
// cannot be sent by accident.

import type { Account, TouchChannel } from './accounts';
import { daysSince, todayYmd, type Prospect } from './pipeline';

export type Audience = 'exec' | 'risk' | 'tech';
export type PartnerPersona = 'msp' | 'cpa' | 'compliance' | 'cfo' | 'cuso';

export const PARTNER_PERSONAS: { id: PartnerPersona; label: string }[] = [
  { id: 'msp', label: 'Managed IT provider' },
  { id: 'cpa', label: 'CPA or audit firm' },
  { id: 'compliance', label: 'Compliance consultant' },
  { id: 'cfo', label: 'Fractional CFO' },
  { id: 'cuso', label: 'CUSO or League partner' },
];

export interface Draft {
  channel: TouchChannel;
  step: 1 | 2 | 3 | 4;
  title: string;         // what the step is, for the UI
  subject: string | null;
  body: string;
  limit?: number;        // LinkedIn connection notes: NOTE_LIMIT
}

// LinkedIn Premium allows 300-character connection notes (a free account gets 200). The account
// went Premium on 2026-11-04. Every variant fits 300 with an opening line of up to about 80
// characters.
export const NOTE_LIMIT = 300;

export const guessAudience = (title: string | null): Audience =>
  /risk|compliance|audit|bsa/i.test(title ?? '') ? 'risk'
  : /information|technology|digital|cio|cto|systems/i.test(title ?? '') ? 'tech'
  : 'exec';

export interface Context {
  firstName: string;
  orgName: string;
  specificLine: string | null;
  sector: string | null;
  foundingRate: string;  // $7,500 as decided 2026-10-27; the composer lets it be edited
}

export const PLACEHOLDER = '[specific line about them]';
export const SHORT_PLACEHOLDER = '[specific line, eight to fifteen words]';

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';

const SIGNATURE = `Arka Bala
Principal AI Architect, Tenorworth
tenorworth.com · +1 (650) 701-7881`;

const CU_SIGNATURE = `Arka Bala
Principal AI Architect, Tenorworth
Seventeen years building data and AI platforms inside JPMorgan Chase, Scotiabank, KPMG and a specialty insurer.
tenorworth.com · +1 (650) 701-7881`;

const BOOK = 'https://tenorworth.com/book';

const ARTICLES: Record<string, string> = {
  'credit-unions': 'policy-retrieval-credit-unions-orange-county-ncua-audit',
  'community-healthcare': 'ai-referral-prior-auth-community-clinics-los-angeles',
  'law-firms': 'generative-ai-law-firms-los-angeles-state-bar-guidance',
  'life-sciences': 'validated-ai-retrieval-sops-deviations-san-diego-biotech',
  hospitality: 'night-audit-reconciliation-automation-palm-springs-hotels',
  insurance: 'ai-claim-file-california-fair-claims-settlement-practices',
  'med-spas': 'med-spa-patients-due-back-san-diego',
};

export function articleUrl(sector: string | null, campaign: string): string {
  const slug = ARTICLES[sector ?? ''] ?? ARTICLES['credit-unions'];
  return `https://tenorworth.com/insights/${slug}?utm_source=email&utm_medium=outreach&utm_campaign=${campaign}`;
}

const line = (ctx: Context, short = false) => ctx.specificLine?.trim() || (short ? SHORT_PLACEHOLDER : PLACEHOLDER);

// ── Credit unions ───────────────────────────────────────────────────────────

export function cuDraft(step: 1 | 2 | 3 | 4, ctx: Context, audience: Audience = 'exec'): Draft {
  const article = articleUrl(ctx.sector, 'credit-unions');
  switch (step) {
    case 1:
      return {
        channel: 'linkedin_note', step, title: 'Touch 1: LinkedIn connection note', subject: null, limit: NOTE_LIMIT,
        body: audience === 'risk'
          ? `${ctx.firstName}, I work on AI systems credit unions can put in front of an examiner: answers only from approved policies, citations, a five-field audit log. ${line(ctx, true)} Your side of that design is the part most vendors skip. Arka Bala`
          : audience === 'tech'
            ? `${ctx.firstName}, I build retrieval systems inside a credit union's own tenant: no training on member data, role-based access, version pinning. ${line(ctx, true)} Connecting as a peer first; the architecture notes are on tenorworth.com. Arka Bala`
            : `${ctx.firstName}, I write about AI and NCUA exam expectations for Southern California credit unions. ${line(ctx, true)} Connecting so you can see the work before I ask for any of your time. Arka Bala, San Diego`,
      };
    case 2: {
      const intro = audience === 'risk'
        ? `I am writing to you as well as your chief executive because the design decisions that matter are yours: what the assistant may answer from, who can see what, and what the log must contain.`
        : `I run Tenorworth, an AI implementation practice in San Diego for credit unions and other regulated businesses.`;
      return {
        channel: 'email', step, title: 'Touch 2: email, the examiner’s four questions',
        subject: `${ctx.orgName}: the examiner's four questions about AI`,
        body: `${ctx.firstName},

${line(ctx)}

That is where most credit unions feel AI first. A rep opens the loan policy, then the modification procedure, then the memo that changed it, to answer one member question. The answer is right, probably. Months later the examiner asks how anyone knows.

${intro} The system I build is a retrieval assistant over your own approved policies. It answers only from those documents, shows the section and version with every answer, and logs who asked, what was retrieved, what was answered and what the rep did with it. The first pilot needs no member data at all.

It is designed around the four questions an NCUA examiner asks about any system that touches operations: where the data lives and who can reach it (Part 748), how the vendor was diligenced (07-CU-13), how you know the answers are right (the SR 11-7 framing), and what happens when it goes wrong (the 72-hour rule). I wrote them up here, with sources:
${article}

Would half an hour be worth it to see whether this fits ${ctx.orgName}? Pick a time here: ${BOOK}?source=cu_email. If it is not a fit, I will say so on the call.

${CU_SIGNATURE}`,
      };
    }
    case 3:
      return {
        channel: 'email', step, title: 'Touch 3: email, the founding-client offer',
        subject: `Re: ${ctx.orgName}: the examiner's four questions about AI`,
        body: `${ctx.firstName}, one more note and then I will leave it with you.

I am taking on two founding credit-union clients in Southern California this quarter for the two-week AI Readiness Roadmap, at a founding rate of ${ctx.foundingRate}, in exchange for a reference I can name when the work is done. The Roadmap ends in a written plan for a first pilot with scope, metric and price. If it does not give you a pilot you would fund, you do not pay for it.

Half an hour here if that is of interest: ${BOOK}?source=cu_email
If the timing is wrong, "not now" is a welcome reply and I will not follow up again.

Arka`,
      };
    case 4:
      return {
        channel: 'email', step, title: 'Touch 4: close',
        subject: `Re: ${ctx.orgName}: the examiner's four questions about AI`,
        body: `${ctx.firstName}, closing the loop. If a member-service or compliance workflow becomes a priority in 2027, I am in San Diego and easy to find. Thank you for reading.

Arka`,
      };
  }
}

// ── Med spas ────────────────────────────────────────────────────────────────
// Owners live on Instagram, not LinkedIn, so touch 1 is an Instagram message. It answers the
// reply check: the same question sent to every med spa on the same day. The account's opening
// line holds that med spa's own result, and nothing goes out without it.

export const isMedSpa = (sector: string | null) => sector === 'med-spas';
export const RESULT_PLACEHOLDER = '[their result: "Yours took 5 hours. The quickest took 6 minutes."]';

// Recommended on 2026-12-15 for the first three clients, and the price on /med-spas. Change both.
const MED_SPA_INTRO = '$1,500';

// "Cynthia (surname to find)" greets as Cynthia, "Dr. Chang" as Dr. Chang, and an owner nobody
// has named yet leaves a gap to fill.
function greeting(name: string): string {
  if (/^owner\b/i.test(name)) return '[first name]';
  return /^dr\.?\s+\S+$/i.test(name.trim()) ? name.trim() : firstName(name.replace(/^dr\.?\s+/i, ''));
}

export function medSpaDraft(step: 1 | 2 | 3 | 4, ctx: Context, name: string): Draft {
  const result = ctx.specificLine?.trim() || RESULT_PLACEHOLDER;
  const first = greeting(name);
  switch (step) {
    case 1:
      return {
        channel: 'instagram_dm', step, title: 'Touch 1: Instagram, their reply time', subject: null,
        body: `Thanks. I should say why I asked: I'm a consultant in San Diego, and I sent local med spas the same question on the same day to see how long a new patient waits. ${result}

I made a one-page note for each owner with the one fix I'd do first. It's free. Who should I send it to?

Arka, Tenorworth`,
      };
    case 2:
      return {
        channel: 'email', step, title: 'Touch 2: email, the one-page note',
        subject: `${ctx.orgName}: how long a new patient waits for a reply`,
        body: `${first},

I sent local med spas the same question a new patient would ask, all on the same day. ${result}

The second question matters more, and only you can answer it: of everyone you treated in October and November, how many have their next visit booked?

I run a two-week, fixed-price sprint that finds those patients in your own software and drafts the messages for your team to approve. The patient list stays in your software. You would be one of my first three med spas, so the price is ${MED_SPA_INTRO} and I ask to publish the before-and-after numbers. How it works: https://tenorworth.com/med-spas

Could I have fifteen minutes this week? The one-page note on your replies is yours either way.

${SIGNATURE}
[postal address]
If you would rather not hear from me, reply "no" and I will not write again.`,
      };
    case 3:
      return {
        channel: 'email', step, title: 'Touch 3: email, one thing to try without me',
        subject: `Re: ${ctx.orgName}: how long a new patient waits for a reply`,
        body: `${first}, one thing to try without me: in your booking software, list everyone treated in October and November with no future visit. If the number is small, you don't need me. If it isn't, I can have the messages ready for your approval in a week.

Arka`,
      };
    case 4:
      return {
        channel: 'email', step, title: 'Touch 4: close',
        subject: `Re: ${ctx.orgName}: how long a new patient waits for a reply`,
        body: `${first}, closing the loop. If rebooking or slow replies become a problem later in the year, I am in San Diego and easy to find. Thank you for reading.

Arka`,
      };
  }
}

// The med spa's Instagram page, from the account's notes.
export const instagramOf = (notes: string | null): string | null => {
  const handle = notes?.match(/instagram\.com\/([\w.]+)/i)?.[1];
  return handle ? `https://www.instagram.com/${handle}` : null;
};

// ── Referral partners ───────────────────────────────────────────────────────

const PERSONA_WORDS: Record<PartnerPersona, { advises: string; notA: string; keeps: string; firstCall: string; swap: string }> = {
  msp: {
    advises: 'IT', notA: 'an MSP', keeps: 'infrastructure', firstCall: 'IT',
    swap: 'The account, the tenant and the infrastructure stay yours. I build inside the Microsoft or Google environment you already manage, and the logging I add is the kind your security reviews want anyway.',
  },
  cpa: {
    advises: 'audit', notA: 'an accounting firm', keeps: 'audit', firstCall: 'accounting',
    swap: 'Your audit relationship stays yours. What I add is the model-risk and vendor-diligence paper an examiner asks for, which your audit team will see before the examiner does.',
  },
  compliance: {
    advises: 'compliance', notA: 'a compliance consultancy', keeps: 'compliance program', firstCall: 'compliance',
    swap: 'Your compliance program stays the authority. I build the system so that it answers only from the policies you maintain, with citations and a log that fits your review cycle.',
  },
  cfo: {
    advises: 'finance', notA: 'an accounting firm', keeps: 'numbers', firstCall: 'accounting',
    swap: 'You own the client’s numbers. A pilot comes with a before-and-after measure in hours and dollars that you can put in the monthly pack.',
  },
  cuso: {
    advises: 'operations', notA: 'a core vendor', keeps: 'vendor relationships', firstCall: 'integration',
    swap: 'Your members keep their vendor relationships. I fill the gap between what the core offers and what the examiner asks.',
  },
};

export function partnerDraft(step: 1 | 2 | 3 | 4, ctx: Context, persona: PartnerPersona): Draft {
  const w = PERSONA_WORDS[persona];
  const sectorWord = ctx.sector === 'credit-unions' ? 'credit union' : ctx.sector === 'community-healthcare' ? 'clinic' : ctx.sector === 'law-firms' ? 'law firm' : ctx.sector === 'insurance' ? 'broker' : 'regulated';
  switch (step) {
    case 1:
      return {
        channel: 'linkedin_note', step, title: 'Touch 1: LinkedIn connection note', subject: null, limit: NOTE_LIMIT,
        body: `${ctx.firstName}, I run an AI implementation practice in San Diego for credit unions, clinics and law firms. Your firm advises the same businesses on ${w.advises}. I would like to compare notes on what clients are asking you about AI. No pitch. Arka`,
      };
    case 2:
      return {
        channel: 'email', step, title: 'Email 1: the partner offer',
        subject: `your ${sectorWord} clients and the AI question`,
        body: `${ctx.firstName},

${line(ctx)}

I run Tenorworth, an AI implementation practice in San Diego for regulated businesses: credit unions and RIAs, community clinics, law firms, insurance brokers. The work is fixed-scope: a two-week readiness roadmap, a four-to-six-week pilot on the client's own documents, and a fractional architect retainer. Before this I spent seventeen years building data and AI platforms inside JPMorgan Chase, Scotiabank, KPMG and a specialty insurer, mostly on the governance and audit side.

I am not ${w.notA} and do not intend to become one. When a client of yours asks what to do about AI, I can scope and deliver the part that touches their policies, their documents and their examiner. ${w.swap}

Would twenty minutes next week be worth it? I would bring three things: a referral or white-label arrangement in writing, a 45-minute session I can run for your clients on what an auditor asks about AI, and first call on any ${w.firstCall} work that comes out of my roadmaps.

${SIGNATURE}`,
      };
    case 3:
      return {
        channel: 'email', step, title: 'Email 2: the piece to hand a client',
        subject: `Re: your ${sectorWord} clients and the AI question`,
        body: `${ctx.firstName}, one piece rather than a follow-up.

This is what I would hand a client of yours who asks whether an examiner will accept an AI assistant over their policies. Four questions, with the regulations cited:
${articleUrl(ctx.sector, 'partners')}

If it is useful for one of them, I am glad to walk them through it with you on the line.

Arka`,
      };
    case 4:
      return {
        channel: 'email', step, title: 'Email 3: the client session, then close',
        subject: `Re: your ${sectorWord} clients and the AI question`,
        body: `${ctx.firstName}, I am holding two Thursday lunch slots next month for client sessions titled "What the examiner asks about AI." Forty-five minutes, no pitch, you host. If you would like one for your clients, tell me which Thursday and I will send a one-paragraph description you can forward.

If not, I will stop here. My door is open: tenorworth.com/card has my details. Thank you for reading.

Arka`,
      };
  }
}

// ── Touch 1 queue ───────────────────────────────────────────────────────────

// Whether a contact's LinkedIn note is due: nothing sent yet, not on hold, due today or earlier.
// A second recipient waits until someone else at the account had touch 1 two or more days ago.
export function noteDue(p: Prospect, accountPeople: Prospect[]): boolean {
  if (isMedSpa(p.sector)) return false;   // reached on Instagram, in their own words
  if ((p.sequence_step ?? 0) > 0 || p.stage === 'won' || p.stage === 'lost') return false;
  if (!p.next_step || /^hold/i.test(p.next_step)) return false;
  if (!p.next_step_due || p.next_step_due > todayYmd()) return false;
  if (/second recipient/i.test(p.next_step)) {
    return accountPeople.some((q) =>
      q.id !== p.id && (q.sequence_step ?? 0) >= 1 && !!q.last_touch_at && daysSince(q.last_touch_at) >= 2);
  }
  return true;
}

// The touch 1 note for a credit-union contact, or null when it cannot go out as written: no
// opening line on the account yet, or the filled note is over NOTE_LIMIT. Partner notes depend
// on the firm type, which is picked in the composer, so partners always go through it.
export function firstNote(a: Account, p: Prospect): Draft | null {
  if (a.kind !== 'buyer' || !a.opening_line?.trim()) return null;
  const ctx = { firstName: firstName(p.name), orgName: a.name, specificLine: a.opening_line, sector: a.sector, foundingRate: '' };
  const draft = cuDraft(1, ctx, guessAudience(p.title));
  return draft.body.length <= NOTE_LIMIT ? draft : null;
}

// ── Links ───────────────────────────────────────────────────────────────────

// Copies the note, then opens LinkedIn in a new tab. The copy has to finish first: once the new
// tab has focus, the page can no longer write to the clipboard. Resolves false if it was blocked.
export async function copyAndOpen(text: string, href: string): Promise<boolean> {
  let copied = true;
  try { await navigator.clipboard.writeText(text); } catch { copied = false; }
  window.open(href, '_blank', 'noreferrer');
  return copied;
}

export function mailto(to: string | null, subject: string | null, body: string): string {
  const params = new URLSearchParams();
  if (subject) params.set('subject', subject);
  params.set('body', body.replace(/\n/g, '\r\n'));
  // URLSearchParams encodes spaces as "+", which mail clients show literally.
  return `mailto:${to ?? ''}?${params.toString().replace(/\+/g, '%20')}`;
}

// The distinctive part of an organisation's name, the part people keep on their profiles.
// Accounts abbreviate ("SchoolsFirst FCU") where profiles spell the name out or carry a rebrand
// ("SchoolsFirst Federal Credit Union", "Wescom Financial"), and LinkedIn's people search
// shows few or none of the people missing a keyword. So: no "(formerly ...)" note, no second
// name after " / ", no FCU, CU or Credit Union, no APC, LLP, Inc or CPAs.
export function orgCore(name: string): string {
  const core = name
    .split(' / ')[0]
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(federal credit union|credit union|fcu|cu)\b/gi, ' ')
    .replace(/,?\s*\b(apc|llp|llc|inc|cpas?)\.?\s*$/i, ' ')
    .replace(/^\s*of\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return core || name.trim();
}

// What the LinkedIn search is for: the person's name without any ", CPA" after it, and the
// organisation's distinctive name.
export function linkedinKeywords(name: string, company: string | null): string {
  return [name.split(',')[0].trim(), company ? orgCore(company) : ''].filter(Boolean).join(' ');
}

export function linkedinSearch(name: string, company: string | null): string {
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(linkedinKeywords(name, company))}`;
}
