CREATE TABLE public.monthly_run_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  month text NOT NULL,
  started_by uuid,
  started_by_email text,
  status text NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'finished')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  passes smallint,
  before_counts jsonb,
  after_counts jsonb,
  targets jsonb,
  unused_after jsonb,
  note text
);
CREATE INDEX monthly_run_log_agent_started_idx ON public.monthly_run_log (agent_id, started_at DESC);
GRANT ALL ON public.monthly_run_log TO service_role;
ALTER TABLE public.monthly_run_log ENABLE ROW LEVEL SECURITY;