# The operations backend

`/admin` is the festival's back office: one place for the board and committee
to keep the sponsor list, the vendor list, contacts, grant deadlines and the
to-do list, instead of a dozen spreadsheets and inboxes. It lives in this same
Next.js app and deploys with the site.

## What is in it

| Section | What it holds |
| --- | --- |
| **Dashboard** | Sponsorship committed this year (cash and in-kind), the sponsor pipeline by stage, booths by status, funding deadlines coming up, sponsor follow-ups that are due, and open tasks |
| **Organizations** | Every company, agency, foundation, consulate, group and vendor. Each organization's page shows its contacts, sponsorships, booths, grants, tasks and an activity log |
| **Contacts** | People, attached to an organization |
| **Sponsorships** | One row per sponsor per festival: level (White, Pink, Red, Green Lotus, speciality, in-kind), stage from prospect to paid, amounts, board lead, next step and due date, and the RAP Commission board report that approved it |
| **Vendors and booths** | One row per vendor per festival: booth type, status, booth number, fee and whether it is paid, and the paperwork the City checks (seller's permit, health permit, LAFD permit, insurance) |
| **Grants and funding** | Grants, council funds, in-kind programs and nonprofit perks: amount, deadline (or approximate timing), match, eligibility, status and who is writing it |
| **Tasks** | The board's to-do list, by area and due date |
| **Activity log** | Calls, emails, meetings and notes against an organization |
| **Grant answer bank** | Reusable, sourced answers for applications (who we are, history, audience, program, partners, budget) with word counts and a copy button. Gaps the board must fill are in [brackets] |
| **Website inbox** | Every application sent through the site's forms. *Add to CRM* turns one into an organization, a contact, and a booth or sponsorship for this year's festival |

Every list has search, filters, and **Download CSV** (filtered the same way),
for mail merges, the City, or a spreadsheet.

Made to be quick to use:

- **Boards** for the sponsor pipeline, vendors, grants and tasks: a column per
  stage, and one click moves a card forward or back.
- **Search everything** from the box at the top of every page.
- **Log a call in one line** on any organization's page; it is dated today
  and signed with your account.
- **Email everyone shown**: filter the contacts list, then copy the addresses
  for a BCC line. People marked *Do not contact* are left out.
- Emails and websites in tables are links.

## Where the starting data came from

`npm run db:seed` loads [`src/lib/crm/seed-data.ts`](../src/lib/crm/seed-data.ts).
Every record names its public source, and **nothing is made up**: no person,
email or phone number appears unless the City or the festival published it.

- **Past sponsors** — KTLA, Anheuser-Busch and Starbucks (2025 sponsor booklet
  p.4) and Electric Sky Drone Show (a drone show worth up to $40,000, accepted
  in RAP board report 25-086, June 2025). Each has a 2027 renewal prospect.
- **2023 vendors** — all 71 food, boutique, community and beer-garden booths
  printed in the 2023 program booklet, as past booths.
- **Partners** — Recreation and Parks (with the published festival email and
  sponsorship address), Council District 13, the Controller, the LA Parks
  Foundation, the LA County Brewers Guild, Aztlan Athletics.
- **Prospects** — the banks and utilities suggested in the board's funding
  research. No relationship is recorded; finding the right person is the
  first task.
- **Funding** — the sixteen programs from the board's grants research, with
  the 2026 cycles that already closed marked *Deadline passed* so nobody
  chases them, and the 2027–2028 ones marked *Planned*.
- **Tasks** — the next steps from that research, with due dates.
- **Contacts** — only people named in public City documents: the 2023
  officers of Los Angeles Lotus Festival, Inc. (update these to the current
  board), the RAP recreation supervisor named on the 2025 board report, and
  the CD13 councilmember.

The seed is safe to run again: it never overwrites a record someone has edited.

## Running it locally

```bash
npm install
npm run db:seed      # creates .data/pglite and loads the starting data
npm run dev
```

Open <http://localhost:3000/admin> and sign in as `admin@localhost` /
`lotus-admin`. That account exists only in development.

With no `DATABASE_URL`, development uses PGlite — real Postgres compiled to
WASM, stored in `.data/` (git-ignored). Nothing to install.

## Deploying on Railway

1. In the Railway project, **add a Postgres database** (*New → Database →
   PostgreSQL*). Railway backs it up and runs it next to the web service.
2. On the `web` service, set these variables:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` (a reference, so it follows
     the database if its password rotates)
   - `ADMIN_SESSION_SECRET` = the output of `openssl rand -base64 48`
   - `ADMIN_USERS` = one `email:hash` entry per person, comma-separated. Make
     each hash on your own machine with `npm run admin:hash -- person@example.org`;
     it asks for the password without showing it. Send people their password
     in person or by phone, not in the same email as the link.
3. Deploy. The tables are created on the first request.
4. Load the starting data once, from your machine:
   `DATABASE_URL="<Railway's public connection URL>" DATABASE_SSL=true npm run db:seed`.
5. Visit `/admin` on the live site.

All three variables are declared as `preserve()` in
[`.railway/railway.ts`](../.railway/railway.ts), so set them on Railway
before the next `railway config apply`.

**To remove someone's access**, delete their entry from `ADMIN_USERS`. Their
session stops working on their next click. **To sign everyone out**, rotate
`ADMIN_SESSION_SECRET`.

## How it is built

- **Postgres, two ways.** [`src/lib/db/index.ts`](../src/lib/db/index.ts) uses
  `pg` when `DATABASE_URL` is set and PGlite otherwise — but never PGlite in
  production, where a disk that is wiped on every deploy would silently lose
  the sponsor list. Migrations are plain SQL in
  [`src/lib/db/migrations.ts`](../src/lib/db/migrations.ts), applied in order
  on first connection. Append, never edit.
- **One definition per record type.** Lists, forms, validation, search, filters
  and CSV columns are all generated from
  [`src/lib/crm/entities.ts`](../src/lib/crm/entities.ts). To add a field, add
  a line there and a migration.
- **Sign-in is a real boundary**, unlike the preview gate: individual accounts,
  scrypt-hashed passwords, a signed and expiring cookie, and every page,
  action and CSV download checks it for itself
  ([`src/lib/admin/session.ts`](../src/lib/admin/session.ts)). `proxy.ts`
  redirects signed-out visitors early, but it is not trusted to.
- **Website forms feed the inbox.** When a database is configured, each
  application is stored as well as emailed. Either one succeeding counts; a
  database outage never loses an applicant their application. The anti-spam
  fields are not stored.
- **CSV exports defuse formulas.** A cell starting with `=`, `+`, `-` or `@`
  is prefixed so Excel and Sheets will not run it.

## Privacy

This database holds personal information about real people. Keep it to what
the festival needs to run, record where each fact came from, honour
*Do not contact*, and delete applicants who were not offered a place once a
festival is over. The public privacy page says applications are kept in a
password-protected database that only board and committee members can sign
in to — keep that true.
