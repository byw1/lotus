/**
 * What the operations backend starts with.
 *
 * Every entry here comes from a public source, named in its `source`, so a
 * board member can check it. Nothing is guessed: no email address, phone
 * number or person appears unless the festival or the City published it.
 * Where a source gives only a name, only a name is recorded — finding the
 * right person to talk to is the first task, not something to make up.
 *
 * Re-running the seed is safe. It matches on organization name, grant name
 * and task title, and never overwrites a record someone has edited.
 */

const SPONSOR_BOOKLET_2025 =
  "2025 Sponsor Booklet, City of LA Recreation and Parks: https://recreation.parks.lacity.gov/sites/default/files/images/lotus/2025/Sponsor%20Booklet%202025.pdf";
const PROGRAM_2023 =
  "2023 Lotus Festival program booklet (42nd festival, honoring Indonesia), RAP: https://laparks.org/sites/default/files/lotus/pdf/2023/2023%20LOTUS%20BOOKLET_Final.pdf";
const BOARD_REPORT_25_086 =
  "RAP Board of Commissioners report 25-086, June 9, 2025: https://recreation.parks.lacity.gov/sites/default/files/pdf/commissioner/2025/jun09/25-086.pdf";
const RAP_PAGE = "RAP Lotus Festival page: https://recreation.parks.lacity.gov/lotusfestival";
const GRANTS_DOC =
  "Board research doc “Lotus Festival: grants and nonprofit perks”, Dec 2026: https://claude.ai/artifact/5Z7TgPzrTv1pbgRc1RDWpD";
const PROPUBLICA =
  "IRS data via ProPublica Nonprofit Explorer: https://projects.propublica.org/nonprofits/organizations/260400322";

export type SeedOrganization = {
  name: string;
  kind: string;
  tags: string;
  website?: string;
  email?: string;
  address?: string;
  notes?: string;
  source: string;
};

export type SeedContact = {
  name: string;
  organization: string;
  title: string;
  notes?: string;
  source: string;
};

export type SeedSponsorship = {
  organization: string;
  festival_year: number;
  level: string;
  stage: string;
  amount_cents?: number;
  in_kind_cents?: number;
  in_kind_description?: string;
  commission_report?: string;
  next_step?: string;
  notes?: string;
  source: string;
};

export type SeedBooth = {
  organization: string;
  festival_year: number;
  booth_type: string;
  status: string;
  source: string;
};

export type SeedGrant = {
  name: string;
  funder?: string;
  kind: string;
  status: string;
  festival_year?: number;
  amount_cents?: number;
  deadline?: string;
  timing_note?: string;
  match_required?: string;
  eligibility?: string;
  url?: string;
  next_step?: string;
  notes?: string;
  source: string;
};

export type SeedTask = {
  title: string;
  area: string;
  due_on?: string;
  organization?: string;
  notes?: string;
};

export const seedOrganizations: SeedOrganization[] = [
  {
    name: "Los Angeles Lotus Festival, Inc.",
    kind: "nonprofit",
    tags: "us",
    notes:
      "The festival's 501(c)(3), EIN 26-0400322, IRS ruling September 2007. The 2025 sponsor booklet calls it “Lotus Festival Inc.”. Confirm with the board which entity signs grant applications.",
    source: `${PROPUBLICA}; ${PROGRAM_2023} (officers page)`,
  },
  {
    name: "City of Los Angeles Department of Recreation and Parks",
    kind: "government",
    tags: "partner, producer",
    website: "https://recreation.parks.lacity.gov/lotusfestival",
    email: "lotus.festival@lacity.org",
    address: "3900 W. Chevy Chase Dr, Los Angeles, CA 90039",
    notes:
      "Produces the festival with Lotus Festival, Inc. Sponsorships are accepted through the Board of Recreation and Park Commissioners, and sponsor recognition is subject to its approval.",
    source: `${SPONSOR_BOOKLET_2025} (back page, sponsorship contact); ${RAP_PAGE}`,
  },
  {
    name: "Los Angeles City Council District 13",
    kind: "elected",
    tags: "partner, public-funds",
    website: "https://cd13.lacity.gov",
    notes:
      "Echo Park Lake is in CD13. Councilmember Hugo Soto-Martinez appears on the 2025 sponsor booklet cover and in the 2023 program. Ask about discretionary funds and fee waivers.",
    source: `${SPONSOR_BOOKLET_2025} (cover); ${PROGRAM_2023}`,
  },
  {
    name: "Los Angeles City Controller",
    kind: "government",
    tags: "partner",
    notes:
      "Named on the 2025 sponsor booklet cover. “City of LA Controllers” also had a community booth in 2023.",
    source: `${SPONSOR_BOOKLET_2025} (cover); ${PROGRAM_2023}`,
  },
  {
    name: "Los Angeles Parks Foundation",
    kind: "nonprofit",
    tags: "partner",
    website: "https://laparksfoundation.org",
    notes:
      "On the 2025 sponsor booklet cover. In 2022 it ran the festival beer garden with the Los Angeles County Brewers Guild.",
    source: `${SPONSOR_BOOKLET_2025} (cover); LA Parks Foundation, 2022: https://laparksfoundation.org/?p=2186`,
  },
  {
    name: "Los Angeles County Brewers Guild",
    kind: "nonprofit",
    tags: "partner, beer-garden",
    notes: "Beer garden partner with the LA Parks Foundation in 2022.",
    source: "LA Parks Foundation, 2022: https://laparksfoundation.org/?p=2186",
  },
  {
    name: "Council of Oriental Organizations",
    kind: "nonprofit",
    tags: "history",
    notes:
      "Helped found the festival in 1972 with Recreation and Parks (sponsor booklet p.2). Historical; may no longer exist in this form.",
    source: `${SPONSOR_BOOKLET_2025} p.2`,
  },
  {
    name: "Aztlan Athletics",
    kind: "company",
    tags: "partner, 5k",
    notes: "Presents the Lotus Flower 5K Run/Walk in partnership with the festival and RAP.",
    source: RAP_PAGE,
  },
  // Past sponsors.
  {
    name: "KTLA",
    kind: "media",
    tags: "past-sponsor",
    notes:
      "Named as a previous sponsor in the 2025 sponsor booklet (p.4). Year and level not stated.",
    source: `${SPONSOR_BOOKLET_2025} p.4`,
  },
  {
    name: "Anheuser-Busch",
    kind: "company",
    tags: "past-sponsor, beer-garden",
    notes:
      "Named as a previous sponsor (p.4) and as the beer supplier for the Beer & Wine Garden (p.5).",
    source: `${SPONSOR_BOOKLET_2025} pp.4–5`,
  },
  {
    name: "Starbucks",
    kind: "company",
    tags: "past-sponsor",
    notes:
      "Named as a previous sponsor in the 2025 sponsor booklet (p.4). Year and level not stated.",
    source: `${SPONSOR_BOOKLET_2025} p.4`,
  },
  {
    name: "Electric Sky Drone Show",
    kind: "company",
    tags: "past-sponsor, in-kind",
    notes:
      "Donated a drone show valued at up to $40,000 for the 44th festival (July 12–13, 2025), accepted as a sponsorship by the RAP Commission.",
    source: BOARD_REPORT_25_086,
  },
  {
    name: "Kona Brewing Company",
    kind: "company",
    tags: "past-vendor, beer-garden",
    notes: "Ran the 21+ beer garden at the 2023 festival.",
    source: PROGRAM_2023,
  },
  // Prospects named in the board's funding research. No relationship on file.
  ...(
    [
      [
        "Cathay Bank",
        "https://www.cathaybank.com",
        "AAPI-focused bank. Its foundation funds California 501(c)(3)s by invitation only, up to $5,000 for new grantees.",
      ],
      ["East West Bank", "https://www.eastwestbank.com", "AAPI-focused bank."],
      ["Preferred Bank", "https://www.preferredbank.com", "AAPI-focused bank."],
      ["Southern California Edison", "https://www.sce.com", "Utility."],
      ["SoCalGas", "https://www.socalgas.com", "Utility."],
      ["Los Angeles Department of Water and Power", "https://www.ladwp.com", "City utility."],
    ] as const
  ).map(([name, website, why]) => ({
    name,
    kind: name.startsWith("Los Angeles Department") ? "government" : "company",
    tags: "prospect",
    website,
    notes: `Suggested as a natural sponsor fit in the board's funding research. ${why} No contact or relationship on file yet.`,
    source: GRANTS_DOC,
  })),
  {
    name: "California Arts Council",
    kind: "government",
    tags: "funder",
    website: "https://arts.ca.gov",
    source: GRANTS_DOC,
  },
  {
    name: "Los Angeles County Department of Arts and Culture",
    kind: "government",
    tags: "funder",
    website: "https://www.lacountyarts.org",
    source: GRANTS_DOC,
  },
  {
    name: "City of Los Angeles Department of Cultural Affairs",
    kind: "government",
    tags: "funder",
    website: "https://culture.lacity.gov",
    source: GRANTS_DOC,
  },
  {
    name: "National Endowment for the Arts",
    kind: "government",
    tags: "funder",
    website: "https://www.arts.gov",
    source: GRANTS_DOC,
  },
  {
    name: "California Humanities",
    kind: "nonprofit",
    tags: "funder",
    website: "https://calhum.org",
    email: "programs@calhum.org",
    source: `${GRANTS_DOC}; https://calhum.org/grant-deadlines-overview/`,
  },
  {
    name: "Asian American Arts Alliance",
    kind: "nonprofit",
    tags: "funder",
    website: "https://www.aaartsalliance.org",
    notes: "Runs the A4 Arts Fund for AAPI organizations.",
    source: GRANTS_DOC,
  },
  {
    name: "Google for Nonprofits",
    kind: "company",
    tags: "funder, in-kind",
    website: "https://www.google.com/nonprofits/",
    source: GRANTS_DOC,
  },
  {
    name: "Canva for Nonprofits",
    kind: "company",
    tags: "funder, in-kind",
    website: "https://www.canva.com/canva-for-nonprofits/",
    source: GRANTS_DOC,
  },
  {
    name: "Anthropic (Claude for Nonprofits)",
    kind: "company",
    tags: "funder, in-kind",
    website: "https://claude.com/nonprofits",
    source: GRANTS_DOC,
  },
];

/**
 * Booths at the 2023 festival, as listed in that year's program booklet. The
 * names are printed exactly as the booklet has them, typos included, so they
 * can be matched against the City's records — except “City of LA Controllers”,
 * which is filed under the Controller's office above.
 */
const booths2023: [string, string][] = [
  ...[
    "AMO Marketing",
    "Bling ABC Inc",
    "Blue LA",
    "Bodhi Meditation",
    "Cabrillo Marine Aquarium",
    "California Conservation Corps",
    "City of LA Clerk Elections",
    "City of LA Community Investment",
    "City of LA Human Rights & Equity",
    "Los Angeles City Controller",
    "City of LA Sanitation",
    "Consulate General of Bangladesh",
    "Corazon y Caracter",
    "Echo Park Historical Society",
    "Echo Park United Methodist Church",
    "Episcopal Diocese of LA",
    "Farm Fresh To You",
    "Frank D. Lanterman",
    "Forest Lawn Mortuary",
    "Gauranga Yoga",
    "Grand Park – The Music Center",
    "HBT",
    "Human Rights Campaign",
    "InsideOut LA Church",
    "Kaiser Permanente",
    "Larchmont Reg Center",
    "LeafFilter Gutter Protection",
    "Lincoln Heights Tutorial",
    "LA Public Library",
    "Safe Clean Water Program",
    "South Asian Network",
    "Vista Charter Middle School",
  ].map((name): [string, string] => [name, "community"]),
  ...[
    "My Loteria T's by JDN73",
    "Mi Amor Imports",
    "Monkey Temple",
    "Echo Lifr Airbrush",
    "Crystal Realm",
    "Crossrad Training Co",
    "B & G Import/Export",
    "Shop Thoughtful Threads, LLC",
    "The Way of the Hand",
    "Hannah D'Or",
    "Maynely Positive Inc.",
    "OTEBT",
    "Xico Station",
    "Ananda",
    "Artesanias Maya",
    "Lopburi Gift Shop",
    "Modern Henna",
    "Silly Yeti",
    "Sol de Cobre",
    "Sopon Jewelry",
    "Summer Bliss Apparel",
    "Totally Asian",
    "Vena Company",
    "Mother of Healing",
  ].map((name): [string, string] => [name, "boutique"]),
  ...[
    "SoulGoodEats",
    "Laomazing",
    "Roasted Corn The One",
    "Cinnabon",
    "Kona Ice",
    "Sweet Stop",
    "Hawaiian Delight",
    "Cruising Juice",
    "Jacks Thai BBQ",
    "Los Colorines",
    "SR Thai BBQ",
    "Indonesian Satay",
    "India Sweets and Spices",
    "Coco's Catering",
  ].map((name): [string, string] => [name, "food"]),
  ["Kona Brewing Company", "beer-garden"],
];

const COMMUNITY_KINDS: Record<string, string> = {
  "City of LA Clerk Elections": "government",
  "City of LA Community Investment": "government",
  "City of LA Human Rights & Equity": "government",
  "Los Angeles City Controller": "government",
  "City of LA Sanitation": "government",
  "LA Public Library": "government",
  "Safe Clean Water Program": "government",
  "California Conservation Corps": "government",
  "Consulate General of Bangladesh": "consulate",
  "Kaiser Permanente": "company",
  "Forest Lawn Mortuary": "company",
  "LeafFilter Gutter Protection": "company",
  "Farm Fresh To You": "company",
  "AMO Marketing": "company",
  "Bling ABC Inc": "company",
};

for (const [name, type] of booths2023) {
  if (seedOrganizations.some((org) => org.name === name)) continue;
  seedOrganizations.push({
    name,
    kind: type === "community" ? (COMMUNITY_KINDS[name] ?? "nonprofit") : "small-business",
    tags: `past-vendor, 2023-${type}`,
    notes:
      name === "Kaiser Permanente"
        ? "Also suggested as a sponsor prospect (healthcare) in the board's funding research."
        : undefined,
    source: PROGRAM_2023,
  });
}

export const seedBooths: SeedBooth[] = booths2023.map(([organization, booth_type]) => ({
  organization,
  festival_year: 2023,
  booth_type,
  status: "past",
  source: PROGRAM_2023,
}));

export const seedContacts: SeedContact[] = [
  {
    name: "Carlos Alvarado",
    organization: "City of Los Angeles Department of Recreation and Parks",
    title: "Recreation Supervisor, Metro Region",
    notes:
      "Prepared the 2025 drone-show sponsorship report; listed under “Lotus Festival Chairs” in the 2023 program. Reach through lotus.festival@lacity.org.",
    source: `${BOARD_REPORT_25_086}; ${PROGRAM_2023}`,
  },
  ...(
    [
      ["Leo Pandac, PhD", "President"],
      ["Mohammed Ahsan", "Vice President"],
      ["Steven Lee", "Secretary"],
      ["Henry Cao", "Treasurer"],
    ] as const
  ).map(([name, title]) => ({
    name,
    organization: "Los Angeles Lotus Festival, Inc.",
    title: `${title} (as listed in 2023)`,
    notes: "Officer as printed in the 2023 program booklet. Update to the current board.",
    source: PROGRAM_2023,
  })),
  {
    name: "Hugo Soto-Martinez",
    organization: "Los Angeles City Council District 13",
    title: "Councilmember",
    source: `${SPONSOR_BOOKLET_2025} (cover); ${PROGRAM_2023}`,
  },
];

export const seedSponsorships: SeedSponsorship[] = [
  {
    organization: "Electric Sky Drone Show",
    festival_year: 2025,
    level: "in-kind",
    stage: "past",
    in_kind_cents: 40_000_00,
    in_kind_description: "Drone show, valued at up to $40,000",
    commission_report: "25-086",
    notes:
      "Recognition given: booths, invitations to the press luncheon, opening ceremony and VIP reception, name/logo on promotional materials, social and TV media, and promotion by guest influencers.",
    source: BOARD_REPORT_25_086,
  },
  // Renewal outreach for the 2027 festival.
  ...["KTLA", "Anheuser-Busch", "Starbucks", "Electric Sky Drone Show"].map((organization) => ({
    organization,
    festival_year: 2027,
    level: "undecided",
    stage: "prospect",
    next_step: "Find the right contact and ask about renewing",
    notes: "Past sponsor — warmest lead on the list.",
    source:
      organization === "Electric Sky Drone Show"
        ? BOARD_REPORT_25_086
        : `${SPONSOR_BOOKLET_2025} p.4`,
  })),
  ...[
    "Cathay Bank",
    "East West Bank",
    "Preferred Bank",
    "Southern California Edison",
    "SoCalGas",
    "Los Angeles Department of Water and Power",
    "Kaiser Permanente",
  ].map((organization) => ({
    organization,
    festival_year: 2027,
    level: "undecided",
    stage: "prospect",
    next_step: "Find a board member with a connection, or the community-giving contact",
    source: GRANTS_DOC,
  })),
];

export const seedGrants: SeedGrant[] = [
  {
    name: "LA City DCA Cultural Grants Program FY 2027-28",
    funder: "City of Los Angeles Department of Cultural Affairs",
    kind: "grant",
    status: "missed",
    festival_year: 2027,
    amount_cents: 40_000_00,
    deadline: "2026-08-28",
    match_required: "1:1",
    eligibility:
      "Festival track for events with 2,000+ attendees. Results May/June 2027 — check whether anyone applied.",
    url: "https://culture.lacity.gov/grants/cultural-grant-program-org",
    source: GRANTS_DOC,
  },
  {
    name: "LA County Arts Organizational Grant Program 2027-29",
    funder: "Los Angeles County Department of Arts and Culture",
    kind: "grant",
    status: "missed",
    festival_year: 2027,
    deadline: "2026-10-05",
    eligibility:
      "Two-year operating support, July 2027 to June 2029. On a two-year cycle; next opening likely fall 2028.",
    url: "https://www.lacountyarts.org/funding/organizational-grant-program/ogp-grantseekers/ogp-grantseekers-timeline-categories",
    source: GRANTS_DOC,
  },
  {
    name: "LA County Arts Community Impact Arts Grant 2027-28",
    funder: "Los Angeles County Department of Arts and Culture",
    kind: "grant",
    status: "missed",
    festival_year: 2027,
    deadline: "2026-10-05",
    eligibility: "One year, July 2027 to June 2028; organization budget at least $25,000.",
    source: GRANTS_DOC,
  },
  {
    name: "California Arts Council Impact Projects / General Operating (2026 cycle)",
    funder: "California Arts Council",
    kind: "grant",
    status: "missed",
    festival_year: 2027,
    amount_cents: 30_000_00,
    deadline: "2026-05-12",
    eligibility: "Up to $25,000–$30,000; grant period Oct 2026 to Sep 2027.",
    url: "https://arts.ca.gov/grant_program",
    source: GRANTS_DOC,
  },
  {
    name: "A4 Arts Fund",
    funder: "Asian American Arts Alliance",
    kind: "grant",
    status: "missed",
    amount_cents: 15_000_00,
    deadline: "2026-07-13",
    eligibility:
      "AAPI organizations, national. $10K–$15K general support. Billed as the final cycle.",
    url: "https://www.aaartsalliance.org/opportunities/a4-arts-fund-99d7d13d-d86d-40f0-971e-a7a6581883e2",
    source: GRANTS_DOC,
  },
  {
    name: "LA City DCA 2028 Cultural Program (Olympic and Paralympic Games)",
    funder: "City of Los Angeles Department of Cultural Affairs",
    kind: "grant",
    status: "planned",
    festival_year: 2027,
    timing_note: "Interest form open now; program launches 2027–2028",
    eligibility:
      "Grants, partial support and programming for outdoor festivals in the Olympics run-up.",
    url: "https://form.jotform.com/251626418931156",
    next_step: "Submit the interest form in December 2026",
    notes:
      "Framework: https://culture.lacity.gov/programs/2028-cultural-program-for-the-olympic-and-paralympic-games-framework",
    source: GRANTS_DOC,
  },
  {
    name: "CD13 discretionary funds and fee waivers",
    funder: "Los Angeles City Council District 13",
    kind: "public-funds",
    status: "planned",
    festival_year: 2027,
    timing_note: "Ask early 2027",
    eligibility:
      "Council offices can move discretionary or special-event funds to City-cosponsored events by motion.",
    next_step: "Book a meeting with the CD13 office in January; RAP staff know the process",
    source: GRANTS_DOC,
  },
  {
    name: "Cathay Bank Foundation",
    funder: "Cathay Bank",
    kind: "grant",
    status: "researching",
    amount_cents: 5_000_00,
    timing_note: "Invitation only; reviewed quarterly",
    eligibility: "California 501(c)(3)s, by invitation. Up to $5,000 for new grantees.",
    url: "https://cathaybank.com/cathay-foundation/faq",
    next_step: "A board member's relationship with a local branch manager is the way in",
    source: GRANTS_DOC,
  },
  {
    name: "California Humanities Quick Grants",
    funder: "California Humanities",
    kind: "grant",
    status: "on-hold",
    amount_cents: 5_000_00,
    timing_note: "Rolling, but all cycles suspended until further notice",
    eligibility: "$1,000–$5,000.",
    url: "https://calhum.org/grant-deadlines-overview/",
    next_step: "Email programs@calhum.org before planning on it",
    source: GRANTS_DOC,
  },
  {
    name: "California Arts Council Impact Projects / General Operating (2027 cycle)",
    funder: "California Arts Council",
    kind: "grant",
    status: "planned",
    festival_year: 2028,
    amount_cents: 30_000_00,
    timing_note: "~Opens March 2027, due ~May 2027 (prior cycles)",
    eligibility: "Grant period Oct 2027 to Sep 2028 covers the 2028 festival.",
    url: "https://arts.ca.gov/grant_program",
    source: GRANTS_DOC,
  },
  {
    name: "NEA Challenge America",
    funder: "National Endowment for the Arts",
    kind: "grant",
    status: "planned",
    festival_year: 2028,
    amount_cents: 10_000_00,
    timing_note: "~April 2027 (check arts.gov)",
    match_required: "1:1",
    eligibility: "Projects starting January 2028 or later.",
    url: "https://www.arts.gov/grants/challenge-america",
    source: GRANTS_DOC,
  },
  {
    name: "LA City DCA Cultural Grants Program FY 2028-29",
    funder: "City of Los Angeles Department of Cultural Affairs",
    kind: "grant",
    status: "planned",
    festival_year: 2028,
    amount_cents: 40_000_00,
    timing_note: "Guidelines ~July 2027, due ~late August 2027",
    match_required: "1:1",
    eligibility:
      "Festival track. Requires a 501(c)(3) with an arts/culture mission, or a charity partnering with an arts expert or agency. Ask the program officer how a City co-produced festival is treated.",
    url: "https://culture.lacity.gov/grants/cultural-grant-program-org",
    source: GRANTS_DOC,
  },
  {
    name: "LA County Community Impact Arts Grant 2028-29",
    funder: "Los Angeles County Department of Arts and Culture",
    kind: "grant",
    status: "planned",
    festival_year: 2028,
    timing_note: "Fall 2027",
    eligibility: "One-year grant.",
    source: GRANTS_DOC,
  },
  {
    name: "Google Ad Grants",
    funder: "Google for Nonprofits",
    kind: "in-kind",
    status: "researching",
    amount_cents: 10_000_00,
    timing_note: "Verification 2–14 business days",
    eligibility:
      "Up to $10,000/month in Google Search ads, plus free Workspace and YouTube Nonprofit Program. Verifies the 501(c)(3).",
    url: "https://support.google.com/nonprofits/answer/1614581?hl=en",
    next_step: "Register with Goodstack, then apply",
    source: GRANTS_DOC,
  },
  {
    name: "Canva for Nonprofits",
    funder: "Canva for Nonprofits",
    kind: "perk",
    status: "researching",
    timing_note: "Review up to 72 hours",
    eligibility: "Free premium for one team of up to 50 people.",
    url: "https://www.canva.com/help/canva-for-nonprofits/",
    source: GRANTS_DOC,
  },
  {
    name: "Claude for Nonprofits",
    funder: "Anthropic (Claude for Nonprofits)",
    kind: "perk",
    status: "researching",
    eligibility:
      "Team plan at a nonprofit rate for registered 501(c)(3)s, 2 to 150 seats. Verifies through Goodstack.",
    url: "https://claude.com/nonprofits",
    source: GRANTS_DOC,
  },
];

export const seedTasks: SeedTask[] = [
  {
    title: "Confirm the 501(c)(3) entity, EIN and who may sign applications",
    area: "board",
    due_on: "2026-12-31",
    organization: "Los Angeles Lotus Festival, Inc.",
    notes:
      "Every grant and perk program verifies the entity. A board resolution naming authorized signers avoids delays.",
  },
  { title: "Register with Goodstack and TechSoup", area: "grants", due_on: "2026-12-31" },
  {
    title: "Submit the DCA 2028 Cultural Program interest form",
    area: "grants",
    due_on: "2026-12-31",
    organization: "City of Los Angeles Department of Cultural Affairs",
  },
  {
    title: "Ask RAP whether anyone applied for DCA, County or CAC grants in 2026",
    area: "grants",
    due_on: "2027-01-15",
    organization: "City of Los Angeles Department of Recreation and Parks",
    notes: "Results for those cycles arrive in spring 2027.",
  },
  {
    title: "Start the 2027 sponsorship push with past sponsors",
    area: "sponsors",
    due_on: "2027-01-31",
    notes:
      "Most corporate budgets are set in Q1. Start with KTLA, Anheuser-Busch, Starbucks and Electric Sky.",
  },
  {
    title: "Meet the CD13 office about discretionary support",
    area: "sponsors",
    due_on: "2027-01-31",
    organization: "Los Angeles City Council District 13",
  },
  {
    title: "Approach the honored country's consulate, airline and tourism board",
    area: "sponsors",
    due_on: "2027-02-15",
    notes: "China is honored in 2027 (see src/config/site.ts).",
  },
  {
    title: "Set up Google Ad Grants campaigns for festival awareness",
    area: "marketing",
    due_on: "2027-02-28",
  },
  { title: "Apply to the California Arts Council for 2028", area: "grants", due_on: "2027-05-01" },
  { title: "Apply to NEA Challenge America for 2028", area: "grants", due_on: "2027-04-15" },
  {
    title: "Collect attendance numbers and photos at the festival",
    area: "logistics",
    due_on: "2027-07-11",
    notes: "DCA and County applications ask for prior-year audience data.",
  },
];

export type SeedAnswer = {
  title: string;
  category: string;
  body: string;
  notes?: string;
  source: string;
};

const RESEARCH_MD =
  "docs/RESEARCH.md and src/config/site.ts in the festival site repository (each fact there is sourced)";

/**
 * Starting drafts for the answer bank. Written only from facts this repository
 * already sources; anything the board has not confirmed is left as a bracketed
 * gap to fill, never a guess.
 */
export const seedAnswers: SeedAnswer[] = [
  {
    title: "Organization name, status and EIN",
    category: "organization",
    body: "Los Angeles Lotus Festival, Inc. is a 501(c)(3) public charity, EIN 26-0400322, recognized by the IRS in September 2007. It presents the Los Angeles Lotus Festival together with the City of Los Angeles Department of Recreation and Parks, which has produced the festival since 1972.",
    notes: "Confirm which entity is the applicant before each application.",
    source: `${PROPUBLICA}; ${RESEARCH_MD}`,
  },
  {
    title: "Short description of the festival (about 50 words)",
    category: "program",
    body: "The Los Angeles Lotus Festival is a free, two-day celebration of Asian and Pacific Islander cultures held each July at Echo Park Lake, timed to the bloom of one of the largest lotus beds in the country. Each year it honors a different culture, with two stages of performance, dragon boat races, food and community booths.",
    source: RESEARCH_MD,
  },
  {
    title: "History of the festival",
    category: "mission",
    body: "The festival began in 1972 as “The Day of the Lotus,” started by the Department of Recreation and Parks with the Council of Oriental Organizations. It paused from 1978 to 1980 during City budget cuts, returned under its current name in 1990, and from then on has honored a different culture each year. A Lotus Advisory Board drawing on Asian and Pacific Islander communities was created in 1991. When the lotus bed died back around 2010, the lake was rehabilitated and replanted and the festival paused for 2012–2013 before returning.",
    source: `${RESEARCH_MD}; ${SPONSOR_BOOKLET_2025} p.2`,
  },
  {
    title: "Audience size",
    category: "audience",
    body: "The City's own materials describe attendance of more than 125,000 people each year across the two days.",
    notes:
      "The City's sources vary (100,000+, 120,000+, 125,000+). Always write “more than”, never a precise count, and collect our own count at the next festival — DCA and County grants ask for prior-year audience data.",
    source: RESEARCH_MD,
  },
  {
    title: "Who the festival serves",
    category: "audience",
    body: "The festival is free and open to everyone, in a public park in Echo Park (Council District 13). It celebrates and gives a stage to Asian, Native Hawaiian and Pacific Islander communities across Los Angeles, with the honored culture changing each year. [Add: demographic data, neighborhoods served, languages — once collected.]",
    source: RESEARCH_MD,
  },
  {
    title: "What happens at the festival",
    category: "program",
    body: "Two days, Saturday and Sunday, from midday into the evening. An opening ceremony on Saturday at noon blesses the dragon boats; dragon boat races run on the lake; two stages present cultural dance, music and martial arts, including a children's stage; there are food, community-service and boutique booths, and a closing ceremony on Sunday announces the next year's honored culture. Carnival rides, the Beer & Wine Garden, the Lights of Dreams lantern launch and the Lotus Flower 5K are ticketed separately; admission is free.",
    source: `${RESEARCH_MD}; ${SPONSOR_BOOKLET_2025} p.4`,
  },
  {
    title: "Partners",
    category: "partners",
    body: "The festival is produced and presented by the City of Los Angeles Department of Recreation and Parks with Los Angeles Lotus Festival, Inc. Sponsorships are accepted through the Board of Recreation and Park Commissioners. Past sponsors include KTLA, Anheuser-Busch and Starbucks; in 2025 Electric Sky Drone Show donated a drone show. [Add current community and cultural partners.]",
    source: `${SPONSOR_BOOKLET_2025}; ${BOARD_REPORT_25_086}`,
  },
  {
    title: "Organizational budget",
    category: "budget",
    body: "[To fill in from the board treasurer: total annual budget, the festival's budget, and how it splits between the City and Lotus Festival, Inc. Many grants (e.g. LA County CIAG) have a minimum organizational budget.]",
    notes: "Do not estimate. Get the figures from the treasurer and the most recent Form 990.",
    source: GRANTS_DOC,
  },
];
