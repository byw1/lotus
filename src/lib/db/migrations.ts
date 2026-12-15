/**
 * The database schema, as an ordered list of migrations.
 *
 * Append only. A migration that has run anywhere — on a board member's laptop,
 * on Cloudflare D1 — is history; changing it does nothing there and something
 * different everywhere else. To change a table, add a new entry.
 *
 * SQLite, which runs unchanged on D1 and on Node's built-in `node:sqlite`.
 * Conventions: dates are `YYYY-MM-DD` text, timestamps are ISO-8601 UTC text,
 * booleans are 0/1 integers, money is integer cents. Each statement ends with
 * `;` and a newline, because migrations are split into statements and run as
 * one D1 batch.
 */
export type Migration = { id: string; sql: string };

export const migrations: readonly Migration[] = [
  {
    id: "001_crm",
    sql: `
CREATE TABLE organizations (
  id           INTEGER PRIMARY KEY,
  name         text NOT NULL,
  kind         text NOT NULL DEFAULT 'company',
  tags         text NOT NULL DEFAULT '',
  website      text,
  email        text,
  phone        text,
  address      text,
  notes        text,
  source       text,
  created_at   text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX organizations_name_key ON organizations (lower(name));

CREATE TABLE contacts (
  id              INTEGER PRIMARY KEY,
  name            text NOT NULL,
  organization_id integer REFERENCES organizations(id) ON DELETE SET NULL,
  title           text,
  email           text,
  phone           text,
  tags            text NOT NULL DEFAULT '',
  do_not_contact  integer NOT NULL DEFAULT 0,
  notes           text,
  source          text,
  created_at      text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX contacts_org_idx ON contacts (organization_id);

CREATE TABLE sponsorships (
  id               INTEGER PRIMARY KEY,
  organization_id  integer NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  festival_year    integer NOT NULL,
  level            text NOT NULL DEFAULT 'undecided',
  stage            text NOT NULL DEFAULT 'prospect',
  amount_cents     integer,
  in_kind_cents    integer,
  in_kind_description text,
  owner            text,
  next_step        text,
  next_step_due    text,
  commission_report text,
  notes            text,
  source           text,
  created_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX sponsorships_org_idx ON sponsorships (organization_id);
CREATE INDEX sponsorships_year_idx ON sponsorships (festival_year);

CREATE TABLE booths (
  id               INTEGER PRIMARY KEY,
  organization_id  integer NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  festival_year    integer NOT NULL,
  booth_type       text NOT NULL DEFAULT 'boutique',
  status           text NOT NULL DEFAULT 'applied',
  booth_number     text,
  booth_size       text,
  fee_cents        integer,
  fee_paid         integer NOT NULL DEFAULT 0,
  sellers_permit   integer NOT NULL DEFAULT 0,
  health_permit    integer NOT NULL DEFAULT 0,
  fire_permit      integer NOT NULL DEFAULT 0,
  insurance        integer NOT NULL DEFAULT 0,
  notes            text,
  source           text,
  created_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX booths_org_idx ON booths (organization_id);
CREATE INDEX booths_year_idx ON booths (festival_year);

CREATE TABLE grants (
  id               INTEGER PRIMARY KEY,
  name             text NOT NULL,
  funder_id        integer REFERENCES organizations(id) ON DELETE SET NULL,
  kind             text NOT NULL DEFAULT 'grant',
  status           text NOT NULL DEFAULT 'researching',
  festival_year    integer,
  amount_cents     integer,
  opens_on         text,
  deadline         text,
  timing_note      text,
  match_required   text,
  eligibility      text,
  url              text,
  owner            text,
  next_step        text,
  notes            text,
  source           text,
  created_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX grants_name_key ON grants (lower(name));

CREATE TABLE tasks (
  id          INTEGER PRIMARY KEY,
  title       text NOT NULL,
  area        text NOT NULL DEFAULT 'general',
  status      text NOT NULL DEFAULT 'todo',
  due_on      text,
  owner       text,
  organization_id integer REFERENCES organizations(id) ON DELETE SET NULL,
  notes       text,
  created_at  text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX tasks_title_key ON tasks (lower(title));

CREATE TABLE activities (
  id              INTEGER PRIMARY KEY,
  organization_id integer NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind            text NOT NULL DEFAULT 'note',
  occurred_on     text NOT NULL DEFAULT CURRENT_DATE,
  summary         text NOT NULL,
  author          text,
  created_at      text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX activities_org_idx ON activities (organization_id);

CREATE TABLE submissions (
  id              INTEGER PRIMARY KEY,
  form            text NOT NULL,
  name            text,
  email           text,
  organization    text,
  payload         text NOT NULL,
  status          text NOT NULL DEFAULT 'new',
  organization_id integer REFERENCES organizations(id) ON DELETE SET NULL,
  notes           text,
  created_at      text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX submissions_status_idx ON submissions (status);
`,
  },
  {
    id: "002_answer_bank",
    sql: `
CREATE TABLE answers (
  id          INTEGER PRIMARY KEY,
  title       text NOT NULL,
  category    text NOT NULL DEFAULT 'organization',
  body        text NOT NULL,
  notes       text,
  source      text,
  created_at  text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX answers_title_key ON answers (lower(title));
`,
  },
  {
    /*
     * Vendor compliance and documents (workstream B, ids 010-019).
     *
     * `documents` is a file in the R2 bucket attached to any record: the
     * record is named by its entity key and id, so sponsors, grants and
     * booths can all carry files without a table per kind.
     *
     * `booth_requirements` is the per-booth checklist (food facility permit,
     * fire permit, seller's permit, insurance, fee). It replaces the yes/no
     * columns on `booths`, which stay in the table so nothing is lost but are
     * no longer shown or edited. Their values are copied here: a "yes" becomes
     * an approved item, so nobody is asked again for paper already seen.
     */
    id: "010_vendor_compliance",
    sql: `
CREATE TABLE documents (
  id            INTEGER PRIMARY KEY,
  record_type   text NOT NULL,
  record_id     integer NOT NULL,
  label         text,
  filename      text NOT NULL,
  content_type  text NOT NULL,
  size_bytes    integer NOT NULL,
  storage_key   text NOT NULL,
  uploaded_by   text,
  created_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX documents_record_idx ON documents (record_type, record_id);
CREATE UNIQUE INDEX documents_storage_key ON documents (storage_key);

CREATE TABLE booth_requirements (
  id           INTEGER PRIMARY KEY,
  booth_id     integer NOT NULL REFERENCES booths(id) ON DELETE CASCADE,
  kind         text NOT NULL,
  status       text NOT NULL DEFAULT 'missing',
  expires_on   text,
  document_id  integer REFERENCES documents(id) ON DELETE SET NULL,
  notes        text,
  reviewed_by  text,
  created_at   text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX booth_requirements_key ON booth_requirements (booth_id, kind);

CREATE TABLE festival_dates (
  festival_year integer PRIMARY KEY,
  starts_on     text NOT NULL,
  updated_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

ALTER TABLE booths ADD COLUMN link_version integer NOT NULL DEFAULT 1;

INSERT INTO booth_requirements (booth_id, kind, status, notes)
  SELECT id, 'food_facility', CASE WHEN health_permit = 1 THEN 'approved' ELSE 'missing' END,
         CASE WHEN health_permit = 1 THEN 'Marked as seen before the checklist existed.' END
  FROM booths WHERE health_permit = 1 OR booth_type IN ('food', 'beer-garden');
INSERT INTO booth_requirements (booth_id, kind, status, notes)
  SELECT id, 'fire', CASE WHEN fire_permit = 1 THEN 'approved' ELSE 'missing' END,
         CASE WHEN fire_permit = 1 THEN 'Marked as seen before the checklist existed.' END
  FROM booths WHERE fire_permit = 1 OR booth_type = 'food';
INSERT INTO booth_requirements (booth_id, kind, status, notes)
  SELECT id, 'sellers_permit', CASE WHEN sellers_permit = 1 THEN 'approved' ELSE 'missing' END,
         CASE WHEN sellers_permit = 1 THEN 'Marked as seen before the checklist existed.' END
  FROM booths WHERE sellers_permit = 1 OR booth_type IN ('food', 'boutique', 'beer-garden', 'eco', 'other');
INSERT INTO booth_requirements (booth_id, kind, status, notes)
  SELECT id, 'insurance', CASE WHEN insurance = 1 THEN 'approved' ELSE 'missing' END,
         CASE WHEN insurance = 1 THEN 'Marked as seen before the checklist existed.' END
  FROM booths;
INSERT INTO booth_requirements (booth_id, kind, status, notes)
  SELECT id, 'fee', CASE WHEN fee_paid = 1 THEN 'approved' ELSE 'missing' END,
         CASE WHEN fee_paid = 1 THEN 'Marked as paid before the checklist existed.' END
  FROM booths;
`,
  },
  {
    // Workstream C (money): ids 020-029.
    id: "020_money",
    sql: `
ALTER TABLE sponsorships ADD COLUMN invoice_number text;
ALTER TABLE sponsorships ADD COLUMN invoiced_on text;
ALTER TABLE sponsorships ADD COLUMN invoice_due_on text;
ALTER TABLE sponsorships ADD COLUMN paid_on text;
ALTER TABLE sponsorships ADD COLUMN benefits_value_cents integer;
ALTER TABLE sponsorships ADD COLUMN benefits_description text;
ALTER TABLE sponsorships ADD COLUMN acknowledged_on text;
ALTER TABLE sponsorships ADD COLUMN report_notes text;
ALTER TABLE sponsorships ADD COLUMN report_sent_on text;

ALTER TABLE grants ADD COLUMN report_due_on text;
ALTER TABLE grants ADD COLUMN report_submitted_on text;
ALTER TABLE grants ADD COLUMN report_requirements text;

CREATE TABLE sponsor_benefits (
  id              INTEGER PRIMARY KEY,
  sponsorship_id  integer NOT NULL REFERENCES sponsorships(id) ON DELETE CASCADE,
  item            text NOT NULL,
  detail          text,
  done            integer NOT NULL DEFAULT 0,
  done_on         text,
  proof           text,
  sort            integer NOT NULL DEFAULT 0,
  created_at      text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX sponsor_benefits_item_key ON sponsor_benefits (sponsorship_id, lower(item));

CREATE TABLE grant_packet_items (
  id           INTEGER PRIMARY KEY,
  grant_id     integer NOT NULL REFERENCES grants(id) ON DELETE CASCADE,
  item         text NOT NULL,
  done         integer NOT NULL DEFAULT 0,
  link         text,
  document_id  integer,
  sort         integer NOT NULL DEFAULT 0,
  created_at   text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX grant_packet_items_item_key ON grant_packet_items (grant_id, lower(item));

CREATE TABLE budget_lines (
  id               INTEGER PRIMARY KEY,
  festival_year    integer NOT NULL,
  kind             text NOT NULL DEFAULT 'expense',
  category         text NOT NULL DEFAULT 'other',
  description      text NOT NULL,
  budget_cents     integer,
  actual_cents     integer,
  organization_id  integer REFERENCES organizations(id) ON DELETE SET NULL,
  status           text NOT NULL DEFAULT 'planned',
  paid_on          text,
  notes            text,
  source           text,
  created_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX budget_lines_year_idx ON budget_lines (festival_year);
`,
  },
  {
    id: "030_people_and_festival_day",
    sql: `
CREATE TABLE performers (
  id               INTEGER PRIMARY KEY,
  name             text NOT NULL,
  festival_year    integer NOT NULL,
  organization_id  integer REFERENCES organizations(id) ON DELETE SET NULL,
  status           text NOT NULL DEFAULT 'applied',
  performance_type text NOT NULL DEFAULT 'other',
  cultural_heritage text,
  description      text,
  contact_name     text,
  email            text,
  phone            text,
  group_size       integer,
  set_minutes      integer NOT NULL DEFAULT 15,
  available_days   text,
  equipment        text,
  microphones      integer,
  pronunciation    text,
  intro_text       text,
  video_url        text,
  website          text,
  indemnity_signed integer NOT NULL DEFAULT 0,
  submission_id    integer REFERENCES submissions(id) ON DELETE SET NULL,
  notes            text,
  source           text,
  created_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX performers_year_idx ON performers (festival_year, status);

CREATE TABLE performance_slots (
  id            INTEGER PRIMARY KEY,
  performer_id  integer NOT NULL REFERENCES performers(id) ON DELETE CASCADE,
  festival_year integer NOT NULL,
  day           text NOT NULL,
  stage         text NOT NULL,
  starts_at     text NOT NULL,
  minutes       integer NOT NULL,
  notes         text,
  created_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX performance_slots_year_idx ON performance_slots (festival_year, day, stage, starts_at);

CREATE TABLE dragon_teams (
  id              INTEGER PRIMARY KEY,
  name            text NOT NULL,
  festival_year   integer NOT NULL,
  organization_id integer REFERENCES organizations(id) ON DELETE SET NULL,
  category        text NOT NULL DEFAULT 'community',
  status          text NOT NULL DEFAULT 'applied',
  preferred_day   text NOT NULL DEFAULT 'either',
  captain_name    text,
  captain_email   text,
  captain_phone   text,
  fee_paid        integer NOT NULL DEFAULT 0,
  submission_id   integer REFERENCES submissions(id) ON DELETE SET NULL,
  notes           text,
  source          text,
  created_at      text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX dragon_teams_name_key ON dragon_teams (festival_year, lower(name));

CREATE TABLE dragon_crew (
  id            INTEGER PRIMARY KEY,
  team_id       integer NOT NULL REFERENCES dragon_teams(id) ON DELETE CASCADE,
  name          text NOT NULL,
  role          text NOT NULL DEFAULT 'paddler',
  waiver_signed integer NOT NULL DEFAULT 0,
  created_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX dragon_crew_team_idx ON dragon_crew (team_id);

CREATE TABLE dragon_heats (
  id            INTEGER PRIMARY KEY,
  festival_year integer NOT NULL,
  day           text NOT NULL,
  round         text NOT NULL DEFAULT 'heat',
  heat_number   integer NOT NULL,
  starts_at     text,
  red_team_id   integer REFERENCES dragon_teams(id) ON DELETE SET NULL,
  black_team_id integer REFERENCES dragon_teams(id) ON DELETE SET NULL,
  red_ms        integer,
  black_ms      integer,
  notes         text,
  created_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX dragon_heats_year_idx ON dragon_heats (festival_year, day, heat_number);

CREATE TABLE volunteer_shifts (
  id            INTEGER PRIMARY KEY,
  festival_year integer NOT NULL,
  day           text NOT NULL,
  starts_at     text NOT NULL,
  ends_at       text NOT NULL,
  role          text NOT NULL,
  location      text,
  spots         integer NOT NULL DEFAULT 5,
  lead          text,
  public        integer NOT NULL DEFAULT 1,
  notes         text,
  created_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX volunteer_shifts_year_idx ON volunteer_shifts (festival_year, day, starts_at);

CREATE TABLE volunteers (
  id            INTEGER PRIMARY KEY,
  name          text NOT NULL,
  festival_year integer NOT NULL,
  email         text,
  phone         text,
  organization  text,
  under_18      integer NOT NULL DEFAULT 0,
  guardian_form integer NOT NULL DEFAULT 0,
  preferences   text,
  submission_id integer REFERENCES submissions(id) ON DELETE SET NULL,
  notes         text,
  source        text,
  created_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX volunteers_email_key ON volunteers (festival_year, lower(email));

CREATE TABLE volunteer_signups (
  id               INTEGER PRIMARY KEY,
  shift_id         integer NOT NULL REFERENCES volunteer_shifts(id) ON DELETE CASCADE,
  volunteer_id     integer NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
  status           text NOT NULL DEFAULT 'signed-up',
  checked_in_at    text,
  reminded_at      text,
  created_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX volunteer_signups_key ON volunteer_signups (shift_id, volunteer_id);

CREATE TABLE booth_checkins (
  booth_id      integer PRIMARY KEY REFERENCES booths(id) ON DELETE CASCADE,
  checked_in_at text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  checked_in_by text
);

CREATE TABLE incidents (
  id            INTEGER PRIMARY KEY,
  festival_year integer NOT NULL,
  kind          text NOT NULL DEFAULT 'incident',
  status        text NOT NULL DEFAULT 'open',
  occurred_at   text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  location      text,
  summary       text NOT NULL,
  reported_by   text,
  resolution    text,
  created_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX incidents_year_idx ON incidents (festival_year, status);
`,
  },
  {
    // Shared core (050-059): a change history with undo.
    id: "050_history",
    sql: `
CREATE TABLE changes (
  id          INTEGER PRIMARY KEY,
  table_name  text NOT NULL,
  record_id   integer NOT NULL,
  action      text NOT NULL,
  label       text,
  before      text,
  after       text,
  author      text,
  undone_at   text,
  batch       text,
  created_at  text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX changes_record_idx ON changes (table_name, record_id);
CREATE INDEX changes_created_idx ON changes (created_at);
CREATE INDEX changes_batch_idx ON changes (batch);
`,
  },
  {
    id: "051_saved_views",
    sql: `
CREATE TABLE saved_views (
  id          INTEGER PRIMARY KEY,
  name        text NOT NULL,
  href        text NOT NULL,
  author      text,
  created_at  text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
`,
  },
];
