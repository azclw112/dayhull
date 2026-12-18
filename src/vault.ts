import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { z } from "zod";
import { attachment, fileTypes, matches, maxBytes, type Attachment } from "./materials.ts";

export function createFiles(db: Database) {
  db.run(
    "CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,owner TEXT NOT NULL,manifest TEXT NOT NULL,content BLOB NOT NULL,staged INTEGER)",
  );
}

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export function describeFile(name: string, bytes: Uint8Array, id: string = crypto.randomUUID()): Attachment {
  const type = fileTypes[name.split(".").at(-1)?.toLowerCase() ?? ""];
  if (!bytes.length || bytes.length > maxBytes || !name.includes(".") || !type || !matches(bytes, type))
    throw Error("Unsupported, empty or oversized file.");
  return attachment.parse({ id, name, type, bytes: bytes.length, sha256: digest(bytes) });
}
export const fileQuery = z.strictObject({
  id: z.uuid().optional(),
  offset: z.number().int().min(0).max(maxBytes).optional(),
  name: z.string().min(1).max(120).optional(),
  base64: z.base64().min(1).max(2_800_000).optional(),
});

export function fileStore(db: Database) {
  const purge = db.query("DELETE FROM files WHERE staged IS NOT NULL AND staged<?");
  const lookup = db.query<{ owner: string; manifest: string; staged: number | null }, [string]>(
    "SELECT owner,manifest,staged FROM files WHERE id=?",
  );
  const piece = db.query<{ content: Uint8Array }, [number, number, string]>(
    "SELECT substr(content,?,?) as content FROM files WHERE id=?",
  );
  const discard = db.query("DELETE FROM files WHERE id=? AND owner=? AND staged IS NOT NULL");
  const read = db.query<{ content: Uint8Array }, [string]>("SELECT content FROM files WHERE id=?");
  const save = db.query("INSERT INTO files(id,owner,manifest,content,staged) VALUES(?,?,?,?,?)");
  const link = db.query("UPDATE files SET staged=NULL WHERE id=?");
  const unavailable = () => Error("File unavailable.");
  function put(owner: string, name: string, data: Uint8Array, human = false) {
    const manifest = describeFile(name, data);
    purge.run(Date.now() - 86400000);
    save.run(manifest.id, owner, JSON.stringify(manifest), data, human ? Date.now() : null);
    return manifest;
  }
  // Run inside the same transaction as the card or chat. A staged user upload
  // does not become readable by a worker until the user actually sends it.
  function validate(owner: string, value: unknown, human = false) {
    const visit = (v: unknown) => {
      if (!v || typeof v !== "object") return;
      if ("sha256" in v) {
        const f = attachment.parse(v);
        const row = lookup.get(f.id);
        if (
          !row ||
          row.owner !== owner ||
          row.manifest !== JSON.stringify(f) ||
          (row.staged !== null && !human)
        )
          throw unavailable();
        if (row.staged !== null) link.run(f.id);
      } else for (const item of Object.values(v)) visit(item);
    };
    visit(value);
  }
  function get(id: string, owner?: string) {
    const row = lookup.get(id);
    if (!row || (owner !== undefined && (owner !== row.owner || row.staged !== null))) throw unavailable();
    const manifest = attachment.parse(JSON.parse(row.manifest)),
      data = read.get(id)?.content;
    if (!data || manifest.sha256 !== digest(data) || manifest.bytes !== data.length) throw unavailable();
    return { manifest, data };
  }
  function tool(owner: string, raw: unknown) {
    const { name, base64, id, offset } = fileQuery.parse(raw);
    if (name && base64 && !id && offset === undefined) return put(owner, name, Buffer.from(base64, "base64"));
    if (!id || name || base64) throw Error("Supply id and optional offset, or name and base64.");
    const record = lookup.get(id);
    if (!record || record.owner !== owner || record.staged !== null) throw unavailable();
    const manifest = attachment.parse(JSON.parse(record.manifest));
    const start = offset ?? 0;
    if (start >= manifest.bytes) throw Error("Offset beyond file.");
    const next = Math.min(manifest.bytes, start + 12288);
    const data = piece.get(start + 1, next - start, id)?.content;
    if (!data || data.length !== next - start) throw unavailable();
    return {
      manifest,
      offset: start,
      next: next < manifest.bytes ? next : null,
      base64: Buffer.from(data).toString("base64"),
    };
  }
  return {
    get,
    put,
    validate,
    tool,
    cleanup: () => purge.run(Date.now() - 86400000),
    discard: (owner: string, id: string) => discard.run(id, owner).changes === 1,
  };
}
