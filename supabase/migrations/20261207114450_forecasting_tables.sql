CREATE TABLE IF NOT EXISTS public.forecast_runs (
                                                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    horizon_months INTEGER NOT NULL CHECK (horizon_months BETWEEN 1 AND 12),
    method VARCHAR(50) NOT NULL DEFAULT 'holt_winters',
    total_baseline_cost_uah NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (total_baseline_cost_uah >= 0),
    total_optimized_cost_uah NUMERIC(14, 2) CHECK (total_optimized_cost_uah >= 0),
    avg_hw_mape NUMERIC(6, 2),
    avg_sma_mape NUMERIC(6, 2),
    avg_hw_mae NUMERIC(10, 2),
    avg_hw_rmse NUMERIC(10, 2),
    items_forecasted INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
    );

CREATE TABLE IF NOT EXISTS public.forecast_points (
                                                      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id UUID NOT NULL REFERENCES public.forecast_runs(id) ON DELETE CASCADE,
    inventory_item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
    target_month DATE NOT NULL,
    step_ahead INTEGER NOT NULL CHECK (step_ahead >= 1),
    predicted_price_hw NUMERIC(12, 2) NOT NULL CHECK (predicted_price_hw >= 0),
    predicted_price_sma NUMERIC(12, 2) CHECK (predicted_price_sma >= 0),
    predicted_price_ai NUMERIC(12, 2) CHECK (predicted_price_ai >= 0),
    actual_price NUMERIC(12, 2) CHECK (actual_price >= 0),
    predicted_demand_qty NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (predicted_demand_qty >= 0),
    predicted_cost_uah NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (predicted_cost_uah >= 0),
    alpha NUMERIC(4, 3),
    beta NUMERIC(4, 3),
    gamma NUMERIC(4, 3),
    model_mode VARCHAR(30) NOT NULL DEFAULT 'multiplicative_hw',
    backtest_mape NUMERIC(6, 2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE (run_id, inventory_item_id, target_month)
    );

CREATE INDEX IF NOT EXISTS idx_forecast_points_run_id
    ON public.forecast_points(run_id);
CREATE INDEX IF NOT EXISTS idx_forecast_points_item_month
    ON public.forecast_points(inventory_item_id, target_month);

ALTER TABLE public.forecast_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forecast_points ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read forecast_runs"
  ON public.forecast_runs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow manage forecast_runs"
  ON public.forecast_runs FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Allow read forecast_points"
  ON public.forecast_points FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow manage forecast_points"
  ON public.forecast_points FOR ALL TO authenticated USING (true) WITH CHECK (true);