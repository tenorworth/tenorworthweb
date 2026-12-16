// Shared by the med spa pages. No Tenorworth price appears on the site: it is given on
// the first call and lives in gtm/med-spas.md, which is not in this repo.
export const SPRINT = 'Follow-up Sprint';
export const usd = (n: number) => '$' + n.toLocaleString('en-US');

export const MED_SPA_PAGES = [
  { href: '/med-spas', label: 'San Diego' },
  { href: '/med-spas/bay-area', label: 'Bay Area' },
  { href: '/med-spas/consults', label: 'Unbooked consults' },
  { href: '/med-spas/rebooking', label: 'Patients due back' },
  { href: '/med-spas/replies', label: 'New inquiries' },
] as const;

export const SOURCES = {
  botoxLabel: 'https://www.rxabbvie.com/pdf/botox-cosmetic_pi.pdf',
  replyTimes: 'https://www.americanmedspa.org/?p=21102',
  visitValue: 'https://americanmedspa.org/blog/the-marketing-investment-gap',
  rebookCancels: 'https://www.zenoti.com/thecheckin/the-2026-beauty-and-wellness-benchmark-report-medspa-edition',
  genAiNotice: 'https://www.mbc.ca.gov/Resources/Medical-Resources/GenAI-Notification.aspx',
  confidentiality: 'https://california.public.law/codes/civil_code_section_56.05',
} as const;

// Med spa locations we counted in the nine Bay Area counties: Overture Maps
// places whose website lists injectables, plus known med spa brands. Chains and
// second locations included; hair-restoration and unrelated clinics removed.
// When this is recounted, recheck the city figures in med-spas/bay-area.astro.
export const BAY_AREA_COUNT = {
  asOf: 'December 2026',
  counties: [
    { name: 'Santa Clara', n: 91 },
    { name: 'Contra Costa', n: 74 },
    { name: 'Alameda', n: 51 },
    { name: 'San Mateo', n: 39 },
    { name: 'San Francisco', n: 32 },
    { name: 'Marin', n: 27 },
    { name: 'Sonoma', n: 27 },
    { name: 'Solano', n: 9 },
    { name: 'Napa', n: 3 },
  ],
} as const;
