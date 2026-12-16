import type { APIRoute } from 'astro';
import { SITE, AUTHOR } from '../config/site';
import { INDUSTRY_LIST, INDUSTRIES } from '../config/industries';
import { getPosts } from '../lib/posts';

// llms.txt: a plain-text map of the site for answer engines and AI crawlers.
// Spec: https://llmstxt.org/
export const GET: APIRoute = async () => {
  const posts = await getPosts();
  const lines = [
    `# ${SITE.name}`,
    '',
    `> ${SITE.description}`,
    '',
    `${SITE.name} is the AI implementation practice of ${SITE.legalEntity}, based in ${SITE.region}. It serves community healthcare, credit unions and RIAs, law firms, life sciences, hospitality operators, insurance offices, and independent med spas. Engagements are fixed-scope: a two-week AI Readiness Roadmap, a four-to-six-week Pilot on the client's own data, and a Fractional AI Architect retainer. Principal: ${AUTHOR.name}, ${AUTHOR.title}. Contact: ${SITE.email}.`,
    '',
    '## Practice',
    '',
    `- [Services](${SITE.url}/services): the three engagements, what each delivers, and the outcome`,
    `- [Med spas](${SITE.url}/med-spas): a two-week, fixed-price sprint for independent med spas that follows up consultations that never booked and patients who are due back, in person in San Diego and on a shared screen across California, and a free reply check`,
    `- [Bay Area med spas](${SITE.url}/med-spas/bay-area): the same sprint for med spas in the nine Bay Area counties, with our count of locations by county`,
    `- [Med spa consultations that never booked](${SITE.url}/med-spas/consults): how to find them, why they left, and what to send, with a calculator`,
    `- [Med spa patients due back](${SITE.url}/med-spas/rebooking): how to find patients with no next visit, with a calculator`,
    `- [Med spa inquiries](${SITE.url}/med-spas/replies): one inquiry list, drafted replies a person approves, clinical questions to a nurse`,
    `- [About](${SITE.url}/about): the practice, the principal, and seventeen years in regulated environments`,
    `- [Contact](${SITE.url}/contact): how to book a conversation`,
    '',
    '## Sectors',
    '',
    ...INDUSTRY_LIST.map((i) => `- [${i.name} in ${i.region}](${SITE.url}/insights/industry/${i.id}): ${i.problem}`),
    '',
    '## Insights',
    '',
    ...posts.map((p) => `- [${p.data.title}](${SITE.url}/insights/${p.id}): ${p.data.description} (${INDUSTRIES[p.data.industry].name}, ${p.data.region})`),
    '',
    '## Optional',
    '',
    `- [RSS feed](${SITE.url}/rss.xml)`,
    `- [Privacy](${SITE.url}/privacy)`,
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
