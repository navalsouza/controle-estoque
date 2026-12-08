-- Banco privado D1. Aplicar somente em novo banco dedicado.
CREATE TABLE IF NOT EXISTS stock_state (
  id INTEGER PRIMARY KEY CHECK(id=1),
  revision INTEGER NOT NULL CHECK(revision>=0),
  payload TEXT NOT NULL CHECK(json_valid(payload))
);
CREATE TABLE IF NOT EXISTS stock_users (
  subject TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role TEXT NOT NULL CHECK(role IN ('admin','usuario')),
  active INTEGER NOT NULL CHECK(active IN (0,1)),
  reimbursable INTEGER NOT NULL CHECK(reimbursable IN (0,1)),
  permissions TEXT NOT NULL CHECK(json_valid(permissions)),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0)
);
-- Username is a stable, verified link to the legacy actor; never reassign it to another person.
CREATE TRIGGER IF NOT EXISTS stock_user_identity_immutable
BEFORE UPDATE OF subject,username ON stock_users
WHEN OLD.subject<>NEW.subject OR OLD.username<>NEW.username
BEGIN SELECT RAISE(ABORT,'Identidade vinculada é imutável'); END;
CREATE TRIGGER IF NOT EXISTS stock_user_revision
BEFORE UPDATE ON stock_users
WHEN NEW.revision<>OLD.revision+1
BEGIN SELECT RAISE(ABORT,'Revisão de usuário obrigatória'); END;
CREATE TRIGGER IF NOT EXISTS stock_user_no_delete
BEFORE DELETE ON stock_users
BEGIN SELECT RAISE(ABORT,'Inative o cadastro; não exclua'); END;
