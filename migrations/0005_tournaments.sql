CREATE TABLE tournaments (
 id TEXT PRIMARY KEY, source_url TEXT NOT NULL, source_name TEXT NOT NULL,
 title TEXT NOT NULL, location TEXT NOT NULL, event_date TEXT NOT NULL,
 event_time TEXT, evidence TEXT NOT NULL, discovered_at TEXT NOT NULL,
 updated_at TEXT NOT NULL, UNIQUE(source_url,event_date)
);
CREATE TABLE tournament_attendance (
 tournament_id TEXT NOT NULL REFERENCES tournaments(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 PRIMARY KEY(tournament_id,user_id)
);
CREATE TABLE tournament_scan_documents (
 source_url TEXT PRIMARY KEY, content_hash TEXT NOT NULL, checked_at TEXT NOT NULL
);
CREATE TABLE tournament_scan_status (
 id INTEGER PRIMARY KEY CHECK(id=1), last_attempt TEXT NOT NULL,
 last_success TEXT, status TEXT NOT NULL, message TEXT NOT NULL
);
