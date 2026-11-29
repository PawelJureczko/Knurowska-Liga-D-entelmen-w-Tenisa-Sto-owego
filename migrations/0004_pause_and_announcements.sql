CREATE TABLE meeting_pauses (
  meeting_id TEXT NOT NULL REFERENCES meetings(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (meeting_id, user_id)
);
CREATE TABLE announcements (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  message TEXT NOT NULL,
  updated_by TEXT NOT NULL REFERENCES users(id),
  updated_at TEXT NOT NULL
);
