-- Somente D1 controle-estoque-homologacao. Não altera stock_state/stock_users.
CREATE TABLE IF NOT EXISTS stock_photo_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE,
 product_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version>=1),
 jpeg TEXT CHECK(jpeg IS NULL OR length(jpeg)<=100000),
 actor TEXT NOT NULL,
 date TEXT NOT NULL,
 UNIQUE(product_id,version)
);
CREATE TRIGGER IF NOT EXISTS stock_photo_no_update BEFORE UPDATE ON stock_photo_events BEGIN SELECT RAISE(ABORT,'Historico de fotos imutavel'); END;
CREATE TRIGGER IF NOT EXISTS stock_photo_no_delete BEFORE DELETE ON stock_photo_events BEGIN SELECT RAISE(ABORT,'Historico de fotos imutavel'); END;
