// Shared by the med spa pages. The price is set here and nowhere else on the site;
// the app's first message quotes the same figure (MED_SPA_INTRO in
// frontend/src/lib/outreach.ts), so change both together.
export const PRICE = { intro: 1500, standard: 2500, introClients: 'first three' } as const;
export const usd = (n: number) => '$' + n.toLocaleString('en-US');

export const MED_SPA_PAGES = [
  { href: '/med-spas', label: 'Overview' },
  { href: '/med-spas/rebooking', label: 'Patients due back' },
  { href: '/med-spas/replies', label: 'New inquiries' },
] as const;

export const SOURCES = {
  botoxLabel: 'https://www.rxabbvie.com/pdf/botox-cosmetic_pi.pdf',
  replyTimes: 'https://www.americanmedspa.org/?p=21102',
  visitValue: 'https://americanmedspa.org/blog/the-marketing-investment-gap',
  genAiNotice: 'https://www.mbc.ca.gov/Resources/Medical-Resources/GenAI-Notification.aspx',
  confidentiality: 'https://california.public.law/codes/civil_code_section_56.05',
} as const;
