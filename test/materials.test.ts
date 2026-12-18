import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { createFiles, describeFile, fileStore } from "../src/vault.ts";
import { maxBytes } from "../src/materials.ts";
import { storage } from "../src/storage.ts";
import { act, empty } from "../src/core.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function local() {
  const db = new Database(":memory:");
  createFiles(db);
  return { db, files: fileStore(db) };
}
test("a staged upload cannot cross worker boundaries or become readable before commit", () => {
  const { db, files } = local();
  try {
    const owner = "Support";
    const f = files.put(owner, "input.csv", Buffer.from("item,size\ncarafe,1"), true);
    expect(() => files.get(f.id, owner)).toThrow();
    expect(() => files.tool(owner, { id: f.id })).toThrow();
    expect(() => files.validate(owner, { files: [f] })).toThrow();
    expect(() => files.validate("Research", { files: [f] }, true)).toThrow();
    expect(() =>
      files.validate(owner, { body: { options: [{ file: { ...f, name: "changed.txt" } }] } }, true),
    ).toThrow();
    expect(() =>
      db.transaction(() => files.validate(owner, [f, { ...f, id: crypto.randomUUID() }], true)).immediate(),
    ).toThrow();
    expect(() => files.get(f.id, owner)).toThrow();
    files.validate(owner, { files: [f] }, true);
    expect(files.get(f.id, owner).manifest).toEqual(f);
    expect(() => files.get(f.id, "Research")).toThrow();
    expect(() => files.tool("Research", { id: f.id })).toThrow();
    expect(files.discard(owner, f.id)).toBe(false);
    const a = files.put(owner, "remove.txt", Buffer.from("remove"), true);
    expect(files.discard("Research", a.id)).toBe(false);
    expect(files.discard(owner, a.id)).toBe(true);
    expect(() => files.get(a.id)).toThrow();
    const b = files.put(owner, "expire.txt", Buffer.from("expires"), true);
    db.run("UPDATE files SET staged=0 WHERE id=?", [b.id]);
    files.cleanup();
    expect(() => files.get(b.id)).toThrow();
    expect(files.get(f.id, owner).manifest).toEqual(f);
    db.run("UPDATE files SET content=? WHERE id=?", [Buffer.from("corrupt"), f.id]);
    expect(() => files.get(f.id)).toThrow();
  } finally {
    db.close();
  }
});

test("worker reads are bounded and the manifest describes the complete file", () => {
  const { db, files } = local();
  try {
    const content = Buffer.from("ceramic ".repeat(3100));
    const owner = "Design";
    const f = files.tool(owner, { name: "sample.md", base64: content.toString("base64") });
    if (!("id" in f)) throw Error("Missing file id.");
    const parts: Buffer[] = [];
    for (let offset: number | null = 0; offset !== null;) {
      const piece = files.tool(owner, { id: f.id, offset });
      if (!("manifest" in piece)) throw Error("No chunk.");
      expect(piece.manifest).toEqual(f);
      expect(piece.offset).toBe(offset);
      const bytes = Buffer.from(piece.base64, "base64");
      expect(bytes.byteLength).toBeLessThanOrEqual(12288);
      parts.push(bytes);
      offset = piece.next;
    }
    expect(parts).toHaveLength(3);
    expect(Buffer.concat(parts)).toEqual(content);
    for (const offset of [-1, 0.5, content.length, maxBytes + 1])
      expect(() => files.tool(owner, { id: f.id, offset })).toThrow();
    expect(() => files.tool(owner, { name: "x.txt", id: f.id })).toThrow();
    expect(() => files.tool(owner, { name: "x.txt", base64: "not a base64 string" })).toThrow();
    expect(() => files.tool(owner, { name: "x.txt", base64: "YQ==", offset: 0 })).toThrow();
  } finally {
    db.close();
  }
});

test("media signatures, safe names and plain text checks apply to every intake", () => {
  for (const [name, bytes, type] of [
    ["voice.webm", "\x1a\x45\xdf\xa3webm", "audio/webm"],
    ["voice.m4a", "    ftypM4A ", "audio/mp4"],
    ["voice.ogg", "OggS", "audio/ogg"],
    ["clip.mov", "    ftypqt  ", "video/quicktime"],
    ["list.JSON", "{}", "text/plain"],
    ["proof.pdf", "%PDF-1.6", "application/pdf"],
  ] as const) {
    expect(describeFile(name, Buffer.from(bytes, "latin1")).type).toBe(type);
  }
  for (const name of [
    "bad",
    "a.html",
    "image.svg",
    "photo.jpg",
    "study.pdf",
    "test.mp4",
    "hello.webm",
    "../a.txt",
    "dir\\a.md",
    "a\r.txt",
    "name\u202e.txt",
    ".pdf",
  ]) {
    expect(() => describeFile(name, Buffer.from("<p>hi</p>"))).toThrow();
  }
  for (const data of [Buffer.alloc(0), Buffer.from("a\0b"), Buffer.from([255]), Buffer.alloc(maxBytes + 1)]) {
    expect(() => describeFile("input.txt", data)).toThrow();
  }
});

test("an existing v1 board upgrades once, preserving its goal, cards and profile on subsequent opens", () => {
  const dir = mkdtempSync(join(tmpdir(), "dayhull-upgrade-"));
  try {
    const old = empty();
    act(old, { op: "goal", goal: "Reduce waiting", goalVersion: 0 });
    act(old, {
      op: "assign",
      owner: "Support",
      key: "test",
      title: "Report",
      text: "Count waiting cases",
      goalVersion: 1,
    });
    const v1 = new Database(join(dir, "board.db"));
    v1.run("CREATE TABLE board(id INTEGER PRIMARY KEY,data TEXT NOT NULL)");
    v1.run("INSERT INTO board VALUES(1,?)", [JSON.stringify(old)]);
    v1.run("PRAGMA user_version=1");
    v1.close();
    const first = storage(dir);
    const profile = first.profile;
    const file = first.files.put("Support", "test.txt", Buffer.from("small"));
    first.close();
    const second = storage(dir);
    try {
      expect(second.profile).toBe(profile);
      expect(second.read()).toEqual(JSON.parse(JSON.stringify(old)));
      expect(second.files.get(file.id, "Support").manifest).toEqual(file);
    } finally {
      second.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
