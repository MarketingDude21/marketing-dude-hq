ALTER TABLE public.agent_photos ADD COLUMN IF NOT EXISTS thumbnail_url text;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_photos TO authenticated;
GRANT ALL ON public.agent_photos TO service_role;