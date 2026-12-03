-- Company claim-by-email activation tokens (48-hour expiry, single-use)
CREATE TABLE IF NOT EXISTS company_claim_tokens (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_company_claim_tokens_company
  ON company_claim_tokens(company_id);
