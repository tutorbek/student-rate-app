CREATE TABLE finance.sms_batches (
 id uuid PRIMARY KEY,
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND data->>'id'=id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE finance.sms_messages (
 id uuid PRIMARY KEY,
 batch_id uuid NOT NULL REFERENCES finance.sms_batches(id),
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND data->>'id'=id::text AND data->>'batchId'=batch_id::text),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sms_batch_messages ON finance.sms_messages(batch_id);
CREATE UNIQUE INDEX sms_daily_attempt ON finance.sms_messages ((data->>'studentKey'),(data->>'phone'),(data->>'sendDay'))
 WHERE data->>'status' IN ('sending','accepted','delivered','failed','unknown');
ALTER TABLE finance.sms_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.sms_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON finance.sms_batches,finance.sms_messages FROM PUBLIC,anon,authenticated;
DO $access$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='epchil_finance_backend') THEN
  GRANT SELECT,INSERT,UPDATE ON finance.sms_batches,finance.sms_messages TO epchil_finance_backend;
  CREATE POLICY backend_access ON finance.sms_batches TO epchil_finance_backend USING(true) WITH CHECK(true);
  CREATE POLICY backend_access ON finance.sms_messages TO epchil_finance_backend USING(true) WITH CHECK(true);
 END IF;
END $access$;
