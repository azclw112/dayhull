import { Database } from "bun:sqlite";
import { closeSync, constants, fchmodSync, mkdirSync, openSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { empty, tick, type State } from "./core.ts";

import { createFiles, fileStore } from "./vault.ts";
const SCHEMA_VERSION = 2;

export function dataDirectory() {
  const xdg = process.env.XDG_DATA_HOME;
  const root = xdg && isAbsolute(xdg) ? xdg : join(homedir(), ".local", "share");
  return process.env.DAYHULL_DATA || join(root, "dayhull");
}

// A private, single-user board. Store the answer and its delivery state together.
// BEGIN IMMEDIATE serializes web, CLI and MCP writers before reading a snapshot.
export function storage(dir = dataDirectory()) {
  if (!isAbsolute(dir)) throw Error("Set DAYHULL_DATA to an absolute directory path.");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, "board.db");
  const file = openSync(path, constants.O_RDWR | constants.O_CREAT | constants.O_NOFOLLOW, 0o600);
  try {
    fchmodSync(file, 0o600);
  } finally {
    closeSync(file);
  }
  const db = new Database(path);
  try {
    db.run("PRAGMA busy_timeout=5000");
    db.transaction(() => {
      const row = db.query<{ user_version: number }, []>("PRAGMA user_version").get()!;
      if (
        row.user_version === SCHEMA_VERSION &&
        db.query("SELECT name FROM sqlite_master WHERE type='table' AND name='profile'").get()
      )
        return;
      if (![0, 1, SCHEMA_VERSION].includes(row.user_version))
        throw Error("Unsupported DayHull database version.");
      // Version zero also covers an unversioned board from the prototype.
      db.run("CREATE TABLE IF NOT EXISTS board(id INTEGER PRIMARY KEY, data TEXT NOT NULL)");
      db.run("INSERT OR IGNORE INTO board VALUES(1,?)", [JSON.stringify(empty())]);
      createFiles(db);
      db.run("CREATE TABLE IF NOT EXISTS profile(id INTEGER PRIMARY KEY, uid TEXT NOT NULL)");
      db.run("INSERT OR IGNORE INTO profile VALUES(1,?)", [crypto.randomUUID()]);
      db.run(`PRAGMA user_version=${SCHEMA_VERSION}`);
    }).immediate();
  } catch (error) {
    db.close();
    throw error;
  }

  const profile = db.query<{ uid: string }, []>("SELECT uid FROM profile WHERE id=1").get()?.uid;
  if (!profile || !/^[a-f0-9-]{36}$/.test(profile)) {
    db.close();
    throw Error("Invalid board profile.");
  }
  const get = db.query<{ data: string }, []>("SELECT data FROM board WHERE id=1");
  const save = db.query("UPDATE board SET data=? WHERE id=1");
  function snapshot() {
    const row = get.get();
    if (!row) throw Error("Missing DayHull board.");
    return JSON.parse(row.data) as State;
  }
  function write<T>(mutate: (s: State) => T): T {
    return db
      .transaction(() => {
        const s = snapshot();
        const version = s.version;
        tick(s);
        const out = mutate(s);
        if (out instanceof Promise) throw Error("DayHull writes must be synchronous.");
        if (s.version !== version) save.run(JSON.stringify(s));
        return out;
      })
      .immediate();
  }
  function read(): State {
    const s = snapshot();
    // Polls normally need no write lock. If a timer fired, read again under
    // the lock so a concurrent answer can never be lost to a stale snapshot.
    return tick(s) ? write((current) => current) : s;
  }
  return { read, write, profile, files: fileStore(db), close: () => db.close() };
}
