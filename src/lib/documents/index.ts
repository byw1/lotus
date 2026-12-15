import { NOW, type Db, type Row } from "@/lib/db";

/**
 * Files attached to records: permits, insurance certificates, receipts,
 * signed agreements, grant award letters.
 *
 * The bytes live in object storage, the record of them in the `documents`
 * table. Any record can carry files: a document names its record by entity
 * key and id (`booths` / 12, `grants` / 4), so another part of the back
 * office reuses this module by calling `saveDocument` and `listDocuments`
 * with its own record type and does not need a table of its own.
 *
 * Storage is one of three, like the database in `lib/db`:
 *   - **Cloudflare R2**, through the `DOCUMENTS` binding in `wrangler.jsonc`.
 *     Production, and `next dev` (a local R2 kept in `.wrangler/state`).
 *   - **A folder on disk** (`.data/documents`), only outside production when
 *     there is no binding, for plain `next start`.
 *   - **Memory**, for the tests (`useMemoryStore`).
 * In production with no binding there is no fallback and uploads are refused.
 *
 * Files are never served inline: downloads go out as attachments with
 * `nosniff`, so an uploaded HTML file or SVG cannot run in the site's origin.
 * Only the types in `ALLOWED_TYPES` are accepted, and their first bytes are
 * checked against the type claimed.
 */

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Content type → what the first bytes of such a file look like. */
const ALLOWED_TYPES: Record<string, { ext: string[]; magic: (bytes: Uint8Array) => boolean }> = {
  "application/pdf": { ext: ["pdf"], magic: (b) => startsWith(b, [0x25, 0x50, 0x44, 0x46]) },
  "image/jpeg": { ext: ["jpg", "jpeg"], magic: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  "image/png": { ext: ["png"], magic: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47]) },
  "image/webp": {
    ext: ["webp"],
    magic: (b) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && ascii(b, 8, 4) === "WEBP",
  },
  "image/heic": { ext: ["heic", "heif"], magic: (b) => ascii(b, 4, 4) === "ftyp" },
};

export const ACCEPT_ATTRIBUTE = ".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif";

function startsWith(bytes: Uint8Array, prefix: number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value);
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

export type StoredBlob = { body: ReadableStream | Uint8Array; size?: number };

export interface BlobStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<StoredBlob | null>;
  delete(key: string): Promise<void>;
}

/** The slice of the R2 binding this module uses. */
interface R2Like {
  put(
    key: string,
    value: Uint8Array,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream; size: number } | null>;
  delete(key: string): Promise<void>;
}

export function fromR2(bucket: R2Like): BlobStore {
  return {
    put: async (key, bytes, contentType) => {
      await bucket.put(key, bytes, { httpMetadata: { contentType } });
    },
    get: async (key) => {
      const object = await bucket.get(key);
      return object ? { body: object.body, size: object.size } : null;
    },
    delete: (key) => bucket.delete(key),
  };
}

export function memoryStore(): BlobStore & { size(): number } {
  const files = new Map<string, Uint8Array>();
  return {
    put: async (key, bytes) => void files.set(key, bytes),
    get: async (key) => {
      const bytes = files.get(key);
      return bytes ? { body: bytes, size: bytes.length } : null;
    },
    delete: async (key) => void files.delete(key),
    size: () => files.size,
  };
}

function folderStore(root: string): BlobStore {
  const path = async (key: string) => {
    const { join } = await import("node:path");
    return join(root, ...key.split("/"));
  };
  return {
    async put(key, bytes) {
      const { mkdir, writeFile } = await import("node:fs/promises");
      const { dirname } = await import("node:path");
      const file = await path(key);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, bytes);
    },
    async get(key) {
      const { readFile } = await import("node:fs/promises");
      try {
        const bytes = new Uint8Array(await readFile(await path(key)));
        return { body: bytes, size: bytes.length };
      } catch {
        return null;
      }
    },
    async delete(key) {
      const { rm } = await import("node:fs/promises");
      await rm(await path(key), { force: true });
    },
  };
}

type Holder = { store?: BlobStore | null };
const holder = ((globalThis as { __lotusDocuments?: Holder }).__lotusDocuments ??= {});

/** For tests: use this store instead of looking for a binding. */
export function useMemoryStore(): ReturnType<typeof memoryStore> {
  const store = memoryStore();
  holder.store = store;
  return store;
}

/** Where files live, or null when no storage is configured. */
export async function getStore(): Promise<BlobStore | null> {
  if (holder.store !== undefined) return holder.store;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const bucket = (env as { DOCUMENTS?: R2Like }).DOCUMENTS;
    if (bucket) return (holder.store = fromR2(bucket));
  } catch {
    // not on Workers, and the dev platform is not running
  }
  if (process.env.NODE_ENV === "production") return null;
  return (holder.store = folderStore(".data/documents"));
}

export type DocumentRow = {
  id: number;
  record_type: string;
  record_id: number;
  label: string | null;
  filename: string;
  content_type: string;
  size_bytes: number;
  storage_key: string;
  uploaded_by: string | null;
  created_at: string;
};

export type UploadCheck =
  { ok: true; contentType: string; filename: string } | { ok: false; error: string };

/** A file name safe to keep and to put in a Content-Disposition header. */
export function safeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(-120);
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : "document";
}

/** Check a file before it is stored: size, extension, and that its bytes match its type. */
export function checkUpload(name: string, size: number, head: Uint8Array): UploadCheck {
  if (size <= 0) return { ok: false, error: "That file is empty." };
  if (size > MAX_UPLOAD_BYTES) return { ok: false, error: "Files can be up to 10 MB." };
  const filename = safeFilename(name);
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  const match = Object.entries(ALLOWED_TYPES).find(([, type]) => type.ext.includes(ext));
  if (!match) return { ok: false, error: "Send a PDF or a photo (JPEG, PNG, WebP or HEIC)." };
  const [contentType, type] = match;
  if (!type.magic(head)) {
    return { ok: false, error: "That file does not look like the type its name says it is." };
  }
  return { ok: true, contentType, filename };
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export type SaveInput = {
  recordType: string;
  recordId: number;
  label?: string | null;
  file: { name: string; bytes: Uint8Array };
  uploadedBy?: string | null;
};

/**
 * Store a file and record it against a record. Returns the document id, or an
 * error a person can act on.
 */
export async function saveDocument(
  db: Db,
  store: BlobStore,
  input: SaveInput,
): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  if (!/^[a-z_]+$/.test(input.recordType) || !Number.isInteger(input.recordId)) {
    return { ok: false, error: "Unknown record." };
  }
  const check = checkUpload(
    input.file.name,
    input.file.bytes.length,
    input.file.bytes.slice(0, 16),
  );
  if (!check.ok) return check;

  const key = `${input.recordType}/${input.recordId}/${randomId()}-${check.filename.replace(/ /g, "_")}`;
  await store.put(key, input.file.bytes, check.contentType);
  try {
    const rows = await db.query<{ id: number }>(
      `INSERT INTO documents (record_type, record_id, label, filename, content_type, size_bytes, storage_key, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [
        input.recordType,
        input.recordId,
        input.label?.trim().slice(0, 200) || null,
        check.filename,
        check.contentType,
        input.file.bytes.length,
        key,
        input.uploadedBy ?? null,
      ],
    );
    return { ok: true, id: rows[0].id };
  } catch (error) {
    await store.delete(key).catch(() => {});
    throw error;
  }
}

export async function listDocuments(
  db: Db,
  recordType: string,
  recordId: number,
): Promise<DocumentRow[]> {
  return db.query<DocumentRow & Row>(
    "SELECT * FROM documents WHERE record_type = $1 AND record_id = $2 ORDER BY created_at DESC, id DESC",
    [recordType, recordId],
  );
}

export async function getDocument(db: Db, id: number): Promise<DocumentRow | null> {
  const rows = await db.query<DocumentRow & Row>("SELECT * FROM documents WHERE id = $1", [id]);
  return rows[0] ?? null;
}

export async function renameDocument(db: Db, id: number, label: string): Promise<void> {
  await db.query(`UPDATE documents SET label = $1, updated_at = ${NOW} WHERE id = $2`, [
    label.trim().slice(0, 200) || null,
    id,
  ]);
}

/** Delete the record and the stored file. Checklist items pointing at it are unlinked. */
export async function deleteDocument(db: Db, store: BlobStore, id: number): Promise<void> {
  const document = await getDocument(db, id);
  if (!document) return;
  await db.query("DELETE FROM documents WHERE id = $1", [id]);
  await store.delete(document.storage_key);
}

/** A download response: always an attachment, never sniffed. */
export function downloadResponse(document: DocumentRow, blob: StoredBlob): Response {
  const ascii = document.filename.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return new Response(blob.body as BodyInit, {
    headers: {
      "Content-Type": document.content_type,
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(document.filename)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      ...(blob.size ? { "Content-Length": String(blob.size) } : {}),
    },
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
