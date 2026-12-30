CREATE TABLE price_history (
  revision INTEGER NOT NULL,
  part INTEGER NOT NULL,
  details TEXT NOT NULL,
  PRIMARY KEY (revision, part)
);
