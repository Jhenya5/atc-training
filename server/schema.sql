-- D1 schema for the VATRUS UZTT progress API
CREATE TABLE IF NOT EXISTS cards (
  cid INTEGER PRIMARY KEY,          -- VATSIM CID
  name TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '{}',  -- stages, criteria, manual log, marks on imported sessions (JSON)
  updated INTEGER NOT NULL DEFAULT 0,
  updated_by INTEGER,               -- CID of the instructor who saved last
  synced INTEGER NOT NULL DEFAULT 0 -- last import from VATSIM statistics (unix s)
);
CREATE TABLE IF NOT EXISTS atc (
  cid INTEGER NOT NULL,
  conn_id TEXT NOT NULL,
  callsign TEXT NOT NULL,
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  PRIMARY KEY (cid, conn_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,      -- SHA-256 of the login token; the token itself is never stored
  cid INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_state (
  state TEXT PRIMARY KEY,
  ret TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS vatrus (  -- last copy of the student's data from the VATRUS API (also created by the worker itself)
  cid INTEGER PRIMARY KEY,
  data TEXT NOT NULL,
  fetched INTEGER NOT NULL
);
