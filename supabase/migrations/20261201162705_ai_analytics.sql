CREATE TYPE ai_audit_scope AS ENUM ('global', 'animal');
CREATE TYPE ai_recommendation_priority AS ENUM ('critical', 'high', 'medium');
CREATE TYPE ai_recommendation_category AS ENUM (
  'procurement',
  'overpayment',
  'substitution',
  'nutrition',
  'operations'
);
CREATE TYPE ai_recommendation_status AS ENUM (
  'new',
  'accepted',
  'deferred',
  'dismissed',
  'resolved'
);

CREATE TABLE IF NOT EXISTS public.ai_audit_runs (
                                                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scope ai_audit_scope NOT NULL DEFAULT 'global',
    animal_id UUID REFERENCES public.animals(id) ON DELETE SET NULL,
    model_used VARCHAR(100) NOT NULL,
    executive_summary TEXT NOT NULL,
    estimated_savings_uah NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (estimated_savings_uah >= 0),
    recommendations_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
    );

CREATE INDEX IF NOT EXISTS idx_ai_audit_runs_created_at
    ON public.ai_audit_runs(created_at DESC);

ALTER TABLE public.ai_audit_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read ai_audit_runs"
  ON public.ai_audit_runs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow manage ai_audit_runs"
  ON public.ai_audit_runs FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.ai_recommendations (
                                                         id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id UUID NOT NULL REFERENCES public.ai_audit_runs(id) ON DELETE CASCADE,
    priority ai_recommendation_priority NOT NULL DEFAULT 'medium',
    category ai_recommendation_category NOT NULL,
    status ai_recommendation_status NOT NULL DEFAULT 'new',
    title VARCHAR(200) NOT NULL,
    explanation TEXT NOT NULL,
    action_step TEXT NOT NULL,
    potential_impact_uah NUMERIC(12, 2),
    animal_id UUID REFERENCES public.animals(id) ON DELETE SET NULL,
    inventory_item_id UUID REFERENCES public.inventory_items(id) ON DELETE SET NULL,
    expense_id UUID REFERENCES public.expenses(id) ON DELETE SET NULL,
    decision_note TEXT,
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
    );

CREATE INDEX IF NOT EXISTS idx_ai_recommendations_status_created
    ON public.ai_recommendations(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_recommendations_run_id
    ON public.ai_recommendations(run_id);

CREATE INDEX IF NOT EXISTS idx_ai_recommendations_animal_id
    ON public.ai_recommendations(animal_id)
    WHERE animal_id IS NOT NULL;

ALTER TABLE public.ai_recommendations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read ai_recommendations"
  ON public.ai_recommendations FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow manage ai_recommendations"
  ON public.ai_recommendations FOR ALL TO authenticated USING (true) WITH CHECK (true);