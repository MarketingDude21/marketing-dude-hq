ALTER TABLE public.real_estate_idea_bank DROP CONSTRAINT IF EXISTS real_estate_idea_bank_purpose_check;
ALTER TABLE public.real_estate_idea_bank ADD CONSTRAINT real_estate_idea_bank_purpose_check CHECK (purpose IN ('expertise','referral','gratitude','community','personal','holiday','other'));
ALTER TABLE public.real_estate_idea_bank
  ADD COLUMN months smallint[] NOT NULL DEFAULT '{}',
  ADD COLUMN formats text[] NOT NULL DEFAULT '{}',
  ADD COLUMN question text,
  ADD COLUMN needs_research boolean NOT NULL DEFAULT false,
  ADD COLUMN source_title text,
  ADD COLUMN source_folder text;
COMMENT ON COLUMN public.real_estate_idea_bank.months IS 'Month numbers 1-12 the idea fits; empty means any month.';
COMMENT ON COLUMN public.real_estate_idea_bank.needs_research IS 'True when the idea only works with local facts, live market data or news; never offered as a caption subject.';