-- Dedicated server role. Credentials are provisioned separately and never committed.
DO $bootstrap$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='epchil_finance_backend') THEN
  CREATE ROLE epchil_finance_backend NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS CONNECTION LIMIT 20;
 END IF;
END $bootstrap$;
GRANT USAGE ON SCHEMA finance, public TO epchil_finance_backend;
GRANT SELECT,INSERT ON ALL TABLES IN SCHEMA finance TO epchil_finance_backend;
REVOKE INSERT ON finance.members FROM epchil_finance_backend;
GRANT UPDATE ON finance.meta,finance.enrollments,finance.invoices,finance.contracts,finance.payrolls,finance.requests,finance.periods TO epchil_finance_backend;
GRANT SELECT,INSERT,UPDATE ON public.appdata TO epchil_finance_backend;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.group_passwords TO epchil_finance_backend;
GRANT SELECT,INSERT ON public.snapshots TO epchil_finance_backend;
DO $policies$
DECLARE item record; seq text;
BEGIN
 FOR item IN SELECT tablename FROM pg_tables WHERE schemaname='finance' LOOP
  EXECUTE format('CREATE POLICY backend_access ON finance.%I TO epchil_finance_backend USING (true) WITH CHECK (true)',item.tablename);
 END LOOP;
 FOR item IN SELECT unnest(ARRAY['appdata','group_passwords','snapshots']) AS tablename LOOP
  EXECUTE format('CREATE POLICY backend_access ON public.%I TO epchil_finance_backend USING (true) WITH CHECK (true)',item.tablename);
 END LOOP;
 seq := pg_get_serial_sequence('public.snapshots','id');
 IF seq IS NOT NULL THEN EXECUTE format('GRANT USAGE,SELECT ON SEQUENCE %s TO epchil_finance_backend',seq); END IF;
END $policies$;
