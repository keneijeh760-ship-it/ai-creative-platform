-- Licences that may post straight to TikTok, YouTube and Instagram. Nobody may until the owner adds a row.
CREATE TABLE posting_access (
  licence_id TEXT PRIMARY KEY REFERENCES licences (id),
  granted_at INTEGER NOT NULL
);
