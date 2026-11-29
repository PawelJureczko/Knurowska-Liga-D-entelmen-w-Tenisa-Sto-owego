ALTER TABLE tournaments ADD COLUMN verification TEXT NOT NULL DEFAULT 'unverified' CHECK (verification IN ('verified', 'unverified'));

UPDATE tournaments SET verification = 'verified' WHERE id IN (
  '326e6b1e9f045ec10b29ca0d81849c903b488c78f9c24b1e34d5af77ddd49e19',
  'd5761cbd04f22a5a629efc58842e2c52600d7c42c8154afbea36e7bc57fd8c7f',
  '169fc3b891dc793c797c8a97b6950fb65e81ce2de9a777320af678c72b4d356b',
  'bielsko-grand-prix-2026-12-19'
);
