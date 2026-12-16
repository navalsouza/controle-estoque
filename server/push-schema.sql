-- V16.3: additive migration. Do not run until the Web Push feature is approved.
-- Subscriptions are private, disposable and excluded from stock recovery exports.
CREATE TABLE IF NOT EXISTS stock_push_devices (
 id TEXT PRIMARY KEY CHECK(length(id)=64),
 subject TEXT NOT NULL REFERENCES stock_users(subject),
 endpoint TEXT NOT NULL UNIQUE CHECK(length(endpoint)<=2048),
 label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 60),
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>created_at),
 cursor_count INTEGER NOT NULL DEFAULT 0 CHECK(cursor_count>=0),
 cursor_last TEXT NOT NULL DEFAULT '',
 cursor_generation TEXT NOT NULL DEFAULT '',
 checked_at INTEGER NOT NULL DEFAULT 0,
 CHECK(expires_at-created_at<=2592000000)
);
CREATE INDEX IF NOT EXISTS stock_push_devices_owner ON stock_push_devices(subject,expires_at);
CREATE TRIGGER IF NOT EXISTS stock_push_owner_immutable
BEFORE UPDATE OF subject,endpoint,id ON stock_push_devices
WHEN OLD.subject<>NEW.subject OR OLD.endpoint<>NEW.endpoint OR OLD.id<>NEW.id
BEGIN SELECT RAISE(ABORT,'Vinculação de dispositivo imutável'); END;
