-- Isolated D1 database; not the Stock D1 database.
CREATE TABLE IF NOT EXISTS sia_business_summary (
  subject TEXT NOT NULL,
  month TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  metrics TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY(subject, month)
);
