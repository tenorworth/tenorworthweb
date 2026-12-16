// The seven sectors the practice serves, with the copy the Insights hub pages
// use. Keep the problem / deployed / measure lines in step with
// brand/image-prompts.md section A.
export const INDUSTRY_IDS = [
  'community-healthcare',
  'credit-unions',
  'law-firms',
  'life-sciences',
  'hospitality',
  'insurance',
  'med-spas',
] as const;

export type IndustryId = (typeof INDUSTRY_IDS)[number];

export interface Industry {
  id: IndustryId;
  name: string;
  // Lower-case form for mid-sentence use (keeps acronyms intact).
  lower: string;
  short: string;
  region: string;
  cities: string[];
  // Where we turn up, when "on site within the week" in those cities is not true.
  reach?: string;
  problem: string;
  deployed: string;
  measure: string;
  service: string;
  // Offer pages by area, for a sector that has more than one.
  servicePages?: { href: string; label: string }[];
}

export const INDUSTRIES: Record<IndustryId, Industry> = {
  'community-healthcare': {
    id: 'community-healthcare',
    name: 'Community healthcare',
    lower: 'community healthcare',
    short: 'Healthcare',
    region: 'Los Angeles and the Inland Empire',
    cities: ['Los Angeles', 'Long Beach', 'Riverside', 'San Bernardino'],
    problem: 'Referrals and prior-auth paperwork wait on one coordinator. Patients wait on hold.',
    deployed: 'Intake and referral triage agent with human review. Every action logged, PHI never leaves your tenant.',
    measure: 'Hours per week on referral paperwork, before vs. after.',
    service: '/services#pilot',
  },
  'credit-unions': {
    id: 'credit-unions',
    name: 'Credit unions and RIAs',
    lower: 'credit unions and RIAs',
    short: 'Financial',
    region: 'Orange County and San Diego',
    cities: ['Irvine', 'Santa Ana', 'San Diego', 'Carlsbad'],
    problem: 'Member-service reps search three policy binders to answer one question. Examiners ask how you know the answer was right.',
    deployed: 'Retrieval over your own policies and procedures, with citations, role-based access, and an audit trail NCUA can read.',
    measure: 'Average handle time and first-contact resolution.',
    service: '/services#roadmap',
  },
  'law-firms': {
    id: 'law-firms',
    name: 'Law firms',
    lower: 'law firms',
    short: 'Legal',
    region: 'Century City and downtown Los Angeles',
    cities: ['Century City', 'Downtown Los Angeles', 'Pasadena', 'Newport Beach'],
    problem: 'Document review and intake burn associate hours the client will not pay for.',
    deployed: 'Matter-scoped retrieval and drafting assistants. Privilege boundaries enforced per matter, not by policy memo.',
    measure: 'Review hours per matter, write-offs on intake.',
    service: '/services#pilot',
  },
  'life-sciences': {
    id: 'life-sciences',
    name: 'Life sciences',
    lower: 'life sciences',
    short: 'Life sciences',
    region: 'San Diego and Torrey Pines',
    cities: ['Torrey Pines', 'Sorrento Valley', 'Carlsbad', 'Thousand Oaks'],
    problem: 'Deviation write-ups and SOP lookups take days and still miss a reference.',
    deployed: 'Validated retrieval over controlled documents, with version pinning and an audit trail your QA lead signs off on.',
    measure: 'Days to close a deviation. Citations per answer.',
    service: '/services#roadmap',
  },
  hospitality: {
    id: 'hospitality',
    name: 'Hospitality operators',
    lower: 'hospitality operators',
    short: 'Hospitality',
    region: 'Palm Springs and the coast',
    cities: ['Palm Springs', 'Santa Barbara', 'Laguna Beach', 'La Jolla'],
    problem: 'Five properties, five reports, one controller reconciling them at midnight.',
    deployed: 'Nightly reconciliation and reporting automation; guest messaging drafted for a human to send.',
    measure: 'Hours to close the night. Errors caught before the owner’s report.',
    service: '/services#pilot',
  },
  insurance: {
    id: 'insurance',
    name: 'Insurance brokers and claims adjusters',
    lower: 'insurance brokers and claims adjusters',
    short: 'Insurance',
    region: 'the San Fernando Valley, Orange County and San Diego',
    cities: ['Woodland Hills', 'Irvine', 'Newport Beach', 'San Diego'],
    problem: 'A submission is forty PDFs and a loss run. A claim file is four hundred pages on a 40-day clock.',
    deployed: 'Intake and file-summary agents that cite the policy form and the regulation. The adjuster decides, and the log shows it.',
    measure: 'Hours per submission. Days from proof of claim to decision.',
    service: '/services#roadmap',
  },
  'med-spas': {
    id: 'med-spas',
    name: 'Med spas',
    lower: 'med spas',
    short: 'Med spas',
    region: 'California',
    cities: ['San Diego', 'Los Angeles', 'San Francisco', 'San Jose'],
    reach: 'In person in San Diego. On a shared screen everywhere else in the state, from the Bay Area to Orange County.',
    problem: 'People come in for a consultation, say they will think about it, and never hear back. Patients come due and leave without a date.',
    deployed: 'A list of consultations that never booked, with the reason from your own notes and a drafted follow-up. Your team approves, your own system sends.',
    measure: 'Consultations that became treatments. Visits completed, not only booked.',
    service: '/med-spas',
    servicePages: [
      { href: '/med-spas', label: 'San Diego med spas' },
      { href: '/med-spas/bay-area', label: 'Bay Area med spas' },
    ],
  },
};

export const INDUSTRY_LIST = INDUSTRY_IDS.map((id) => INDUSTRIES[id]);
