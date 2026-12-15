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
- **Jump anywhere with ⌘K** (Ctrl-K on Windows): type a name, a page, or
  "new sponsorship" and press Enter.
- **Undo.** Every add, edit, stage move and delete is in *Recent changes* and
  on each record's *History*, with who made it. Undo puts it back; a deleted
  organization comes back with its sponsorships, booths and log.
- **Import CSV** on any list: paste or choose a file exported from Google
  Sheets or Excel. Every row is checked and shown before anything is added,
  rows that already exist are skipped, and the whole import can be undone.
- **Possible duplicates** finds organizations with nearly the same name,
  website or email, and contacts with the same email. *Keep this one* merges
  the other into it (undoable).
- **Saved views**: filter any list, name it, and it stays in the sidebar for
  everyone (for example "Food vendors" or "Unpaid booths").
- **Start next year** turns one year's sponsors into renewal prospects for the
  next, at the same level and with the same board lead, in one click.
- **Works on a phone**: the menu folds behind one button.

## Ask Claude

Organization, sponsorship, booth, contact, grant and task pages have an *Ask
Claude* panel once an Anthropic API key is set. It can:

- **Brief me**: where things stand, what happened last, what is overdue, and a
  suggested next step.
- **Draft a follow-up email** from the latest activity and stage.
- **Turn an email into a log entry**: paste an email, get a one-paragraph
  activity entry, edit it, and save it to the log.
- **Draft a grant answer** (on grants and the answer bank): paste the
  application question and Claude answers from the answer bank only.

Everything is a draft on the screen until a person copies, edits or saves it;
nothing is sent. Claude is told to use only facts in the records and to leave
[brackets] for anything it does not have, never inventing names, emails,
amounts or dates. It uses Claude Opus 5.5 (`claude-opus-5-5`), with the API's
built-in fallback model if a request is declined.

To turn it on, create a key at console.anthropic.com (*Settings → API keys*),
then `npx wrangler secret put ANTHROPIC_API_KEY`. Usage is billed to that
Anthropic account; each draft is one request, and drafts are limited to 20 a
minute per person.

## Using the back office from Claude

The site is also a **Claude connector** at `https://<your site>/mcp`, so
Claude (claude.ai, the desktop and phone apps, Claude Code, and Claude Duet's
morning brief) can search the CRM, read any record, see what is due, and, if
you allow it, add records, log calls and move stages. It cannot delete
anything and cannot send email.

- **Claude apps**: *Settings → Connectors → Add custom connector*, name it
  "Lotus Festival", URL `https://<your site>/mcp`. Claude opens the festival's
  sign-in page; sign in with your `/admin` account and choose *read* or *read
  and write*.
- **Claude Code**: `claude mcp add --transport http lotus https://<your site>/mcp`,
  then `/mcp` to sign in.

Edits made through Claude show in *Recent changes* as "you via Claude" and can
be undone like any other. Removing someone from `ADMIN_USERS` also cuts off
their connector. Connector sign-ins are stored in the `OAUTH_KV` namespace,
which the first deploy creates.

## Who can do what

Everyone in `ADMIN_USERS` is an admin unless `ADMIN_ROLES` says otherwise.
Set it as a variable or secret with `email:role` pairs, comma-separated, for
example `volunteer@example.org:viewer, chair@example.org:editor`.

| Role | Can |
| --- | --- |
| viewer | look and search |
| editor | also add, edit, log, import, move stages, save views, undo, and use Ask Claude and a read-write connector |
| admin | also delete, merge duplicates, start next year, and load the starting data |

## Money: sponsor paperwork, budget and grant dates

- **Sponsor benefits.** Each sponsorship page has a checklist of what the sponsor was promised. "Fill in this tier's benefits" copies the tier from `src/config/sponsorship.ts` (the same list `/sponsors` shows); add anything negotiated on top, and mark each item delivered with a proof link.
- **Invoice, IRS letter, report.** The sponsorship page links to printable pages under `/admin/print/…`: an invoice, the written acknowledgment the IRS requires for gifts of $250 or more (name, cash amount, description of any non-cash gift, and either "no goods or services" or a description and good-faith value of what the sponsor received; see [irs.gov](https://www.irs.gov/charities-non-profits/charitable-organizations/charitable-contributions-written-acknowledgments) and Publication 1771), and a post-festival report. The letter refuses to render until the payment date and the good-faith value are on file. Confirm the remittance address and signer in `src/config/finance.ts` before the first invoice goes out.
- **Budget and ledger.** One line per income or expense with budgeted and actual amounts. `/admin/money` adds them up by category; the dashboard shows the totals.
- **Grant dates.** `/admin/money` and the dashboard list application deadlines in the next 30 days (reminders step up at 30, 14 and 3 days) and reports owed on awarded grants, overdue ones included. "Email this list to me" sends it to the signed-in person only, through Resend. Each grant page has an application-packet checklist; items take a link to the file for now.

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
npm run db:seed      # creates the local D1 database and loads the starting data
npm run dev
```

Open <http://localhost:3000/admin> and sign in as `admin@localhost` /
`lotus-admin`. That account exists only in development.

`next dev` starts Cloudflare's local platform, so development uses a local D1
database — the same SQLite engine as production — stored in `.wrangler/state`
(git-ignored). Nothing to install. `npm run preview` builds the real Worker and
runs it locally, which is the closest thing to production.

## Deploying on Cloudflare

The whole site, public pages and `/admin`, is one Cloudflare Worker, and the
database is Cloudflare D1. Both fit in the free plan. Full steps are in
[`DEPLOYMENT.md`](DEPLOYMENT.md#deploying-to-cloudflare); the parts that matter
for the backend:

1. **Deploy once** (`npm run deploy`, or connect the repository in the
   dashboard). The first deploy creates the D1 database `lotus-festival` and
   binds it as `DB`. The tables are created on the first request.
2. **Set two secrets** on the Worker (*Workers & Pages → lotus-festival →
   Settings → Variables and Secrets*, type *Secret*), or with
   `npx wrangler secret put NAME`:
   - `ADMIN_SESSION_SECRET` = the output of `openssl rand -base64 48`
   - `ADMIN_USERS` = one `email:hash` entry per person, comma-separated. Make
     each hash on your own machine with `npm run admin:hash -- person@example.org`;
     it asks for the password without showing it. Send people their password
     in person or by phone, not in the same email as the link.
3. **Sign in to `/admin` and press "Load the starting data"** on the dashboard.
   The button shows while the database is empty.
4. **Optional:** `ANTHROPIC_API_KEY` for Ask Claude, and `ADMIN_ROLES` for
   viewer and editor accounts (both below).

**To remove someone's access**, delete their entry from `ADMIN_USERS`. Their
session stops working on their next click. **To sign everyone out**, rotate
`ADMIN_SESSION_SECRET`.

## Automations

Three things run without anyone pressing a button. All three are set up and
checked from **/admin/automations**, and the code is in
[`src/lib/ops/`](../src/lib/ops/). The schedules are Cron Triggers in
`wrangler.jsonc`; Cloudflare calls the Worker's `scheduled` handler
([`worker.ts`](../worker.ts) → `src/lib/ops/scheduled.ts`). Cron times are UTC,
so the local time shifts by an hour with daylight saving.

### Nightly backup to R2

Every night at 10:00 UTC (2 a.m. in Los Angeles in winter) the whole database
is written as one SQL file, `d1/YYYY-MM-DD.sql`, to an R2 bucket bound as
`BACKUPS`. R2 has to be enabled on the account once (dashboard → *R2*); after that the first deploy creates the bucket (its name is shown under
*R2* in the dashboard). The last 35 daily files are kept, and the file from the
1st of each month is kept for good. A year of this is a few megabytes, well
inside R2's free 10 GB. *Back up now* on /admin/automations takes one on demand,
and each file can be downloaded there.

There are two ways back, for two kinds of trouble:

- **A bad edit or a deleted record:** D1's own Time Travel (7 days on the free
  plan, 30 on Workers Paid) rolls the database back in place:
  `npx wrangler d1 time-travel restore lotus-festival --timestamp=<unix time>`.
- **The database is gone or Time Travel does not reach back far enough:**
  restore a file into a new, empty database:

  ```bash
  npx wrangler d1 create lotus-festival-restored
  npx wrangler d1 execute lotus-festival-restored --remote --file=lotus-festival-2026-12-15.sql
  ```

  then point the `DB` binding in `wrangler.jsonc` at it (`database_name`) and
  deploy. The file holds the tables, the rows and `schema_migrations`, so the
  app does not try to create the tables again.

The CSV export on each list is still the easiest copy to open in a
spreadsheet.

### Private calendar feed

Grant deadlines and opening dates, open tasks with a due date and sponsor
follow-ups, as a calendar the board subscribes to in Google Calendar
(*Other calendars → From URL*), Apple Calendar (*File → New Calendar
Subscription*) or Outlook (*Add calendar → Subscribe from web*). Everything from
90 days ago onwards is in it, as all-day events linking back to the record.
Calendar apps refresh it on their own schedule; Google can take up to a day.

To turn it on, set the secret `CALENDAR_FEED_TOKEN` to a long random string
(`openssl rand -hex 24`). The address is then
`https://<site>/feeds/calendar/<token>` and /admin/automations shows it.
Calendar apps cannot sign in, so **the link is the password**: share it only
with the board. Changing the token cuts off every copy of the old link. With
the token unset, or shorter than 24 characters, the address does not exist.

### Monday board digest

Every Monday at 15:00 UTC (7 a.m. in Los Angeles in winter) one email goes to
the board: grant deadlines in the next three weeks, overdue tasks, tasks due
this week, sponsor follow-ups due, and how many website applications are
waiting. It is sent through the same Resend account as the website forms.

- `DIGEST_TO` (secret) = the board's addresses, comma-separated. **The board
  decides this list**; the code never takes addresses from the database.
  Unset means no digest.
- `RESEND_API_KEY` and `EMAIL_FROM` are the ones the forms already use.
- `SITE_URL` (optional) = the address links in the email point at. Defaults to
  the public site.

/admin/automations shows a preview of this week's digest and, once both secrets
are set, a *Send this week's digest now* button.

### Alerts: knowing when something breaks

A failed backup or digest throws, so the run is marked failed in the Worker's
logs (*Workers & Pages → lotus-festival → Observability*, which is on in
`wrangler.jsonc`). To be told about it rather than find it later:

1. **Workers Issues.** In *Observability → Issues*, turn Issues on. It groups
   uncaught exceptions and failed invocations, cron runs included. Add an
   *automation* with an occurrence threshold of 1 to email the board's
   technical contact on the first failure.
2. **Cron history.** *Settings → Trigger Events* on the Worker lists the two
   crons and their recent runs, with status. Worth a look after the first
   Monday.
3. **Usage.** On the free plan the Worker stops at its daily limits rather
   than billing. Under *Notifications → Add*, a *Workers weekly summary* (or,
   on Workers Paid, a budget alert under *Billing*) gives early warning if
   traffic grows.
4. **Is the backup there?** /admin/automations lists the last two weeks of
   files. If yesterday's is missing, check Issues.

## Vendor paperwork, files and the booth map

**The checklist.** Every booth's page has a *Paperwork* section with what the
City and County ask of vendors, per booth type (`src/lib/crm/entities-vendors.ts`):
the LA County temporary food facility permit and the LAFD special permit for
food booths, a California seller's permit for anyone selling, an insurance
certificate and the booth fee for everyone. Each item has a status (missing,
sent in, approved, needs redoing, not needed), an expiry date and a file. It
replaced the old yes/no columns on booths; every "yes" was carried over as
approved.

**Missing documents** (`/admin/vendors/missing`) lists every approved or
confirmed booth for the year with something outstanding, including paper that
expires before the festival ends, and counts down to the paperwork deadline:
30 days before the first day of the festival. Set that date on the page once
the City confirms it. Until then there is no countdown, by design.

**The vendor's own page.** A booth's page has a link the vendor can open
without an account, `/vendor/<signed token>`. It shows that booth's checklist
and lets them upload a PDF or photo for each item still needed; what they send
shows up as *Sent in, needs review*. Copy the link, or open *Email it to the
vendor*, pick an address on file, read the message and press Send. Nothing is
emailed automatically. Links last 180 days; *Make a new link* kills every link
sent before. They are signed with `VENDOR_LINK_SECRET` (or
`ADMIN_SESSION_SECRET` when that is unset).

**Files** can be attached to any record (the *Files* section at the bottom of
each record page). They live in a private R2 bucket and are only downloadable
from `/admin`. PDFs and JPEG, PNG, WebP or HEIC photos, up to 10 MB. Other
parts of the back office reuse `src/lib/documents`.

**Booth map** (`/admin/vendors/map`): every approved or confirmed booth that
has a number, by area, sized from the booth's size field, with a key. *Open
printable map* gives a standalone SVG to print. It is a schematic, not a
drawing of the lake.

**Setting up R2.** Enable R2 on the Cloudflare account (dashboard → R2, free
tier: 10 GB), then once: `npx wrangler r2 bucket create lotus-festival-documents`.
The binding is `DOCUMENTS` in `wrangler.jsonc`. Without it, uploads say storage
is not configured and everything else still works.

## How it is built

- **SQLite on D1.** [`src/lib/db/index.ts`](../src/lib/db/index.ts) talks to
  the D1 binding on Workers and under `next dev`, and to Node's built-in
  `node:sqlite` in the tests. In production with no binding it refuses to fall
  back to a local file, which a Worker does not have anyway. Migrations are
  plain SQL in [`src/lib/db/migrations.ts`](../src/lib/db/migrations.ts),
  applied in order on first connection, each as one atomic batch. Append,
  never edit. D1 allows 50 queries per request on the free plan, so anything
  that writes many rows (the starting data) goes through `db.batch`, which
  counts as one.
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

## The festival weekend: performers, dragon boats, volunteers, day-of

Four working pages sit above the record tables in the admin menu:

- **Program and performers** (`/admin/program`). The website's performer form
  opens a performer record (set length, equipment, microphones, how to say the
  name, video link). Accept, waitlist or decline each act, then put accepted
  acts on the main or children's stage by day and time. Clashes are flagged.
  Each stage and day prints as a run sheet for the stage manager and emcee,
  showing any act whose signed indemnity is not in yet.
- **Dragon boats** (`/admin/dragon-boats`). Teams from the website's form,
  each with its crew of eight (drummer, six paddlers, steersman, plus
  alternates) and a waiver tick per person; then heats, Red Dragon against
  Black Dragon, with times and standings.
- **Volunteer shifts** (`/admin/volunteer-shifts`). Shifts marked open appear
  at `/get-involved/shifts`, where anyone 14 or older can sign up until a shift
  is full. Check people in on the day. The reminder email goes only when a
  committee member ticks the confirmation and presses send, at most 25 people
  a press, through the same Resend setup as the forms.
- **Festival day** (`/admin/day-of`), made for a phone: what is on each stage
  now and next, a booth finder with vendor check-in, and one log for
  incidents, first aid and lost and found.

## Privacy

This database holds personal information about real people. Keep it to what
the festival needs to run, record where each fact came from, honour
*Do not contact*, and delete applicants who were not offered a place once a
festival is over. The public privacy page says applications are kept in a
password-protected database that only board and committee members can sign
in to — keep that true.
