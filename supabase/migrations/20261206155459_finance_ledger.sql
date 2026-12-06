-- Finance is private: browser clients never receive direct ledger write access.
CREATE SCHEMA IF NOT EXISTS finance;
REVOKE ALL ON SCHEMA finance FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.meta (id integer PRIMARY KEY CHECK (id = 1), revision bigint NOT NULL DEFAULT 0);
INSERT INTO finance.meta(id) VALUES (1);
CREATE TABLE finance.members (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 role text NOT NULL CHECK (role IN ('admin','teacher')),
 teacher_id uuid,
 active boolean NOT NULL DEFAULT true,
 CHECK (role = 'admin' OR teacher_id IS NOT NULL)
);
CREATE TABLE finance.commands (
 key uuid PRIMARY KEY, actor_id uuid NOT NULL REFERENCES auth.users(id),
 fingerprint text NOT NULL, response jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE finance.teachers (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.teachers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.teachers FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.enrollments (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.enrollments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.enrollments FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.tariffs (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.tariffs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.tariffs FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.invoices (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.invoices FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.adjustments (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.adjustments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.adjustments FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.payments (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.payments FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.allocations (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.allocations FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.accounts (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.accounts FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.movements (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.movements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.movements FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.expenses (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.expenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.expenses FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.contracts (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.contracts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.contracts FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.lessons (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.lessons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.lessons FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.payrolls (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.payrolls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.payrolls FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.requests (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.requests FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.periods (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.periods FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.reconciliations (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.reconciliations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.reconciliations FROM PUBLIC, anon, authenticated;
CREATE TABLE finance.audit (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND data->>'id' = id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finance.audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.audit FROM PUBLIC, anon, authenticated;
ALTER TABLE finance.members ADD CONSTRAINT finance_member_teacher FOREIGN KEY (teacher_id) REFERENCES finance.teachers(id);
CREATE UNIQUE INDEX finance_teacher_legacy ON finance.teachers ((data->>'legacyId'));
CREATE UNIQUE INDEX finance_invoice_period ON finance.invoices ((data->>'enrollmentId'), (data->>'month')) WHERE data->>'opening' IS DISTINCT FROM 'true';
CREATE UNIQUE INDEX finance_payroll_period ON finance.payrolls ((data->>'teacherId'), (data->>'month'));
CREATE UNIQUE INDEX finance_closed_period ON finance.periods ((data->>'month'));
CREATE UNIQUE INDEX finance_payment_legacy ON finance.payments ((data->>'legacyKey')) WHERE data->>'legacyKey' IS NOT NULL;
CREATE INDEX finance_invoice_student ON finance.invoices ((data->>'studentId'));
CREATE INDEX finance_movement_account_date ON finance.movements ((data->>'accountId'), (data->>'date'));
CREATE INDEX finance_allocation_invoice ON finance.allocations ((data->>'invoiceId'));
ALTER TABLE finance.meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.commands ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA finance FROM PUBLIC, anon, authenticated;
-- Only the trusted backend DATABASE_URL role accesses this schema. No SECURITY DEFINER functions.

-- Legacy client data is now served through /api/education with server authorization.
REVOKE ALL ON public.appdata, public.group_passwords, public.snapshots FROM PUBLIC, anon, authenticated;
ALTER TABLE public.appdata ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_passwords ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.snapshots ENABLE ROW LEVEL SECURITY;
