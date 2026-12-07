ALTER TABLE public.ai_audit_runs
    ADD COLUMN IF NOT EXISTS validation_report JSONB DEFAULT NULL;

ALTER TABLE public.ai_recommendations
    ADD COLUMN IF NOT EXISTS recommended_quantity NUMERIC(12, 2) CHECK (recommended_quantity >= 0),
    ADD COLUMN IF NOT EXISTS planned_transition_days INTEGER CHECK (planned_transition_days >= 0);