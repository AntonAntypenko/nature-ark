ALTER TABLE public.inventory_items
ALTER COLUMN target_stock TYPE NUMERIC(12, 3),
  ALTER COLUMN current_stock TYPE NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS cpv_code VARCHAR(20),
  ADD COLUMN IF NOT EXISTS prozorro_keywords TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS market_avg_price NUMERIC(10, 2) CHECK (market_avg_price >= 0),
  ADD COLUMN IF NOT EXISTS market_min_price NUMERIC(10, 2) CHECK (market_min_price >= 0),
  ADD COLUMN IF NOT EXISTS market_price_updated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_inventory_items_cpv_code
    ON public.inventory_items(cpv_code)
    WHERE cpv_code IS NOT NULL;

ALTER TABLE public.diet_norms
    ALTER COLUMN animal_id SET NOT NULL,
ALTER COLUMN inventory_item_id SET NOT NULL,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS notes TEXT;

CREATE TYPE market_data_source AS ENUM ('prozorro', 'price_list', 'manual');
CREATE TYPE market_sync_status AS ENUM ('running', 'completed', 'failed');
CREATE TYPE feeding_status AS ENUM ('fed', 'partial', 'skipped');

CREATE TABLE IF NOT EXISTS public.market_benchmarks (
                                                        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    inventory_item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
    source market_data_source NOT NULL DEFAULT 'prozorro',
    external_contract_id VARCHAR(100),
    tender_number VARCHAR(100),
    tender_url TEXT,
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price > 0),
    quantity NUMERIC(12, 3) CHECK (quantity > 0),
    currency VARCHAR(10) NOT NULL DEFAULT 'UAH',
    contract_date DATE NOT NULL,
    supplier_name VARCHAR(255),
    supplier_edrpou VARCHAR(20),
    supplier_region VARCHAR(150),
    raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_market_benchmarks_source_contract_item
    UNIQUE (source, external_contract_id, inventory_item_id)
    );

CREATE INDEX IF NOT EXISTS idx_market_benchmarks_item_date
    ON public.market_benchmarks(inventory_item_id, contract_date DESC);

CREATE INDEX IF NOT EXISTS idx_market_benchmarks_region
    ON public.market_benchmarks(supplier_region)
    WHERE supplier_region IS NOT NULL;

ALTER TABLE public.market_benchmarks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read market_benchmarks"
  ON public.market_benchmarks FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow manage market_benchmarks"
  ON public.market_benchmarks FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.market_sync_logs (
                                                       id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source market_data_source NOT NULL DEFAULT 'prozorro',
    status market_sync_status NOT NULL DEFAULT 'running',
    pages_scanned INTEGER NOT NULL DEFAULT 0,
    records_added INTEGER NOT NULL DEFAULT 0,
    items_updated INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    finished_at TIMESTAMPTZ
    );

CREATE INDEX IF NOT EXISTS idx_market_sync_logs_started_at
    ON public.market_sync_logs(started_at DESC);

ALTER TABLE public.market_sync_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read market_sync_logs"
  ON public.market_sync_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow manage market_sync_logs"
  ON public.market_sync_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.feeding_logs (
                                                   id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    animal_id UUID NOT NULL REFERENCES public.animals(id) ON DELETE CASCADE,
    inventory_item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
    quantity NUMERIC(10, 3) NOT NULL CHECK (quantity >= 0),
    status feeding_status NOT NULL DEFAULT 'fed',
    fed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
    );

CREATE INDEX IF NOT EXISTS idx_feeding_logs_animal_date
    ON public.feeding_logs(animal_id, fed_at DESC);

CREATE INDEX IF NOT EXISTS idx_feeding_logs_item_date
    ON public.feeding_logs(inventory_item_id, fed_at DESC);

ALTER TABLE public.feeding_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read feeding_logs"
  ON public.feeding_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow manage feeding_logs"
  ON public.feeding_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.feed_substitutes (
                                                       id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    primary_item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
    substitute_item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
    conversion_ratio NUMERIC(6, 3) NOT NULL DEFAULT 1.000 CHECK (conversion_ratio > 0),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_feed_substitutes_not_self CHECK (primary_item_id <> substitute_item_id),
    CONSTRAINT uq_feed_substitutes_pair UNIQUE (primary_item_id, substitute_item_id)
    );

CREATE INDEX IF NOT EXISTS idx_feed_substitutes_primary
    ON public.feed_substitutes(primary_item_id);

ALTER TABLE public.feed_substitutes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read feed_substitutes"
  ON public.feed_substitutes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow manage feed_substitutes"
  ON public.feed_substitutes FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE VIEW public.v_inventory_market_stats
WITH (security_invoker = true) AS
SELECT
    inventory_item_id,
    count(*)::integer AS sample_size,
    round(avg(unit_price), 2) AS avg_price,
    round(
            (percentile_cont(0.5) WITHIN GROUP (ORDER BY unit_price))::numeric,
            2
    ) AS median_price,
    min(unit_price) AS min_price,
    max(unit_price) AS max_price,
    max(contract_date) AS latest_contract_date
FROM public.market_benchmarks
WHERE contract_date >= CURRENT_DATE - INTERVAL '30 days'
GROUP BY inventory_item_id;