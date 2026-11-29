CREATE TABLE users (
 id TEXT PRIMARY KEY,
 username TEXT NOT NULL UNIQUE COLLATE NOCASE,
 name TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'player' CHECK(role IN ('admin','player')),
 password_hash TEXT NOT NULL,
 must_change_password INTEGER NOT NULL DEFAULT 1,
 active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT NOT NULL, played_at TEXT NOT NULL, location TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL REFERENCES users(id), cancelled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE sets (id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL REFERENCES meetings(id), player_a TEXT NOT NULL REFERENCES users(id), player_b TEXT NOT NULL REFERENCES users(id), score_a INTEGER NOT NULL, score_b INTEGER NOT NULL, position INTEGER NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), cancelled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, CHECK(player_a <> player_b), CHECK(score_a >= 0 AND score_b >= 0), UNIQUE(meeting_id, position));
CREATE INDEX sets_meeting ON sets(meeting_id, position);
CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL REFERENCES users(id), action TEXT NOT NULL, entity_id TEXT NOT NULL, before_json TEXT, after_json TEXT, created_at TEXT NOT NULL);
CREATE TABLE requests (request_id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id), result_json TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE login_limits (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, reset_at INTEGER NOT NULL);
