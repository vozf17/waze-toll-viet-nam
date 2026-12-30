CREATE TABLE member (id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL CHECK(status IN ('pending','editor','revoked')), joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TABLE project (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_by TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE change_log (revision INTEGER PRIMARY KEY, actor TEXT NOT NULL, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
--> statement-breakpoint
CREATE TRIGGER project_history AFTER UPDATE ON project BEGIN INSERT INTO change_log(revision,actor,changed_at) VALUES(NEW.revision,NEW.updated_by,NEW.updated_at); END;
