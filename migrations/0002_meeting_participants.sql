-- NULL preserves existing meetings, where every active player may be selected.
ALTER TABLE meetings ADD COLUMN participants_json TEXT;
