// Watermark data layer. SQLite, one file, no server to run.
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Two engines, one shape (27 Oct 2026): DATABASE_URL names a Postgres server and the house runs on it through the
// bridge (pgsync.js, the dialect translated in dialect.js); without it, SQLite in one file as it always was. Every
// room calls `db.prepare(sql).get/all/run`, `db.exec`, `db.transaction` the same way on either.
function open(file) {
  let db;
  if (process.env.DATABASE_URL) {
    // (#123) The bridge makes its own function as it opens (dialect PRELUDE, CREATE OR REPLACE FUNCTION): two processes
    // starting together can collide there ('duplicate key' on an empty database, 'tuple concurrently updated' after).
    // That is before any lock can be asked, so the open is tried again after a short, uneven pause.
    for (let tries = 0; ; tries++) {
      try { db = require('./pgsync').open(process.env.DATABASE_URL); break; }
      catch (e) { if (tries >= 6 || !/duplicate key|concurrently updated/i.test(String(e && e.message))) throw e; console.log('[boot] the database was being prepared by another process; trying again'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200 + Math.floor(Math.random() * 600)); }
    }
    require('./instances').bootLock(db); // (#123) one process's boot DDL at a time, so several copies can start together
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    db = new Database(file);
    db.kind = 'sqlite';
    db.pragma('journal_mode = WAL');
    db.pragma('busy_timeout = 5000'); // a chore writing while a visitor writes waits, never throws SQLITE_BUSY (27 Oct)
    db.pragma('synchronous = NORMAL'); // safe under WAL: a crash loses at most the last transactions, never corrupts
    db.pragma('foreign_keys = ON');
    // (#115) The website's limits are the Postgres bridge's (pgsync.js); SQLite has no statement timeout. Same shape.
    db.limitStart = () => false; db.limits = () => ({ on: false }); db.longer = (ms, fn) => fn();
  }
  db.exec(`
  CREATE TABLE IF NOT EXISTS makers (
    id INTEGER PRIMARY KEY,
    handle TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    email TEXT,
    house TEXT,               -- the studio or company the maker works under
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS works (
    id INTEGER PRIMARY KEY,
    maker_id INTEGER NOT NULL REFERENCES makers(id),
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    caption TEXT,
    place TEXT,
    taken_at TEXT,
    camera TEXT,
    lens TEXT,
    width INTEGER, height INTEGER,
    original_file TEXT NOT NULL,   -- never served publicly
    sha256 TEXT NOT NULL,          -- fingerprint of the original, written to the ledger
    source_url TEXT,               -- where the work is published (e.g. a Krafft Studios piece)
    status TEXT NOT NULL DEFAULT 'held',  -- held | hidden
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS uses (
    id INTEGER PRIMARY KEY,
    maker_id INTEGER NOT NULL REFERENCES makers(id),
    key TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    term_months INTEGER,           -- null = perpetual (prints)
    price_cents INTEGER,           -- null = terms on request
    kind TEXT NOT NULL DEFAULT 'license', -- license | print
    sort INTEGER NOT NULL DEFAULT 0,
    UNIQUE(maker_id, key)
  );
  CREATE TABLE IF NOT EXISTS licenses (
    id INTEGER PRIMARY KEY,
    ref TEXT UNIQUE NOT NULL,      -- WM-2026-000001
    work_id INTEGER NOT NULL REFERENCES works(id),
    use_id INTEGER NOT NULL REFERENCES uses(id),
    licensee_name TEXT NOT NULL,
    licensee_email TEXT NOT NULL,
    licensee_company TEXT,
    intended_use TEXT,
    price_cents INTEGER,
    currency TEXT NOT NULL DEFAULT 'usd',
    status TEXT NOT NULL DEFAULT 'requested', -- requested | awaiting_payment | active | declined | expired | proof (shown in a look-and-choose album, not asked for) | left (a checkout begun and left)
    stripe_session TEXT,
    download_token TEXT,
    starts_at TEXT, ends_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS ledger (
    seq INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    type TEXT NOT NULL,            -- work.registered | license.requested | license.granted | license.declined | ...
    subject TEXT NOT NULL,         -- work slug or license ref
    data TEXT NOT NULL,            -- JSON, public-safe (no emails)
    prev_hash TEXT NOT NULL,
    hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS collections (
    id INTEGER PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    note TEXT,                     -- the curator's wall text
    public INTEGER NOT NULL DEFAULT 0,
    sort INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS collection_works (
    collection_id INTEGER NOT NULL REFERENCES collections(id),
    work_id INTEGER NOT NULL REFERENCES works(id),
    sort INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (collection_id, work_id)
  );
  CREATE TABLE IF NOT EXISTS sightings (
    id INTEGER PRIMARY KEY,
    work_id INTEGER NOT NULL REFERENCES works(id),
    url TEXT NOT NULL,             -- where the work was seen
    note TEXT,
    reporter_email TEXT,           -- optional; never published
    status TEXT NOT NULL DEFAULT 'new', -- new | licensed | offered | resolved
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS seals (
    id TEXT PRIMARY KEY,           -- printed in the file's header
    work_id INTEGER NOT NULL REFERENCES works(id),
    label TEXT,                    -- who or what it was sealed for; private
    size TEXT NOT NULL,            -- large | original
    access TEXT NOT NULL,          -- access code carried in the file
    wrapped_key TEXT NOT NULL,     -- the data key, wrapped; never stored in the clear
    expires_at TEXT,
    status TEXT NOT NULL DEFAULT 'open', -- open | closed
    opens INTEGER NOT NULL DEFAULT 0,
    last_opened_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS seal_opens (
    seal_id TEXT NOT NULL REFERENCES seals(id),
    day TEXT NOT NULL,
    host TEXT,
    count INTEGER NOT NULL DEFAULT 1,
    UNIQUE(seal_id, day, host)
  );
  CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    portfolio TEXT,
    practice TEXT,                 -- what they make
    note TEXT,
    status TEXT NOT NULL DEFAULT 'new', -- new | invited | declined
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS views (
    id INTEGER PRIMARY KEY,
    work_id INTEGER NOT NULL REFERENCES works(id),
    host TEXT,                     -- where it was seen: watermark itself or an embedding site
    kind TEXT NOT NULL DEFAULT 'view', -- view | embed | open
    day TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 1,
    UNIQUE(work_id, host, kind, day)
  );
  CREATE INDEX IF NOT EXISTS views_day ON views (day);
  `);
  return db;
}

module.exports = { open };
