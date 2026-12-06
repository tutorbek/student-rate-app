-- The current bot uses signed group sessions, not anonymous table access.
DO $secure_bot_sessions$
BEGIN
 IF to_regclass('public.bot_sessions') IS NOT NULL THEN
  REVOKE ALL ON public.bot_sessions FROM PUBLIC,anon,authenticated;
  ALTER TABLE public.bot_sessions ENABLE ROW LEVEL SECURITY;
 END IF;
END $secure_bot_sessions$;
