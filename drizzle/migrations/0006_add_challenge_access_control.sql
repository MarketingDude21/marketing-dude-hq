ALTER TABLE public.agents
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'challenge',
  ADD COLUMN IF NOT EXISTS challenge_started_at TIMESTAMPTZ DEFAULT now();

UPDATE public.agents
SET subscription_status = 'active',
    subscription_plan = 'complimentary',
    challenge_started_at = NULL;

ALTER TABLE public.agents
  ADD CONSTRAINT agents_subscription_plan_check
  CHECK (subscription_plan IN ('challenge', 'diy', 'done_for_you', 'video_ads', 'sweet_assist', 'complimentary', 'locked'));

DROP POLICY IF EXISTS "Agents manage own profile" ON public.agents;

REVOKE INSERT, UPDATE ON public.agents FROM authenticated;
GRANT SELECT, DELETE ON public.agents TO authenticated;
GRANT INSERT (id, email, full_name, brokerage, market_area, phone, website) ON public.agents TO authenticated;
GRANT UPDATE (email, full_name, brokerage, market_area, phone, website) ON public.agents TO authenticated;
GRANT ALL ON public.agents TO service_role;

CREATE POLICY "Agents read own profile"
ON public.agents FOR SELECT TO authenticated
USING (auth.uid() = id);

CREATE POLICY "Agents create own basic profile"
ON public.agents FOR INSERT TO authenticated
WITH CHECK (auth.uid() = id);

CREATE POLICY "Agents update own basic profile"
ON public.agents FOR UPDATE TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

CREATE POLICY "Agents delete own profile"
ON public.agents FOR DELETE TO authenticated
USING (auth.uid() = id);