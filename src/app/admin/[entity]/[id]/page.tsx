import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActivityForm } from "@/components/admin/ActivityForm";
import { AskClaude } from "@/components/admin/AskClaude";
import { ChangeList } from "@/components/admin/ChangeList";
import { CopyButton } from "@/components/admin/CopyButton";
import { Documents } from "@/components/admin/Documents";
import { GrantMoney } from "@/components/admin/money/GrantMoney";
import { SponsorshipMoney } from "@/components/admin/money/SponsorshipMoney";
import { RecordForm } from "@/components/admin/RecordForm";
import { BoothCompliance } from "@/components/admin/vendors/BoothCompliance";
import { ButtonLink, NotConfigured, PageTitle, RecordTable } from "@/components/admin/ui";
import { hasRole } from "@/lib/admin/auth";
import { requireAdmin } from "@/lib/admin/session";
import { isClaudeConfigured, type AskKind } from "@/lib/ai/claude";
import { entities, getEntity, type EntityDef } from "@/lib/crm/entities";
import { listChanges } from "@/lib/crm/history";
import { getRecord, organizationOptions, organizationRelations } from "@/lib/crm/repo";
import { toInputValue } from "@/lib/crm/values";
import { getDb, type Row } from "@/lib/db";

import {
  addToCrm,
  askClaudeAbout,
  logActivity,
  removeRecord,
  saveRecord,
  undoLastChange,
} from "../../actions";

export const metadata: Metadata = { title: "Record" };

function laToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

/** Which Claude drafts make sense on which kind of record. */
const ASK: Partial<Record<string, AskKind[]>> = {
  organizations: ["brief", "follow_up", "from_email"],
  sponsorships: ["brief", "follow_up"],
  booths: ["brief", "follow_up"],
  contacts: ["brief", "follow_up"],
  grants: ["brief", "grant_answer"],
  answers: ["grant_answer"],
  tasks: ["brief"],
};

function title(
  entity: EntityDef,
  record: Row,
  organizations: { id: number; name: string }[],
): string {
  const value = record[entity.titleField];
  if (entity.titleField.endsWith("_id")) {
    const org =
      organizations.find((candidate) => candidate.id === Number(value))?.name ?? entity.singular;
    return record.festival_year ? `${org} · ${record.festival_year}` : org;
  }
  return String(value ?? entity.singular);
}

export default async function RecordPage({ params }: PageProps<"/admin/[entity]/[id]">) {
  const admin = await requireAdmin();
  const { entity: key, id: idText } = await params;
  const entity = getEntity(key);
  const id = Number(idText);
  if (!entity || !Number.isInteger(id) || id <= 0) notFound();

  const db = await getDb();
  if (!db) return <NotConfigured />;

  const record = await getRecord(db, entity, id);
  if (!record) notFound();

  const organizations = await organizationOptions(db);
  const changes = await listChanges(db, { table: entity.table, recordId: id, limit: 50 });
  const initial = Object.fromEntries(
    entity.fields.map((field) => [field.name, toInputValue(field, record[field.name])]),
  );
  const here = `/admin/${entity.key}/${id}`;

  return (
    <div className="grid max-w-5xl gap-10">
      <div>
        <p className="text-fg-muted text-sm">
          <Link href={`/admin/${entity.key}`} className="text-lake hover:underline">
            {entity.plural}
          </Link>
        </p>
        <PageTitle title={title(entity, record, organizations)} />
      </div>

      {entity.key === "submissions" ? <Submission record={record} id={id} /> : null}

      {entity.key === "organizations" ? (
        <section aria-labelledby="log" className="grid gap-2">
          <h2 id="log" className="text-xl font-medium">
            Log a call, email or meeting
          </h2>
          <ActivityForm action={logActivity.bind(null, id)} />
        </section>
      ) : null}

      {isClaudeConfigured() && ASK[entity.key] && hasRole(admin, "editor") ? (
        <AskClaude
          kinds={ASK[entity.key]!}
          ask={askClaudeAbout.bind(null, entity.key, id)}
          logIt={entity.key === "organizations" ? logActivity.bind(null, id) : undefined}
        />
      ) : null}

      {entity.key === "answers" ? <AnswerPreview body={String(record.body ?? "")} /> : null}

      {entity.key === "sponsorships" ? <SponsorshipMoney db={db} record={record} /> : null}
      {entity.key === "grants" ? <GrantMoney db={db} record={record} today={laToday()} /> : null}

      <section aria-labelledby="edit" className="grid gap-4">
        <h2 id="edit" className="sr-only">
          Edit
        </h2>
        <RecordForm
          fields={entity.fields}
          initial={initial}
          organizations={organizations}
          action={saveRecord.bind(null, entity.key, id, null)}
          submitLabel="Save changes"
        />
      </section>

      {entity.key === "booths" ? <BoothCompliance boothId={id} returnTo={here} /> : null}

      {entity.key === "organizations" ? <Related orgId={id} here={here} /> : null}

      {entity.key !== "submissions" ? (
        <Documents recordType={entity.key} recordId={id} returnTo={here} />
      ) : null}

      <details className="grid gap-3">
        <summary className="cursor-pointer text-xl font-medium">
          History <span className="text-fg-muted text-sm font-normal">· {changes.length}</span>
        </summary>
        <div className="mt-3">
          <ChangeList changes={changes} undo={undoLastChange} showRecord={false} />
        </div>
      </details>

      {hasRole(admin, "admin") ? (
        <details className="border-line max-w-md rounded-xl border p-4 text-sm">
          <summary className="cursor-pointer font-medium">
            Delete this {entity.singular.toLowerCase()}
          </summary>
          <p className="text-fg-muted my-3">
            You can undo this from Recent changes.
            {entity.key === "organizations"
              ? " Its sponsorships, booths and activity log are deleted with it; its contacts and grants are kept but unlinked."
              : ""}{" "}
            Consider downloading a CSV first.
          </p>
          <form action={removeRecord.bind(null, entity.key, id)}>
            <button
              type="submit"
              className="bg-rose-solid hover:bg-rose-deep rounded-full px-4 py-2 text-white"
            >
              Delete permanently
            </button>
          </form>
        </details>
      ) : null}

      <p className="text-fg-subtle text-xs">
        Created {String(record.created_at).slice(0, 10)} · updated{" "}
        {String(record.updated_at).slice(0, 10)}
      </p>
    </div>
  );
}

async function Related({ orgId, here }: { orgId: number; here: string }) {
  const db = await getDb();
  if (!db) return null;
  const related = await organizationRelations(db, orgId);
  const withOrg = (rows: Row[]) => rows.map((row) => ({ ...row, organization_name: undefined }));
  const add = (key: string, field = "organization_id") =>
    `/admin/${key}/new?${field}=${orgId}&returnTo=${encodeURIComponent(here)}`;

  const sections: { key: keyof typeof related; entity: EntityDef; href: string }[] = [
    { key: "contacts", entity: entities.contacts, href: add("contacts") },
    { key: "sponsorships", entity: entities.sponsorships, href: add("sponsorships") },
    { key: "booths", entity: entities.booths, href: add("booths") },
    { key: "activities", entity: entities.activities, href: add("activities") },
    { key: "tasks", entity: entities.tasks, href: add("tasks") },
    { key: "grants", entity: entities.grants, href: add("grants", "funder_id") },
  ];

  return (
    <div className="grid gap-8">
      {sections.map(({ key, entity, href }) => (
        <section key={key} aria-labelledby={`rel-${key}`} className="grid gap-3">
          <div className="flex items-center justify-between gap-4">
            <h2 id={`rel-${key}`} className="text-xl font-medium">
              {entity.plural}
            </h2>
            <ButtonLink href={href} quiet>
              Add {entity.singular.toLowerCase()}
            </ButtonLink>
          </div>
          <RecordTable
            entity={{
              ...entity,
              fields: entity.fields.filter((field) => field.type !== "organization"),
            }}
            rows={withOrg(related[key])}
          />
        </section>
      ))}
    </div>
  );
}

function Submission({ record, id }: { record: Row; id: number }) {
  const payload = (
    typeof record.payload === "string" ? JSON.parse(record.payload) : record.payload
  ) as Record<string, unknown>;
  return (
    <section aria-labelledby="sub" className="grid gap-4">
      <h2 id="sub" className="text-xl font-medium">
        What they sent
      </h2>
      <dl className="border-line grid gap-x-6 gap-y-2 rounded-xl border p-4 text-sm sm:grid-cols-[12rem_1fr]">
        {Object.entries(payload).map(([key, value]) => (
          <div key={key} className="contents">
            <dt className="text-fg-muted">{key}</dt>
            <dd className="break-words whitespace-pre-wrap">
              {Array.isArray(value)
                ? value.join(", ")
                : typeof value === "boolean"
                  ? value
                    ? "Yes"
                    : "No"
                  : String(value ?? "")}
            </dd>
          </div>
        ))}
      </dl>
      {record.status === "added" && record.organization_id ? (
        <p className="text-sm">
          Already in the CRM:{" "}
          <Link
            className="text-lake underline"
            href={`/admin/organizations/${record.organization_id}`}
          >
            open the organization
          </Link>
          .
        </p>
      ) : (
        <form action={addToCrm.bind(null, id)}>
          <button
            type="submit"
            className="bg-lake-solid hover:bg-lake-deep rounded-full px-5 py-2 text-sm font-medium text-white"
          >
            Add to CRM
          </button>
          <p className="text-fg-muted mt-2 text-xs">
            Creates or matches the organization, adds the person as a contact, and for vendor, food
            and sponsor forms opens a booth or sponsorship for this year&rsquo;s festival.
          </p>
        </form>
      )}
    </section>
  );
}

function AnswerPreview({ body }: { body: string }) {
  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  return (
    <section aria-labelledby="answer" className="border-line grid gap-3 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-4">
        <h2 id="answer" className="font-medium">
          Ready to paste{" "}
          <span className="text-fg-muted font-normal">
            · {words} words · {body.length} characters
          </span>
        </h2>
        <CopyButton text={body} label="Copy answer" />
      </div>
      <p className="text-[15px] whitespace-pre-wrap">{body}</p>
      <p className="text-fg-muted text-xs">
        Anything in [brackets] still needs filling in before it goes into an application.
      </p>
    </section>
  );
}
