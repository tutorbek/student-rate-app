-- A separate, binary 12-lesson tracker. Historical ledger rows are untouched.
CREATE TABLE finance.billingplans (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data)='object' AND data->>'id'=id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE finance.billingcycles (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK (jsonb_typeof(data)='object' AND data->>'id'=id::text AND jsonb_typeof(data->'paid')='boolean'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX billing_plan_person ON finance.billingplans ((data->>'key'));
CREATE UNIQUE INDEX billing_cycle_period ON finance.billingcycles ((data->>'planId'),(data->>'dueDate'));
ALTER TABLE finance.billingplans ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.billingcycles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.billingplans,finance.billingcycles FROM PUBLIC,anon,authenticated;
DO $access$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='epchil_finance_backend') THEN
  GRANT SELECT,INSERT ON finance.billingplans TO epchil_finance_backend;
  GRANT SELECT,INSERT,UPDATE ON finance.billingcycles TO epchil_finance_backend;
  CREATE POLICY backend_access ON finance.billingplans TO epchil_finance_backend USING(true) WITH CHECK(true);
  CREATE POLICY backend_access ON finance.billingcycles TO epchil_finance_backend USING(true) WITH CHECK(true);
 END IF;
END $access$;
