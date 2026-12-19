-- Run only in the isolated SIA summaries database, never Stock or Barraca.
CREATE TABLE IF NOT EXISTS sia_barraca_days (
 subject TEXT NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('sheet','app')),
 observed_at TEXT NOT NULL,
 payload TEXT NOT NULL,
 PRIMARY KEY(subject,source)
);
