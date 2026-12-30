CREATE TABLE google_nonce (
  nonce_hash TEXT PRIMARY KEY,
  expires INTEGER NOT NULL
);
CREATE INDEX google_nonce_expiry ON google_nonce(expires);
