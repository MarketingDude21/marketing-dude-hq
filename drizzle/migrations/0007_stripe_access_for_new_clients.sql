ALTER TABLE public.agents ADD COLUMN stripe_access_managed boolean NOT NULL DEFAULT true, ADD COLUMN stripe_customer_id text, ADD COLUMN stripe_subscription_status text, ADD COLUMN stripe_checked_at timestamptz;
UPDATE public.agents SET stripe_access_managed = false;
CREATE INDEX agents_stripe_customer_id_idx ON public.agents(stripe_customer_id) WHERE stripe_customer_id IS NOT NULL;
COMMENT ON COLUMN public.agents.stripe_access_managed IS 'New clients use Stripe checks; existing clients are exempt. Service-only writes.';