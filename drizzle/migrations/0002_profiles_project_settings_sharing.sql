ALTER TABLE public.projects
  ADD COLUMN settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN share_token text UNIQUE;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  business_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  registration_no text NOT NULL DEFAULT '',
  logo text,
  workspace_mode text NOT NULL DEFAULT 'pro' CHECK (workspace_mode IN ('pro', 'client')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own profile select" ON public.profiles FOR SELECT TO authenticated USING (id = (select auth.uid()));
CREATE POLICY "own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = (select auth.uid()));
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = (select auth.uid())) WITH CHECK (id = (select auth.uid()));

CREATE TRIGGER profiles_touch_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.get_shared_project(p_token text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'name', p.name,
    'walls', p.walls,
    'doors', p.doors,
    'windows', p.windows,
    'furniture', p.furniture,
    'floors', p.floors,
    'settings', p.settings,
    'updated_at', p.updated_at,
    'owner', jsonb_build_object(
      'business_name', coalesce(pr.business_name, ''),
      'city', coalesce(pr.city, ''),
      'phone', coalesce(pr.phone, ''),
      'registration_no', coalesce(pr.registration_no, ''),
      'logo', pr.logo
    )
  )
  FROM public.projects p
  LEFT JOIN public.profiles pr ON pr.id = p.owner_id
  WHERE p_token IS NOT NULL AND length(p_token) >= 20 AND p.share_token = p_token
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.get_shared_project(text) FROM public;
GRANT EXECUTE ON FUNCTION public.get_shared_project(text) TO anon, authenticated, service_role;