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
