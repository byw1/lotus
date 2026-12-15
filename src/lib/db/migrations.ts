/**
 * The database schema, as an ordered list of migrations.
 *
 * Append only. A migration that has run anywhere — on a board member's laptop,
 * on Railway — is history; changing it does nothing there and something
 * different everywhere else. To change a table, add a new entry.
 *
 * Plain SQL that runs unchanged on Postgres and on PGlite (Postgres compiled
 * to WASM, used for local development and tests).
 */
export type Migration = { id: string; sql: string };

export const migrations: readonly Migration[] = [
  {
    id: "001_crm",
    sql: `
CREATE TABLE organizations (
  id           bigserial PRIMARY KEY,
  name         text NOT NULL,
  kind         text NOT NULL DEFAULT 'company',
  tags         text NOT NULL DEFAULT '',
  website      text,
  email        text,
  phone        text,
  address      text,
  notes        text,
  source       text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX organizations_name_key ON organizations (lower(name));

CREATE TABLE contacts (
  id              bigserial PRIMARY KEY,
  name            text NOT NULL,
  organization_id bigint REFERENCES organizations(id) ON DELETE SET NULL,
  title           text,
  email           text,
  phone           text,
  tags            text NOT NULL DEFAULT '',
  do_not_contact  boolean NOT NULL DEFAULT false,
  notes           text,
  source          text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contacts_org_idx ON contacts (organization_id);

CREATE TABLE sponsorships (
  id               bigserial PRIMARY KEY,
  organization_id  bigint NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  festival_year    integer NOT NULL,
  level            text NOT NULL DEFAULT 'undecided',
  stage            text NOT NULL DEFAULT 'prospect',
  amount_cents     bigint,
  in_kind_cents    bigint,
  in_kind_description text,
  owner            text,
  next_step        text,
  next_step_due    date,
  commission_report text,
  notes            text,
  source           text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sponsorships_org_idx ON sponsorships (organization_id);
CREATE INDEX sponsorships_year_idx ON sponsorships (festival_year);

CREATE TABLE booths (
  id               bigserial PRIMARY KEY,
  organization_id  bigint NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  festival_year    integer NOT NULL,
  booth_type       text NOT NULL DEFAULT 'boutique',
  status           text NOT NULL DEFAULT 'applied',
  booth_number     text,
  booth_size       text,
  fee_cents        bigint,
  fee_paid         boolean NOT NULL DEFAULT false,
  sellers_permit   boolean NOT NULL DEFAULT false,
  health_permit    boolean NOT NULL DEFAULT false,
  fire_permit      boolean NOT NULL DEFAULT false,
  insurance        boolean NOT NULL DEFAULT false,
  notes            text,
  source           text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booths_org_idx ON booths (organization_id);
CREATE INDEX booths_year_idx ON booths (festival_year);

CREATE TABLE grants (
  id               bigserial PRIMARY KEY,
  name             text NOT NULL,
  funder_id        bigint REFERENCES organizations(id) ON DELETE SET NULL,
  kind             text NOT NULL DEFAULT 'grant',
  status           text NOT NULL DEFAULT 'researching',
  festival_year    integer,
  amount_cents     bigint,
  opens_on         date,
  deadline         date,
  timing_note      text,
  match_required   text,
  eligibility      text,
  url              text,
  owner            text,
  next_step        text,
  notes            text,
  source           text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX grants_name_key ON grants (lower(name));

CREATE TABLE tasks (
  id          bigserial PRIMARY KEY,
  title       text NOT NULL,
  area        text NOT NULL DEFAULT 'general',
  status      text NOT NULL DEFAULT 'todo',
  due_on      date,
  owner       text,
  organization_id bigint REFERENCES organizations(id) ON DELETE SET NULL,
  notes       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX tasks_title_key ON tasks (lower(title));

CREATE TABLE activities (
  id              bigserial PRIMARY KEY,
  organization_id bigint NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind            text NOT NULL DEFAULT 'note',
  occurred_on     date NOT NULL DEFAULT CURRENT_DATE,
  summary         text NOT NULL,
  author          text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activities_org_idx ON activities (organization_id);

CREATE TABLE submissions (
  id              bigserial PRIMARY KEY,
  form            text NOT NULL,
  name            text,
  email           text,
  organization    text,
  payload         jsonb NOT NULL,
  status          text NOT NULL DEFAULT 'new',
  organization_id bigint REFERENCES organizations(id) ON DELETE SET NULL,
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX submissions_status_idx ON submissions (status);
`,
  },
  {
    id: "002_answer_bank",
    sql: `
CREATE TABLE answers (
  id          bigserial PRIMARY KEY,
  title       text NOT NULL,
  category    text NOT NULL DEFAULT 'organization',
  body        text NOT NULL,
  notes       text,
  source      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX answers_title_key ON answers (lower(title));
`,
  },
];
