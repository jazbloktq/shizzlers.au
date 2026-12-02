'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');

const file = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'shizzlers.db');
fs.mkdirSync(path.dirname(file), { recursive: true });

const db = new DatabaseSync(file);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  display_name  TEXT NOT NULL,
  display_lower TEXT NOT NULL UNIQUE,
  real_name     TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  pass_hash     TEXT,
  google_sub    TEXT UNIQUE,
  is_admin      INTEGER NOT NULL DEFAULT 0,
  terms_version TEXT,
  terms_at      TEXT,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ua         TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS invites (
  code       TEXT PRIMARY KEY,
  uses_left  INTEGER NOT NULL,
  note       TEXT,
  created_at INTEGER NOT NULL
);
`);

module.exports = db;
