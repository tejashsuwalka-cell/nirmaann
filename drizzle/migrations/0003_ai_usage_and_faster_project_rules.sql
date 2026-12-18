CREATE TABLE public.ai_usage (
  user_id uuid NOT NULL,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
GRANT SELECT ON public.ai_usage TO authenticated;
GRANT ALL ON public.ai_usage TO service_role;
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own ai usage select" ON public.ai_usage FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

-- Counts one AI request for the signed-in person and returns how many are left today, or -1 when the daily limit is used up.
CREATE OR REPLACE FUNCTION public.use_ai_request()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid := auth.uid();
  v_limit constant integer := 20;
  v_count integer;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  INSERT INTO public.ai_usage (user_id, day, count) VALUES (v_user, (now() AT TIME ZONE 'utc')::date, 1)
  ON CONFLICT (user_id, day) DO UPDATE SET count = public.ai_usage.count + 1 WHERE public.ai_usage.count < v_limit
  RETURNING count INTO v_count;
  IF v_count IS NULL THEN RETURN -1; END IF;
  RETURN v_limit - v_count;
END $$;
REVOKE EXECUTE ON FUNCTION public.use_ai_request() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.use_ai_request() TO authenticated, service_role;

ALTER POLICY "own select" ON public.projects USING ((select auth.uid()) = owner_id);
ALTER POLICY "own insert" ON public.projects WITH CHECK ((select auth.uid()) = owner_id);
ALTER POLICY "own update" ON public.projects USING ((select auth.uid()) = owner_id);
ALTER POLICY "own delete" ON public.projects USING ((select auth.uid()) = owner_id);