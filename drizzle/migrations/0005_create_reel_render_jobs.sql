CREATE TABLE public.reel_render_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  render_id text NOT NULL UNIQUE,
  callback_token text NOT NULL,
  caption text,
  target jsonb,
  status text NOT NULL DEFAULT 'rendering' CHECK (status IN ('rendering','saving','done','failed')),
  error text,
  media_id uuid,
  media_url text,
  attached boolean NOT NULL DEFAULT false,
  seen boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reel_render_jobs_agent_idx ON public.reel_render_jobs (agent_id, created_at DESC);
GRANT ALL ON public.reel_render_jobs TO service_role;
ALTER TABLE public.reel_render_jobs ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER update_reel_render_jobs_updated_at BEFORE UPDATE ON public.reel_render_jobs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();